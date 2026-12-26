import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import type { Kind } from '../sim/kinds';
import type { Body } from '../sim/world';
import { canvasTexture, gloss, mesh, metal } from './materials';

/**
 * Models for everything in src/sim/kinds.ts, built from code. Each stands on
 * y = 0. The simulation's x is the model's x, and its y is the model's z.
 */
type Builder = (b: Body) => THREE.Object3D;

const { SphereGeometry: Ball, CylinderGeometry: Cylinder, TorusGeometry: Ring, CapsuleGeometry: Pill } = THREE;
const box = (x: number, y: number, z: number, r = 0.03) => new RoundedBoxGeometry(x, y, z, 3, r);
const group = (...parts: THREE.Object3D[]) => (parts.length ? new THREE.Group().add(...parts) : new THREE.Group());
const lathe = (points: [number, number][], segments = 32) =>
  new THREE.LatheGeometry(
    points.map(([x, y]) => new THREE.Vector2(x, y)),
    segments,
  );

const WOOD = 0x8a3f22;

function plateModel(): THREE.Group {
  const dish = lathe([
    [0, 0.01],
    [0.1, 0.01],
    [0.17, 0.045],
    [0.172, 0.055],
    [0.1, 0.028],
    [0, 0.026],
  ]);
  return group(mesh(dish, gloss(0xffffff, 0.15, 1)));
}

export function burgerModel(): THREE.Group {
  const bun = gloss(0xe8963a, 0.5);
  const top = mesh(new Ball(0.135, 24, 12, 0, Math.PI * 2, 0, Math.PI / 2), bun, 0, 0.1, 0);
  top.scale.y = 0.75;
  const g = group(
    mesh(new Cylinder(0.13, 0.115, 0.045, 24), bun, 0, 0.024, 0),
    mesh(new Cylinder(0.138, 0.138, 0.035, 24), gloss(0x6b2f18, 0.7, 0.2), 0, 0.062, 0),
    top,
  );
  const leaf = new Ring(0.125, 0.022, 6, 30);
  const p = leaf.attributes.position;
  for (let i = 0; i < p.count; i++) p.setZ(i, p.getZ(i) + Math.sin(Math.atan2(p.getY(i), p.getX(i)) * 9) * 0.013);
  leaf.computeVertexNormals();
  const lettuce = mesh(leaf, gloss(0x5ec639), 0, 0.09, 0);
  lettuce.rotation.x = Math.PI / 2;
  g.add(lettuce);
  for (let i = 0; i < 9; i++) {
    const a = i * 2.4;
    const r = 0.03 + (i % 3) * 0.03;
    const seed = mesh(new Ball(0.009, 6, 4), gloss(0xfff0c9), Math.cos(a) * r, 0.1 + 0.1 * Math.sqrt(1 - (r / 0.135) ** 2), Math.sin(a) * r);
    g.add(seed);
  }
  return g;
}

export function jellyModel(): THREE.Group {
  const shape = lathe([
    [0, 0],
    [0.14, 0],
    [0.135, 0.05],
    [0.1, 0.15],
    [0.07, 0.17],
    [0, 0.165],
  ], 40);
  const p = shape.attributes.position;
  for (let i = 0; i < p.count; i++) {
    const k = 1 + 0.07 * Math.sin(Math.atan2(p.getZ(i), p.getX(i)) * 8);
    p.setX(i, p.getX(i) * k);
    p.setZ(i, p.getZ(i) * k);
  }
  shape.computeVertexNormals();
  return group(mesh(shape, gloss(0xe0123f, 0.08, 1)));
}

export function cakeModel(): THREE.Group {
  const icing = gloss(0xffa3c4);
  const g = group(
    mesh(new Cylinder(0.14, 0.14, 0.1, 28), gloss(0xfff3e2), 0, 0.05, 0),
    mesh(new Cylinder(0.145, 0.145, 0.03, 28), icing, 0, 0.1, 0),
    mesh(new Cylinder(0.09, 0.09, 0.07, 24), gloss(0xfff3e2), 0, 0.145, 0),
    mesh(new Cylinder(0.094, 0.094, 0.022, 24), icing, 0, 0.185, 0),
    mesh(new Ball(0.03, 12, 8), gloss(0xe0123f, 0.1, 1), 0, 0.215, 0),
  );
  for (let i = 0; i < 10; i++) {
    const a = (i / 10) * Math.PI * 2;
    g.add(mesh(new Ball(0.024, 8, 6), icing, Math.cos(a) * 0.14, 0.09, Math.sin(a) * 0.14));
  }
  return g;
}

