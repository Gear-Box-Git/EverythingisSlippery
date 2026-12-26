import type { Kind } from '../../sim/kinds';
import { TICK_RATE } from '../../sim/tuning';

const seconds = (s: number) => Math.round(s * TICK_RATE);

/** Every number that decides how Dinner Rush plays. Times are in ticks. */
export const RUSH = {
  round: seconds(90),
  /** Time left when the kitchen calls last orders. */
  lastOrders: seconds(20),

  /** Time left when the runaway floor polisher bursts in, 1:15 into the round. */
  polisher: seconds(15),

  /** How far from the back wall you can still take a dish, edge to wall. */
  hatchReach: 0.7,
  /** Holding grab at the hatch puts the first dish on the tray this fast, and each one after it this fast. */
  firstDish: 9,
  nextDish: 20,
  mostDishes: 9,

  /** How near a table must be to be served, edge to edge, and the time between two dishes. */
  serveReach: 0.55,
  serveEvery: 7,
  /** The nth dish of one trip earns n points, up to this. */
  mostPoints: 3,

  /** Orders open at once: this many, plus one per player. */
  openOrders: 1,
  firstOrders: seconds(1),
  /** Nobody could carry an order that comes in later than this. */
  noNewOrders: seconds(7),
  orderGap: seconds(1.6),
  orderTime: seconds(30),
  orderTimePerDish: seconds(3),
  /** The share of its time that is left when an order turns red. */
  low: 0.3,

  /** How long food lies about: dropped, waiting on a table that has not asked for it, and once served. */
  litter: seconds(9),
  waiting: seconds(12),
  served: seconds(3),
  /** Dropped burgers leave a butter smear this big. Socks spread it from there. */
  smear: 0.22,
} as const;

/** The pile on a tray sways like a weight on a spring, and each dish leans further than the one below. */
export const LEAN = {
  /** Lean, in metres per dish, for each m/s that the player's speed changes by. */
  kick: 0.027,
  /** Swings per second, times two pi. */
  sway: 5.6,
  damping: 2.4,
  /** A dish falls when it leans out this far, in metres. */
  limit: 0.42,
  /** Ticks between one dish falling and the next. */
  gap: 3,
};

/** What the kitchen cooks. An order's `want` is a place in this list, plus one. */
export const MENU = ['burger', 'jelly', 'cake'] as const satisfies readonly Kind[];
export type Dish = (typeof MENU)[number];

/** What stands at each place along the hatch, left to right. */
export const HATCH_DISHES: readonly number[] = [0, 1, 0, 2];
