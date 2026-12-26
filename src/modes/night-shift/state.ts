import { type Body, type World } from '../../sim/world';
import { TICK_RATE } from '../../sim/tuning';
import { ALARM } from './tuning';

export const ticks = (seconds: number) => Math.round(seconds * TICK_RATE);

export const Mood = { Patrol: 0, Chase: 1, Windup: 2, Dive: 3, GetUp: 4, Down: 5, Gloat: 6 } as const;
export type Mood = (typeof Mood)[keyof typeof Mood];

/** Night Shift's part of the world. It is world.mode itself, so it is copied and rewound with the rest. */
export interface NightState {
  /** Ticks since the round began, and since it ended (0 while it runs). */
  t: number;
  over: number;
  random: number;

  /** 0 to 100, and what it means: 0 quiet, 1 stirring, 2 awake. */
  alarm: number;
  stage: number;
  quietFor: number;
  lockdown: number;

  duck: number;
  /** Which of the three plinths the duck belongs on. */
  place: number;
  places: number[];
  /** 1 while the duck is fixed to its plinth. */
  mounted: number;
  /** Ticks until the next duck is put on show, or 0. */
  duckWait: number;
  /** Ticks of pulling so far. */
  pull: number;
  puller: number;

  /** How many links this team needs, and how many are in the best chain now. */
  need: number;
  links: number;
  /** Each player's place in a chain that starts at a column: 1 holds the column, 0 is in no chain. */
  chain: number[];
  /** Ticks until a laser can catch each player again. */
  zap: number[];
  /** Times each player was knocked over by the guard. */
  caught: number[];

  ducks: number;
  busts: number;
  vases: number;
  loot: number;
  stars: number;

  guard: number;
  mood: number;
  moodTicks: number;
  guardFacing: number;
  /** The player he is after, or -1. */
  prey: number;
  lostFor: number;
  rest: number;
  /** Ticks before he looks for anyone again, unless they have the duck. */
  satisfied: number;
  goalX: number;
  goalY: number;
  stuck: number;
  /** Metres of butter left on his shoes. */
  guardButter: number;
}

export const state = (w: World) => w.mode as unknown as NightState;

/** `heldBy` of a duck that is fixed to its plinth. Nobody has this number, so nothing can bump or grab it. */
export const MUSEUM = 99;

/** A whole number from 0 up to `n`, the same on every machine. */
export function pick(s: NightState, n: number): number {
  s.random = (s.random * 48271) % 2147483647;
  return s.random % n;
}

export function cue(w: World, name: string, at: { x: number; y: number }, player = -1, value = 0): void {
  w.events.push({ type: 'cue', cue: `ns-${name}`, player, x: at.x, y: at.y, value });
}

export function raiseAlarm(s: NightState, by: number): void {
  if (s.over || s.lockdown) return;
  s.alarm = Math.min(ALARM.full, s.alarm + by);
  s.quietFor = 0;
}

export const guardOf = (w: World): Body => w.bodies[state(w).guard];