function clothGeometry(): THREE.BufferGeometry {
  const rings: [number, number][] = [
    [0, 0.752],
    [0.56, 0.752],
    [0.6, 0.745],
    [0.625, 0.71],
    [0.64, 0.6],
    [0.66, 0.48],
    [0.67, 0.42],
  ];
  const g = lathe(rings, 96);
  const p = g.attributes.position;
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i);
    const z = p.getZ(i);
    const drop = Math.max(0, 0.74 - p.getY(i)) / 0.32;
    const a = Math.atan2(z, x);
    const k = 1 + drop * 0.065 * Math.sin(a * 11);
    p.setX(i, x * k);
    p.setZ(i, z * k);
    p.setY(i, p.getY(i) - drop * 0.03 * Math.sin(a * 11 + 1.4));
  }
  g.computeVertexNormals();
  return g;
}

function tableModel(): THREE.Group {
  const cloth = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.75, side: THREE.DoubleSide });
  const iron = gloss(0x1e1a26, 0.3);
  const tulip = (dx: number) => {
    const t = group(
      mesh(new Cylinder(0.006, 0.006, 0.11, 6), gloss(0x3fae49), 0, 0.055, 0),
      mesh(new Ball(0.03, 12, 10), gloss(0xff3b5f), 0, 0.12, 0),
    );
    t.rotation.z = -dx * 9;
    t.position.set(dx, 0.83, -0.02);
    return t;
  };
  return group(
    mesh(clothGeometry(), cloth),
    mesh(new Cylinder(0.05, 0.05, 0.7, 14), iron, 0, 0.37, 0),
    mesh(lathe([[0, 0.05], [0.08, 0.045], [0.28, 0.018], [0.29, 0]]), iron),
    mesh(new Cylinder(0.035, 0.028, 0.09, 16), gloss(0xffffff, 0.15, 1), 0, 0.797, -0.02),
    tulip(-0.018),
    tulip(0.018),
  );
}

function chairModel(b: Body): THREE.Group {
  const wood = gloss(WOOD);
  const seatColour = b.id % 3 === 0 ? 0xf0483e : 0x25b5a4;
  // Its back is on the model's -x side.
  const g = group(
    mesh(new Cylinder(0.215, 0.2, 0.05, 24), gloss(seatColour), 0, 0.465, 0),
    mesh(new Cylinder(0.225, 0.225, 0.025, 24), wood, 0, 0.43, 0),
  );
  for (const [x, z] of [[1, 1], [1, -1], [-1, 1], [-1, -1]]) {
    const leg = mesh(new Cylinder(0.018, 0.014, 0.44, 8), wood, x * 0.16, 0.215, z * 0.16);
    leg.rotation.set(z * 0.1, 0, -x * 0.1);
    g.add(leg);
  }
  const arch = new THREE.CatmullRomCurve3(
    [[-0.17, 0.44, -0.17], [-0.21, 0.72, -0.19], [-0.24, 0.93, -0.11], [-0.25, 0.97, 0], [-0.24, 0.93, 0.11], [-0.21, 0.72, 0.19], [-0.17, 0.44, 0.17]].map(
      ([x, y, z]) => new THREE.Vector3(x, y, z),
    ),
  );
  g.add(mesh(new THREE.TubeGeometry(arch, 36, 0.019, 8), wood));
  for (const z of [-0.085, 0, 0.085]) {
    const slat = mesh(new Cylinder(0.011, 0.011, 0.5, 6), wood, -0.21, 0.69, z);
    slat.rotation.z = 0.13;
    g.add(slat);
  }
  return g;
}

