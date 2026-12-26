import { Floor } from './floor';
import { KINDS, type Kind } from './kinds';

export const Button = { Shove: 1, Grab: 2, Flop: 4 } as const;

/** One player's controls for one tick. Whole numbers only, so it packs into 3 bytes online. */
export interface Input {
  /** Stick, -127 to 127. */
  x: number;
  y: number;
  buttons: number;
}
export const NO_INPUT: Input = { x: 0, y: 0, buttons: 0 };

/** Values of `Body.support` that are not a body. */
export const FLOOR = -1;
export const AIR = -2;

/** Anything solid. `x`,`y` is the place on the floor and `z` is the height of its underside. */
export interface Body {
  id: number;
  kind: Kind;
  alive: boolean;
  /** Disc radius, or 0 for a box. */
  r: number;
  hx: number;
  hy: number;
  h: number;
  mass: number;
  x: number;
  y: number;
  z: number;
  angle: number;
  vx: number;
  vy: number;
  vz: number;
  spin: number;
  /** The platform it stands on: a body id, or FLOOR, or AIR. */
  support: number;
  /** The player index carrying it, or -1. */
  heldBy: number;
  /** The trolley or chair it is in or on, or -1. Riders and groceries move with it. */
  inside: number;
  /** A steady pull in m/s² on this and whatever stands on it, against friction. A mode sets it, and the slide line allows for it. */
  pullX: number;
  pullY: number;
  /** Ticks of spray left. */
  fuel: number;
  /** Ticks until it leaves the game, or 0 to stay. */
  leaves: number;
  /** Its place in the pile on the tray that `heldBy` carries, counting from 1, or 0 when it is not in one. */
  stack: number;
  /** A body it passes through for a moment, so a throw never hits the thrower. */
  ignore: number;
  ignoreTicks: number;
}

export const Pose = { Up: 0, Flop: 1, GettingUp: 2, Tumble: 3 } as const;
export type Pose = (typeof Pose)[keyof typeof Pose];

export interface Player {
  body: number;
  /** Which way they face and push. */
  facing: number;
  /** Ticks that shove has been held, or -1. */
  charge: number;
  pose: Pose;
  poseTicks: number;
  safeTicks: number;
  /** Body id in both hands, or -1. */
  carrying: number;
  /** Body id they hang on to, or -1. */
  gripping: number;
  /** Where the hand is, in the gripped body's own frame. */
  gripX: number;
  gripY: number;
  gripLength: number;
  /** Body id of what they ride, or -1. */
  riding: number;
  /** The grippy sock: 0 none, 1 wearing it, 2 stopping on it. */
  grippy: number;
  /** Ticks that grab has reached for something and found nothing. */
  reaching: number;
  /** Grab must be let go before it works again. */
  grabLocked: boolean;
  socks: number;
  /** Metres of butter left on their socks. */
  butter: number;
  buttons: number;
}

export type GameEvent =
  | { type: 'bump'; x: number; y: number; z: number; speed: number; a: number; b: number }
  | { type: 'shove'; player: number; target: number; notch: number; x: number; y: number }
  | { type: 'throw'; player: number; item: number; notch: number }
  | { type: 'sock' | 'whiff' | 'pickup' | 'drop' | 'grip' | 'flop' | 'getup' | 'knock' | 'mount' | 'dismount' | 'stow' | 'lose' | 'climb' | 'spray' | 'brake'; player: number }
  | { type: 'spill'; x: number; y: number; surface: number; radius: number }
  | { type: 'land'; body: number; speed: number }
  /** A mode's own moment, such as an order coming in. `player` is -1 when nobody in particular did it. */
  | { type: 'cue'; cue: string; player: number; x: number; y: number; value: number };

/**
 * The whole state of a round. It holds nothing but data and never touches the
 * screen, so it can be copied to look ahead, rewound for online play, and run
 * on any machine with the same result.
 */
export interface World {
  tick: number;
  floor: Floor;
  bodies: Body[];
  players: Player[];
  /** What happened in the last tick, for sound and effects. Not part of the state. */
  events: GameEvent[];
  /** A game mode's own numbers. Copied and rewound with everything else. */
  mode: ModeState;
}
export type ModeState = { [key: string]: number | number[] };

export function createWorld(width: number, depth: number): World {
  return { tick: 0, floor: new Floor(width, depth), bodies: [], players: [], events: [], mode: {} };
}

export function cloneWorld(w: World): World {
  const mode: ModeState = {};
  for (const key of Object.keys(w.mode)) {
    const v = w.mode[key];
    mode[key] = typeof v === 'number' ? v : v.slice();
  }
  return {
    tick: w.tick,
    floor: w.floor.clone(),
    bodies: w.bodies.map((b) => ({ ...b })),
    players: w.players.map((p) => ({ ...p })),
    events: [],
    mode,
  };
}

export interface BodyOptions {
  angle?: number;
  hx?: number;
  hy?: number;
  h?: number;
  z?: number;
}

export function addBody(w: World, kind: Kind, x: number, y: number, o: BodyOptions = {}): Body {
  const def = KINDS[kind];
  const b: Body = {
    id: w.bodies.length,
    kind,
    alive: true,
    r: def.r ?? 0,
    hx: o.hx ?? def.hx ?? def.r ?? 0,
    hy: o.hy ?? def.hy ?? def.r ?? 0,
    h: o.h ?? def.h,
    mass: def.mass,
    x,
    y,
    z: o.z ?? 0,
    angle: o.angle ?? 0,
    vx: 0,
    vy: 0,
    vz: 0,
    spin: 0,
    support: FLOOR,
    heldBy: -1,
    inside: -1,
    pullX: 0,
    pullY: 0,
    fuel: def.jet?.ticks ?? 0,
    leaves: 0,
    stack: 0,
    ignore: -1,
    ignoreTicks: 0,
  };
  w.bodies.push(b);
  return b;
}

export function addPlayer(w: World, x: number, y: number, facing = 0): Player {
  const p: Player = {
    body: addBody(w, 'player', x, y).id,
    facing,
    charge: -1,
    pose: Pose.Up,
    poseTicks: 0,
    safeTicks: 0,
    carrying: -1,
    gripping: -1,
    gripX: 0,
    gripY: 0,
    gripLength: 0,
    riding: -1,
    grippy: 0,
    reaching: 0,
    grabLocked: false,
    socks: 2,
    butter: 0,
    buttons: 0,
  };
  w.players.push(p);
  return p;
}

const bits = new DataView(new ArrayBuffer(8));

/** A fingerprint of the exact state. Two machines are in step when these match. */
export function hashWorld(w: World): number {
  let h = 0x811c9dc5;
  const byte = (v: number) => {
    h = Math.imul(h ^ v, 0x01000193);
  };
  const num = (v: number) => {
    bits.setFloat64(0, v === 0 ? 0 : v);
    byte(bits.getInt32(0));
    byte(bits.getInt32(4));
  };
  const all = (o: object) => {
    for (const v of Object.values(o)) {
      if (typeof v === 'number') num(v);
      else if (typeof v === 'boolean') byte(v ? 1 : 0);
      else if (Array.isArray(v)) v.forEach(num);
    }
  };
  num(w.tick);
  for (const b of w.bodies) all(b);
  for (const p of w.players) all(p);
  for (const c of w.floor.cells) byte(c);
  all(w.mode);
  return h >>> 0;
}
