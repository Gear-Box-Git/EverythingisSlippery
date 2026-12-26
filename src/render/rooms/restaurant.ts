import * as THREE from 'three';
import { gloss, mesh, metal } from '../materials';
import { burgerModel, cakeModel, jellyModel } from '../props/restaurant';
import { DAYLIGHT, type Room, WALL_H, kerb, waxFloor } from './parts';

/** Walls, floor and fittings of the restaurant. Nothing here can be bumped into. */
export function buildRestaurant(width: number, depth: number): Room {
  const object = new THREE.Group();
  object.add(
    waxFloor(width, depth, { a: '#ffe3bf', b: '#22bfae', grout: 'rgba(120,70,40,.16)' }),
    ...backWall(width),
    ...sideWalls(width, depth),
    kerb(width, depth, 0x2a1c26),
    ...lamps(width),
  );
  return { object, background: 0x3b1d2b, light: DAYLIGHT };
}

const CORAL = 0xf4644e;

function panels(length: number): THREE.Group {
  // Cream boards along the bottom, as in the pictures.
  const g = new THREE.Group();
  g.add(mesh(new THREE.BoxGeometry(length, WALL_H, 0.2), gloss(CORAL, 0.75, 0), 0, WALL_H / 2, -0.12));
  g.add(mesh(new THREE.BoxGeometry(length, 0.92, 0.04), gloss(0xffefd2, 0.6, 0.1), 0, 0.46, 0));
  g.add(mesh(new THREE.BoxGeometry(length, 0.07, 0.09), gloss(0xfff8e8), 0, 0.95, 0.01));
  const groove = gloss(0xe9cfa6, 0.8, 0);
  for (let x = -length / 2 + 0.35; x < length / 2; x += 0.35) g.add(mesh(new THREE.BoxGeometry(0.018, 0.9, 0.045), groove, x, 0.46, 0));
  return g;
}

function backWall(width: number): THREE.Object3D[] {
  const wall = panels(width);
  wall.position.set(width / 2, 0, -0.04);
  const parts: THREE.Object3D[] = [wall];

  const white = gloss(0xffffff, 0.4);
  // The kitchen hatch.
  const hatch = new THREE.Group();
  hatch.add(
    mesh(new THREE.BoxGeometry(3.3, 1.5, 0.06), white, 0, 1.82, 0),
    mesh(new THREE.BoxGeometry(3.06, 1.26, 0.08), new THREE.MeshStandardMaterial({ color: 0xffa95c, emissive: 0xff9a45, emissiveIntensity: 0.45 }), 0, 1.84, 0.005),
    mesh(new THREE.BoxGeometry(3.5, 0.05, 0.4), metal(), 0, 1.13, 0.12),
  );
  [burgerModel(), jellyModel(), burgerModel(), cakeModel()].forEach((food, i) => {
    food.position.set(-1.15 + i * 0.77, 1.17, 0.14);
    food.scale.setScalar(1.25);
    hatch.add(food);
  });
  hatch.position.set(3.4, 0, 0.02);
  parts.push(hatch);

  const glass = new THREE.MeshStandardMaterial({ color: 0xffe2a0, emissive: 0xffd58a, emissiveIntensity: 0.55 });
  const sunset = new THREE.MeshStandardMaterial({ color: 0xffa585, emissive: 0xff9a78, emissiveIntensity: 0.5 });
  for (const x of [7.1, 9.8, 12.5]) {
    const w = new THREE.Group();
    w.add(
      mesh(new THREE.BoxGeometry(1.65, 1.5, 0.06), white, 0, 1.9, 0),
      mesh(new THREE.BoxGeometry(1.5, 1.36, 0.07), glass, 0, 1.9, 0),
      mesh(new THREE.CircleGeometry(0.34, 32), sunset, 0.22, 1.72, 0.037, false),
      mesh(new THREE.BoxGeometry(0.05, 1.4, 0.09), white, 0, 1.9, 0),
      mesh(new THREE.BoxGeometry(1.55, 0.05, 0.09), white, 0, 1.9, 0),
    );
    for (const side of [-1, 1]) w.add(curtain(side * 0.98));
    w.position.set(x, 0, 0.02);
    parts.push(w);
  }
  return parts;
}

function curtain(x: number): THREE.Mesh {
  const g = new THREE.PlaneGeometry(0.42, 1.95, 40, 12);
  const p = g.attributes.position;
  for (let i = 0; i < p.count; i++) {
    const down = 0.5 - p.getY(i) / 1.95;
    p.setZ(i, 0.05 * Math.sin(p.getX(i) * 58) * (0.6 + down * 0.4));
    p.setX(i, p.getX(i) * (0.85 + 0.3 * Math.abs(down - 0.55)));
  }
  g.computeVertexNormals();
  const cloth = new THREE.MeshStandardMaterial({ color: 0xffc61a, roughness: 0.8, side: THREE.DoubleSide });
  return mesh(g, cloth, x, 1.9, 0.11);
}

function sideWalls(width: number, depth: number): THREE.Object3D[] {
  return [0, 1].map((right) => {
    const wall = panels(depth);
    wall.position.set(right ? width + 0.04 : -0.04, 0, depth / 2);
    wall.rotation.y = right ? -Math.PI / 2 : Math.PI / 2;
    return wall;
  });
}

function lamps(width: number): THREE.Object3D[] {
  const shade = new THREE.MeshPhysicalMaterial({ color: 0xe3203a, roughness: 0.3, clearcoat: 0.6, side: THREE.DoubleSide });
  const bulb = new THREE.MeshStandardMaterial({ color: 0xfff3cf, emissive: 0xffe2a0, emissiveIntensity: 1.6 });
  return [2.5, 4.3, width - 5.55, width - 2.85].map((x) => {
    const g = new THREE.Group();
    const profile = [[0.03, 0.2], [0.09, 0.17], [0.2, 0.06], [0.24, 0]].map(([r, y]) => new THREE.Vector2(r, y));
    g.add(
      mesh(new THREE.LatheGeometry(profile, 28), shade),
      mesh(new THREE.SphereGeometry(0.075, 16, 12), bulb, 0, 0.02, 0, false),
      mesh(new THREE.CylinderGeometry(0.008, 0.008, 0.7, 6), gloss(0x17121f), 0, 0.53, 0),
    );
    g.position.set(x, 2.55, 0.55);
    return g;
  });
}
