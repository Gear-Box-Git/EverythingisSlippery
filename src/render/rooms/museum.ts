import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { Ball, Cylinder, Pill, Ring, canvasTexture, gloss, group, lathe, mesh, metal, moving, tube } from '../materials';
import { flutedShaft } from '../props/museum';
import { ART, PIECES, type Piece, drawArt } from './museumArt';
import { type Room, type RoomLight, WALL_H, kerb, waxFloor } from './parts';

/** Night, but a rich one: violet from above, and bright enough to tell everybody apart. */
const NIGHT: RoomLight = {
  sky: 0xb7a6ff,
  bounce: 0x8a45d8,
  fill: 0.72,
  sun: 0xe9e0ff,
  sunStrength: 1.45,
  from: [-6, 11, 8],
  shine: 0.46,
  exposure: 1.03,
};

/** A box with one bevel. Walls are far away, and there are hundreds of these. */
const box = (x: number, y: number, z: number, r = 0.03) => new RoundedBoxGeometry(x, y, z, 1, Math.min(r, x / 2, y / 2, z / 2));

const INDIGO = 0x3f25a8;
const DEEP = 0x26157a;
const MARBLE = 0xf0e8ff;
/** Height of the gold rail. */
const RAIL = 1.02;

/** Walls, floor and fittings of the museum. Nothing here can be bumped into. */
export function buildMuseum(width: number, depth: number): Room {
  const object = new THREE.Group();
  const back = Math.max(3, Math.round(width / 2.85));
  // The window takes a bay near the middle, the way out is on the right, and the monster gets the bay in between.
  const middle = Math.floor((back - 1) / 2);
  let next = 0;
  let wide = 0;
  const pair = (bay: number) => paintings(bay, PORTRAITS[next++ % PORTRAITS.length]);
  const backWall = wall(width, back, (i, bay) => {
    if (i === middle) return highWindow();
    if (i === back - 1) return wayOut();
    if (i === middle + 1) return fossil(bay);
    return pair(bay);
  });
  backWall.position.set(width / 2, 0, -0.04);
  object.add(backWall);
  const sideWall = (bays: number, run?: Run) => wall(depth, bays, (i, bay) => (i % 2 ? pair(bay) : paintings(bay, [WIDE[wide++ % WIDE.length]])), run);
  // The left wall runs from the front (-x) to the back (+x), and is bare where the thieves' window goes.
  const from = (0.5 - GETAWAY) * depth;
  const left = sideWall(Math.max(1, Math.round((depth / 2 - from) / 3.4)), { from, to: depth / 2 });
  left.position.set(-0.04, 0, depth / 2);
  left.rotation.y = Math.PI / 2;
  const right = sideWall(Math.max(2, Math.round(depth / 3.2)));
  right.position.set(width + 0.04, 0, depth / 2);
  right.rotation.y = -Math.PI / 2;
  object.add(left, right);
  object.add(
    waxFloor(width, depth, { a: '#c6b8ee', b: '#2d1d86', grout: 'rgba(40,20,90,.18)', cover: 0.7 }),
    kerb(width, depth, 0x231458),
    ...rims(width, depth),
  );
  // Posts fill the corners, where the walls don't quite meet.
  for (const x of [-0.17, width + 0.17]) object.add(mesh(new THREE.BoxGeometry(0.3, WALL_H, 0.3), gloss(INDIGO, 0.6, 0.15), x, WALL_H / 2, -0.17));
  const windowX = width * ((middle + 0.5) / back);
  const moon = moonlight(windowX);
  const cameras = [0.35, width - 0.35].map((x) => securityCamera(x, x < 1 ? 1 : -1));
  object.add(moon.object, ...cameras.map((c) => c.object));
  return {
    object,
    background: 0x120a33,
    light: NIGHT,
    update(time) {
      moon.update(time);
      for (const c of cameras) c.update(time);
    },
  };
}

/**
 * From this share of the depth to the front, the left wall stays bare for the
 * open window of the night shift. It has room for the curtains too.
 */
const GETAWAY = 0.685;

