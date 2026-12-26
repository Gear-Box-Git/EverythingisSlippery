import type { Kind } from '../sim/kinds';
import { addBody } from '../sim/world';
import type { GameMap } from './map';

/** Where things are in the supermarket. The rules of the race use these too. */
export const SHOP = {
  width: 28,
  depth: 13.4,
  /** The two long shelves stand along these lines and make three aisles. */
  backShelf: 4.45,
  frontShelf: 9.05,
  shelfLeft: 4.5,
  shelfRight: 23.5,
  /** The checkout gate crosses the front aisle here. */
  gate: 20,
  startX: 1.15,
};

/**
 * Three aisles joined at both ends, so a lap goes right along the front, and
 * back along the middle (short and messy) or the back (longer, with more to push).
 */
export const supermarket: GameMap = {
  id: 'supermarket',
  name: 'The supermarket',
  width: SHOP.width,
  depth: SHOP.depth,
  theme: 'supermarket',
  // Side by side with their backs to the wall, so everybody starts with the same push.
  spawns: [11.4, 10.6, 12.2, 9.8, 13.0].map((y) => ({ x: SHOP.startX, y, facing: 0 })),
  build(w) {
    const { backShelf, frontShelf, shelfLeft, shelfRight } = SHOP;
    // The back shelf has a gap half way, to change aisles or to ambush someone.
    addBody(w, 'shelf', 8.75, backShelf, { hx: 4.25 });
    addBody(w, 'shelf', 19.5, backShelf, { hx: 4 });
    addBody(w, 'shelf', 9.25, frontShelf, { hx: 4.75 });
    addBody(w, 'shelf', 18.75, frontShelf, { hx: 4.75 });
    // Posts to grab and swing round at the corners.
    for (const x of [shelfLeft - 0.45, shelfRight + 0.45])
      for (const y of [backShelf, frontShelf]) addBody(w, 'column', x, y);

    for (const x of [7.5, 14.2, 21]) addBody(w, 'freezer', x, 0.5);
    for (const x of [18.6, 21.4]) addBody(w, 'checkout', x, 13.0);

    // Stock on the floor: fuel, and something to crash into.
    const stock: [Kind, number, number][] = [
      ['crate', 10.4, 3.2],
      ['crate', 11.2, 3.45],
      ['crate', 17.6, 1.6],
      ['crate', 26.6, 2.0],
      ['crate', 1.2, 2.2],
      ['melon', 1.0, 5.3],
      ['melon', 1.35, 5.75],
      ['melon', 0.9, 6.15],
      ['cereal', 0.8, 7.2],
      ['cereal', 1.2, 7.5],
      ['milk', 27.2, 6.2],
      ['milk', 26.9, 6.6],
      ['bread', 27.2, 7.1],
      ['looRoll', 26.9, 7.6],
      // The last chance to fill up, just before and just after the gate.
      ['bread', 15.6, 9.75],
      ['cereal', 16.3, 9.8],
      ['looRoll', 17.0, 9.8],
      ['melon', 24.6, 13.0],
      ['bread', 25.2, 13.0],
      ['milk', 25.8, 13.05],
      ['soap', 12.4, 5.2],
      ['soap', 15.1, 8.3],
      ['butterDish', 9.4, 1.5],
      ['butterDish', 19.0, 3.7],
      ['sign', 14.2, 7.1],
    ];
    for (const [kind, x, y] of stock) addBody(w, kind, x, y);

    // Towers of cans. They stand until somebody meets them.
    for (const [cx, cy] of [
      [9.0, 7.9],
      [18.3, 5.6],
      [12.5, 12.6],
    ]) {
      const ring: [number, number][] = [
        [0, 0],
        [0.2, 0],
        [-0.2, 0],
        [0.1, 0.18],
        [-0.1, 0.18],
        [0.1, -0.18],
        [-0.1, -0.18],
      ];
      ring.forEach(([dx, dy], i) => {
        for (let level = 0; level < (i === 0 ? 3 : i < 3 ? 2 : 1); level++) addBody(w, 'can', cx + dx, cy + dy, { z: level * 0.2 });
      });
    }
  },
};
