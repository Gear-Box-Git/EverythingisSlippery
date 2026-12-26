import type { World } from './world';

/**
 * Chance that every machine agrees on: a number from 0 up to 1. Its state is
 * in `world.mode.seed`, which startMode fills in, so it rewinds with the round.
 */
export function random(w: World): number {
  let seed = typeof w.mode.seed === 'number' ? Math.floor(Math.abs(w.mode.seed)) % 2147483647 : 1;
  if (seed === 0) seed = 1;
  seed = (seed * 48271) % 2147483647;
  w.mode.seed = seed;
  return (seed - 1) / 2147483646;
}

/** A whole number from 0 up to, but not including, `n`. */
export const randomInt = (w: World, n: number): number => Math.min(n - 1, Math.floor(random(w) * n));
