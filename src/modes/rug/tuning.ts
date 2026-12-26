import { TICK_RATE } from '../../sim/tuning';

/** Every number that decides how Last One on the Rug plays. Units as in src/sim/tuning.ts. */
const seconds = (s: number) => Math.round(s * TICK_RATE);

export const RUG = {
  /** No new ride starts after this. */
  roundTicks: seconds(90),
  /** The pause between rides, to see who won. */
  resultTicks: seconds(2.6),
  /** Alone on the rug for this long, with nobody hanging on, and the ride is won. */
  aloneTicks: seconds(3),
  /** Speed towards the fountain at the start of a ride, and how it grows. */
  creepStart: 0.35,
  creepGain: 0.045,
  creepMost: 0.95,
  /** How hard the rug is pulled when something slows it, m/s². */
  pull: 2.2,
  /** A ride is over by now whatever happens. */
  rideMost: seconds(26),
};

export const POINTS = { alone: 3, shared: 1, dunk: 1 };

export const DUNK = {
  /** Reach the fountain faster than this and you go over the rim. */
  speed: 1.5,
  /** Whoever pushed you this recently gets the credit. */
  creditTicks: seconds(4),
};

/** When things happen in the round. */
export const EVENTS = {
  roomService: seconds(20),
  bubbles: seconds(42),
  luggage: seconds(54),
  polisher: seconds(75),
  cartSpeed: 3.4,
  caseSpeed: 4.6,
  foamRadius: 1.15,
};
