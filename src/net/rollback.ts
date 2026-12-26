import type { GameEvent, Input, World } from '../sim/world';
import { NO_INPUT, cloneWorld, hashWorld } from '../sim/world';
import { CHECK_EVERY, INPUT_BYTES, readInput, writeInput } from './protocol';

/** How a round is started and moved on. Both must depend on nothing but what they are given. */
export interface Rules {
  start(): World;
  step(w: World, inputs: readonly Input[]): void;
}

export interface TickHooks {
  /** Just before the world moves on by a tick. */
  before?(w: World): void;
  /** Just after. Called once per tick, and never again when that tick is replayed. */
  after?(w: World): void;
}

/** Never guess further ahead than this. Past it, the picture waits for the network. */
export const MAX_GUESS = 40;
/** An event found by a replay counts as the same one if it was heard within this many ticks. */
const SAME_EVENT = 10;
/** Settled ticks older than this are too old to make a sound. */
const NEWS_TICKS = 45;
/** A replay that moves something further than this shows it at once instead of gliding. */
const SNAP_METRES = 3;
const GLIDE = 0.84;

interface Offset {
  x: number;
  y: number;
  z: number;
  angle: number;
}

/**
 * Keeps two copies of a round. `confirmed` has only controls that the server has
 * settled, so it is the same on every computer. `world` runs ahead of it, with
 * your own controls at once and a guess that everyone else keeps doing what they
 * last did. When a guess was wrong, it goes back to `confirmed` and plays again.
 */
export class Rollback {
  confirmed: World;
  /** Ticks in `confirmed`. */
  settled = 0;
  /** Ticks in the guess. */
  tick = 0;
  /** Ticks replayed because of a wrong guess. For tests and tuning. */
  replayed = 0;
  /** Called with a fingerprint of `confirmed` every CHECK_EVERY ticks. */
  onCheck: ((tick: number, hash: number) => void) | null = null;

  private guess: World;
  private shown: World;
  private log = new Uint8Array(64 * 1024);
  /** Ticks in `log`. */
  private logged = 0;
  private readonly mine = new Map<number, Uint8Array>();
  /** What the guess used for each tick since `settled`. */
  private readonly used = new Map<number, Uint8Array>();
  private readonly offsets = new Map<number, Offset>();
  private heard: { key: string; tick: number }[] = [];
  private late: GameEvent[] = [];
  private readonly width: number;

  constructor(
    private readonly rules: Rules,
    seats: number,
    /** Player numbers on this computer. */
    private readonly here: readonly number[],
  ) {
    this.width = seats * INPUT_BYTES;
    this.confirmed = rules.start();
    this.guess = cloneWorld(this.confirmed);
    this.shown = this.guess;
  }

  /** What to draw: the guess, with corrections smoothed over a few ticks. */
  get world(): World {
    return this.shown;
  }

  /** Ticks received from the server. */
  get received(): number {
    return this.logged;
  }

  /** Settled controls from the server. */
  receive(first: number, data: Uint8Array): void {
    if (first > this.logged) throw new Error(`Missing controls from tick ${this.logged} to ${first}`);
    const skip = (this.logged - first) * this.width;
    if (skip >= data.length) return;
    const fresh = data.subarray(skip);
    const at = this.logged * this.width;
    if (at + fresh.length > this.log.length) {
      const bigger = new Uint8Array(Math.max(this.log.length * 2, at + fresh.length));
      bigger.set(this.log);
      this.log = bigger;
    }
    this.log.set(fresh, at);
    this.logged += fresh.length / this.width;
  }

  /** Your own controls for a tick that hasn't been played yet, one for each player here. */
  setMine(tick: number, inputs: readonly Input[]): Uint8Array {
    const bytes = new Uint8Array(this.here.length * INPUT_BYTES);
    this.here.forEach((_, i) => writeInput(bytes, i * INPUT_BYTES, inputs[i] ?? NO_INPUT));
    this.mine.set(tick, bytes);
    return bytes;
  }

  /**
   * Plays what the server has settled, and puts the guess right if it was wrong.
   * Returns false if it ran out of time, so call it again next frame.
   */
  settle(outOfTime: () => boolean = () => false): boolean {
    let wrong = false;
    while (this.settled < this.logged) {
      const t = this.settled;
      const at = t * this.width;
      const used = this.used.get(t);
      if (used) {
        for (let i = 0; i < this.width && !wrong; i++) wrong = used[i] !== this.log[at + i];
        this.used.delete(t);
      }
      this.mine.delete(t);
      this.rules.step(this.confirmed, this.inputs(this.log, at));
      this.settled++;
      const left = this.logged - this.settled;
      // What the wrong guess missed. When catching up on a long gap, only the end of it is news.
      if (left < NEWS_TICKS) this.catchNewEvents(this.confirmed.events, this.settled);
      // Old fingerprints are no use to anyone, and there could be hundreds.
      if (this.settled % CHECK_EVERY === 0 && left < CHECK_EVERY) this.onCheck?.(this.settled, hashWorld(this.confirmed));
      if (this.settled % 64 === 0 && outOfTime()) break;
    }
    if (wrong || this.settled > this.tick) this.replay();
    return this.settled === this.logged;
  }

