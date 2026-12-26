import type { World } from '../../sim/world';
import { FOUNTAIN } from '../../maps/lobby';

/** Moments that sound and pictures can react to. */
export const CUES = [
  'rug-ride-start',
  'rug-fell',
  'rug-climbed',
  'rug-splash',
  'rug-ride-won',
  'rug-ride-shared',
  'rug-nobody',
  'rug-tick',
  'rug-lift',
  'rug-foam',
  'polisher',
] as const;
export type CueName = (typeof CUES)[number];
export interface Cue {
  name: CueName;
  x: number;
  y: number;
  /** The player it is about, or -1. */
  player: number;
  /** Points won, seconds left, or for a lift 1 for room service and 2 for luggage. */
  value: number;
}

/** Announces a moment to sound and pictures, among the tick's other events. */
export function cue(w: World, name: CueName, x: number, player = -1, y = FOUNTAIN.y, value = 0): void {
  w.events.push({ type: 'cue', cue: name, player, x, y, value });
}

/** The mode's own moments in the last tick. */
export function rugCues(w: World): Cue[] {
  return w.events.flatMap((e) => (e.type === 'cue' ? [{ name: e.cue as CueName, player: e.player, x: e.x, y: e.y, value: e.value }] : []));
}