/** The part of a wall that has bays and trim. The rest is bare. */
interface Run {
  from: number;
  to: number;
}

/** What hangs together in one bay. */
const PORTRAITS: Piece[][] = [['mona', 'skid'], ['general', 'pearl'], ['chef', 'swirl'], ['bowler', 'gothic'], ['pop', 'bellhop']];

const WIDE: Piece[] = ['supper', 'wave', 'touch'];

/** Three lights without shadows: pink and blue along the edges from behind, and a warm touch from the front. */
function rims(width: number, depth: number): THREE.Object3D[] {
  const from = (colour: number, strength: number, x: number, y: number, z: number) => {
    const l = new THREE.DirectionalLight(colour, strength);
    l.position.set(width / 2 + x, y, depth / 2 + z);
    l.target.position.set(width / 2, 0, depth / 2);
    return [l, l.target];
  };
  return [...from(0xff4fb4, 1.5, 10, 3.2, -5), ...from(0x5a7bff, 1.5, -10, 3.2, -5), ...from(0xffd9b8, 0.45, 3, 4, 10)];
}

// --- Walls ------------------------------------------------------------------

let artMaterial: THREE.MeshPhysicalMaterial | undefined;
let brightMaterial: THREE.MeshBasicMaterial | undefined;
/** Every picture, plaque and pane is cut from one big sheet, so they all cost one draw call. */
function sheets() {
  if (!artMaterial) {
    const map = canvasTexture(ART.size, ART.size, drawArt);
    artMaterial = new THREE.MeshPhysicalMaterial({ map, roughness: 0.55, clearcoat: 0.25, emissive: 0xffffff, emissiveMap: map, emissiveIntensity: 0.34 });
    brightMaterial = new THREE.MeshBasicMaterial({ map });
  }
  return { art: artMaterial, bright: brightMaterial! };
}

/** A flat piece of the sheet, `w` by `h` metres. */
function cutOut(piece: Piece, w: number, h: number, bright = false): THREE.Mesh {
  const [x, y, pw, ph] = PIECES[piece];
  const g = new THREE.PlaneGeometry(w, h);
  const { uv } = g.attributes;
  // Half a pixel in from the edge, so that the neighbours don't bleed in.
  for (let i = 0; i < uv.count; i++) uv.setXY(i, (x + 1 + uv.getX(i) * (pw - 2)) / ART.size, 1 - (y + 1 + (1 - uv.getY(i)) * (ph - 2)) / ART.size);
  const { art, bright: lit } = sheets();
  const m = mesh(g, bright ? lit : art, 0, 0, 0, false);
  m.receiveShadow = !bright;
  return m;
}

/** A wall that looks towards +z, cut into bays by pilasters. `fill` gives what hangs in each bay. */
function wall(length: number, bays: number, fill: (index: number, width: number) => THREE.Object3D, run?: Run): THREE.Group {
  const gold = metal(0xf2b33a, 0.25);
  const g = group(
    mesh(new THREE.BoxGeometry(length, WALL_H, 0.2), gloss(INDIGO, 0.6, 0.15), 0, WALL_H / 2, -0.12),
    // The cornice.
    mesh(new THREE.BoxGeometry(length, 0.13, 0.2), gloss(MARBLE, 0.4), 0, WALL_H - 0.06, 0.02),
    mesh(new THREE.BoxGeometry(length, 0.05, 0.14), gold, 0, WALL_H - 0.15, 0.01),
  );
  const { from, to } = run ?? { from: -length / 2, to: length / 2 };
  const [w, x] = [to - from, (from + to) / 2];
  g.add(
    mesh(new THREE.BoxGeometry(w, RAIL, 0.03), gloss(DEEP, 0.5, 0.3), x, RAIL / 2, 0),
    mesh(box(w, 0.075, 0.09, 0.03), gold, x, RAIL, 0.02),
    mesh(new THREE.BoxGeometry(w, 0.16, 0.07), gloss(0x120b52, 0.4, 0.5), x, 0.08, 0.01),
    mesh(new THREE.BoxGeometry(w, 0.025, 0.085), gold, x, 0.172, 0.01),
  );
  const bay = (to - from) / bays;
  for (let i = 0; i <= bays; i++) {
    const p = pilaster();
    // The outer ones stand half in the corner.
    p.position.set(from + i * bay + (i === 0 ? 0.24 : i === bays ? -0.24 : 0), 0, 0);
    g.add(p);
  }
  for (let i = 0; i < bays; i++) {
    const x = from + (i + 0.5) * bay;
    const inner = bay - 0.46;
    // A raised panel under the rail.
    const panel = group(mesh(box(inner - 0.2, 0.6, 0.03, 0.012), gloss(0x321c96, 0.5, 0.3), 0, 0.6, 0.015));
    for (const s of [-1, 1])
      panel.add(
        mesh(new THREE.BoxGeometry(inner - 0.16, 0.02, 0.02), gold, 0, 0.6 + s * 0.31, 0.025),
        mesh(new THREE.BoxGeometry(0.02, 0.64, 0.02), gold, s * (inner / 2 - 0.09), 0.6, 0.025),
      );
    panel.position.x = x;
    const hung = fill(i, inner);
    hung.position.x = x;
    if (hung.userData.toFloor) g.add(hung);
    else g.add(panel, hung);
  }
  return g;
}