  /** Plays one more tick of the guess. */
  advance(hooks: TickHooks = {}, quiet = false): void {
    hooks.before?.(this.shown);
    this.stepGuess();
    for (const [id, o] of this.offsets) {
      o.x *= GLIDE;
      o.y *= GLIDE;
      o.z *= GLIDE;
      o.angle *= GLIDE;
      if (Math.abs(o.x) + Math.abs(o.y) + Math.abs(o.z) + Math.abs(o.angle) < 0.002) this.offsets.delete(id);
    }
    this.heard = this.heard.filter((h) => h.tick > this.tick - MAX_GUESS - SAME_EVENT);
    for (const e of this.guess.events) this.heard.push({ key: keyOf(e), tick: this.tick });
    this.guess.events = quiet ? [] : [...this.late, ...this.guess.events];
    this.late = [];
    this.show();
    hooks.after?.(this.shown);
  }

  /** Throws both copies away and plays the settled controls again from the start. */
  rebuild(): void {
    this.confirmed = this.rules.start();
    this.settled = 0;
    this.used.clear();
    const { onCheck } = this;
    this.onCheck = null;
    this.settle();
    this.onCheck = onCheck;
    this.replay();
  }

  private inputs(bytes: Uint8Array, at: number): Input[] {
    const out: Input[] = [];
    for (let i = 0; i < this.width; i += INPUT_BYTES) out.push(readInput(bytes, at + i));
    return out;
  }

  private stepGuess(): void {
    const bytes = new Uint8Array(this.width);
    // Everyone else is taken to keep doing what they last did.
    if (this.settled > 0) bytes.set(this.log.subarray((this.settled - 1) * this.width, this.settled * this.width));
    const mine = this.mine.get(this.tick);
    this.here.forEach((seat, i) => {
      for (let k = 0; k < INPUT_BYTES; k++) bytes[seat * INPUT_BYTES + k] = mine ? mine[i * INPUT_BYTES + k] : 0;
    });
    this.used.set(this.tick, bytes);
    this.rules.step(this.guess, this.inputs(bytes, 0));
    this.tick++;
  }

  private replay(): void {
    const before = this.shown;
    const until = this.tick;
    this.guess = cloneWorld(this.confirmed);
    this.tick = this.settled;
    this.used.clear();
    while (this.tick < until) {
      this.stepGuess();
      this.replayed++;
      this.catchNewEvents(this.guess.events, this.tick);
    }
    this.guess.events = [];
    this.keepInPlace(before);
    this.show();
  }

  /** Finds things that the first guess didn't know about, such as a friend's shove. */
  private catchNewEvents(events: readonly GameEvent[], tick: number): void {
    for (const e of events) {
      const key = keyOf(e);
      if (this.heard.some((h) => h.key === key && Math.abs(h.tick - tick) <= SAME_EVENT)) continue;
      this.heard.push({ key, tick });
      this.late.push(e);
    }
  }

  /** A correction starts from where each thing was on screen and glides to where it should be. */
  private keepInPlace(before: World): void {
    this.offsets.clear();
    for (const b of this.guess.bodies) {
      const old = before.bodies[b.id];
      if (!old || old.kind !== b.kind || !old.alive || !b.alive) continue;
      const o = { x: old.x - b.x, y: old.y - b.y, z: old.z - b.z, angle: old.angle - b.angle };
      const size = Math.abs(o.x) + Math.abs(o.y) + Math.abs(o.z);
      if (size > SNAP_METRES || size + Math.abs(o.angle) < 0.002) continue;
      if (Math.abs(o.angle) > 2) o.angle = 0;
      this.offsets.set(b.id, o);
    }
  }

  private show(): void {
    this.shown = this.guess;
    if (!this.offsets.size) return;
    this.shown = {
      ...this.guess,
      bodies: this.guess.bodies.map((b) => {
        const o = this.offsets.get(b.id);
        return o ? { ...b, x: b.x + o.x, y: b.y + o.y, z: Math.max(0, b.z + o.z), angle: b.angle + o.angle } : b;
      }),
    };
  }
}

/** Who did what, leaving out exactly where and how hard, which a replay may change a little. */
function keyOf(e: GameEvent): string {
  const f = e as unknown as Record<string, unknown>;
  return [e.type, f.player, f.target, f.item, f.a, f.b, f.body, f.surface].join();
}
