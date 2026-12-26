import * as THREE from 'three';
import type { Feature, Look, Outfit } from '../looks';
import { Ball, Cylinder, Pill, Ring, box, gloss, group, lathe, mesh, metal, tube } from '../materials';
import type { Band } from './limb';
import { CENTRE, DOME_R, WAIST, bowlShape, capShape, girth, onBody, onHead } from './shape';

/** Clothes, hats and the one thing each player never takes off. */

const cloth = (colour: number) => gloss(colour, 0.55, 0.25);
const shiny = (colour: number) => gloss(colour, 0.3, 0.7);
const brass = () => metal(0xf5b52e, 0.24);
const BLUE = 0x2f4fe6;
const RED = 0xe3203a;
const INK = 0x1f1a26;

export interface Hat {
  object: THREE.Object3D;
  /** The hat hides the head above this many degrees. */
  covers: number;
  /** Height of its top above the middle of the dome. */
  top: number;
  /** How far a flower on its side must stand off, when it isn't the usual close fit. */
  brim?: number;
}

export interface Clothes {
  /** Fixed to the body. */
  body: THREE.Object3D;
  /** Swings from the neck. Its own origin is the knot. */
  tie: THREE.Object3D | null;
  hat: Hat | null;
  hands: number;
  /** A ring round each wrist. */
  cuff: THREE.Material | null;
  sleeve: readonly Band[];
}

const bowl = (colour: number, top?: number) => mesh(bowlShape(top), cloth(colour), 0, -CENTRE, 0);

/** A ring round the body, such as a belt or gold trim. */
function hoop(y: number, thick: number, material: THREE.Material, out = 0.008): THREE.Mesh {
  const m = mesh(new Ring(girth(y) + out, thick, 8, 40), material, 0, y - CENTRE, 0);
  m.rotation.x = Math.PI / 2;
  return m;
}

function buttons(material: THREE.Material, rows: readonly number[], around: number, size: number): THREE.Object3D {
  const g = group();
  for (const y of rows)
    for (const s of around ? [-1, 1] : [0]) {
      const b = mesh(new Ball(size, 12, 8), material, 0, 0, 0, false);
      b.scale.z = 0.55;
      g.add(onBody(b, s * around, y, 0.016));
    }
  return g;
}

function bowTie(colour: number): THREE.Object3D {
  const m = shiny(colour);
  const g = group(mesh(new Ball(0.036, 12, 10), m, 0, 0, 0.026));
  for (const s of [-1, 1]) {
    const wing = mesh(new Ball(0.07, 16, 12), m, s * 0.07, 0, 0.012);
    wing.scale.set(1.08, 0.82, 0.55);
    wing.rotation.z = s * 0.12;
    g.add(wing);
  }
  return g;
}

function longTie(colour: number): THREE.Object3D {
  const m = shiny(colour);
  const blade = mesh(
    lathe([[0, -0.25], [0.02, -0.235], [0.058, -0.19], [0.062, -0.16], [0.05, -0.1], [0.026, -0.03], [0.02, 0]], 16),
    m, 0, 0, 0.008,
  );
  blade.scale.z = 0.38;
  // It lies on the curve of the belly rather than sticking into it.
  blade.rotation.x = 0.1;
  return group(mesh(new Ball(0.038, 12, 10), m, 0, 0, 0.012), blade);
}

function waiter(): Partial<Clothes> {
  const shirt = mesh(new Ball(0.1, 20, 14), shiny(0xffffff));
  shirt.scale.set(1, 1.15, 0.38);
  return {
    body: group(bowl(INK), onBody(shirt, 0, 0.585, 0), buttons(shiny(INK), [0.54], 0, 0.012).translateZ(0.024)),
    tie: bowTie(BLUE),
    hands: 0xffffff,
    cuff: shiny(0xffffff),
  };
}