/** Half a fluted column, flat against the wall. */
function pilaster(): THREE.Group {
  const stone = gloss(MARBLE, 0.35, 0.5);
  const gold = metal(0xf2b33a, 0.25);
  const shaft = mesh(flutedShaft(0.17, 0.155, WALL_H - 0.72, 14, -Math.PI / 2, Math.PI), stone, 0, 0.32, 0);
  return group(
    mesh(box(0.46, 0.2, 0.26, 0.025), stone, 0, 0.1, 0.05),
    mesh(lathe([[0.215, 0], [0.225, 0.04], [0.205, 0.08], [0.175, 0.1], [0.18, 0.13], [0, 0.13]], 28), stone, 0, 0.2, 0),
    shaft,
    mesh(new Ring(0.165, 0.017, 7, 28).rotateX(Math.PI / 2), gold, 0, WALL_H - 0.42, 0),
    mesh(lathe([[0.155, 0], [0.165, 0.05], [0.215, 0.13], [0.215, 0.15]], 28), stone, 0, WALL_H - 0.4, 0),
    mesh(box(0.46, 0.1, 0.26, 0.02), stone, 0, WALL_H - 0.2, 0.05),
  );
}

// --- Pictures ---------------------------------------------------------------

let washMaterial: THREE.MeshBasicMaterial | undefined;
/** Light from a picture lamp, spilling down the wall. */
function wash(w: number, h: number): THREE.Mesh {
  washMaterial ??= new THREE.MeshBasicMaterial({
    map: canvasTexture(128, 128, (c) => {
      const g = c.createRadialGradient(64, 30, 2, 64, 50, 64);
      g.addColorStop(0, 'rgba(255,190,150,.75)');
      g.addColorStop(0.5, 'rgba(220,110,220,.3)');
      g.addColorStop(1, 'rgba(120,60,255,0)');
      c.fillStyle = g;
      c.fillRect(0, 0, 128, 128);
    }),
    transparent: true,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
  });
  return mesh(new THREE.PlaneGeometry(w, h), washMaterial, 0, 0, 0, false);
}

/** A gold frame in three steps round a picture. */
function frame(w: number, h: number, thick = 0.09): THREE.Group {
  const gold = metal(0xf5b433, 0.24);
  const dull = metal(0xc77f1f, 0.35);
  const g = group();
  const ring = (grow: number, bar: number, deep: number, material: THREE.Material) => {
    const [a, b] = [w / 2 + grow, h / 2 + grow];
    for (const s of [-1, 1])
      g.add(
        mesh(box(a * 2 + bar * 2, bar, deep, bar * 0.3), material, 0, s * (b + bar / 2), deep / 2),
        mesh(box(bar, b * 2 + bar * 2, deep, bar * 0.3), material, s * (a + bar / 2), 0, deep / 2),
      );
  };
  ring(-0.01, thick * 0.32, 0.055, dull);
  ring(thick * 0.22, thick * 0.62, 0.1, gold);
  ring(thick * 0.78, thick * 0.3, 0.05, dull);
  // A boss on each corner.
  for (const x of [-1, 1])
    for (const y of [-1, 1]) {
      const boss = mesh(new Ball(thick * 0.55, 12, 8), gold, x * (w / 2 + thick * 0.5), y * (h / 2 + thick * 0.5), 0.085);
      boss.scale.z = 0.5;
      g.add(boss);
    }
  return g;
}

