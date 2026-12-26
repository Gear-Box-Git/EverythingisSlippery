import type { World } from '../../sim/world';

/** Where a dish is in its short life. */
export const Food = { None: 0, OnTray: 1, Loose: 2, Litter: 3, Served: 4 } as const;

/**
 * Everything the mode remembers. It lives in `world.mode`, so it is copied and
 * rewound with the world. Lists are per player, per table or per body.
 */
export interface RushState {
  [key: string]: number | number[];
  random: number;
  left: number;
  nextOrder: number;
  /** The table that asked last, so the next order comes from somewhere else. */
  lastTable: number;
  servedTotal: number;

  /** Per player. */
  score: number[];
  /** Dishes served since they last loaded up. */
  trip: number[];
  loading: number[];
  serveWait: number[];
  fallWait: number[];
  leanX: number[];
  leanY: number[];
  leanVx: number[];
  leanVy: number[];
  lastVx: number[];
  lastVy: number[];

  /** Per table. `want` is 0 when it has no order, or a place in MENU plus one. */
  table: number[];
  want: number[];
  asked: number[];
  still: number[];
  due: number[];
  span: number[];

  /** Per body. */
  food: number[];
  owner: number[];
  timer: number[];
}

export const rush = (w: World) => w.mode as RushState;
