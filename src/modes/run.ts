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
  w.mode.countIn = round.countIn;
  return w;
}

/** The only way a round moves on, on this computer and online. */
export function stepMode(mode: GameMode, w: World, inputs: readonly Input[]): void {
  if (countIn(w) > 0) {
    w.mode.countIn = countIn(w) - 1;
    w.tick++;
    w.events = [];
    return;
  }
  const over = mode.result(w) !== null;
  stepWorld(w, over ? [] : inputs);
  if (!over) mode.step(w, inputs);
}

/** Ticks left of "3, 2, 1". */
export const countIn = (w: World): number => (w.mode.countIn as number | undefined) ?? 0;
