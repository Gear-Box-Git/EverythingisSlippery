import {
  type Json,
  PROTOCOL,
  type RefusalCode,
  type RoomState,
  type RoundSeat,
  type SeatIds,
  type SeatState,
  type ToClient,
  type ToServer,
  packCheck,
  packControls,
  unpack,
} from './protocol';
import { OnlineRound } from './round';
import type { Rules } from './rollback';

/** The part of a WebSocket that is used here, so tests can put a bad network in between. */
export interface Socket {
  binaryType: string;
  onopen: ((e: never) => void) | null;
  onmessage: ((e: { data: unknown }) => void) | null;
  onclose: ((e: never) => void) | null;
  send(data: string | Uint8Array<ArrayBuffer>): void;
  close(): void;
}

type Store = Pick<Storage, 'getItem' | 'setItem' | 'removeItem'>;

export interface RoomOptions {
  /** The address of the server, such as wss://play.example.com. */
  server: string;
  /** The same for everyone who has the same simulation. */
  build: string;
  /** Builds a round from what the host passed to `startRound`. */
  rules(setup: Json, seats: number): Rules;
  /** Remembers the seat of this tab, so that a refresh doesn't lose it. */
  tabStorage?: Store | null;
  /** Remembers it after the tab closes, for someone who comes back with the code. */
  storage?: Store | null;
  socket?: (url: string) => Socket;
}

export type ClosedReason = RefusalCode | 'unreachable' | 'left';

/** Fit to show to a player. */
export const REASONS: Record<ClosedReason, string> = {
  'no-room': 'No game has that code. Check it with the person who started it.',
  full: 'That game is full. Five players is the limit.',
  version: 'The others have a different version of the game. Refresh the page and try again.',
  busy: 'The server is full right now. Try again in a few minutes.',
  replaced: 'You opened this game somewhere else.',
  'out-of-step': 'This computer couldn’t keep in step with the others.',
  'bad-message': 'The connection got muddled. Try joining again.',
  unreachable: 'Can’t reach the game server. Check your connection and try again.',
  left: 'You left the game.',
};

export class RoomError extends Error {
  constructor(readonly why: ClosedReason) {
    super(REASONS[why]);
  }
}

export interface RoundStart {
  setup: Json;
  /** In player order: seats[i] is player i in the World. */
  seats: (RoundSeat & { here: boolean })[];
  play: OnlineRound;
}

interface RoomEvents {
  /** Anything in `state`, `connection`, `isHost` or `mySeats` changed. */
  change: () => void;
  round: (start: RoundStart) => void;
  /** It's over for this computer, and the reason is worth showing. */
  closed: (message: string, why: ClosedReason) => void;
}

const STORE = 'slippery.room';
const PING_EVERY_MS = 1000;
const DEAD_AFTER_MS = 5000;
const FIRST_TRY_MS = 8000;
const GIVE_UP_MS = 110_000;

/** A place in an online room. It reconnects by itself, and gets its own seats back. */
export class Room {
  state: RoomState = { code: '', phase: 'lobby', host: -1, seats: [], shared: null };
  connection: 'open' | 'reconnecting' | 'closed' = 'reconnecting';
  /** Round trip to the server in ms. */
  ping = 60;
  /** The round being played, if any. */
  round: OnlineRound | null = null;

  private member = -1;
  private token: string | undefined;
  private socket: Socket | null = null;
  private pings: number[] = [];
  /** When the oldest ping without an answer was sent, or 0. */
  private asked = 0;
  /** For each player here, the id of the seat, once it has one. */
  private ids: SeatIds = [];
  /** The host's messages while the connection was down. */
  private queued: ToServer[] = [];
  private lostAt = 0;
  private tries = 0;
  private timer: ReturnType<typeof setInterval> | null = null;
  private retry: ReturnType<typeof setTimeout> | null = null;
  private readonly listeners: { [K in keyof RoomEvents]: Set<RoomEvents[K]> } = {
    change: new Set(),
    round: new Set(),
    closed: new Set(),
  };
  /** A round that began before anyone was listening for it. */
  private missed: RoundStart | null = null;
  private settleFirst: ((why: ClosedReason | null) => void) | null = null;
  private code: string;

  private constructor(
    private readonly options: RoomOptions,
    code: string,
    private seats: Json[],
    token: string | undefined,
    private takeover: boolean,
  ) {
    this.code = code;
    this.token = token;
  }

  /** `code` is 'new' for a new room. Rejects with a RoomError. */
  static async open(options: RoomOptions, code: string, seats: Json[]): Promise<Room> {
    const saved = recall(options.storage);
    return new Room(options, code, seats, saved?.code === code ? saved.token : undefined, false).first();
  }

  /** Goes back to the room this tab was in. Null when there is none, or it has gone. */
  static async resume(options: RoomOptions): Promise<Room | null> {
    const saved = recall(options.tabStorage);
    if (!saved) return null;
    try {
      return await new Room(options, saved.code, saved.seats, saved.token, true).first();
    } catch {
      forget(options.tabStorage);
      return null;
    }
  }

