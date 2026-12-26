import { buildMap } from '../maps/map';
import { stepWorld } from '../sim/step';
import { type Input, type World, addPlayer } from '../sim/world';
import type { GameMode } from './mode';

export function startMode(mode: GameMode, players: number): World {
  const w = buildMap(mode.map);
  for (const s of mode.map.spawns.slice(0, players)) addPlayer(w, s.x, s.y, s.facing);
  mode.setup(w);
  return w;
}

export function stepMode(mode: GameMode, w: World, inputs: readonly Input[]): void {
  stepWorld(w, inputs);
  mode.step(w, inputs);
}