/** One or two pictures side by side, with lamps and plaques. Some hang slightly crooked. */
function paintings(bay: number, pieces: Piece[]): THREE.Group {
  const g = group();
  const wide = pieces.length === 1;
  const h = 1.2;
  const w = wide ? Math.min(2.1, bay - 0.25) : Math.min(0.9, (bay - 0.5) / 2);
  pieces.forEach((piece, i) => {
    const [, , pw, ph] = PIECES[piece];
    const tall = Math.min(h, (w * ph) / pw);
    const x = wide ? 0 : (i - 0.5) * (bay / 2 + 0.02);
    const y = 1.79;
    const picture = group(cutOut(piece, w, tall), frame(w, tall));
    picture.children[0].position.z = 0.03;
    picture.position.set(x, y, 0);
    picture.rotation.z = [0.012, -0.035, 0, 0.028, -0.015][(piece.length * 3 + i) % 5];
    const glow = wash(w + 0.9, tall + 1);
    glow.position.set(x, y + 0.05, -0.012);
    const plaque = cutOut(`${piece}Plaque` as Piece, 0.44, 0.11);
    plaque.position.set(x, RAIL + 0.066, 0.068);
    plaque.rotation.x = -0.35;
    g.add(glow, picture, lamp(x, y + tall / 2 + 0.13, wide ? 0.8 : 0.42), plaque);
  });
  return g;
}

function lamp(x: number, y: number, w: number): THREE.Group {
  const gold = metal(0xf2b33a, 0.25);
  const g = group(
    mesh(tube([[0, 0, 0], [0, 0.07, 0.08], [0, 0.07, 0.17], [0, 0.03, 0.2]], 0.012, 12, 6), gold),
    mesh(new Cylinder(0.032, 0.032, w, 12).rotateZ(Math.PI / 2), gold, 0, 0.03, 0.2),
    mesh(new Pill(0.02, w * 0.86, 3, 8).rotateZ(Math.PI / 2), warm(), 0, 0.01, 0.195, false),
  );
  g.position.set(x, y, 0);
  return g;
}
let warmLight: THREE.MeshBasicMaterial | undefined;
const warm = () => (warmLight ??= new THREE.MeshBasicMaterial({ color: 0xffe6b0 }));

// --- The monster ------------------------------------------------------------