  get isHost(): boolean {
    return this.state.host === this.member;
  }
  get mySeats(): SeatState[] {
    return this.state.seats.filter((s) => s.member === this.member);
  }

  /** Returns a function that stops listening. */
  on<K extends keyof RoomEvents>(event: K, fn: RoomEvents[K]): () => void {
    this.listeners[event].add(fn);
    if (event === 'round' && this.missed) {
      const start = this.missed;
      this.missed = null;
      queueMicrotask(() => (fn as RoomEvents['round'])(start));
    }
    return () => this.listeners[event].delete(fn);
  }

  /** One profile for each player on this computer. Works in the lobby and during a round. */
  setSeats(profiles: Json[]): void {
    this.changeSeats(profiles, profiles.map((_, i) => this.ids[i] ?? null));
  }
  /** Takes one of the players on this computer out. The others keep their ids. */
  removeSeat(id: number): void {
    const stay = this.seats.map((_, i) => i).filter((i) => this.ids[i] !== id);
    this.changeSeats(stay.map((i) => this.seats[i]), stay.map((i) => this.ids[i] ?? null));
  }
  /** Host only. Everyone sees it as `state.shared`. */
  setShared(shared: Json): void {
    this.tellWhenOpen({ t: 'shared', shared });
  }
  /** Host only. `seatIds` picks who plays, and in what order. Everyone, when left out. */
  startRound(setup: Json, seatIds?: number[]): void {
    this.tellWhenOpen({ t: 'start', setup, seats: seatIds });
  }
  /** Host only. Call it when the round is over in `play.confirmed` and has been shown for long enough. */
  endRound(): void {
    if (this.round) this.tellWhenOpen({ t: 'end', round: this.round.id });
  }
  leave(): void {
    if (this.connection === 'closed') return;
    if (this.connection === 'open') this.tell({ t: 'leave' });
    else this.leaveLater();
    this.close('left');
  }

  // --- Connection ----------------------------------------------------------

  private first(): Promise<this> {
    return new Promise((resolve, reject) => {
      this.settleFirst = (why) => {
        this.settleFirst = null;
        clearTimeout(slow);
        if (why) reject(new RoomError(why));
        else resolve(this);
      };
      const slow = setTimeout(() => this.close('unreachable'), FIRST_TRY_MS);
      this.lostAt = Date.now();
      this.connect();
      this.timer = setInterval(() => this.beat(), PING_EVERY_MS);
    });
  }

  private newSocket(): Socket {
    const url = `${this.options.server.replace(/\/$/, '')}/play?code=${this.code}`;
    return this.options.socket?.(url) ?? (new WebSocket(url) as Socket);
  }

  private hello(): string {
    const hello: ToServer = {
      t: 'hello',
      protocol: PROTOCOL,
      build: this.options.build,
      seats: this.seats,
      // After a refresh only the server knows them, and it goes by position.
      ids: this.ids.length ? this.ids : undefined,
      token: this.token,
      takeover: this.takeover,
      round: this.round?.id,
      have: this.round?.stats.received,
    };
    return JSON.stringify(hello);
  }

  /** Leaving while cut off: one last call, so the others aren't left waiting for this seat. */
  private leaveLater(): void {
    if (!this.token) return;
    try {
      const socket = this.newSocket();
      socket.onopen = () => {
        socket.send(this.hello());
        socket.send(JSON.stringify({ t: 'leave' } satisfies ToServer));
        socket.close();
      };
    } catch {
      // Still offline. The seat goes by itself after two minutes.
    }
  }

  private connect(): void {
    this.retry = null;
    let socket: Socket;
    try {
      socket = this.newSocket();
    } catch {
      this.lost();
      return;
    }
    this.socket = socket;
    this.asked = Date.now();
    socket.binaryType = 'arraybuffer';
    socket.onopen = () => {
      if (this.socket !== socket) return;
      this.send(this.hello());
      this.ask();
    };
    socket.onmessage = (e) => {
      if (this.socket !== socket) return;
      this.asked = 0;
      if (typeof e.data === 'string') this.hear(JSON.parse(e.data) as ToClient);
      else this.hearBytes(new Uint8Array(e.data as ArrayBuffer));
    };
    socket.onclose = () => {
      if (this.socket === socket) this.lost();
    };
  }

  private lost(): void {
    this.socket = null;
    if (this.connection === 'closed') return;
    if (this.connection === 'open') {
      this.connection = 'reconnecting';
      this.lostAt = Date.now();
      this.tries = 0;
      this.emit('change');
    }
    if (Date.now() - this.lostAt > GIVE_UP_MS) return this.close('unreachable');
    this.retry ??= setTimeout(() => this.connect(), Math.min(3000, 250 * 2 ** this.tries++));
  }

  private beat(): void {
    if (!this.socket) return;
    // A hidden tab may only get here once a minute, so count from the question and not from the last answer.
    if (this.asked && Date.now() - this.asked > DEAD_AFTER_MS) {
      const dead = this.socket;
      this.lost();
      dead.close();
    } else if (this.connection === 'open') this.ask();
  }

