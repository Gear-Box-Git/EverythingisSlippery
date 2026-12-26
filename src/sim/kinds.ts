import { Surface } from './tuning';

/**
 * Everything that can be in a room. Add a row here for a new prop, then give
 * it a model in src/render/props.ts.
 */
export interface KindDef {
  /** Disc when `r` is set, otherwise a box with half sizes `hx`, `hy`. Boxes can be resized per map. */
  r?: number;
  hx?: number;
  hy?: number;
  /** Height above whatever it stands on. */
  h: number;
  /** 0 means fixed to the building. */
  mass: number;
  /** Gap underneath: anything lower than this slides through. */
  gap?: number;
  /** Things can stand on top. The number is how well they grip it. */
  platformGrip?: number;
  /** A fixed thing that you swing round rather than stop against. */
  post?: boolean;
  /** Bursts into a spill when it is hit or dropped hard. */
  spill?: { surface: Surface; radius: number };
  /** Flat enough to walk on, so nothing bumps into it. */
  flat?: boolean;
}

const kinds = {
  player: { r: 0.38, h: 1.35, mass: 40 },
  wall: { hx: 1, hy: 0.5, h: 3, mass: 0 },
  counter: { hx: 0.6, hy: 0.4, h: 0.95, mass: 0 },
  sink: { hx: 0.45, hy: 0.7, h: 0.9, mass: 0 },
  column: { r: 0.2, h: 3, mass: 0, post: true },
  table: { r: 0.62, h: 0.75, mass: 45, gap: 0.5, platformGrip: 0.35 },
  chair: { r: 0.25, h: 0.95, mass: 10 },
  plant: { r: 0.27, h: 1.0, mass: 16 },
  sign: { hx: 0.2, hy: 0.14, h: 0.62, mass: 6 },
  rug: { hx: 1.35, hy: 0.8, h: 0.02, mass: 10, platformGrip: 0.9, flat: true },
  plate: { r: 0.17, h: 0.05, mass: 4 },
  burger: { r: 0.14, h: 0.18, mass: 4 },
  cake: { r: 0.14, h: 0.24, mass: 4 },
  jelly: { r: 0.14, h: 0.18, mass: 4 },
  sock: { r: 0.12, h: 0.08, mass: 3 },
  butterDish: { r: 0.16, h: 0.16, mass: 5, spill: { surface: Surface.Butter, radius: 0.85 } },
  soap: { r: 0.12, h: 0.36, mass: 5, spill: { surface: Surface.Suds, radius: 1.0 } },
  honeyJar: { r: 0.14, h: 0.26, mass: 5, spill: { surface: Surface.Honey, radius: 0.7 } },
} satisfies Record<string, KindDef>;

export type Kind = keyof typeof kinds;
export const KINDS: Readonly<Record<Kind, KindDef>> = kinds;
