import { TICK_RATE } from '../../sim/tuning';

/** Every number that decides how Last One on the Rug plays. Units as in src/sim/tuning.ts. */
const seconds = (s: number) => Math.round(s * TICK_RATE);

export const RUG = {
  /** No new ride starts after this. */
  roundTicks: seconds(90),
  /** The pause between rides, to see who won. */
  resultTicks: seconds(2.6),
  /** Alone on the rug for this long, with nobody hanging on, and the ride is won. */
  aloneTicks: seconds(4),
  /** Speed towards the fountain at the start of a ride, and how it grows. */
  creepStart: 0.25,
  creepGain: 0.08,
  creepMost: 1.6,
  /** How hard the rug is pulled when something slows it, m/s². */
  pull: 2.2,
  /** How long it takes to get back to that speed, seconds. */
  settle: 0.3,
  /** A ride is over by now whatever happens. */
  rideMost: seconds(26),
};

/** How far out from the middle of the rug everyone starts. 1 is the edge. */
export const START = 0.5;
/** Size of the rug for this many players, against the one on the map. */
export const SIZE_FOR: readonly number[] = [1, 0.7, 0.7, 0.74, 0.78, 0.82];

/** Last place gets the grippy sock when they are this many points behind the leader. */
export const SOCK_BEHIND = 3;

/** The rug rucks up during a ride: when it starts, how long it takes, and how much is lost, in seconds and shares. */
export const RUCK = { from: 2, takes: 8, along: 0.7, across: 0.4 };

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
