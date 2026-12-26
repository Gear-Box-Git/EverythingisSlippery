import type { World } from '../../sim/world';

export const Phase = { Ride: 0, Result: 1, Over: 2 } as const;

/** What the mode keeps in `world.mode`: numbers only, so that it copies and rewinds with the world. */
export interface RugState {
  /** Ticks since the round began. */
  clock: number;
  phase: number;
  /** Ticks since the phase began. */
  since: number;
  /** 1 for the first ride. */
  ride: number;
  rug: number;
  /** Half its length and width when it lies flat. */
  fullHx: number;
  fullHy: number;
  fountain: number;
  /** The first of the bodies that wait in the lifts. */
  cargo: number;
  score: number[];
  /** Points each player got from the last ride. */
  gained: number[];
  /** 1 while a player is in the fountain. They come back for the next ride. */
  out: number[];
  /** Whether each player was on the rug last tick. */
  on: number[];
  /** Who last pushed each player, and when. */
  shover: number[];
  shovedAt: number[];
  /** 1 when whoever pushed them into the fountain was paid for it. */
  credited: number[];
  /** Who has the rug to themselves, or -1, and for how many ticks. */
  alone: number;
  aloneTicks: number;
  [key: string]: number | number[];
}

export const stateOf = (w: World) => w.mode as RugState;