/** A dinosaur in a slab of stone. It died as it lived: with one sock on. */
function fossil(bay: number): THREE.Group {
  const bone = gloss(0xfff0cf, 0.55, 0.2);
  const w = Math.min(2.3, bay - 0.1);
  const g = group(mesh(box(w, 1.3, 0.05, 0.02), gloss(0x6a3fc0, 0.85, 0.05), 0, 0, 0), frame(w, 1.3, 0.08));
  const part = group();
  const spine: [number, number, number][] = [[-1.02, 0.06, 0], [-0.8, -0.1, 0], [-0.52, -0.06, 0], [-0.22, 0.1, 0], [0.1, 0.17, 0], [0.34, 0.2, 0], [0.48, 0.34, 0], [0.62, 0.44, 0]];
  const curve = new THREE.CatmullRomCurve3(spine.map((p) => new THREE.Vector3(...p)));
  part.add(mesh(new THREE.TubeGeometry(curve, 50, 0.018, 7), bone));
  for (let i = 1; i < 21; i++) {
    const at = curve.getPointAt(i / 21);
    const k = Math.sin((i / 21) * Math.PI * 0.85);
    const knuckle = mesh(new Ball(0.022 + k * 0.022, 9, 7), bone, at.x, at.y, 0.01);
    const thorn = mesh(new THREE.ConeGeometry(0.016, 0.05 + k * 0.05, 6), bone, at.x, at.y + 0.05 + k * 0.015, 0);
    part.add(knuckle, thorn);
  }
  // Ribs.
  for (let i = 0; i < 6; i++) {
    const at = curve.getPointAt(0.5 + i * 0.052);
    const drop = 0.3 - Math.abs(i - 2.3) * 0.035;
    part.add(mesh(tube([[at.x, at.y, 0], [at.x + 0.045, at.y - drop * 0.5, 0.05], [at.x - 0.02, at.y - drop, 0.03]], 0.0155, 10, 6), bone));
  }
  // Bones with knobbly ends.
  const limb = (points: [number, number][], r = 0.024) => {
    for (let i = 0; i + 1 < points.length; i++) {
      const [[ax, ay], [bx, by]] = [points[i], points[i + 1]];
      const m = mesh(new Cylinder(r * 0.8, r * 0.8, Math.hypot(bx - ax, by - ay), 8), bone, (ax + bx) / 2, (ay + by) / 2, 0.03);
      m.rotation.z = Math.atan2(by - ay, bx - ax) - Math.PI / 2;
      part.add(m, mesh(new Ball(r * 1.5, 10, 8), bone, bx, by, 0.03));
    }
    part.add(mesh(new Ball(r * 1.6, 10, 8), bone, ...points[0], 0.03));
  };
  limb([[-0.16, 0.08], [-0.02, -0.16], [-0.16, -0.34], [-0.1, -0.5]], 0.032);
  limb([[-0.24, 0.06], [-0.3, -0.18], [-0.46, -0.32], [-0.44, -0.44]], 0.032);
  limb([[0.36, 0.12], [0.45, -0.02], [0.56, 0.04]], 0.018);
  for (const [x, y] of [[0.6, 0.075], [0.615, 0.035], [0.6, 0]]) limb([[0.56, 0.04], [x, y]], 0.009);
  for (const x of [-0.05, 0.02, 0.06]) limb([[-0.1, -0.5], [x, -0.535]], 0.013);
  // The sock.
  const knit = gloss(0xffffff, 0.8, 0.1);
  const red = gloss(0xf02a4a, 0.8, 0.1);
  for (let i = 0; i < 6; i++) part.add(mesh(new Cylinder(0.062, 0.062, 0.031, 14), i % 2 ? knit : red, -0.445, -0.32 - i * 0.03, 0.045));
  const foot = mesh(new Ball(1, 14, 10), knit, -0.38, -0.495, 0.05);
  foot.scale.set(0.125, 0.052, 0.06);
  const toe = mesh(new Ball(0.052, 12, 9), red, -0.29, -0.497, 0.05);
  part.add(foot, toe);
  // The skull: a big grin and an eye socket that looks surprised.
  const skull = group(
    mesh(box(0.42, 0.17, 0.09, 0.06), bone, 0.14, 0.05, 0),
    mesh(new Ball(0.125, 16, 12), bone, 0.0, 0.07, 0),
    mesh(box(0.36, 0.055, 0.07, 0.026), bone, 0.13, -0.125, 0),
    mesh(new Ball(0.052, 14, 10), gloss(0x22104f, 0.8, 0), 0.025, 0.09, 0.09, false),
    mesh(new Ball(0.018, 8, 6), gloss(0x22104f, 0.8, 0), 0.3, 0.085, 0.042, false),
  );
  skull.children[2].rotation.z = -0.17;
  for (let i = 0; i < 6; i++) {
    const tooth = mesh(new THREE.ConeGeometry(0.02, 0.06, 6), gloss(0xffffff, 0.3), 0.09 + i * 0.045, -0.055, 0.025);
    tooth.rotation.z = Math.PI;
    skull.add(tooth);
  }
  skull.position.set(0.68, 0.45, 0.04);
  skull.rotation.z = -0.06;
  skull.scale.setScalar(0.85);
  part.add(skull);
  part.position.set(0, -0.03, 0.05);
  part.scale.setScalar(Math.min(1.06, w / 2.2));
  g.add(part, lamp(0, 0.79, 0.9));
  const glow = wash(w + 0.6, 2.2);
  glow.position.z = -0.012;
  const plaque = cutOut('fossilPlaque', 0.56, 0.14);
  plaque.position.set(0, RAIL - 1.79 + 0.07, 0.068);
  plaque.rotation.x = -0.35;
  g.add(glow, plaque);
  g.position.y = 1.79;
  return g;
}