  private ask(): void {
    this.asked ||= Date.now();
    this.tell({ t: 'ping', at: performance.now() });
  }

  private close(why: ClosedReason): void {
    if (this.connection === 'closed') return;
    this.connection = 'closed';
    if (this.timer) clearInterval(this.timer);
    if (this.retry) clearTimeout(this.retry);
    const { socket } = this;
    this.socket = null;
    socket?.close();
    if (why === 'unreachable') return this.sayClosed(why);
    forget(this.options.tabStorage);
    if (why !== 'replaced') forget(this.options.storage);
    this.sayClosed(why);
  }

  private sayClosed(why: ClosedReason): void {
    if (this.settleFirst) this.settleFirst(why);
    else for (const fn of [...this.listeners.closed]) fn(REASONS[why], why);
  }

  private changeSeats(profiles: Json[], ids: SeatIds): void {
    this.seats = profiles;
    this.ids = ids;
    this.remember();
    // While the connection is down there is no need: coming back says hello with the seats.
    if (this.connection === 'open') this.tell({ t: 'seats', seats: profiles, ids });
  }

  private tellWhenOpen(m: ToServer): void {
    if (this.connection === 'open') this.tell(m);
    else this.queued.push(m);
  }

  private tell(m: ToServer): void {
    this.send(JSON.stringify(m));
  }
  private send(data: string | Uint8Array): void {
    try {
      this.socket?.send(data as string | Uint8Array<ArrayBuffer>);
    } catch {
      // The socket was still opening, or closing. onclose deals with it.
    }
  }

  // --- What the server says ------------------------------------------------

  private hear(m: ToClient): void {
    switch (m.t) {
      case 'welcome':
        this.member = m.member;
        this.token = m.token;
        this.code = m.code;
        this.takeover = true;
        this.connection = 'open';
        this.tries = 0;
        this.remember();
        for (const late of this.queued.splice(0)) this.tell(late);
        break;
      case 'state':
        this.state = m.state;
        if (this.mySeats.length === this.seats.length) this.ids = this.mySeats.map((s) => s.id);
        if (this.settleFirst) this.settleFirst(null);
        this.emit('change');
        break;
      case 'round':
        this.startOf(m.round, m.setup, m.seats);
        break;
      case 'end':
        if (this.round?.id === m.round) this.round.end(m.ticks);
        break;
      case 'resync':
        if (this.round?.id === m.round) this.round.resync();
        break;
      case 'pong': {
        this.pings.push(performance.now() - m.at);
        if (this.pings.length > 7) this.pings.shift();
        this.ping = [...this.pings].sort((a, b) => a - b)[this.pings.length >> 1];
        break;
      }
      case 'refused':
        // Turning down a change of seats doesn't end anything.
        if (m.why === 'full' && this.connection === 'open') {
          this.seats = this.mySeats.map((s) => s.profile);
          this.ids = this.mySeats.map((s) => s.id);
          this.emit('change');
        } else if (m.why === 'bad-message' && this.connection === 'open') {
          // Most likely a burst after a stall. The server hangs up, and coming back starts afresh.
        } else this.close(m.why);
        break;
    }
  }

  private hearBytes(bytes: Uint8Array): void {
    const p = unpack(bytes);
    if (p?.type === 'frames' && this.round?.id === p.round) this.round.receive(p.first, p.data, p.margin);
  }

  private startOf(id: number, setup: Json, seats: RoundSeat[]): void {
    // After a reconnect the server names the round again, and only fills in what was missed.
    if (this.round?.id === id) return;
    const here = seats.flatMap((s, i) => (s.member === this.member ? [i] : []));
    const play = new OnlineRound(id, setup, seats, here, this.options.rules(setup, seats.length), {
      sendControls: (first, data) => this.send(packControls({ round: id, first, data })),
      sendLoaded: () => this.tell({ t: 'loaded', round: id }),
      sendCheck: (tick, hash) => this.send(packCheck({ round: id, tick, hash })),
      ping: () => this.ping,
    });
    this.round = play;
    const start: RoundStart = { setup, seats: seats.map((s) => ({ ...s, here: s.member === this.member })), play };
    if (this.listeners.round.size) for (const fn of [...this.listeners.round]) fn(start);
    else this.missed = start;
  }

  private emit(event: 'change'): void {
    for (const fn of [...this.listeners[event]]) fn();
  }

  private remember(): void {
    if (!this.token) return;
    const saved: Saved = { code: this.code, token: this.token, seats: this.seats };
    for (const store of [this.options.tabStorage, this.options.storage]) {
      try {
        store?.setItem(STORE, JSON.stringify(saved));
      } catch {
        // Private windows may not allow it. Only a refresh would lose the seat.
      }
    }
  }
}

interface Saved {
  code: string;
  token: string;
  seats: Json[];
}

function recall(store: Store | null | undefined): Saved | null {
  try {
    return JSON.parse(store?.getItem(STORE) ?? 'null') as Saved | null;
  } catch {
    return null;
  }
}

function forget(store: Store | null | undefined): void {
  try {
    store?.removeItem(STORE);
  } catch {
    // Nothing was saved then.
  }
}
