import { addBody } from '../sim/world';
import type { GameMap } from './map';

/** Where the big rug starts each ride. It is a `rug` made larger and heavier. */
export const BIG_RUG = { x: 3.2, y: 5.4, hx: 2.2, hy: 1.55, mass: 100 };
export const FOUNTAIN = { x: 13.6, y: 5.4 };
/** The lift doors on the back wall, left to right. */
export const LIFTS: readonly number[] = [8.6, 11.0];

/** The hotel lobby from the concept picture: rug on the left, fountain on the right, and trouble in between. */
export const lobby: GameMap = {
  id: 'lobby',
  name: 'The hotel lobby',
  width: 16,
  depth: 10,
  theme: 'lobby',
  // The mode puts everyone on the rug itself. These are the same places for five.
  spawns: [
    { x: 4.4, y: 5.4, facing: Math.PI },
    { x: 3.57, y: 6.3, facing: -Math.PI / 2 },
    { x: 2.23, y: 5.96, facing: -0.5 },
    { x: 2.23, y: 4.84, facing: 0.5 },
    { x: 3.57, y: 4.5, facing: Math.PI / 2 },
  ],
  build(w) {
    addBody(w, 'fountain', FOUNTAIN.x, FOUNTAIN.y);
    addBody(w, 'receptionDesk', 4.0, 1.3);
    addBody(w, 'column', 7.0, 2.6);
    addBody(w, 'column', 7.0, 8.3);
    const rug = addBody(w, 'rug', BIG_RUG.x, BIG_RUG.y, { hx: BIG_RUG.hx, hy: BIG_RUG.hy });
    rug.mass = BIG_RUG.mass;

    addBody(w, 'sofa', 2.3, 9.0);
    addBody(w, 'armchair', 4.5, 8.9, { angle: -0.35 });
    addBody(w, 'armchair', 11.3, 9.0, { angle: 0.25 });
    addBody(w, 'floorLamp', 0.7, 8.9);
    addBody(w, 'palm', 0.7, 0.8);
    addBody(w, 'palm', 15.3, 0.8);
    addBody(w, 'palm', 15.2, 9.2);
    addBody(w, 'sign', 9.9, 7.7, { angle: 0.3 });
    addBody(w, 'suitcase', 6.2, 1.3, { angle: 0.2 });
    addBody(w, 'suitcaseSmall', 9.8, 2.6, { angle: 0.6 });
    addBody(w, 'hatBox', 9.0, 8.9);
    addBody(w, 'deskBell', 4.4, 1.3, { z: 1.0 });
    // Something to throw from the first second.
    addBody(w, 'suitcaseSmall', 3.2, 5.4, { angle: 0.4, z: 0.02 });
  },
};
