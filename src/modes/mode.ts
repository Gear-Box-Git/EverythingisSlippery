import type { GameMap } from '../maps/map';
import type { Input, World } from '../sim/world';

/**
 * A game mode. Each one lives in its own folder, brings its own map, and never
 * imports another mode, so several can be built at the same time.
 *
 * `setup` and `step` run inside the simulation: keep every number the mode
 * needs in `world.mode`, use src/sim/math.ts for maths, and never read the
 * clock or Math.random. Online play depends on it.
 */
export interface GameMode {
  id: string;
  name: string;
  map: GameMap;
  setup(w: World): void;
  /** Called once per tick, straight after the slide simulation. */
  step(w: World, inputs: readonly Input[]): void;
  /** True once the round is finished. A mode without it goes on until people leave. */
  isOver?(w: World): boolean;
  /** One number per player. Higher is better. */
  scores?(w: World): number[];
}
