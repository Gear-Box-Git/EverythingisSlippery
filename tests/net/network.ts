import { vi } from 'vitest';
import { practice } from '../../src/modes/practice';
import { startMode, stepMode } from '../../src/modes/run';
import { Room, type RoomOptions, type RoundStart, type Socket } from '../../src/net/room';
import type { Rules, TickHooks } from '../../src/net/rollback';
import type { GameEvent, Input } from '../../src/sim/world';
import type { Conn } from '../../server/room';
import { Rooms, turnAway } from '../../server/rooms';

export interface Line {
  /** One way, in ms. */
  delay: number;
  /** Up to this much more, at random. */
  jitter: number;
  /** How often a packet is lost. As on the real internet, everything behind it then waits for the resend. */
  loss: number;
}
export const PERFECT: Line = { delay: 0, jitter: 0, loss: 0 };

export function random(seed: number): () => number {
  return () => (seed = (seed * 48271) % 2147483647) / 2147483647;
}

/** A server and its players in one process, on a clock that runs as fast as the tests can. */
export class Network {
  readonly rooms = new Rooms(300, (line) => this.log.push(line));
  readonly log: string[] = [];
  readonly players: Player[] = [];
  private readonly chance = random(77);
  private server: ReturnType<typeof setInterval>;

  constructor() {
    vi.useFakeTimers({ now: 1_000_000 });
    this.server = setInterval(() => this.rooms.tick(performance.now()), 4);
  }

  socket(url: string, line: () => Line, cut: Set<() => void>): Socket {
    const s: Socket = { binaryType: '', onopen: null, onmessage: null, onclose: null, send: () => {}, close: () => {} };
    let open = true;
    const lane = () => {
      let free = 0;
      return (what: () => void) => {
        const { delay, jitter, loss } = line();
        let at = performance.now() + delay + this.chance() * jitter;
        if (this.chance() < loss) at += delay * 2 + 200;
        // In order, always: a late packet holds up the ones behind it.
        free = Math.max(free, at);
        setTimeout(what, free - performance.now());
      };
    };
    const up = lane();
    const down = lane();
    const finish = () => {
      if (!open) return;
      open = false;
      cut.delete(finish);
      room && typeof room !== 'string' && room.disconnect(conn, performance.now());
      s.onclose?.(undefined as never);
    };
    let room: ReturnType<Rooms['find']>;
    const conn: Conn = {
      send: (data) => {
        const copy = typeof data === 'string' ? data : data.slice().buffer;
        down(() => open && s.onmessage?.({ data: copy }));
      },
      close: () => down(finish),
    };
    s.send = (data) => {
      const copy = typeof data === 'string' ? data : data.slice();
      up(() => open && room && typeof room !== 'string' && room.message(conn, copy, performance.now()));
    };
    // Like a real one, it sends what is waiting before it closes.
    s.close = () => up(finish);
    cut.add(finish);
    up(() => {
      room = this.rooms.find(new URL(url).searchParams.get('code')!, performance.now());
      if (typeof room === 'string') return turnAway(conn, room);
      down(() => open && s.onopen?.(undefined as never));
    });
    return s;
  }

  async run(ms: number): Promise<void> {
    await vi.advanceTimersByTimeAsync(ms);
  }

  async join(code: string, line: Line = PERFECT, seats = 1, more: Partial<RoomOptions> = {}): Promise<Player> {
    const p = new Player(this, line);
    const names = Array.from({ length: seats }, (_, i) => ({ name: `P${this.players.length}${i}` }));
    const opening = Room.open(p.options(more), code, names);
    opening.catch(() => {});
    await this.run(1500);
    p.attach(await opening);
    this.players.push(p);
    return p;
  }

  stop(): void {
    clearInterval(this.server);
    for (const p of this.players) p.stop();
    vi.useRealTimers();
  }
}

/** Mashes the controls, changing every so often, and draws at its own frame rate. */
export class Player {
  room!: Room;
  start: RoundStart | null = null;
  starts = 0;
  closed = '';
  reachable = true;
  asleep = false;
  fps = 60;
  events: { tick: number; e: GameEvent }[] = [];
  /** The biggest step anything on screen took in one frame, in metres. */
  jumps: number[] = [];
  stalled = 0;
  frames = 0;
  aheads: number[] = [];
  readonly cuts = new Set<() => void>();
  input: (tick: number, player: number) => Input;
  private timer: ReturnType<typeof setTimeout> | null = null;

  constructor(
    private readonly net: Network,
    public line: Line,
  ) {
    this.input = mash(net.players.length + 1);
  }

  options(more: Partial<RoomOptions> = {}): RoomOptions {
    return {
      server: 'ws://test',
      build: 'same',
      rules: practiceRules,
      socket: (url) => {
        if (!this.reachable) throw new Error('offline');
        return this.net.socket(url, () => this.line, this.cuts);
      },
      ...more,
    };
  }

  attach(room: Room): void {
    this.room = room;
    room.on('round', (s) => {
      this.start = s;
      this.starts++;
    });
    room.on('closed', (_, why) => (this.closed = why));
    const frame = () => {
      this.timer = setTimeout(frame, 1000 / this.fps);
      if (!this.asleep && this.start) this.frame(this.start);
    };
    frame();
  }

  private frame({ play }: RoundStart): void {
    let tick = 0;
    const hooks: TickHooks = {
      after: (w) => {
        tick = play.stats.tick;
        for (const e of w.events) this.events.push({ tick, e });
      },
    };
    const before = play.world.bodies.map((b) => [b.x, b.y]);
    play.frame(performance.now(), (p) => this.input(play.stats.tick, p), hooks);
    this.frames++;
    if (play.waiting) this.stalled++;
    this.aheads.push(play.stats.ahead);
    const jump = Math.max(...play.world.players.map((p) => Math.hypot(play.world.bodies[p.body].x - before[p.body][0], play.world.bodies[p.body].y - before[p.body][1])));
    this.jumps.push(jump);
  }

  cut(): void {
    for (const f of [...this.cuts]) f();
  }
  stop(): void {
    if (this.timer) clearTimeout(this.timer);
    this.room.leave();
  }
}

export function practiceRules(_: unknown, seats: number): Rules {
  return { start: () => startMode(practice, seats), step: (w, inputs) => stepMode(practice, w, inputs) };
}

export function mash(seed: number): (tick: number, player: number) => Input {
  const made = new Map<string, Input>();
  return (tick, player) => {
    const key = `${player}:${Math.floor(tick / 20)}`;
    let i = made.get(key);
    if (!i) {
      const r = random(seed * 7919 + player * 104729 + Math.floor(tick / 20) * 31 + 1);
      r();
      i = { x: Math.round(r() * 254 - 127), y: Math.round(r() * 254 - 127), buttons: Math.floor(r() * 8) };
      made.set(key, i);
    }
    return i;
  };
}
