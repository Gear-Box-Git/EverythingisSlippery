import { addBody } from '../sim/world';
import type { GameMap } from './map';

/** Where the lift doors are, on the back wall. The last lesson ends here. */
export const LIFT_X = 14 * 0.66;

/**
 * The office from the concept page, laid out for lessons. The lane at y = 6.3
 * starts clear, so a first push from the left wall crosses the whole room.
 */
export const office: GameMap = {
  id: 'office',
  name: 'The office',
  width: 14,
  depth: 10,
  theme: 'office',
  spawns: [
    { x: 5.0, y: 6.3, facing: Math.PI },
    { x: 6.4, y: 5.5, facing: Math.PI },
    { x: 6.4, y: 7.1, facing: Math.PI },
    { x: 7.8, y: 6.3, facing: Math.PI },
    { x: 5.0, y: 7.8, facing: Math.PI },
  ],
  build(w) {
    addBody(w, 'column', 2.6, 4.2);
    addBody(w, 'column', 11.6, 4.5);

    // Against the back wall, each with a computer and some clutter.
    for (const [x, clutter] of [
      [2.2, 'mug'],
      [5.4, 'paperStack'],
      [12.2, 'mug'],
    ] as const) {
      addBody(w, 'desk', x, 0.5);
      addBody(w, 'computer', x - 0.1, 0.35, { z: 0.74 });
      addBody(w, clutter, x + 0.5, 0.55, { z: 0.74 });
    }
    // Free on every side, for sliding under.
    addBody(w, 'desk', 5.5, 3.3);
    addBody(w, 'desk', 8.7, 3.3);
    addBody(w, 'paperStack', 5.2, 3.3, { z: 0.74 });
    addBody(w, 'mug', 9.0, 3.2, { z: 0.74 });

    addBody(w, 'officeChair', 2.5, 1.5, { angle: Math.PI / 2 });
    addBody(w, 'officeChair', 5.1, 1.5, { angle: Math.PI / 2 });
    addBody(w, 'officeChair', 12.0, 1.5, { angle: Math.PI / 2 });
    addBody(w, 'officeChair', 12.6, 8.0, { angle: 2.4 });
    addBody(w, 'officeChair', 0.6, 8.0, { angle: 0.4 });

    addBody(w, 'filingCabinet', 0.35, 1.0);
    addBody(w, 'filingCabinet', 0.35, 1.7);
    addBody(w, 'copier', 13.5, 5.2, { angle: Math.PI / 2 });
    addBody(w, 'waterCooler', 13.6, 2.6);

    // Things worth throwing.
    addBody(w, 'plant', 0.5, 3.0);
    addBody(w, 'plant', 0.6, 9.3);
    addBody(w, 'plant', 7.2, 9.4);
    addBody(w, 'plant', 13.4, 9.3);
    addBody(w, 'plant', 7.1, 0.5);
    addBody(w, 'cardboardBox', 3.4, 9.3, { angle: 0.2 });
    addBody(w, 'cardboardBox', 4.2, 9.4, { angle: -0.15 });
    addBody(w, 'cardboardBox', 11.6, 9.4, { angle: 0.1 });
    addBody(w, 'bin', 3.6, 0.5);
    addBody(w, 'bin', 13.6, 7.6);

    addBody(w, 'rug', 9.9, 8.3, { angle: 0.06 });
  },
};