// --- The way out ------------------------------------------------------------

function wayOut(): THREE.Group {
  const gold = metal(0xf2b33a, 0.25);
  const door = gloss(0x7a1f86, 0.35, 0.6);
  const g = group(
    mesh(box(1.62, 2.14, 0.1, 0.03), gloss(MARBLE, 0.38), 0, 1.05, 0.01),
    mesh(new THREE.BoxGeometry(1.36, 2.0, 0.12), gloss(0x140a33, 0.6, 0.1), 0, 1.0, 0.01),
  );
  for (const s of [-1, 1]) {
    const leaf = group(mesh(box(0.655, 1.94, 0.06, 0.02), door, 0, 0.98, 0));
    for (const [y, h] of [[0.5, 0.62]]) leaf.add(mesh(box(0.46, h, 0.03, 0.015), gloss(0x942a9e, 0.35, 0.6), 0, y, 0.03));
    // A round window, and a push bar.
    leaf.add(
      mesh(new Cylinder(0.17, 0.17, 0.02, 28).rotateX(Math.PI / 2), gloss(0x5f86ff, 0.08, 1), 0, 1.46, 0.03),
      mesh(new Ring(0.17, 0.024, 8, 30), gold, 0, 1.46, 0.04),
      mesh(box(0.5, 0.05, 0.04, 0.02), gold, 0, 0.98, 0.075),
      mesh(new Cylinder(0.014, 0.014, 0.06, 8).rotateX(Math.PI / 2), gold, 0.2, 0.98, 0.05),
      mesh(new Cylinder(0.014, 0.014, 0.06, 8).rotateX(Math.PI / 2), gold, -0.2, 0.98, 0.05),
      mesh(new THREE.BoxGeometry(0.62, 0.13, 0.012), gold, 0, 0.09, 0.032),
    );
    leaf.position.set(s * 0.335, 0, 0.06);
    g.add(leaf);
  }
  const sign = group(mesh(box(0.98, 0.38, 0.1, 0.03), gloss(0x0c2a22, 0.4), 0, 0, 0.05), cutOut('exit', 0.9, 0.3, true));
  sign.children[1].position.z = 0.102;
  sign.position.set(0, 2.37, 0.02);
  const glow = wash(1.9, 1.3);
  glow.material = greenWash();
  glow.position.set(0, 2.3, -0.012);
  g.add(sign, glow);
  g.userData.toFloor = true;
  return g;
}
let green: THREE.MeshBasicMaterial | undefined;
function greenWash(): THREE.MeshBasicMaterial {
  green ??= Object.assign(washMaterial?.clone() ?? new THREE.MeshBasicMaterial(), {
    map: canvasTexture(64, 64, (c) => {
      const g = c.createRadialGradient(32, 32, 2, 32, 32, 32);
      g.addColorStop(0, 'rgba(60,255,170,.7)');
      g.addColorStop(1, 'rgba(60,255,170,0)');
      c.fillStyle = g;
      c.fillRect(0, 0, 64, 64);
    }),
    transparent: true,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
  });
  return green;
}

// --- The moon ---------------------------------------------------------------

const PANE = { w: 1.5, low: 1.14, high: 2.76 };

