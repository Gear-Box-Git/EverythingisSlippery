import type { World } from '../sim/world';
import { addBody, createWorld } from '../sim/world';

/** Which room is drawn round a map: its walls, floor, light and the outfits people wear there. */
export type Theme = 'restaurant' | 'supermarket' | 'museum' | 'lobby' | 'office';

/** A room. `build` puts in everything solid, and the theme id picks its walls and floor. */
export interface GameMap {
  id: string;
  name: string;
  width: number;
  depth: number;
  theme: Theme;
  spawns: { x: number; y: number; facing: number }[];
  build(w: World): void;
}

const WALL = 0.5;

/** Builds a map with solid edges all round. x runs left to right and y runs towards the camera. */
export function buildMap(map: GameMap): World {
  const w = createWorld(map.width, map.depth);
  const { width, depth } = map;
  const side = depth / 2 + WALL * 2;
  addBody(w, 'wall', width / 2, -WALL, { hx: width / 2 + WALL * 2, hy: WALL });
  addBody(w, 'wall', width / 2, depth + WALL, { hx: width / 2 + WALL * 2, hy: WALL });
  addBody(w, 'wall', -WALL, depth / 2, { hx: WALL, hy: side });
  addBody(w, 'wall', width + WALL, depth / 2, { hx: WALL, hy: side });
  map.build(w);
  return w;
}