function chef(): Partial<Clothes> {
  const red = cloth(RED);
  const knot = group(mesh(new Ball(0.05, 14, 10), red, 0, 0, 0.02));
  for (const s of [-1, 1]) {
    const end = mesh(new THREE.ConeGeometry(0.05, 0.13, 12), red, s * 0.045, -0.075, 0.02);
    end.rotation.z = s * 0.42;
    end.scale.z = 0.5;
    knot.add(end);
  }
  const cotton = cloth(0xffffff);
  const hat = group(mesh(new Cylinder(0.235, 0.24, 0.15, 28), cotton, 0, 0.31, 0));
  for (let i = 0; i < 7; i++) {
    const a = (i / 7) * Math.PI * 2;
    hat.add(mesh(new Ball(0.13, 16, 12), cotton, Math.cos(a) * 0.17, 0.44 + (i % 2) * 0.025, Math.sin(a) * 0.17));
  }
  hat.add(mesh(new Ball(0.17, 18, 12), cotton, 0, 0.5, 0));
  return {
    body: group(bowl(0xffffff), hoop(WAIST + 0.005, 0.036, red, 0.012), buttons(shiny(INK), [0.52, 0.42], 0.26, 0.02)),
    tie: knot,
    hat: { object: hat, covers: 46, top: 0.66 },
  };
}

function office(): Partial<Clothes> {
  // A shirt pocket with two pens, because somebody has to do the paperwork.
  const pocket = group(mesh(box(0.1, 0.09, 0.02, 0.008), cloth(0xe4e9f5), 0, 0, 0.002));
  [0xe3203a, 0x2f4fe6].forEach((c, i) => pocket.add(mesh(new Pill(0.009, 0.05, 3, 8), shiny(c), -0.018 + i * 0.034, 0.05, 0.008)));
  return { body: group(bowl(0xffffff), onBody(pocket, 0.62, 0.53, 0.014)), tie: longTie(BLUE) };
}

const GROCER = 0x149a48;

function grocer(): Partial<Clothes> {
  const green = cloth(GROCER);
  const badge = group(mesh(box(0.13, 0.085, 0.018, 0.012), shiny(0xffffff)), mesh(box(0.13, 0.03, 0.02, 0.008), shiny(RED), 0, 0.028, 0.0005));
  badge.add(mesh(box(0.08, 0.012, 0.008, 0.004), shiny(INK), 0, -0.012, 0.008), mesh(box(0.05, 0.01, 0.008, 0.004), shiny(INK), -0.015, -0.03, 0.007));
  const pouch = mesh(box(0.24, 0.12, 0.03, 0.014), cloth(0x0f8a3f));
  const bow = group();
  for (const s of [-1, 1]) {
    const loop = mesh(new Ring(0.045, 0.014, 8, 16), green, s * 0.05, 0, 0.01);
    loop.scale.y = 0.65;
    loop.rotation.z = s * 0.3;
    bow.add(loop);
  }
  const hat = group(
    mesh(capShape(33, 0.022, 1.06), green),
    mesh(new Ball(0.026, 12, 8), green, 0, 0.39, 0),
    // The peak points off to one side, so that the face shows from above.
    onHead(peak(0.2, 0.17, green), 30, 33, 0.015),
  );
  for (let i = 0; i < 3; i++) {
    // Each seam runs over the top, from rim to rim.
    const arc = new Ring(DOME_R + 0.026, 0.006, 6, 24, (110 / 180) * Math.PI);
    arc.rotateZ((35 / 180) * Math.PI);
    const seam = mesh(arc, cloth(0x0f8a3f), 0, 0.012, 0, false);
    seam.rotation.y = (i / 3) * Math.PI;
    hat.add(seam);
  }
  const rim = mesh(new Ring(0.309, 0.012, 8, 36), green, 0, 0.2, 0);
  rim.rotation.x = Math.PI / 2;
  hat.add(rim);
  return {
    body: group(bowl(GROCER), onBody(badge, 0.42, WAIST - 0.015, 0.022), onBody(pouch, 0, 0.47, 0.012), onBody(bow, Math.PI, WAIST - 0.03, 0.014)),
    hat: { object: hat, covers: 33, top: 0.385 },
  };
}