function highWindow(): THREE.Group {
  const stone = gloss(MARBLE, 0.38);
  const { w, low, high } = PANE;
  const h = high - low;
  // The arch: a square part, and half a circle on top.
  const arch = (grow: number) => {
    const s = new THREE.Shape();
    const r = w / 2 + grow;
    s.moveTo(-r, low - grow);
    s.lineTo(r, low - grow);
    s.lineTo(r, high - w / 2);
    s.absarc(0, high - w / 2, r, 0, Math.PI, false);
    s.closePath();
    return s;
  };
  const surround = new THREE.ExtrudeGeometry(arch(0.12), { depth: 0.07, bevelSize: 0.015, bevelThickness: 0.015, bevelSegments: 2, curveSegments: 24 });
  const sky = new THREE.ShapeGeometry(arch(0), 28);
  const [px, py, pw, ph] = PIECES.sky;
  const { position, uv } = sky.attributes;
  for (let i = 0; i < uv.count; i++) uv.setXY(i, (px + (position.getX(i) / w + 0.5) * pw) / ART.size, 1 - (py + ((high - position.getY(i)) / h) * ph) / ART.size);
  const g = group(mesh(surround, stone, 0, 0, -0.02), mesh(sky, sheets().bright, 0, 0, 0.068, false));
  const bar = gloss(0xffffff, 0.35);
  g.add(
    mesh(new THREE.BoxGeometry(0.045, h, 0.05), bar, 0, (low + high) / 2, 0.08),
    mesh(new THREE.BoxGeometry(w, 0.045, 0.05), bar, 0, high - w / 2, 0.08),
    mesh(new THREE.BoxGeometry(w, 0.035, 0.05), bar, 0, low + 0.44, 0.08),
    mesh(new Ring(w / 2 + 0.02, 0.03, 8, 32, Math.PI), metal(0xf2b33a, 0.25), 0, high - w / 2, 0.075),
    mesh(box(w + 0.46, 0.09, 0.3, 0.025), stone, 0, low - 0.08, 0.1),
  );
  return g;
}

