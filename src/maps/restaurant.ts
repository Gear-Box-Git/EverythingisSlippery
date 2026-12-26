import { Surface } from '../sim/tuning';
import { addBody } from '../sim/world';
import type { GameMap } from './map';

/** The starter map from the concept page. Tables, spills and the rug are where the picture has them. */
export const restaurant: GameMap = {
  id: 'restaurant',
  name: 'The restaurant',
  width: 14,
  depth: 10,
  theme: 'restaurant',
  spawns: [
    { x: 4.6, y: 4.6, facing: 0 },
    { x: 10.4, y: 6.4, facing: Math.PI },
    { x: 1.6, y: 3.9, facing: 0 },
    { x: 11.0, y: 1.3, facing: Math.PI },
    { x: 5.4, y: 9.1, facing: -Math.PI / 2 },
  ],
  build(w) {
    addBody(w, 'sink', 0.5, 2.1);
    addBody(w, 'column', 5.6, 3.1);
    addBody(w, 'column', 10.5, 4.9);

    const tables: [number, number][] = [
      [2.4, 6.0],
      [3.6, 8.2],
      [7.4, 8.4],
      [8.6, 5.2],
      [8.5, 2.1],
      [12.8, 5.2],
    ];
    for (const [x, y] of tables) addBody(w, 'table', x, y);

    const chairs: [number, number, number][] = [
      [1.5, 5.7, 0],
      [2.7, 5.1, Math.PI / 2],
      [2.6, 8.3, 0],
      [8.35, 8.5, Math.PI],
      [8.7, 4.25, Math.PI / 2],
      [9.5, 5.6, Math.PI],
      [9.4, 1.8, Math.PI],
      [12.7, 4.25, Math.PI / 2],
    ];
    for (const [x, y, angle] of chairs) addBody(w, 'chair', x, y, { angle });

    addBody(w, 'plant', 0.6, 9.3);
    addBody(w, 'plant', 13.3, 9.3);
    addBody(w, 'sign', 7.3, 4.6, { angle: 0.3 });
    addBody(w, 'rug', 11.2, 8.1, { angle: 0.12 });

    const tops: ['plate' | 'burger' | 'cake' | 'jelly' | 'butterDish' | 'soap' | 'honeyJar', number, number][] = [
      ['plate', 2.2, 6.1],
      ['burger', 2.65, 5.85],
      ['butterDish', 3.6, 8.15],
      ['cake', 7.4, 8.3],
      ['plate', 8.4, 5.3],
      ['jelly', 8.8, 5.05],
      ['honeyJar', 8.5, 2.1],
      ['burger', 12.8, 5.1],
    ];
    for (const [kind, x, y] of tops) addBody(w, kind, x, y, { z: 0.75 });
    addBody(w, 'soap', 1.3, 1.2);

    w.floor.splat(3.3, 2.7, 1.25, Surface.Suds, 1);
    w.floor.splat(6.0, 6.3, 1.2, Surface.Butter, 4);
    w.floor.splat(12.0, 2.9, 0.95, Surface.Honey, 2);
  },
};