/** The peak of a cap: a thin rounded tongue that sticks out along z. */
function peak(half: number, out: number, material: THREE.Material): THREE.Object3D {
  const m = mesh(new Ball(1, 24, 10), material, 0, 0, 0.02);
  m.scale.set(half, 0.02, out);
  const g = group(m);
  // `onHead` tips it to face outwards; tip it most of the way back to level.
  m.rotation.x = 0.42;
  return g;
}

function thief(): Partial<Clothes> {
  const wool = cloth(0x3a3546);
  const hat = group(mesh(capShape(38, 0.03, 1.45), wool));
  const rim = mesh(new Ring(0.292, 0.042, 12, 36), cloth(0x2b2735), 0, 0.232, 0);
  rim.rotation.x = Math.PI / 2;
  rim.scale.z = 1.35;
  hat.add(rim);
  for (let i = 0; i < 9; i++) {
    const a = (i / 9) * Math.PI * 2;
    const rib = mesh(new Pill(0.011, 0.05, 3, 6), wool, Math.cos(a) * 0.336, 0.234, Math.sin(a) * 0.336, false);
    hat.add(rib);
  }
  hat.add(mesh(new Ball(0.068, 16, 12), cloth(RED), 0, 0.515, 0));
  return { body: group(), hat: { object: hat, covers: 34, top: 0.5 } };
}

function star(size: number, material: THREE.Material): THREE.Mesh {
  const shape = new THREE.Shape();
  for (let i = 0; i < 10; i++) {
    const a = (i / 10) * Math.PI * 2 + Math.PI / 2;
    const r = i % 2 ? size * 0.5 : size;
    shape[i ? 'lineTo' : 'moveTo'](Math.cos(a) * r, Math.sin(a) * r);
  }
  return mesh(new THREE.ExtrudeGeometry(shape, { depth: size * 0.2, bevelSize: size * 0.12, bevelThickness: size * 0.12, bevelSegments: 2, curveSegments: 1 }), material);
}

const NAVY = 0x22347f;

function guard(): Partial<Clothes> {
  const navy = cloth(NAVY);
  const buckle = mesh(box(0.09, 0.07, 0.03, 0.01), brass());
  const hat = group(
    mesh(lathe([[0.3, 0.17], [0.31, 0.2], [0.312, 0.255], [0.36, 0.3], [0.41, 0.35], [0.42, 0.375], [0.405, 0.4], [0.3, 0.425], [0, 0.435]], 36), navy),
    mesh(lathe([[0.313, 0.19], [0.322, 0.195], [0.322, 0.245], [0.313, 0.25]], 36), shiny(INK)),
    onHead(peak(0.22, 0.15, shiny(INK)), 0, 31, 0),
  );
  const badge = star(0.06, brass());
  badge.position.set(0, 0.315, 0.375);
  badge.rotation.x = -0.75;
  hat.add(badge);
  return {
    body: group(
      bowl(NAVY, 0.69),
      hoop(0.45, 0.024, shiny(INK), 0.01),
      onBody(buckle, 0, 0.45, 0.028),
      onBody(star(0.05, brass()), 0.55, 0.6, 0.012),
    ),
    tie: longTie(INK),
    hat: { object: hat, covers: 30, top: 0.43, brim: 0.2 },
    sleeve: [{ to: 0.78, colour: NAVY, fat: 1.12 }, { to: 0.86, colour: 0xf5b52e, fat: 1.2 }],
  };
}

function bellhop(): Partial<Clothes> {
  const red = cloth(RED);
  const hat = group(
    mesh(lathe([[0.208, 0.255], [0.212, 0.29], [0.217, 0.405], [0.207, 0.427], [0.12, 0.44], [0, 0.444]], 32), red),
    mesh(lathe([[0.21, 0.247], [0.227, 0.253], [0.227, 0.292], [0.212, 0.298]], 32), brass()),
    mesh(new Ball(0.032, 14, 10), brass(), 0, 0.455, 0),
  );
  return {
    body: group(
      bowl(RED, 0.7),
      hoop(0.7, 0.017, brass()),
      hoop(0.4, 0.012, brass(), 0.014),
      buttons(brass(), [0.62, 0.53, 0.44], 0.24, 0.023),
    ),
    hat: { object: hat, covers: 54, top: 0.44 },
    hands: 0xffffff,
    cuff: brass(),
    sleeve: [{ to: 0.8, colour: RED, fat: 1.14 }],
  };
}