export function plantModel(pot = 0xd84a26): THREE.Group {
  const clay = gloss(pot);
  const g = group(
    mesh(lathe([[0, 0], [0.17, 0], [0.235, 0.33], [0.26, 0.33], [0.265, 0.4], [0.235, 0.4], [0.225, 0.35], [0, 0.35]]), clay),
    mesh(new Cylinder(0.225, 0.225, 0.02, 24), gloss(0x4b2a1b, 0.9, 0), 0, 0.35, 0),
  );
  const leafShape = new Ball(0.15, 16, 10);
  leafShape.scale(0.62, 0.1, 1.25);
  const p = leafShape.attributes.position;
  for (let i = 0; i < p.count; i++) p.setY(i, p.getY(i) - 1.6 * p.getZ(i) ** 2 + Math.abs(p.getX(i)) * 0.35);
  leafShape.computeVertexNormals();
  const greens = [0x35b34a, 0x4cca58, 0x259a45];
  for (let i = 0; i < 13; i++) {
    const a = i * 2.4;
    const out = 0.16 + (i % 4) * 0.075;
    const up = 0.95 - (i % 4) * 0.12;
    const tip = new THREE.Vector3(Math.cos(a) * out, up, Math.sin(a) * out);
    const stem = new THREE.QuadraticBezierCurve3(new THREE.Vector3(0, 0.34, 0), new THREE.Vector3(tip.x * 0.2, up, tip.z * 0.2), tip);
    g.add(mesh(new THREE.TubeGeometry(stem, 10, 0.009, 5), gloss(0x2b8f3d)));
    const leaf = mesh(leafShape, gloss(greens[i % 3]), tip.x * 1.35, up, tip.z * 1.35);
    leaf.rotation.set(0.35, Math.PI / 2 - a, 0, 'YXZ');
    g.add(leaf);
  }
  return g;
}

function signModel(): THREE.Group {
  const face = canvasTexture(256, 384, (c) => {
    c.fillStyle = '#ffd21f';
    c.fillRect(0, 0, 256, 384);
    c.strokeStyle = c.fillStyle = '#17121f';
    c.lineJoin = 'round';
    c.lineWidth = 15;
    c.beginPath();
    c.moveTo(128, 88);
    c.lineTo(205, 214);
    c.lineTo(51, 214);
    c.closePath();
    c.stroke();
    c.fillRect(120, 128, 16, 44);
    c.fillRect(120, 182, 16, 15);
    c.fillRect(48, 250, 160, 16);
    c.fillRect(68, 288, 120, 16);
  });
  const yellow = gloss(0xffd21f);
  const art = new THREE.MeshPhysicalMaterial({ map: face, roughness: 0.38, clearcoat: 0.5 });
  const g = group();
  for (const side of [1, -1]) {
    const panel = group(mesh(box(0.38, 0.62, 0.022, 0.01), yellow));
    const front = mesh(new THREE.PlaneGeometry(0.36, 0.56), art, 0, 0, 0.0125, false);
    panel.add(front);
    panel.position.set(0, 0.305, side * 0.075);
    panel.rotation.set(side > 0 ? -0.22 : 0.22, side > 0 ? 0 : Math.PI, 0);
    if (side < 0) panel.rotation.set(-0.22, 0, 0);
    const turn = group(panel);
    if (side < 0) {
      panel.position.z = 0.075;
      turn.rotation.y = Math.PI;
    }
    g.add(turn);
  }
  return g;
}

