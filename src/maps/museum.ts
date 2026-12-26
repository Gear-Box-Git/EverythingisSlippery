import { addBody } from '../sim/world';
import type { GameMap } from './map';

const PI = Math.PI;

/** The four marble columns, which are all that holds a chain. The first two are on the left. */
export const COLUMNS: readonly [number, number][] = [
  [4.4, 3.2],
  [4.4, 7.8],
  [11.6, 3.2],
  [11.6, 7.8],
];

/** The open window: a stretch of the left wall, and the floor in front of it. */
export const WINDOW = { depth: 1.7, from: 7.9, to: 10.3 };

export interface Beam {
  x: number;
  from: number;
  to: number;
  /** high: one beam at chest height, always on, so lie down. gate: a whole stack that blinks. */
  type: 'high' | 'gate';
  /** Seconds into the round when it is switched on. */
  start: number;
  /** Seconds. Shifts the blinking, so that one gate is open while another is shut. */
  phase: number;
}

/** Two walls of light, strung between the columns, split the museum into the thieves' side, the main hall and the store room. */
export const BEAMS: readonly Beam[] = [
  { x: 4.4, from: 3.58, to: 7.42, type: 'high', start: 0, phase: 0 },
  { x: 4.4, from: 8.18, to: 11, type: 'gate', start: 0, phase: 0 },
  { x: 11.6, from: 3.58, to: 7.42, type: 'high', start: 0, phase: 0 },
  { x: 11.6, from: 0, to: 2.82, type: 'gate', start: 0, phase: 2.5 },
  { x: 4.4, from: 0, to: 2.82, type: 'gate', start: 55, phase: 2.5 },
  { x: 11.6, from: 8.18, to: 11, type: 'gate', start: 55, phase: 0 },
];
/** Height of the single beam. Anyone standing breaks it, and anyone lying down slides under. */
export const HIGH_BEAM = 0.85;

/**
 * Where the duck can stand, by how many links the chain needs. Each place is
 * just out of reach for one thief fewer. src/modes/night-shift moves the first
 * three plinths here, because the map doesn't know how many are playing.
 */
export const DUCK_PLACES: Readonly<Record<2 | 3 | 4, readonly [number, number][]>> = {
  2: [
    [7.6, 3.9],
    [8.4, 7.1],
    [14.2, 5.2],
  ],
  3: [
    [8.0, 5.5],
    [8.0, 1.0],
    [8.0, 10.0],
  ],
  // Only the left columns are up when four links are needed.
  4: [
    [9.6, 5.5],
    [10.0, 2.2],
    [10.0, 8.8],
  ],
};

/** A museum at night, with the way in and out at the bottom left. */
export const museum: GameMap = {
  id: 'museum',
  name: 'The museum',
  width: 16,
  depth: 11,
  theme: 'museum',
  spawns: [
    { x: 2.7, y: 5.4, facing: 0 },
    { x: 1.3, y: 4.5, facing: 0 },
    { x: 1.3, y: 6.4, facing: 0 },
    { x: 2.6, y: 3.6, facing: 0 },
    { x: 2.8, y: 7.0, facing: 0 },
  ],
  build(w) {
    for (const [x, y] of DUCK_PLACES[3]) addBody(w, 'plinth', x, y);
    for (const [x, y] of COLUMNS) addBody(w, 'pillar', x, y);

    // Things worth taking, mostly in the store room on the right.
    const shown: ['vase' | 'bust', number, number][] = [
      ['vase', 14.9, 0.8],
      ['bust', 15.3, 7.6],
      ['vase', 13.4, 10.3],
      ['vase', 5.9, 0.7],
      ['bust', 10.4, 10.4],
    ];
    for (const [kind, x, y] of shown) {
      addBody(w, 'plinth', x, y);
      addBody(w, kind, x, y, { z: 0.85, angle: PI / 2 });
    }

    addBody(w, 'glassCase', 12.9, 0.7);
    addBody(w, 'glassCase', 0.7, 1.4, { angle: PI / 2 });
    addBody(w, 'armour', 10.2, 0.5, { angle: PI / 2 });
    addBody(w, 'armour', 15.4, 3.3, { angle: PI });
    addBody(w, 'armour', 0.6, 7.2);

    addBody(w, 'bench', 6.2, 10.4, { angle: 0.06 });
    addBody(w, 'bench', 13.4, 8.3, { angle: PI / 2 });
    addBody(w, 'bench', 2.7, 1.5);
    addBody(w, 'butterDish', 6.3, 10.4, { z: 0.45 });
    addBody(w, 'soap', 13.4, 8.4, { z: 0.45 });
    addBody(w, 'honeyJar', 2.5, 1.5, { z: 0.45 });

    // Loose things stay out of the hall, or people would grab them instead of each other.
    for (const [x, y] of [
      [12.5, 1.6],
      [14.3, 2.1],
      [13.9, 7.4],
      [1.5, 2.3],
    ])
      addBody(w, 'ropePost', x, y);
    addBody(w, 'sign', 3.4, 8.2, { angle: 0.4 });
    addBody(w, 'rug', 2.9, 9.1, { angle: 0.06 });
  },
};
