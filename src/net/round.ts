import type { Input, World } from '../sim/world';
import { NO_INPUT } from '../sim/world';
import { type Json, NO_MARGIN, type RoundSeat } from './protocol';
import { MAX_GUESS, Rollback, type Rules, type TickHooks } from './rollback';

const TICKS_PER_MS = 60 / 1000;
/**
 * Your own controls act this many ticks after you press them. At 33 ms it is
 * hard to feel, and it hides that much of everyone's delay. It never changes
 * during a game, because a push has to feel the same every time.
 */
export const INPUT_DELAY = 2;
/** Ticks of spare time that controls should have when they reach the server. */
const SPARE = 1.5;
/** Controls go out in pairs, which halves the messages the host has to pay for. */
const TICKS_PER_MESSAGE = 2;
const MARGINS = 60;
/** Being further out than this is put right by a jump rather than by running a little faster. */
const JUMP = 12;
/** Time to spend per frame on catching up, in ms. */
const CATCH_UP_MS = 10;
/** A computer that draws slowly spends up to this share of its time on it, or it would never get there. */
const CATCH_UP_SHARE = 0.5;
const MOST_CATCH_UP_MS = 300;
const CATCHING_UP_TICKS = 90;
/** A gap between frames that means the page was asleep. */
const PAUSE_MS = 400;
/** The server sends something 60 times a second, so this long without a word is worth a notice. */
const SILENCE_MS = 200;

export interface RoundLink {
  sendControls(first: number, data: Uint8Array): void;
  sendLoaded(): void;
  sendCheck(tick: number, hash: number): void;
  /** Round trip in ms. */
  ping(): number;
}

/** A round being played online. */
export class OnlineRound {
  /** Goes up to 1 while it plays through what happened before you came (back). */
  progress = 1;
  /** True when the picture is waiting for the network. */
  waiting = false;
  /** The server has stopped the clock, and nothing more will happen. */
  ended = false;

  private readonly rollback: Rollback;
  /** Where the guess should be, in ticks. -1 until the server's clock starts. */
  private clock = -1;
  private last = -1;
  /** The real time of the last frame. What `frame` is given may leave out long gaps. */
  private lastTime = 0;
  private loaded = false;
  /** Whether anything came since the last frame, and when that was last so. */
  private news = false;
  private heard = 0;
  private margins: number[] = [];
  /** After a jump of the clock, margins mean nothing until the server has controls from this tick on. */
  private trustFrom = 0;
  private unsent: Uint8Array[] = [];
  private firstUnsent = 0;
  private endsAt = Infinity;
  private mustRebuild = false;

  constructor(
    readonly id: number,
    readonly setup: Json,
    readonly seats: readonly RoundSeat[],
    /** Player numbers on this computer. */
    readonly here: readonly number[],
    rules: Rules,
    private readonly link: RoundLink,
  ) {
    this.rollback = new Rollback(rules, seats.length, here);
    this.rollback.onCheck = (tick, hash) => link.sendCheck(tick, hash);
  }

  /** What to draw. A new object after some ticks, so read it again each frame. */
  get world(): World {
    return this.rollback.world;
  }
  /** Settled for good and the same on every computer. Read results only from here. */
  get confirmed(): World {
    return this.rollback.confirmed;
  }
  /** How far the picture is from the tick before (0) to this one (1). */
  get blend(): number {
    return this.clock < 0 ? 1 : Math.max(0, Math.min(1, this.clock - this.rollback.tick));
  }
  /** For tests and a network display. */
  get stats() {
    const { tick, settled, replayed, received } = this.rollback;
    return { tick, settled, received, replayed, ahead: tick - settled };
  }

  /** From the network. */
  receive(first: number, data: Uint8Array, margin: number): void {
    this.rollback.receive(first, data);
    this.news = true;
    // Someone who only watches has no controls to be late with, and stays just ahead of the news.
    if (!this.here.length) margin = Math.round(this.clock - this.rollback.received + SPARE - 1);
    else if (margin === NO_MARGIN) return;
    else if (this.rollback.received - 1 + margin < this.trustFrom) return;
    this.margins.push(margin);
    if (this.margins.length > MARGINS) this.margins.shift();
  }
  resync(): void {
    this.mustRebuild = true;
  }
  end(ticks: number): void {
    this.endsAt = ticks;
  }