const RACK: Record<Outfit, () => Partial<Clothes>> = { waiter, chef, office, grocer, thief, guard, bellhop };

export function dress(look: Look, outfit: Outfit): Clothes {
  const worn: Clothes = { body: group(), tie: null, hat: null, hands: look.skin, cuff: null, sleeve: [], ...RACK[outfit]() };
  return { ...worn, sleeve: [...worn.sleeve, { to: 1, colour: look.skin }] };
}

// --- The thing they never take off ------------------------------------------

/** Tapered and bent, like a lick of hair. It grows along y. */
function lock(length: number, radius: number, bend: number, material: THREE.Material): THREE.Mesh {
  const g = new THREE.CylinderGeometry(0.002, radius, length, 8, 6);
  g.translate(0, length / 2, 0);
  const p = g.attributes.position;
  for (let i = 0; i < p.count; i++) p.setX(i, p.getX(i) + bend * (p.getY(i) / length) ** 2);
  g.computeVertexNormals();
  return mesh(g, material);
}

/** Things that grow from the top of the head, or from the hat. They move with the hat. */
export function topFeature(feature: Feature, hat: Hat | null): THREE.Object3D {
  const low = hat !== null && hat.covers < 45;
  const g = group();
  if (feature === 'tuft') {
    const black = shiny(0x17121f);
    if (!hat)
      for (let i = 0; i < 8; i++) {
        const a = i / 7 - 0.5;
        const hair = lock(0.2 + (i % 3) * 0.035, 0.036, a * 0.16, black);
        hair.position.set(a * 0.2, DOME_R - 0.02 - Math.abs(a) * 0.05, (i % 2) * 0.06 - 0.04);
        hair.rotation.set((i % 2 ? 1 : -1) * 0.22, 0, -a * 1.5);
        g.add(hair);
      }
    else
      // Hair squeezed out from under the hat.
      for (const s of [-1, 1])
        for (let i = 0; i < 3; i++) {
          const hair = lock(0.22 - i * 0.02, 0.036, -s * 0.06, black);
          const root = onHead(group(hair), s * (48 + i * 27), Math.min(hat.covers - 7, 40), -0.01);
          hair.rotation.set(1.05, 0, s * (0.5 - i * 0.65));
          g.add(root);
        }
  } else if (feature === 'daisy') {
    const flower = group(mesh(new Ball(0.044, 14, 10), shiny(0xffb71c), 0, 0, 0.026));
    for (let i = 0; i < 5; i++) {
      const a = (i / 5) * Math.PI * 2;
      const petal = mesh(new Ball(0.058, 12, 10), shiny(0xffffff), Math.cos(a) * 0.068, Math.sin(a) * 0.068, 0);
      petal.scale.z = 0.55;
      flower.add(petal);
    }
    g.add(onHead(flower, low ? 48 : 40, low ? 44 : 50, low ? (hat.brim ?? 0.055) : 0.015));
    flower.scale.setScalar(1.3);
  } else if (feature === 'bow') {
    const silk = shiny(0xff3f74);
    const bow = group(mesh(new Ball(0.045, 12, 10), silk, 0, 0, 0.03));
    for (const s of [-1, 1]) {
      const wing = mesh(new Ball(0.1, 18, 12), silk, s * 0.105, 0.012, 0.022);
      wing.scale.set(1.05, 0.78, 0.5);
      wing.rotation.z = s * 0.3;
      const fold = mesh(new Ball(0.05, 12, 8), shiny(0xc41f50), s * 0.1, 0.01, 0.052);
      fold.scale.set(1.1, 0.6, 0.5);
      fold.rotation.z = s * 0.3;
      const tail = mesh(new Pill(0.03, 0.08, 4, 10), silk, s * 0.06, -0.075, 0.01);
      tail.scale.z = 0.5;
      tail.rotation.z = s * 0.6;
      bow.add(wing, fold, tail);
    }
    onHead(bow, -40, low ? 48 : 56, low ? (hat.brim ?? 0.05) : 0.015);
    bow.rotateZ(0.45);
    bow.scale.setScalar(1.15);
    g.add(bow);
  } else if (feature === 'curl') {
    const points: [number, number, number][] = [];
    for (let i = 0; i <= 14; i++) {
      const k = i / 14;
      const a = k * Math.PI * 2.7;
      const r = 0.085 * (1 - k * 0.72);
      points.push([0.085 - Math.cos(a) * r, 0.07 + Math.sin(a) * r + (k < 0.1 ? -0.09 * (1 - k * 10) : 0), k * 0.03]);
    }
    const curl = mesh(tube(points, 0.021, 48, 8), shiny(0x14306e));
    const tip = mesh(new Ball(0.024, 10, 8), shiny(0x14306e), ...points[14]);
    const hair = group(curl, tip);
    if (!hat) hair.position.set(-0.02, DOME_R - 0.01, 0);
    else {
      // A forelock that got away.
      onHead(hair, 6, Math.min(hat.covers + 1, 43), 0.05);
      hair.rotateZ(Math.PI * 0.92);
      hair.scale.setScalar(0.85);
    }
    g.add(hair);
  } else if (feature === 'sprout') {
    const leafy = shiny(0x8be32f);
    const plant = group(mesh(tube([[0, -0.03, 0], [0.01, 0.06, 0], [0, 0.13, 0]], 0.016, 12, 8), leafy));
    for (const s of [-1, 1]) {
      const leaf = mesh(new Ball(0.085, 16, 10), leafy, s * 0.085, 0.16, 0);
      leaf.scale.set(1.05, 0.28, 0.62);
      leaf.rotation.z = s * 0.42;
      plant.add(leaf);
    }
    plant.position.set(hat ? 0.06 : 0, hat ? hat.top - 0.015 : DOME_R, 0);
    plant.rotation.z = -0.12;
    g.add(plant);
  }
  return g;
}