function rugModel(b: Body): THREE.Group {
  const art = canvasTexture(1024, 608, (c) => {
    c.fillStyle = '#e0202f';
    c.fillRect(0, 0, 1024, 608);
    c.strokeStyle = '#ffc33d';
    c.lineWidth = 12;
    c.strokeRect(48, 48, 928, 512);
    c.lineWidth = 4;
    c.strokeRect(70, 70, 884, 468);
    for (const x of [262, 512, 762]) {
      c.save();
      c.translate(x, 304);
      c.fillStyle = '#ffeccb';
      c.beginPath();
      for (const [px, py] of [[0, -112], [104, 0], [0, 112], [-104, 0]]) c.lineTo(px, py);
      c.fill();
      c.fillStyle = '#f7ab2e';
      c.beginPath();
      c.arc(0, 0, 68, 0, Math.PI * 2);
      c.fill();
      c.rotate(Math.PI / 4);
      c.fillStyle = '#e0202f';
      c.fillRect(-32, -32, 64, 64);
      c.restore();
    }
  });
  const pile = new THREE.MeshStandardMaterial({ map: art, roughness: 0.95 });
  const under = new THREE.MeshStandardMaterial({ color: 0xb31424, roughness: 1 });
  const slab = mesh(new THREE.BoxGeometry(b.hx * 2, 0.022, b.hy * 2), [under, under, pile, under, under, under] as never, 0, 0.013, 0);
  const g = group(slab);
  const wool = new THREE.MeshStandardMaterial({ color: 0xfff0cf, roughness: 1 });
  const count = Math.round((b.hy * 2) / 0.05);
  const fringe = new THREE.InstancedMesh(new Pill(0.011, 0.1, 2, 5), wool, count * 2);
  const o = new THREE.Object3D();
  for (let i = 0; i < count * 2; i++) {
    const side = i % 2 ? 1 : -1;
    const k = (Math.floor(i / 2) + 0.5) / count;
    o.position.set(side * (b.hx + 0.05), 0.012, (k - 0.5) * b.hy * 2);
    o.rotation.set(0, Math.sin(i * 7.1) * 0.25, Math.PI / 2);
    o.updateMatrix();
    fringe.setMatrixAt(i, o.matrix);
  }
  fringe.castShadow = fringe.receiveShadow = true;
  g.add(fringe);
  return g;
}

export function sockModel(colour = 0xe8323c): THREE.Group {
  const stripes = canvasTexture(16, 128, (c) => {
    for (let i = 0; i < 8; i++) {
      c.fillStyle = i % 2 ? '#ffffff' : `#${colour.toString(16).padStart(6, '0')}`;
      c.fillRect(0, i * 16, 16, 16);
    }
  });
  const knit = new THREE.MeshStandardMaterial({ map: stripes, roughness: 0.9 });
  const leg = mesh(new Cylinder(0.055, 0.052, 0.2, 14), knit, -0.05, 0.06, 0);
  leg.rotation.z = Math.PI / 2 - 0.15;
  const foot = mesh(new Pill(0.055, 0.09, 4, 12), gloss(0xffffff, 0.8, 0), 0.07, 0.055, 0.05);
  foot.rotation.set(Math.PI / 2, 0, 0.35);
  return group(leg, foot, mesh(new Ball(0.054, 12, 8), gloss(colour, 0.8, 0), 0.09, 0.055, 0.11));
}

function butterDishModel(): THREE.Group {
  return group(
    mesh(lathe([[0, 0.01], [0.13, 0.01], [0.165, 0.05], [0.168, 0.06], [0.12, 0.03], [0, 0.028]]), gloss(0x3f8cf2, 0.15, 1)),
    mesh(box(0.17, 0.09, 0.11, 0.02), gloss(0xffcf33, 0.3), 0, 0.075, 0),
    mesh(box(0.05, 0.094, 0.114, 0.012), gloss(0xffe27a, 0.3), 0.075, 0.073, 0),
  );
}

function soapModel(): THREE.Group {
  const label = mesh(new Cylinder(0.106, 0.106, 0.1, 24), gloss(0xffffff), 0, 0.13, 0);
  label.scale.z = label.scale.x = 1;
  return group(
    mesh(lathe([[0, 0], [0.1, 0], [0.105, 0.02], [0.105, 0.22], [0.05, 0.27], [0.032, 0.28], [0, 0.28]]), gloss(0xff7fc4, 0.12, 1)),
    label,
    mesh(new Cylinder(0.035, 0.035, 0.05, 14), gloss(0x2f86f5), 0, 0.3, 0),
    mesh(new Cylinder(0.012, 0.02, 0.05, 10), gloss(0xffffff), 0, 0.345, 0),
  );
}

