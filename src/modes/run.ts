import { buildMap } from '../maps/map';
import { giveGrippySock } from '../sim/hazards';
import { stepWorld } from '../sim/step';
import { type Input, type World, addPlayer } from '../sim/world';
import { FIRST_ROUND, type GameMode, type RoundSetup } from './mode';

export function startMode(mode: GameMode, players: number, round: RoundSetup = FIRST_ROUND): World {
  const w = buildMap(mode.map);
  for (const s of mode.map.spawns.slice(0, players)) addPlayer(w, s.x, s.y, s.facing);
  w.mode.seed = round.seed;
  if (round.grippy >= 0) giveGrippySock(w, round.grippy);
  mode.setup(w, round);
  return w;
}

export function stepMode(mode: GameMode, w: World, inputs: readonly Input[]): void {
  stepWorld(w, inputs);
  mode.step(w, inputs);
}
