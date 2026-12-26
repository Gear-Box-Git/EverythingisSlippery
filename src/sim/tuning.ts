/**
 * Every number that decides how the game feels, in one place.
 * Units are metres, seconds and (cartoon) kilograms.
 */
export const TICK_RATE = 60;
export const DT = 1 / TICK_RATE;
export const GRAVITY = 9.81;

export const Surface = { Wax: 0, Butter: 1, Suds: 2, Honey: 3 } as const;
export type Surface = (typeof Surface)[keyof typeof Surface];

/** The concept page gives slide lengths from this speed. */
export const REFERENCE_SPEED = 4;

/** Friction that makes a slide from `REFERENCE_SPEED` last exactly `metres`. */
const frictionForSlide = (metres: number) => (REFERENCE_SPEED * REFERENCE_SPEED) / (2 * GRAVITY * metres);

/** Slide lengths from the concept page, indexed by Surface. */
export const SLIDE_METRES: readonly number[] = [13.6, 27.2, 54.4, 0.4];
export const FRICTION: readonly number[] = SLIDE_METRES.map(frictionForSlide);
/** A rug on wax. On a spill, the rug slides like everything else does there. */
export const RUG_FRICTION = frictionForSlide(16.3);

export const SHUFFLE = {
  /** Push of the feet, m/s², per Surface. */
  accel: [2.4, 1.5, 0.8, 4.0] as readonly number[],
  /** The fastest that feet alone can get you, m/s, per Surface. */
  topSpeed: [1.7, 1.4, 1.1, 0.55] as readonly number[],
  /** Sideways pull while sliding, m/s², per Surface. It turns a slide and never slows it. */
  bend: [1.7, 1.1, 0.6, 2.0] as readonly number[],
  rugAccel: 7,
  rugTopSpeed: 2.2,
  rugBend: 5,
  /** Above this speed the feet can no longer slow a slide down. */
  commitSpeed: 0.6,
};

export const SHOVE = {
  /** Speed you leave a wall with at full charge. */
  wallSpeed: 5,
  /** Three notches, so a push can be repeated exactly. */
  notchPower: [0.5, 0.75, 1] as readonly number[],
  notchTicks: [0, 11, 28] as readonly number[],
  reach: 0.62,
  /** Cosine of the widest angle between your aim and the thing you push. */
  cone: 0.6,
  /** Light things can't fly faster than this, but they still kick you in full. */
  maxThrowSpeed: 9.5,
  throwHeight: 0.9,
  throwLift: 1.5,
  aimSteps: 64,
};

export const GRAB = {
  reach: 0.68,
  /** Heavier than this and you hold on to it rather than pick it up. */
  carryMass: 17,
  wallDamping: 7,
  postDamping: 0.05,
  looseDamping: 5,
  playerDamping: 0.8,
  pullIn: 1.2,
};

export const TRAY = {
  /** Height of a tray above its player's feet, and how far it is held out from them. */
  height: 1.2,
  reach: 0.22,
  /** Height that each thing adds to a pile. */
  step: 0.17,
  /** Extra speed of each thing above the last, when a whole pile goes flying. */
  scatter: 0.3,
};

export const FLOP = {
  frictionScale: 0.5,
  lunge: 1.0,
  /** Someone who can't stand up under a table wriggles out at this speed. */
  crawlSpeed: 0.7,
  height: 0.45,
  minTicks: 24,
  getUpTicks: 60,
  /** Hitting something faster than this knocks you over. */
  knockSpeed: 3.7,
  tumbleTicks: 36,
  /** No second knock-down for this long after getting up. */
  safeTicks: 60,
};

export const RIDE = {
  reach: 0.6,
  /** A rider can only scoot and lean: these scale the shuffle. */
  scoot: 0.35,
  scootSpeed: 0.4,
  lean: 0.85,
  /** A bump harder than this throws the rider out. */
  throwOutSpeed: 4.6,
  /** A bump harder than this bounces one thing out of the basket. */
  loseItemSpeed: 3.2,
  /** How quickly wheels swing round to face the way they roll. */
  swing: 7,
};

/** Walking a trolley by its handle: these scale the shuffle. Slow, but you choose your line. */
export const PUSH = { accel: 1.5, topSpeed: 1.55, bend: 2 };

export const JET = { reach: 2.8, cone: 0.88, blow: 300 };

export const GRIPPY = {
  /** Ticks of holding grab on nothing before the sock bites. */
  delay: 7,
  brake: 26,
};

/** How fast you haul yourself back on to a rug by its fringe. */
export const CLIMB_SPEED = 0.7;

export const SOCK = {
  /** Extra friction for each bare foot. */
  bareFriction: 0.045,
};

export const BUTTER = {
  /** Metres of trail that a pair of buttered socks paints. */
  trailMetres: 3.5,
  trailRadius: 0.2,
};

export const BOUNCE = { wall: 0.55, body: 0.45, ground: 0.3 };
/** Entering honey faster than this throws whatever you carry. */
export const HONEY_FLING_SPEED = 1.2;
/** Butter dishes, soap and honey burst when they hit something faster than this. */
export const SPILL_SPEED = 2.6;