/** The beam from the window: a patch on the floor, a shaft of light, and dust turning in it. */
function moonlight(x: number): { object: THREE.Group; update(time: number): void } {
  const patch = canvasTexture(256, 384, (c) => {
    c.filter = 'blur(5px)';
    c.fillStyle = '#fff';
    c.beginPath();
    c.moveTo(28, 24);
    c.lineTo(228, 24);
    c.lineTo(228, 250);
    c.arc(128, 250, 100, 0, Math.PI);
    c.closePath();
    c.fill();
    c.fillStyle = '#000';
    c.fillRect(121, 0, 14, 384);
    c.fillRect(0, 243, 256, 14);
    c.fillRect(0, 106, 256, 12);
  });
  // Corners on the floor: the light comes in slanting, and spreads.
  const near = 0.7;
  const far = 4.3;
  const slant = (z: number) => x + (z - near) * 0.42 + 0.25;
  const wide = (z: number) => 0.85 + (z - near) * 0.1;
  const sheet = (corners: [number, number, number][], uvs: number[]) => {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(corners.flat(), 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
    g.setAttribute('normal', new THREE.Float32BufferAttribute(corners.flatMap(() => [0, 1, 0]), 3));
    g.setIndex([0, 2, 1, 1, 2, 3]);
    return g;
  };
  const floor = moving(
    mesh(
      sheet([[slant(near) - wide(near), 0.006, near], [slant(near) + wide(near), 0.006, near], [slant(far) - wide(far), 0.006, far], [slant(far) + wide(far), 0.006, far]], [0, 1, 1, 1, 0, 0, 1, 0]),
      new THREE.MeshBasicMaterial({ map: patch, color: 0x86a0ff, transparent: true, opacity: 0.4, blending: THREE.AdditiveBlending, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 }),
      0, 0, 0, false,
    ),
    'moon',
  );
  floor.renderOrder = -1.5;

  const fade = canvasTexture(64, 64, (c) => {
    const across = c.createLinearGradient(0, 0, 64, 0);
    across.addColorStop(0, '#000');
    across.addColorStop(0.3, '#fff');
    across.addColorStop(0.7, '#fff');
    across.addColorStop(1, '#000');
    c.fillStyle = across;
    c.fillRect(0, 0, 64, 64);
    const down = c.createLinearGradient(0, 0, 0, 64);
    down.addColorStop(0, 'rgba(0,0,0,0)');
    down.addColorStop(1, 'rgba(0,0,0,1)');
    c.fillStyle = down;
    c.fillRect(0, 0, 64, 64);
  });
  const air = new THREE.MeshBasicMaterial({ map: fade, color: 0x8ea2ff, transparent: true, opacity: 0.17, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide });
  const shafts = [0, 0.5, 1].map((k) => {
    const y = PANE.low + (PANE.high - PANE.low) * (0.1 + k * 0.8);
    const z = near + (far - near) * (0.1 + k * 0.8);
    const half = PANE.w / 2;
    return mesh(sheet([[x - half, y, 0.08], [x + half, y, 0.08], [slant(z) - wide(z), 0.02, z], [slant(z) + wide(z), 0.02, z]], [0, 1, 1, 1, 0, 0, 1, 0]), air, 0, 0, 0, false);
  });

  const count = 46;
  const home = Array.from({ length: count }, (_, i) => {
    const h = (n: number) => Math.abs(Math.sin(i * 12.9898 + n * 78.233) * 43758.5453) % 1;
    return { a: h(1), b: h(2), c: h(3) };
  });
  const dots = new THREE.BufferAttribute(new Float32Array(count * 3), 3);
  const g = new THREE.BufferGeometry().setAttribute('position', dots);
  const dust = moving(
    new THREE.Points(g, new THREE.PointsMaterial({ color: 0xcfd8ff, size: 0.035, transparent: true, opacity: 0.75, blending: THREE.AdditiveBlending, depthWrite: false })),
    'dust',
  );
  dust.frustumCulled = false;
  return {
    object: group(floor, ...shafts, dust),
    update(time) {
      home.forEach(({ a, b, c }, i) => {
        // `k` runs down the beam, from the glass to the floor.
        const k = (a + time * 0.012 * (0.5 + b)) % 1;
        const z = 0.1 + k * (near + (far - near) * c);
        const high = PANE.low + (PANE.high - PANE.low) * c;
        dots.setXYZ(i, x + k * (slant(near + (far - near) * c) - x) + (b - 0.5) * 1.5 + Math.sin(time * 0.4 + i) * 0.1, Math.max(0.05, high * (1 - k) + Math.sin(time * 0.5 + i * 2) * 0.08), z);
      });
      dots.needsUpdate = true;
    },
  };
}

// --- Security ---------------------------------------------------------------

/** Up in the corner, looking round the room and missing everything. */
function securityCamera(x: number, side: number): { object: THREE.Group; update(time: number): void } {
  const pale = gloss(0xffffff, 0.3, 0.8);
  const dark = gloss(0x17122e, 0.2, 1);
  const red = new THREE.MeshBasicMaterial({ color: 0xff2a4a });
  const light = moving(mesh(new Ball(0.026, 10, 8), red, 0.075, 0.05, 0.17, false), 'light');
  const eye = moving(
    group(
      mesh(box(0.2, 0.17, 0.36, 0.05), pale),
      mesh(box(0.24, 0.035, 0.42, 0.015), gloss(0xffc93d), 0, 0.095, 0.03),
      mesh(new Cylinder(0.07, 0.075, 0.09, 18).rotateX(Math.PI / 2), dark, -0.01, -0.01, 0.2),
      mesh(new Ball(0.05, 14, 10), gloss(0x4a7bff, 0.05, 1), -0.01, -0.01, 0.225),
      light,
    ),
    'camera',
  );
  eye.position.set(0, 0, 0.12);
  const object = group(mesh(tube([[0, 0.3, -0.35], [0, 0.26, -0.05], [0, 0.08, 0.1]], 0.024, 12, 8), dark), eye);
  object.position.set(x + side * 0.12, 2.46, 0.42);
  return {
    object,
    update(time) {
      eye.rotation.set(0.5, side * (0.55 + Math.sin(time * 0.6 + x) * 0.5), 0, 'YXZ');
      light.visible = time % 1.2 < 0.7;
    },
  };
}
