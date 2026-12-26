import type { World } from '../../sim/world';
import { stateOf } from './state';

/** Moments that sound and pictures can react to. */
export const CUES = [
  'rideStart',
  'fellOff',
  'climbedOn',
  'splash',
  'rideWon',
  'rideShared',
  'nobody',
  'tick',
  'lift',
  'foam',
  'polisher',
] as const;
export type CueName = (typeof CUES)[number];
export interface Cue {
  name: CueName;
  x: number;
  /** The player it is about, or -1. */
  player: number;
}

export function cue(w: World, name: CueName, x: number, player = -1): void {
  stateOf(w).cues.push(CUES.indexOf(name), x, player);
}

/** What happened in the last tick. */
export function rugCues(w: World): Cue[] {
  const list = stateOf(w).cues;
  const out: Cue[] = [];
  for (let i = 0; i < list.length; i += 3) out.push({ name: CUES[list[i]], x: list[i + 1], player: list[i + 2] });
  return out;
}