function honeyJarModel(): THREE.Group {
  return group(
    mesh(lathe([[0, 0], [0.11, 0], [0.135, 0.05], [0.135, 0.13], [0.1, 0.19], [0, 0.19]]), gloss(0xe88a00, 0.06, 1)),
    mesh(new Cylinder(0.095, 0.095, 0.045, 24), gloss(0xffd21f), 0, 0.205, 0),
    mesh(new Ball(0.018, 8, 8), gloss(0x17121f), 0, 0.24, 0),
    mesh(new Cylinder(0.1365, 0.1365, 0.05, 24), gloss(0xfff3d6), 0, 0.09, 0),
  );
}

function sinkModel(b: Body): THREE.Group {
  const steel = metal(0xe3e8ec, 0.28);
  const w = b.hx * 2;
  const d = b.hy * 2;
  const tap = new THREE.CatmullRomCurve3(
    [[-0.32, 0.9, 0], [-0.32, 1.2, 0], [-0.2, 1.3, 0], [-0.06, 1.22, 0], [-0.06, 1.14, 0]].map(([x, y, z]) => new THREE.Vector3(x, y, z)),
  );
  return group(
    mesh(box(w, 0.86, d, 0.04), steel, 0, 0.43, 0),
    mesh(box(w + 0.05, 0.05, d + 0.05, 0.02), gloss(0xf4705c), 0, 0.88, 0),
    mesh(box(w * 0.62, 0.03, d * 0.72, 0.014), metal(0x9aa6ad, 0.35), 0.06, 0.9, 0),
    mesh(new THREE.TubeGeometry(tap, 24, 0.026, 10), metal()),
  );
}

function columnModel(b: Body): THREE.Group {
  const stripes = canvasTexture(256, 512, (c) => {
    c.fillStyle = '#fff3dc';
    c.fillRect(0, 0, 256, 512);
    c.fillStyle = '#f4553f';
    for (let i = -1; i < 3; i++) {
      c.beginPath();
      const y = i * 256;
      for (const [px, py] of [[0, y + 256], [256, y], [256, y + 128], [0, y + 384]]) c.lineTo(px, py);
      c.fill();
    }
  });
  stripes.wrapS = stripes.wrapT = THREE.RepeatWrapping;
  stripes.repeat.set(1, 1.2);
  const pole = new THREE.MeshPhysicalMaterial({ map: stripes, roughness: 0.3, clearcoat: 0.7 });
  const brass = metal(0xf2b33a, 0.2);
  // Cut short, so that it never hides anyone behind it.
  const h = 1.55;
  return group(
    mesh(new Cylinder(b.r * 0.8, b.r * 0.8, h, 28), pole, 0, h / 2, 0),
    mesh(lathe([[0, 0.1], [b.r * 0.85, 0.1], [b.r * 1.1, 0.04], [b.r * 1.15, 0]]), brass),
    mesh(new Ring(b.r * 0.82, 0.03, 10, 30).rotateX(Math.PI / 2), brass, 0, h, 0),
    mesh(new Ball(b.r * 0.78, 24, 16), brass, 0, h + 0.1, 0),
  );
}

const counterModel: Builder = (b) =>
  group(
    mesh(box(b.hx * 2, b.h - 0.06, b.hy * 2), gloss(0xfff0d8), 0, (b.h - 0.06) / 2, 0),
    mesh(box(b.hx * 2 + 0.08, 0.06, b.hy * 2 + 0.08, 0.02), metal(), 0, b.h - 0.03, 0),
  );

const MODELS: Record<Exclude<Kind, 'player' | 'wall'>, Builder> = {
  counter: counterModel,
  sink: sinkModel,
  column: columnModel,
  table: tableModel,
  chair: chairModel,
  plant: () => plantModel(),
  sign: signModel,
  rug: rugModel,
  plate: plateModel,
  burger: burgerModel,
  cake: cakeModel,
  jelly: jellyModel,
  sock: () => sockModel(),
  butterDish: butterDishModel,
  soap: soapModel,
  honeyJar: honeyJarModel,
};

/** Players and walls have their own files. */
export const modelFor = (b: Body): THREE.Object3D | null =>
  b.kind === 'player' || b.kind === 'wall' ? null : MODELS[b.kind](b);
