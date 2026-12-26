/** Every number that decides how Night Shift plays. Metres, seconds and points, like src/sim/tuning.ts. */
export const ROUND_SECONDS = 90;

export const POINTS = { duck: 500, bust: 200, vase: 150 };
/** Shared points for one, two and three stars. One star is always one duck. Spare hands can carry more. */
export const starsFor = (players: number): readonly number[] => (players <= 3 ? [500, 1200, 2200] : [500, 1500, 2700]);

export const PULL = {
  /** How far a free hand stretches from the middle of a thief to the middle of the duck. */
  reach: 1.25,
  /** A tight arm in a chain gives this much a second, until it is as long as an arm can be. */
  stretch: 0.7,
  /** How long the chain has to hold before the duck comes loose. */
  seconds: 1.4,
  /** A chain that breaks loses its progress this many times faster than it won it. */
  slipBack: 2,
  /** A hand on the duck steadies the thief at the end of the chain. */
  steady: 3.5,
  /** The duck pops free and sends its thief the other way. */
  kick: 1.4,
  /** Everyone beyond the hand that lets go flies off at this speed. */
  snap: 3.2,
  /** Seconds before the next duck is put on show. */
  nextDuck: 2.5,
};

export const ALARM = {
  full: 100,
  /** From here the guard is stirring, and from here he is wide awake. */
  stages: [35, 70] as readonly number[],
  laser: 13,
  caught: 6,
  smash: 9,
  /** Bumping into a suit of armour or anything else that rattles. */
  clang: 3,
  duckGone: 12,
  /** Points a second that it calms down, after a moment of quiet. */
  calm: 2.2,
  calmAfter: 1.5,
  /** It never calms below this many points for each duck that is missing. */
  perDuck: 14,
  lockdownSeconds: 5,
  afterLockdown: 45,
};

export const LASER = {
  period: 5,
  /** Seconds of each period that a gate is shut, by alarm stage. */
  shut: [2.4, 2.8, 3.2] as readonly number[],
  /** One player can't set it off again for this long. */
  again: 1.2,
};

/** Speeds that break a vase, on landing and when something hits it. A gentle drop is fine. */
export const SMASH = { land: 4.2, bump: 2.7, bustBump: 4 };
export const CLANG_SPEED = 1.8;

export const GUARD = {
  /** The pull of his feet and the fastest they get him, by alarm stage. He slides like anyone else. */
  accel: [1.6, 2.0, 2.4] as readonly number[],
  top: [0.9, 1.2, 1.7] as readonly number[],
  bend: 1.7,
  /** How far his torch reaches, by alarm stage, and the cosine of half its width. */
  sight: [3.0, 3.6, 5.5] as readonly number[],
  cone: [0.75, 0.6, 0.2] as readonly number[],
  /** He dives from this far away, after crouching for a moment that gives him away. */
  diveFrom: 2.7,
  windup: 0.55,
  dive: 3.6,
  diveSeconds: 0.8,
  getUp: 1.0,
  rest: 4,
  /** After a catch he wanders off for a while, so nobody is caught twice in a row. */
  satisfied: 5,
  /** A hit or a shove harder than this puts him on his back. */
  knock: 2.9,
  downSeconds: 3.2,
  /** After a catch he stops to enjoy it. */
  gloat: 3,
  forget: 2.5,
};

/** Seconds into the round. */
export const EVENTS = {
  /** The guard drops his midnight sandwich, butter side down. */
  sandwich: 25,
  /** Without a duck by now, the unluckiest thief finds the grippy sock. */
  sock: 45,
  /** Every gate comes on. */
  gates: 55,
  /** The runaway floor polisher crosses the hall. */
  polisher: 75,
};
