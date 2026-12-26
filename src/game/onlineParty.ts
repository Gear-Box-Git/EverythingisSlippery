import type { Device } from '../input/devices';
import { type GameMode, type RoundSetup } from '../modes/mode';
import { startMode } from '../modes/run';
import { type Json, type OnlineRound, type OnlineSetup, type Room, type RoundStart, homeAddress } from '../net';
import { LOOKS } from '../render/looks';
import { type Input, NO_INPUT, type World } from '../sim/world';
import { desktop } from './desktop';
import { type Played, planRounds } from './match';
import { MAX_SEATS, type Party, type PartySeat, freeLook } from './party';
import type { MatchPlan, RoundHooks, RoundRunner, Seat, Session } from './session';
import { settings } from './settings';

/** What everyone knows about a player. */
interface Profile {
  name: string;
  look: number;
  ready: boolean;
  /** How many screens of the match they have moved on from. */
  step: number;
}
export const profile = (name: string, look: number): Profile => ({ name, look, ready: false, step: 0 });

interface SharedMatch extends MatchPlan {
  id: number;
  /** Seat ids and who sat there, in player order. */
  seats: { id: number; name: string; look: number }[];
  /** How many screens everyone has moved on from. */
  step: number;
  played: Played[];
}
/** What the host tells everyone. */
interface Shared {
  game: Party['game'];
  match: SharedMatch | null;
}

const json = (v: unknown) => v as Json;
const seen = (p: Json): Profile => {
  const o = (p ?? {}) as Partial<Profile>;
  const look = Math.floor(Number(o.look)) || 0;
  return { name: String(o.name ?? '').slice(0, 12) || 'Somebody', look: look >= 0 && look < LOOKS.length ? look : 0, ready: !!o.ready, step: Number(o.step) || 0 };
};
const said = new WeakMap<Room, Shared>();
/** The host goes by what it said last, because hearing it back takes a moment. */
const sharedOf = (room: Room): Shared => {
  if (!room.isHost) said.delete(room);
  return said.get(room) ?? (room.state.shared as unknown as Shared | null) ?? { game: null, match: null };
};
const say = (room: Room, shared: Shared): void => {
  said.set(room, shared);
  room.setShared(json(shared));
};

/** Nobody waits longer than this for someone who has wandered off. */
const PATIENCE_MS = 20_000;

/** Several computers in one room with a code. */
export class OnlineParty implements Party {
  onChange: Party['onChange'] = null;
  onStart: Party['onStart'] = null;
  onEnd: Party['onEnd'] = null;
  address: string | null;
  private session: OnlineSession | null = null;
  /** The match this computer is in, or was in last. */
  private matchId = -1;
  private readonly mine: { device: Device; profile: Profile }[];

  constructor(
    readonly room: Room,
    device: Device,
    spare: readonly Device[] = [],
    /** Whether this computer started the room, and so runs it in the Windows app. */
    started = false,
  ) {
    this.address = started ? (desktop?.address ?? null) : null;
    // `npm start` in a browser: the program that handed out this page knows where others can find it.
    if (started && !desktop)
      void homeAddress().then((address) => {
        this.address = address;
        this.onChange?.();
      });
    // After a refresh, all we know is how many sat here.
    this.mine = room.mySeats.map((s, i) => ({ device: i ? (spare[i - 1] ?? device) : device, profile: seen(s.profile) }));
    room.on('change', () => this.changed());
    room.on('closed', (message, why) => {
      if (why === 'left') return;
      this.session?.onEnd?.(message);
      this.onEnd?.(message);
    });
    // The first match of someone who has just come back.
    queueMicrotask(() => this.changed());
  }

  get code(): string {
    return this.room.state.code;
  }
  get host(): boolean {
    return this.room.isHost;
  }
  get game(): Party['game'] {
    return sharedOf(this.room).game;
  }
  get notice(): string {
    if (this.room.connection !== 'open') return 'The connection dropped. Trying again.';
    const { match } = sharedOf(this.room);
    return match && !this.room.mySeats.some((s) => match.seats.some((m) => m.id === s.id)) ? 'A match is going on. You’re in the next one.' : '';
  }
  get seats(): PartySeat[] {
    const { mySeats } = this.room;
    return this.room.state.seats.map((s) => {
      const own = this.mine[mySeats.indexOf(s)];
      // Your own choices show at once, without waiting to hear them back.
      const p = own?.profile ?? seen(s.profile);
      return { name: p.name, look: p.look, ready: p.ready, device: own?.device ?? null, connected: s.connected };
    });
  }

