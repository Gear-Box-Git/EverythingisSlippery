import { Surface } from './tuning';

/**
 * Everything that can be in a room. Add a row here for a new prop, then give
 * it a model in src/render/props.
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
  /** Players can ride it, sitting this high. */
  seat?: number;
  /** How many small things its basket holds. */
  basket?: number;
  /** Rolls: its friction is multiplied by this. */
  rolls?: number;
  /** Its wheels swing it round to face the way it is going. */
  steers?: boolean;
  /** Sprays for this many ticks, pushing the holder back this hard (newtons). */
  jet?: { ticks: number; push: number };
  /** Drives itself in a straight line, and nothing can stop it. See hazards.ts. */
  driven?: boolean;
  /** Knocks over any player it touches. */
  bowls?: boolean;
  /** Mops the floor back to clean wax this far round itself. */
  cleans?: number;
  /** Carried in one hand, so the other can still shove and hang on. Things can be stacked on it. */
  oneHand?: boolean;
}

const kinds = {
  player: { r: 0.38, h: 1.35, mass: 40 },
  wall: { hx: 1, hy: 0.5, h: 3, mass: 0 },
  counter: { hx: 0.6, hy: 0.4, h: 0.95, mass: 0 },
  sink: { hx: 0.45, hy: 0.7, h: 0.9, mass: 0 },
  column: { r: 0.2, h: 3, mass: 0, post: true },
  table: { r: 0.62, h: 0.75, mass: 45, gap: 0.5, platformGrip: 0.35 },
  chair: { r: 0.25, h: 0.95, mass: 10, seat: 0.42 },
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

  // Any room.
  polisher: { r: 0.45, h: 1.05, mass: 0, driven: true, bowls: true, cleans: 0.65 },
  grippySock: { r: 0.2, h: 0.1, mass: 3 },
  extinguisher: { r: 0.12, h: 0.48, mass: 8, jet: { ticks: 200, push: 230 } },

  // Restaurant.
  tray: { r: 0.24, h: 0.04, mass: 4, oneHand: true },
  drink: { r: 0.08, h: 0.24, mass: 3 },

  // Supermarket.
  trolley: { hx: 0.52, hy: 0.33, h: 0.95, mass: 22, seat: 0.4, basket: 8, rolls: 0.5, steers: true },
  shelf: { hx: 1.2, hy: 0.35, h: 1.2, mass: 0 },
  shelfEnd: { hx: 0.12, hy: 0.75, h: 1.3, mass: 0 },
  freezer: { hx: 1.1, hy: 0.5, h: 0.85, mass: 0 },
  checkout: { hx: 1.1, hy: 0.4, h: 0.9, mass: 0 },
  crate: { hx: 0.35, hy: 0.25, h: 0.35, mass: 12 },
  can: { r: 0.09, h: 0.2, mass: 4, platformGrip: 0.3 },
  cereal: { hx: 0.12, hy: 0.06, h: 0.32, mass: 3 },
  milk: { hx: 0.08, hy: 0.08, h: 0.3, mass: 5 },
  melon: { r: 0.17, h: 0.3, mass: 9 },
  bread: { hx: 0.18, hy: 0.08, h: 0.14, mass: 3 },
  looRoll: { hx: 0.2, hy: 0.14, h: 0.28, mass: 3 },

  // Museum.
  pillar: { r: 0.38, h: 1.35, mass: 0, post: true },
  plinth: { hx: 0.36, hy: 0.36, h: 0.85, mass: 0, platformGrip: 0.5 },
  goldenDuck: { r: 0.26, h: 0.5, mass: 12 },
  vase: { r: 0.2, h: 0.62, mass: 8 },
  bust: { r: 0.22, h: 0.6, mass: 14 },
  armour: { r: 0.3, h: 1.5, mass: 30 },
  glassCase: { hx: 0.55, hy: 0.4, h: 1.15, mass: 0 },
  bench: { hx: 0.75, hy: 0.25, h: 0.45, mass: 28, gap: 0.3, platformGrip: 0.35 },
  ropePost: { r: 0.16, h: 0.9, mass: 12 },
  /** The night guard. src/modes/night-shift moves his feet. */
  guard: { r: 0.38, h: 1.35, mass: 55 },
  laserPost: { r: 0.09, h: 0.95, mass: 0, post: true },

  // Hotel lobby.
  fountain: { r: 1.5, h: 0.55, mass: 0 },
  receptionDesk: { hx: 1.5, hy: 0.4, h: 1.0, mass: 0 },
  luggageCart: { hx: 0.62, hy: 0.36, h: 1.5, mass: 26, seat: 0.3, basket: 4, rolls: 0.5, steers: true },
  suitcase: { hx: 0.32, hy: 0.14, h: 0.46, mass: 12 },
  suitcaseSmall: { hx: 0.22, hy: 0.11, h: 0.32, mass: 7 },
  hatBox: { r: 0.2, h: 0.24, mass: 5 },
  sofa: { hx: 0.95, hy: 0.42, h: 0.8, mass: 60 },
  armchair: { hx: 0.45, hy: 0.42, h: 0.8, mass: 32 },
  floorLamp: { r: 0.2, h: 1.5, mass: 9 },
  palm: { r: 0.32, h: 1.6, mass: 20 },
  deskBell: { r: 0.09, h: 0.1, mass: 3 },

  // Office.
  desk: { hx: 0.8, hy: 0.4, h: 0.74, mass: 42, gap: 0.5, platformGrip: 0.35 },
  officeChair: { r: 0.3, h: 1.0, mass: 11, seat: 0.45, rolls: 0.6 },
  computer: { hx: 0.27, hy: 0.1, h: 0.42, mass: 7 },
  mug: { r: 0.07, h: 0.12, mass: 3 },
  paperStack: { hx: 0.12, hy: 0.16, h: 0.1, mass: 4 },
  bin: { r: 0.16, h: 0.38, mass: 4 },
  filingCabinet: { hx: 0.25, hy: 0.3, h: 1.0, mass: 38 },
  waterCooler: { r: 0.2, h: 1.15, mass: 24, spill: { surface: Surface.Suds, radius: 0.8 } },
  copier: { hx: 0.42, hy: 0.34, h: 0.95, mass: 50 },
  cardboardBox: { hx: 0.25, hy: 0.2, h: 0.32, mass: 8 },
} satisfies Record<string, KindDef>;

export type Kind = keyof typeof kinds;
export const KINDS: Readonly<Record<Kind, KindDef>> = kinds;