/** Things that sit on the face itself. */
export function faceFeature(look: Look): THREE.Object3D {
  const g = group();
  if (look.feature === 'moustache') {
    const black = shiny(0x2a1710);
    for (const s of [-1, 1]) {
      const points: [number, number, number][] = [];
      for (let i = 0; i <= 8; i++) {
        const k = i / 8;
        const around = s * (0.02 + k * 0.56);
        const up = -0.2 - Math.sin(k * Math.PI) * 0.1 + k ** 3 * 0.24;
        const r = DOME_R + 0.032 + k ** 3 * 0.03;
        points.push([Math.sin(around) * Math.cos(up) * r, Math.sin(up) * r, Math.cos(around) * Math.cos(up) * r]);
      }
      const half = mesh(tube(points, 0.04, 20, 10), black);
      // Fat in the middle and thin at the tips.
      const p = half.geometry.attributes.position;
      const path = new THREE.CatmullRomCurve3(points.map((q) => new THREE.Vector3(...q)));
      const at = new THREE.Vector3();
      for (let i = 0; i < p.count; i++) {
        const k = Math.floor(i / 11) / 20;
        path.getPointAt(k, at);
        const thin = 0.12 + Math.sin(Math.PI * Math.min(1, 0.22 + k * 0.78)) * 0.95;
        p.setXYZ(i, at.x + (p.getX(i) - at.x) * thin, at.y + (p.getY(i) - at.y) * thin, at.z + (p.getZ(i) - at.z) * thin);
      }
      half.geometry.computeVertexNormals();
      g.add(half);
    }
  } else if (look.feature === 'tooth') {
    const dark = shiny(new THREE.Color(look.skin).multiplyScalar(0.55).getHex());
    for (const s of [-1, 1])
      for (const [a, e] of [[36, -13], [44, -9], [42, -18]] as const) {
        const spot = mesh(new Ball(0.015, 10, 8), dark, 0, 0, 0, false);
        spot.scale.z = 0.35;
        g.add(onHead(spot, s * a, e, 0.003));
      }
  }
  return g;
}