  private send(): void {
    this.room.setSeats(this.mine.map((m) => json({ ...m.profile })));
    this.onChange?.();
  }
  private share(patch: Partial<Shared>): void {
    say(this.room, { ...sharedOf(this.room), ...patch });
  }

  private changed(): void {
    const { match } = sharedOf(this.room);
    this.keepLooksApart();
    if (match && match.id !== this.matchId && this.room.mySeats.some((s) => match.seats.some((m) => m.id === s.id))) {
      this.matchId = match.id;
      const devices = match.seats.map((m) => this.mine[this.room.mySeats.findIndex((s) => s.id === m.id)]?.device ?? null);
      for (const m of this.mine) m.profile = { ...m.profile, ready: false, step: 0 };
      this.send();
      this.session?.stop();
      this.session = new OnlineSession(this.room, match, devices, (step) => {
        for (const m of this.mine) m.profile.step = step;
        this.send();
      });
      this.onStart?.(this.session);
    } else if (!match) this.matchId = -1;
    this.session?.changed();
    this.onChange?.();
  }

  /** Two people can pick the same character at the same moment. The later seat moves along. */
  private keepLooksApart(): void {
    const { seats } = this.room.state;
    let moved = false;
    this.room.mySeats.forEach((s, i) => {
      const own = this.mine[i];
      if (!own || own.profile.look !== seen(s.profile).look) return;
      const others = seats.filter((o) => o !== s).map((o) => ({ id: o.id, look: seen(o.profile).look }));
      if (!others.some((o) => o.id < s.id && o.look === own.profile.look)) return;
      own.profile.look = freeLook(others, own.profile.look + 1);
      moved = true;
    });
    if (moved) this.room.setSeats(this.mine.map((m) => json({ ...m.profile })));
  }

  // --- The page where people choose -----------------------------------------------

  private of = (d: Device) => this.mine.find((m) => m.device === d);

  join(d: Device): void {
    if (this.of(d) || this.seats.length >= MAX_SEATS) return;
    const look = freeLook(this.seats);
    this.mine.push({ device: d, profile: profile(settings.name ? `${settings.name.slice(0, 10)} ${this.mine.length + 1}` : LOOKS[look].name, look) });
    this.send();
  }
  leave(d: Device): void {
    // The last one leaves by going back to the menu.
    if (this.mine.length < 2) return;
    this.mine.splice(this.mine.findIndex((m) => m.device === d), 1);
    this.send();
  }
  setLook(d: Device, look: number): void {
    const m = this.of(d);
    if (!m) return;
    if (LOOKS.some((l) => l.name === m.profile.name)) m.profile.name = LOOKS[look].name;
    m.profile.look = look;
    this.send();
  }
  setReady(d: Device, ready: boolean): void {
    const m = this.of(d);
    if (m) m.profile.ready = ready;
    this.send();
  }
  unready(): void {}
  setGame(choice: string, rounds: number): void {
    this.share({ game: { choice, rounds } });
  }

  start(): void {
    const { game } = this;
    if (!game || !this.host) return;
    const seed = 1 + Math.floor(Math.random() * 2 ** 30);
    this.share({
      match: {
        id: 1 + Math.floor(Math.random() * 2 ** 30),
        rounds: planRounds(game.choice, game.rounds, seed),
        seed,
        seats: this.room.state.seats.filter((s) => s.connected).map((s) => ({ id: s.id, name: seen(s.profile).name, look: seen(s.profile).look })),
        step: 0,
        played: [],
      },
    });
  }
  /** The podium is up. Everyone is free to choose again. */
  finish(): void {
    this.session?.stop();
    this.session = null;
    if (this.host) this.share({ match: null });
  }
  close(): void {
    this.session?.stop();
    this.room.leave();
  }
}

/** A match in a room. The host's computer decides when everyone moves on, and any other can take over from it. */
export class OnlineSession implements Session {
  readonly online = true;
  readonly seats: readonly Seat[];
  readonly plan: MatchPlan;
  readonly earlier: readonly Played[];
  onEnd: Session['onEnd'] = null;
  private readonly timer: ReturnType<typeof setInterval>;
  private readonly off: () => void;
  private waiting: { step: number; done: () => void }[] = [];
  private started: RoundStart | null = null;
  private runner: OnlineRunner | null = null;
  /** Since when someone has been ready to move on, for `PATIENCE_MS`. */
  private since = 0;