  /**
   * Call once per frame with the time in ms. `read` gives the controls of a player
   * number on this computer. Plays however many ticks are due.
   */
  frame(now: number, read: (player: number) => Input, hooks: TickHooks = {}): void {
    const passed = this.last < 0 ? 0 : Math.max(0, now - this.last);
    this.last = now;
    if (this.news) this.heard = now;
    this.news = false;
    if (!this.loaded) {
      this.loaded = true;
      this.link.sendLoaded();
    }
    const r = this.rollback;
    if (this.mustRebuild) {
      this.mustRebuild = false;
      r.rebuild();
    }

    const behind = r.received - r.settled;
    const time = performance.now();
    const until = time + Math.min(MOST_CATCH_UP_MS, Math.max(CATCH_UP_MS, (time - this.lastTime) * CATCH_UP_SHARE));
    this.lastTime = time;
    const done = r.settle(() => performance.now() > until);
    if (r.settled >= this.endsAt) this.ended = true;
    this.progress = done || behind < CATCHING_UP_TICKS ? 1 : r.settled / r.received;
    if (!done || this.ended || r.received === 0) return;

    // At the start, and after a pause such as a hidden tab, what was measured before means nothing.
    if (this.clock < r.settled || passed > PAUSE_MS) this.setClock();
    else {
      this.jumpIfLate();
      this.clock += passed * TICKS_PER_MS * this.rate();
    }

    const furthest = r.settled + MAX_GUESS;
    // A computer that draws very slowly also gets this far ahead, but then the news is still coming in.
    this.waiting = this.clock > furthest + 1 && now - this.heard > SILENCE_MS;
    this.clock = Math.min(this.clock, furthest + 1);

    const due = Math.floor(this.clock) - r.tick;
    for (let i = 0; i < due; i++) {
      this.sample(r.tick + INPUT_DELAY, read);
      // After a pause this would play a burst of old sounds.
      r.advance(hooks, passed > PAUSE_MS);
    }
    if (this.unsent.length >= TICKS_PER_MESSAGE) this.flush();
  }

  private sample(tick: number, read: (player: number) => Input): void {
    const bytes = this.rollback.setMine(
      tick,
      this.here.map((player) => read(player) ?? NO_INPUT),
    );
    if (!this.here.length) return;
    if (this.unsent.length && this.firstUnsent + this.unsent.length !== tick) this.flush();
    if (!this.unsent.length) this.firstUnsent = tick;
    this.unsent.push(bytes);
  }

  private flush(): void {
    if (!this.unsent.length) return;
    const width = this.unsent[0].length;
    const data = new Uint8Array(width * this.unsent.length);
    this.unsent.forEach((b, i) => data.set(b, i * width));
    this.link.sendControls(this.firstUnsent, data);
    this.unsent = [];
  }

  /** Far enough ahead of the news that controls sent now arrive just in time. */
  private setClock(): void {
    const lead = this.here.length ? this.link.ping() * TICKS_PER_MS + SPARE + 1 - INPUT_DELAY : 1;
    this.clock = this.rollback.received + Math.max(0, lead);
    this.forgetMargins();
  }

  private forgetMargins(): void {
    this.margins = [];
    this.trustFrom = Math.floor(this.clock) + INPUT_DELAY - 1;
  }

  /** How many ticks early controls arrive, beyond what is needed. Below 0 is late. */
  private early(): number {
    if (this.margins.length < 10) return 0;
    // The worst of the last second, leaving out a single freak delay.
    return [...this.margins].sort((a, b) => a - b)[Math.floor(this.margins.length / 20)] - SPARE;
  }

  private jumpIfLate(): void {
    const early = this.early();
    if (early > -JUMP) return;
    this.clock -= early;
    this.forgetMargins();
  }

  /** Runs a touch fast or slow, so that controls reach the server just in time. */
  private rate(): number {
    return 1 - Math.max(-0.08, Math.min(0.08, this.early() * 0.015));
  }
}
