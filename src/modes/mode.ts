import type { GameMap } from '../maps/map';
import type { Input, World } from '../sim/world';

/** What a round is started with. Everyone online gets the same one. */
export interface RoundSetup {
  /** From 0. Later rounds of a match may be set up differently. */
  round: number;
  /** A whole number that differs every round. The only source of chance a mode may use. */
  seed: number;
  /** The player in last place, who starts with the grippy sock, or -1 for nobody. */
  grippy: number;
  /** Ticks of "3, 2, 1" at the start, while everything holds still and the mode's clock waits. */
  countIn: number;
}
export const FIRST_ROUND: RoundSetup = { round: 0, seed: 1, grippy: -1, countIn: 0 };

/** How a finished round went. */
export interface RoundResult {
  /** One per player, higher is better, and equal means a tie. It decides places and match points. */
  scores: number[];
  /** Team modes only: whether the team did it. Everyone then gets the same match points. */
  won?: boolean;
  /** One short line for the results screen, such as "Out of time" or "The rug reached the fountain". */
  headline: string;
}

/**
 * A game mode. Each one lives in its own folder, brings its own map, and never
 * imports another mode, so several can be built at the same time.
 *
 * Everything here runs inside the simulation: keep every number the mode
 * needs in `world.mode`, use src/sim/math.ts for maths, and never read the
 * clock or Math.random. Online play depends on it.
 */
export interface GameMode {
  id: string;
  name: string;
  /** contest: everyone for themselves. team: they win or lose together. lesson: no scores at all. */
  kind: 'contest' | 'team' | 'lesson';
  /** One sentence for the mode's card in the menu. */
  tagline: string;
  /** Up to three short rules, shown before the first round. */
  rules: string[];
  map: GameMap;
  minPlayers: number;
  setup(w: World, round: RoundSetup): void;
  /** Called once per tick, straight after the slide simulation. */
  step(w: World, inputs: readonly Input[]): void;
  /**
   * Null while the round is going on. Once it isn't, `step` is not called again and nobody can
   * steer, but the slides carry on for a few seconds under "Time!".
   */
  result(w: World): RoundResult | null;
  /** Seconds left for the clock at the top, or null for no clock. */
  timeLeft(w: World): number | null;
  /**
   * What the camera keeps in the picture, in rooms bigger than one screen. Leave it out to
   * follow every living player.
   */
  focus?(w: World): { x0: number; y0: number; x1: number; y1: number };
  /** A player's card during the round, in a few words, such as "3 plates" or "On the rug". */
  status(w: World, player: number): string;
}