  constructor(
    private readonly room: Room,
    private readonly match: SharedMatch,
    readonly devices: readonly (Device | null)[],
    private readonly tellStep: (step: number) => void,
  ) {
    this.plan = { rounds: match.rounds, seed: match.seed };
    this.earlier = match.played;
    this.seats = match.seats.map((s, i) => ({ name: s.name, look: s.look, here: !!devices[i] }));
    this.off = room.on('round', (start) => {
      if ((start.setup as unknown as OnlineSetup & { match?: number }).match !== match.id) return;
      this.started = start;
      this.runner?.join(start);
    });
    this.timer = setInterval(() => this.changed(), 500);
  }

  private get now(): SharedMatch | null {
    const { match } = sharedOf(this.room);
    return match?.id === this.match.id ? match : null;
  }

  /** Something in the room changed, or some time has passed. */
  changed(): void {
    const match = this.now;
    if (!match) {
      // The others finished without us.
      for (const w of this.waiting.splice(0)) w.done();
      return;
    }
    this.waiting = this.waiting.filter((w) => {
      if (match.step <= w.step) return true;
      w.done();
      return false;
    });
    if (!this.room.isHost) return;
    const steps = this.room.state.seats.filter((s) => s.connected && this.match.seats.some((m) => m.id === s.id)).map((s) => seen(s.profile).step);
    const most = Math.max(0, ...steps);
    if (most <= match.step) {
      this.since = 0;
      return;
    }
    this.since ||= Date.now();
    if (Math.min(...steps) <= match.step && Date.now() - this.since < PATIENCE_MS) return;
    this.since = 0;
    this.share({ step: match.step + 1 });
  }

  private share(patch: Partial<SharedMatch>): void {
    const match = this.now;
    if (match) say(this.room, { ...sharedOf(this.room), match: { ...match, ...patch } });
  }

  moveOn(step: number): Promise<void> {
    this.tellStep(step + 1);
    return new Promise((done) => {
      this.waiting.push({ step, done });
      this.changed();
    });
  }

  startRound(mode: GameMode, setup: RoundSetup, hooks: RoundHooks): RoundRunner {
    const runner = new OnlineRunner(this.room, mode, setup, this.seats.length, hooks, () => {
      const wanted: OnlineSetup & { match: number } = { ...setup, mode: mode.id, match: this.match.id };
      this.room.startRound(json(wanted), this.match.seats.map((s) => s.id));
    });
    this.runner = runner;
    if (this.started && (this.started.setup as unknown as OnlineSetup).round === setup.round) runner.join(this.started);
    return runner;
  }

  record(played: Played): void {
    const match = this.now;
    if (this.room.isHost && match && match.played.length < this.plan.rounds.length) this.share({ played: [...match.played, played] });
  }

  stop(): void {
    clearInterval(this.timer);
    this.off();
  }
  leave(): void {
    this.stop();
  }
}

class OnlineRunner implements RoundRunner {
  private play: OnlineRound | null = null;
  private clock = 0;
  private readonly before: World;
  private asked = 0;

  constructor(
    private readonly room: Room,
    mode: GameMode,
    private readonly setup: RoundSetup,
    players: number,
    private readonly hooks: RoundHooks,
    private readonly ask: () => void,
  ) {
    // The room as it will be, until the round arrives.
    this.before = startMode(mode, players, setup);
  }

  join(start: RoundStart): void {
    if ((start.setup as unknown as OnlineSetup).round === this.setup.round) this.play = start.play;
  }
  get world(): World {
    return this.play?.world ?? this.before;
  }
  get confirmed(): World {
    return this.play?.confirmed ?? this.before;
  }
  get blend(): number {
    return this.play?.blend ?? 1;
  }
  get notice(): string {
    if (this.room.connection !== 'open') return 'The connection dropped. Trying again.';
    if (!this.play) return 'Waiting for the others';
    if (this.play.progress < 1) return 'Catching up';
    return this.play.waiting ? 'Waiting for the network' : '';
  }

  advance(ms: number, inputs: readonly (Input | null)[]): void {
    this.clock += ms;
    // Whoever is the host asks, and asks again if the host has just changed.
    if (!this.play && this.room.isHost && this.clock - this.asked > (this.asked ? 3000 : 0)) {
      this.asked = this.clock;
      this.ask();
    }
    this.play?.frame(this.clock, (i) => inputs[i] ?? NO_INPUT, this.hooks);
  }
  /** Nobody can stop the clock for everyone. */
  pause(): boolean {
    return false;
  }
  stop(): void {
    if (this.room.isHost && this.play && !this.play.ended && this.room.round === this.play) this.room.endRound();
  }
}
