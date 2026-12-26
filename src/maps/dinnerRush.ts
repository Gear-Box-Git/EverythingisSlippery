import { Surface } from '../sim/tuning';
import { addBody } from '../sim/world';
import type { GameMap } from './map';

/**
 * The kitchen hatch on the back wall: how far along the wall it starts and ends,
 * and where its dishes stand. They match what src/render/rooms/restaurant.ts draws.
 */
export const HATCH = { from: 1.7, to: 5.0, dishes: [2.14, 2.76, 3.38, 4.0] };

/** The restaurant at opening time: the starter map with its floor still clean, apart from the sink and the honey corner. */
export const dinnerRushMap: GameMap = {
  id: 'dinner-rush',
  name: 'The restaurant',
  width: 14,
  depth: 10,
  theme: 'restaurant',
  // All about as far from the hatch as each other.
  spawns: [
    { x: 4.7, y: 4.5, facing: -1.9 },
    { x: 6.9, y: 2.6, facing: -2.6 },
    { x: 1.5, y: 4.1, facing: -1.1 },
    { x: 7.3, y: 1.0, facing: -3.0 },
    { x: 3.1, y: 4.6, facing: -1.5 },
  ],
  build(w) {
    addBody(w, 'sink', 0.5, 2.1);
    addBody(w, 'column', 5.6, 3.1);
    addBody(w, 'column', 10.5, 4.9);

    // Table 1 is the first of these, and so on.
    const tables: [number, number][] = [
      [2.4, 6.2],
      [4.3, 8.4],
      [7.6, 8.1],
      [8.2, 5.2],
      [10.0, 2.1],
      [12.7, 5.6],
    ];
    for (const [x, y] of tables) addBody(w, 'table', x, y);

    const chairs: [number, number, number][] = [
      [1.4, 6.0, 0],
      [3.3, 8.5, 0],
      [8.55, 8.3, Math.PI],
      [8.3, 4.2, Math.PI / 2],
      [10.95, 1.8, Math.PI],
      [12.6, 4.6, Math.PI / 2],
      [13.3, 6.4, -2.3],
    ];
    for (const [x, y, angle] of chairs) addBody(w, 'chair', x, y, { angle });

    addBody(w, 'plant', 0.6, 9.3);
    addBody(w, 'plant', 13.3, 9.3);
    addBody(w, 'sign', 6.3, 5.6, { angle: 0.3 });
    addBody(w, 'rug', 10.9, 8.1, { angle: 0.12 });

    addBody(w, 'butterDish', 4.3, 8.3, { z: 0.75 });
    addBody(w, 'butterDish', 8.2, 5.3, { z: 0.75 });
    addBody(w, 'honeyJar', 10.0, 2.2, { z: 0.75 });
    addBody(w, 'soap', 1.2, 1.1);

    w.floor.splat(2.0, 2.5, 0.75, Surface.Suds, 1);
    w.floor.splat(12.6, 2.4, 0.8, Surface.Honey, 2);
  },
};
