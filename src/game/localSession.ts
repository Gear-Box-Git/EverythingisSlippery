import type { GameMode, RoundSetup } from '../modes/mode';
import { startMode, stepMode } from '../modes/run';
import { TICK_RATE } from '../sim/tuning';
import { type Input, NO_INPUT, type World } from '../sim/world';
import type { MatchPlan, RoundHooks, RoundRunner, Seat, Session } from './session';

const STEP = 1000 / TICK_RATE;

class LocalRound implements RoundRunner {
  readonly world: World;
  readonly notice = '';
  private behind = 0;
  private paused = false;

  constructor(
    private readonly mode: GameMode,
    players: number,
    setup: RoundSetup,
    private readonly hooks: RoundHooks,
  ) {
    this.world = startMode(mode, players, setup);
  }

  get blend(): number {
    return this.behind / STEP;
  }

  /** On one computer nothing is ever taken back. */
  get confirmed(): World {
    return this.world;
  }

  advance(ms: number, inputs: readonly (Input | null)[]): void {
    if (this.paused) return;
    // After a long wait, such as a hidden tab, carry on from here rather than race to catch up.
    this.behind += Math.min(100, Math.max(0, ms));
    while (this.behind >= STEP) {
      this.hooks.before(this.world);
      stepMode(this.mode, this.world, inputs.map((i) => i ?? NO_INPUT));
      this.hooks.after(this.world);
      this.behind -= STEP;
    }
  }

  pause(on: boolean): boolean {
    this.paused = on;
    return true;
  }

  stop(): void {}
}

/** A match with everyone on this computer. */
export class LocalSession implements Session {
  readonly online = false;
  onEnd = null;
  constructor(
    readonly seats: readonly Seat[],
    readonly plan: MatchPlan,
  ) {}
  startRound(mode: GameMode, setup: RoundSetup, hooks: RoundHooks): RoundRunner {
    return new LocalRound(mode, this.seats.length, setup, hooks);
  }
  moveOn(): Promise<void> {
    return Promise.resolve();
  }
  readonly earlier = [];
  record(): void {}
  leave(): void {}
}
