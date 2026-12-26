import { LIFT_X } from '../../maps/office';
import { KINDS } from '../../sim/kinds';
import type { World } from '../../sim/world';

/** The order they are taught in. The numbers are kept in `world.mode.lesson`. */
export const Lesson = { Shuffle: 0, Shove: 1, Grab: 2, Throw: 3, Flop: 4, Floors: 5, Jet: 6, Lift: 7 } as const;
export type Lesson = (typeof Lesson)[keyof typeof Lesson];
export const LESSON_COUNT = 8;

/** What went wrong last, so the screen can say something useful about it. */
export const Miss = { None: 0, NoPush: 1, LooseGrab: 2, SlowGrab: 3, LightThrow: 4, StoodAtDesk: 5, TooFast: 6, SatDown: 7, OnFoot: 8 } as const;
export type Miss = (typeof Miss)[keyof typeof Miss];

export interface Spot {
  x: number;
  y: number;
  r: number;
}
/** Beside the left wall, which is what people push off next. */
export const SHUFFLE_SPOT: Spot = { x: 1.5, y: 6.3, r: 0.8 };
export const SHOVE_SPOT: Spot = { x: 11.6, y: 6.3, r: 1.0 };
export const LIFT_SPOT: Spot = { x: LIFT_X, y: 0.85, r: 0.95 };

/** One bit each in `world.mode.floors`. */
export const FloorBit = { Butter: 1, Suds: 2, Honey: 4, Rug: 8 } as const;
export const ALL_FLOORS = 15;

/** A push along the clear lane crosses butter, then suds, and ends in the honey. */
export const DROPS = [
  { kind: 'butterDish', x: 4.3, y: 6.3 },
  { kind: 'soap', x: 7.1, y: 6.2 },
  { kind: 'honeyJar', x: 10.1, y: 6.4 },
] as const;

/** Where fire extinguishers land. There is one for each player. */
export const JETS: readonly [number, number][] = [
  [6.2, 4.9],
  [7.8, 4.9],
  [4.6, 5.0],
  [9.4, 5.0],
  [7.0, 7.8],
];

/** Lighter things than this barely move the thrower. */
export const HEAVY_ENOUGH = 8;

export interface Target {
  x: number;
  y: number;
  /** Height of whatever it points at. */
  z: number;
  /** Rings on the floor have a size. Arrows over things don't. */
  r?: number;
  floor?: keyof typeof FloorBit;
}

/** Everything the present lesson points at. */
export function targets(w: World): Target[] {
  const ring = (s: Spot): Target => ({ x: s.x, y: s.y, z: 0, r: s.r });
  switch (w.mode.lesson) {
    case Lesson.Shuffle:
      return [ring(SHUFFLE_SPOT)];
    case Lesson.Shove:
      return [ring(SHOVE_SPOT)];
    case Lesson.Grab:
      return w.bodies.filter((b) => b.kind === 'column').map((b) => ({ x: b.x, y: b.y, z: 1.6 }));
    case Lesson.Throw:
      return w.bodies
        .filter((b) => (b.kind === 'plant' || b.kind === 'cardboardBox') && b.alive && b.heldBy < 0)
        .map((b) => ({ x: b.x, y: b.y, z: b.z + b.h }));
    case Lesson.Flop:
      return w.bodies
        .filter((b) => b.kind === 'desk' && b.y > 1.2 && b.y < w.floor.depth - 1.2)
        .map((b) => ({ x: b.x, y: b.y, z: KINDS.desk.h }));
    case Lesson.Floors: {
      const rug = w.bodies.find((b) => b.kind === 'rug')!;
      const dropY = w.mode.dropY as number[];
      const names = ['Butter', 'Suds', 'Honey'] as const;
      return [...DROPS.map((d, i) => ({ x: d.x, y: dropY[i] ?? d.y, z: 0, floor: names[i] })), { x: rug.x, y: rug.y, z: 0, floor: 'Rug' as const }];
    }
    case Lesson.Jet:
      return w.bodies
        .filter((b) => b.alive && ((b.kind === 'extinguisher' && b.heldBy < 0) || (b.kind === 'officeChair' && w.players.every((p) => p.riding !== b.id))))
        .map((b) => ({ x: b.x, y: b.y, z: b.z + b.h }));
    case Lesson.Lift:
      return [{ x: LIFT_SPOT.x, y: LIFT_SPOT.y, z: 1.5 }];
    default:
      return [];
  }
}
