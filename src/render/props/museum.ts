import * as THREE from 'three';
import type { Body } from '../../sim/world';
import { Ball, Cylinder, Pill, Ring, box, canvasTexture, gloss, group, lathe, mesh, metal, moving, tube } from '../materials';
import type { Animate, Builder } from './builder';

/**
 * Models for the museum at night, with the lasers and the guard's torch.
 * People, ducks and labels look towards the model's +z, except the duck,
 * which swims along +x so that it is seen from the side.
 */

const MARBLE = 0xf3edff;
const marble = () => gloss(MARBLE, 0.32, 0.6);
const shade = () => gloss(0xcfc4ee, 0.4, 0.4);
const brass = () => metal(0xf2b33a, 0.2);
const ink = () => gloss(0x120d18, 0.08, 1);

/** Glowing sheets that only add light. */
const glowing = (map: THREE.Texture, color: number, opacity = 1) =>
  new THREE.SpriteMaterial({ map, color, opacity, blending: THREE.AdditiveBlending, depthWrite: false, transparent: true });

/** Stretches a ball: the quickest way to a leaf, a wing or a foot. */
function blob(x: number, y: number, z: number, material: THREE.Material, at: [number, number, number], detail = 14): THREE.Mesh {
  const m = mesh(new Ball(1, detail, Math.round(detail * 0.7)), material, ...at);
  m.scale.set(x, y, z);
  return m;
}

// --- Marble -----------------------------------------------------------------

/** A shaft with hollows cut down it. */
export function flutedShaft(bottom: number, top: number, height: number, flutes = 14, from = 0, angle = Math.PI * 2): THREE.BufferGeometry {
  const steps = Math.round((flutes * 5 * angle) / (Math.PI * 2));
  const points = [[bottom, 0], [bottom * 0.99, height * 0.3], [top * 1.02, height * 0.75], [top, height]].map(([x, y]) => new THREE.Vector2(x, y));
  const g = new THREE.LatheGeometry(points, steps, from, angle);
  const p = g.attributes.position;
  for (let i = 0; i < p.count; i++) {
    const a = Math.atan2(p.getX(i), p.getZ(i));
    const k = 1 - 0.13 * Math.abs(Math.sin((a * flutes) / 2)) ** 0.8;
    p.setX(i, p.getX(i) * k);
    p.setZ(i, p.getZ(i) * k);
  }
  g.computeVertexNormals();
  return g;
}

function pillarModel(b: Body): THREE.Group {
  // Cut to the height of a player, so that a hat and a pair of brows still show over it.
  const h = 1.35;
  const r = b.r;
  const wide = r * 1.86;
  const lift = 0.27;
  const base: [number, number][] = [
    [r * 0.95, 0.1], [r * 1.0, 0.14], [r * 0.95, 0.18], [r * 0.84, 0.2], [r * 0.82, 0.215], [r * 0.88, 0.235], [r * 0.84, 0.265], [r * 0.7, 0.29], [0, 0.29],
  ];
  const head: [number, number][] = [
    [r * 0.66, h - 0.24], [r * 0.72, h - 0.22], [r * 0.66, h - 0.2], [r * 0.7, h - 0.17], [r * 0.88, h - 0.1], [r * 0.9, h - 0.085], [0, h - 0.085],
  ];
  const g = group(
    mesh(box(wide, 0.11, wide, 0.025), marble(), 0, 0.055, 0),
    mesh(lathe(base, 36), marble()),
    mesh(flutedShaft(r * 0.76, r * 0.67, h - lift - 0.2), marble(), 0, lift, 0),
    mesh(lathe(head, 36), marble()),
    mesh(box(wide * 0.98, 0.1, wide * 0.98, 0.025), marble(), 0, h - 0.045, 0),
    mesh(new Ring(r * 0.71, 0.017, 8, 32).rotateX(Math.PI / 2), brass(), 0, h - 0.215, 0),
    // A round cap in gold, because the top is what the camera sees most of.
    mesh(lathe([[r * 0.74, 0], [r * 0.74, 0.02], [r * 0.66, 0.035], [r * 0.6, 0.02], [0, 0.02]], 36), brass(), 0, h, 0),
    mesh(lathe([[r * 0.58, 0], [r * 0.52, 0.045], [r * 0.3, 0.085], [0, 0.1]], 32), marble(), 0, h + 0.01, 0),
  );
  // Scrolls on the four corners of the capital.
  for (const x of [-1, 1])
    for (const z of [-1, 1]) {
      const scroll = mesh(new Cylinder(0.062, 0.062, 0.06, 14).rotateX(Math.PI / 2), marble(), x * r * 0.68, h - 0.145, z * r * 0.68);
      const eye = mesh(new Ball(0.026, 8, 6), brass(), 0, 0, 0.03);
      scroll.add(eye);
      scroll.rotation.y = Math.atan2(x, z);
      g.add(scroll);
    }
  return g;
}

function plinthModel(b: Body): THREE.Group {
  const w = b.hx * 2;
  const d = b.hy * 2;
  const h = b.h;
  const g = group(
    mesh(box(w, 0.09, d, 0.02), marble(), 0, 0.045, 0),
    mesh(box(w * 0.92, 0.06, d * 0.92, 0.025), marble(), 0, 0.115, 0),
    mesh(box(w * 0.8, h - 0.2, d * 0.8, 0.02), marble(), 0, h / 2, 0),
    mesh(box(w * 0.88, 0.05, d * 0.88, 0.02), marble(), 0, h - 0.115, 0),
    mesh(box(w, 0.09, d, 0.025), marble(), 0, h - 0.045, 0),
    mesh(box(w * 0.82, 0.018, d * 0.82, 0.008), brass(), 0, h - 0.147, 0),
  );
  // Velvet on top, sunk a little, so that whatever stands here is framed.
  g.add(mesh(box(w * 0.78, 0.012, d * 0.78, 0.006), gloss(0x7a2bd6, 0.85, 0), 0, h - 0.002, 0));
  for (const side of [0, 1, 2, 3]) {
    const long = side % 2 ? w : d;
    const across = side % 2 ? d : w;
    const face = group(mesh(box(across * 0.44, 0.15, 0.02, 0.008), brass(), 0, 0.5, 0));
    for (const [y, k] of [[0.535, 0.3], [0.505, 0.34], [0.475, 0.2]])
      face.add(mesh(new THREE.BoxGeometry(across * k, 0.011, 0.004), gloss(0x7a4a10, 0.6, 0), 0, y, 0.01, false));
    const turn = group(face);
    face.position.z = long * 0.4;
    turn.rotation.y = (side * Math.PI) / 2;
    g.add(turn);
  }
  return g;
}

// --- The golden duck --------------------------------------------------------

let gold: THREE.MeshPhysicalMaterial | undefined;
/** Real gold goes black in a dark room, so this one carries a little light of its own. */
const duckGold = () =>
  (gold ??= new THREE.MeshPhysicalMaterial({
    color: 0xffb81f, metalness: 0.92, roughness: 0.13, clearcoat: 1, clearcoatRoughness: 0.06, emissive: 0xb85a00, emissiveIntensity: 0.3,
  }));

let sparkle: { star: THREE.SpriteMaterial; halo: THREE.SpriteMaterial } | undefined;
function sparkles() {
  if (sparkle) return sparkle;
  const star = canvasTexture(128, 128, (c) => {
    c.translate(64, 64);
    const g = c.createRadialGradient(0, 0, 0, 0, 0, 30);
    g.addColorStop(0, 'rgba(255,255,255,1)');
    g.addColorStop(1, 'rgba(255,220,120,0)');
    c.fillStyle = g;
    c.fillRect(-64, -64, 128, 128);
    c.fillStyle = '#fff';
    c.beginPath();
    for (let i = 0; i < 8; i++) {
      const r = i % 2 ? 7 : 62;
      c.lineTo(Math.cos((i * Math.PI) / 4) * r, Math.sin((i * Math.PI) / 4) * r);
    }
    c.fill();
  });
  const halo = canvasTexture(128, 128, (c) => {
    const g = c.createRadialGradient(64, 64, 4, 64, 64, 64);
    g.addColorStop(0, 'rgba(255,255,255,.9)');
    g.addColorStop(0.45, 'rgba(255,255,255,.32)');
    g.addColorStop(1, 'rgba(255,255,255,0)');
    c.fillStyle = g;
    c.fillRect(0, 0, 128, 128);
  });
  return (sparkle = { star: glowing(star, 0xfff2c0), halo: glowing(halo, 0xffb03a, 1) });
}

const AT = new THREE.Vector3();
const AWAY = new THREE.Vector3();

function duckBody(): THREE.BufferGeometry {
  const g = new Ball(1, 36, 26);
  const p = g.attributes.position;
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i);
    const y = p.getY(i);
    const back = Math.max(0, -x);
    const front = Math.max(0, x);
    // The tail narrows and turns up, the breast is full, and the underside is flat.
    const up = back ** 2.4 * 0.17 + front ** 2 * 0.025;
    p.setXYZ(i, x * 0.235, Math.max(0.004, 0.142 + y * 0.142 * (1 - back ** 3 * 0.55) + up), p.getZ(i) * 0.178 * (1 - back ** 2 * 0.5));
  }
  g.computeVertexNormals();
  return g;
}

function goldenDuckModel(): THREE.Group {
  const skin = duckGold();
  const bill = gloss(0xff5a0a, 0.16, 1);
  const duck = group(
    mesh(duckBody(), skin),
    blob(0.128, 0.124, 0.122, skin, [0.085, 0.362, 0], 28),
    // Two halves of a bill, open in a smile.
    blob(0.075, 0.02, 0.07, bill, [0.2, 0.355, 0], 18),
    blob(0.058, 0.016, 0.054, bill, [0.19, 0.328, 0], 16),
  );
  duck.children[2].rotation.z = 0.16;
  duck.children[3].rotation.z = -0.2;
  // A curl on the head.
  duck.add(mesh(tube([[0.07, 0.47, 0], [0.045, 0.505, 0], [0.01, 0.5, 0], [0.012, 0.48, 0]], 0.012, 12, 7), skin));
  for (const s of [-1, 1]) {
    const wing = blob(0.115, 0.075, 0.034, skin, [-0.035, 0.185, s * 0.168], 18);
    wing.rotation.set(s * 0.22, s * -0.16, -0.42);
    const tip = blob(0.06, 0.03, 0.022, skin, [-0.135, 0.24, s * 0.158], 12);
    tip.rotation.z = -0.65;
    duck.add(wing, tip);
    const eye = group(
      blob(0.03, 0.034, 0.016, gloss(0xffffff, 0.12, 1), [0, 0, 0], 14),
      blob(0.019, 0.024, 0.012, ink(), [0.004, 0, 0.01], 12),
      blob(0.007, 0.007, 0.005, gloss(0xffffff, 0.2, 1), [0.009, 0.01, 0.021], 6),
    );
    eye.position.set(0.158, 0.4, s * 0.09);
    eye.rotation.y = s > 0 ? 0.75 : Math.PI - 0.75;
    if (s < 0) eye.scale.x = -1;
    duck.add(eye);
  }
  duck.rotation.y = -0.35;
  duck.position.x = -0.015;

  const { star, halo } = sparkles();
  const glow = moving(new THREE.Sprite(halo), 'halo');
  glow.position.y = 0.46;
  // Always behind the duck, wherever the camera is, so that it never washes the gold out.
  glow.onBeforeRender = (_r, _s, camera) => {
    glow.matrixWorld.multiplyMatrices(g.matrixWorld, glow.matrix);
    const at = AT.setFromMatrixPosition(glow.matrixWorld);
    at.add(AWAY.setFromMatrixPosition(camera.matrixWorld).sub(at).setLength(-0.32));
    glow.matrixWorld.setPosition(at);
  };
  const stars = ([[0.13, 0.47, 0.1], [-0.17, 0.33, 0.12], [0.06, 0.2, 0.2], [-0.08, 0.3, 0.2]] as const).map((at, i) => {
    const s = moving(new THREE.Sprite(star), `sparkle${i}`);
    s.position.fromArray(at);
    s.renderOrder = 2;
    return s;
  });
  const g = group(duck, glow, ...stars);
  g.userData.animate = ((time) => {
    glow.scale.setScalar(1.15 + Math.sin(time * 2.1) * 0.07);
    stars.forEach((s, i) => {
      const k = Math.max(0, Math.sin(time * 1.7 + i * 1.9)) ** 6;
      s.scale.setScalar(0.001 + k * 0.3);
      s.material.rotation = 0.2;
    });
  }) satisfies Animate;
  return g;
}

// --- Vase -------------------------------------------------------------------

let porcelain: THREE.MeshPhysicalMaterial | undefined;
function vaseArt(): THREE.MeshPhysicalMaterial {
  if (porcelain) return porcelain;
  const map = canvasTexture(1024, 512, (c) => {
    const blue = '#1f43c8';
    c.fillStyle = '#fbfaff';
    c.fillRect(0, 0, 1024, 512);
    c.fillStyle = c.strokeStyle = blue;
    c.lineWidth = 7;
    // Bands, from the lip down to the foot.
    for (const [y, h] of [[0, 22], [96, 8], [112, 20], [372, 20], [400, 8], [486, 26]]) c.fillRect(0, y, 1024, h);
    // A frill on the neck and petals round the foot.
    for (let i = 0; i < 16; i++) {
      c.beginPath();
      c.arc(32 + i * 64, 30, 24, 0, Math.PI);
      c.stroke();
      c.beginPath();
      c.ellipse(32 + i * 64, 480, 21, 62, 0, Math.PI, 0);
      c.fill();
    }
    // Four socks, with a curl of cloud between them.
    for (let i = 0; i < 4; i++) {
      c.save();
      c.translate(128 + i * 256, 250);
      c.lineJoin = c.lineCap = 'round';
      const sock = new Path2D('M-38 -92 L24 -92 L22 12 Q30 28 66 38 Q92 48 82 74 Q72 92 36 88 L-14 84 Q-46 78 -42 36 Z');
      c.fillStyle = '#fff';
      c.fill(sock);
      c.save();
      c.clip(sock);
      c.fillStyle = blue;
      for (const y of [-92, -58, -24, 10]) c.fillRect(-60, y, 120, 17);
      c.beginPath();
      c.arc(82, 66, 36, 0, 7);
      c.arc(-46, 78, 34, 0, 7);
      c.fill();
      c.restore();
      c.lineWidth = 9;
      c.stroke(sock);
      c.lineWidth = 7;
      c.beginPath();
      c.arc(128, -10, 24, 0.4, 5.4);
      c.moveTo(128, 32);
      c.quadraticCurveTo(100, 44, 104, 70);
      c.moveTo(128, 32);
      c.quadraticCurveTo(156, 44, 152, 70);
      c.stroke();
      c.restore();
    }
  });
  map.wrapS = THREE.RepeatWrapping;
  porcelain = new THREE.MeshPhysicalMaterial({ map, roughness: 0.14, clearcoat: 1, clearcoatRoughness: 0.08 });
  return porcelain;
}

function vaseModel(): THREE.Group {
  const outline: [number, number][] = [
    [0.1, 0], [0.108, 0.015], [0.1, 0.035], [0.115, 0.08], [0.16, 0.19], [0.192, 0.3], [0.196, 0.36], [0.178, 0.42], [0.125, 0.475], [0.088, 0.51], [0.082, 0.545], [0.1, 0.585], [0.138, 0.615],
  ];
  const pot = lathe(outline, 40);
  // Lay the picture on by height, not by point, so that it isn't squashed.
  const { position, uv } = pot.attributes;
  for (let i = 0; i < uv.count; i++) uv.setY(i, position.getY(i) / 0.615);
  const g = group(
    mesh(pot, vaseArt()),
    mesh(new Ring(0.135, 0.011, 8, 36).rotateX(Math.PI / 2), brass(), 0, 0.614, 0),
    // From the top down, so that it faces inwards.
    mesh(lathe([[0.133, 0.066], [0.097, 0.034], [0.082, 0]], 32), gloss(0x16245e, 0.5, 0.2), 0, 0.547, 0),
    mesh(new THREE.CircleGeometry(0.084, 24).rotateX(-Math.PI / 2), gloss(0x0b1130, 0.9, 0), 0, 0.55, 0),
  );
  for (const s of [-1, 1]) g.add(mesh(tube([[s * 0.09, 0.565, 0], [s * 0.165, 0.565, 0], [s * 0.18, 0.49, 0], [s * 0.145, 0.44, 0]], 0.014, 16, 8), gloss(0x1f43c8, 0.14, 1)));
  return g;
}

// --- Bust and armour --------------------------------------------------------

/** The outline of a bean from `low` to `high`, a bit narrower at the top. */
function beanPoints(r: number, low: number, high: number, from = -1, to = 9): [number, number][] {
  const width = (y: number) => {
    const out = y < low + r ? low + r - y : y > high - r ? y - high + r : 0;
    return Math.sqrt(Math.max(0, r * r - out * out)) * (1 - 0.05 * ((y - low) / (high - low)));
  };
  const [bottom, top] = [Math.max(low, from), Math.min(high, to)];
  // Closer together near the ends, where the outline turns quickest.
  return Array.from({ length: 27 }, (_, i): [number, number] => {
    const y = (bottom + top) / 2 - (Math.cos((i / 26) * Math.PI) * (top - bottom)) / 2;
    return [width(y), y];
  });
}

function bustModel(): THREE.Group {
  const stone = marble();
  const g = group(
    mesh(lathe([[0.17, 0], [0.175, 0.02], [0.165, 0.045], [0.12, 0.06], [0.1, 0.09], [0.12, 0.115], [0, 0.12]], 32), gloss(0x3a2a8c, 0.2, 0.9)),
    mesh(new Ring(0.122, 0.011, 8, 28).rotateX(Math.PI / 2), brass(), 0, 0.118, 0),
    mesh(lathe([[0, 0.1], [0.13, 0.12], ...beanPoints(0.186, 0.02, 0.575, 0.16)], 36), stone),
  );
  for (const s of [-1, 1]) {
    g.add(
      blob(0.066, 0.07, 0.05, stone, [s * 0.072, 0.425, 0.142], 18),
      // Carved pupils: small dark hollows keep the stare readable from far off.
      blob(0.025, 0.029, 0.01, gloss(0x4a3a8c, 0.6, 0.1), [s * 0.07, 0.42, 0.191], 12),
    );
    const brow = mesh(new Pill(0.013, 0.075, 3, 8), stone, s * 0.078, 0.503, 0.158);
    brow.rotation.set(0.2, 0, Math.PI / 2 + s * 0.3);
    // A moustache worth a statue, curled at the tips.
    const curl: [number, number, number][] = [[0, 0.335, 0.2], [s * 0.05, 0.325, 0.215], [s * 0.11, 0.32, 0.192], [s * 0.15, 0.35, 0.158], [s * 0.138, 0.382, 0.155]];
    g.add(brow, mesh(tube(curl, 0.02, 18, 8), stone), blob(0.044, 0.027, 0.026, stone, [s * 0.045, 0.328, 0.208], 12), blob(0.022, 0.022, 0.02, stone, [s * 0.137, 0.384, 0.155], 10));
    // Laurel, open at the brow.
    for (let i = 0; i < 7; i++) {
      const a = s * (0.32 + i * 0.4);
      for (const up of [-1, 1]) {
        const leaf = blob(0.017, 0.045, 0.009, brass(), [0, 0, 0], 8);
        leaf.rotation.set(up * 0.25, 0, s * (up > 0 ? 0.75 : 2.1));
        const turn = group(leaf);
        const r = 0.168;
        turn.position.set(Math.sin(a) * r, 0.51 + up * 0.012 - i * 0.004, Math.cos(a) * r);
        turn.rotation.y = a;
        g.add(turn);
      }
    }
  }
  g.add(blob(0.03, 0.01, 0.012, gloss(0x4a3a8c, 0.6, 0.1), [0, 0.287, 0.182], 10));
  // A toga thrown over one shoulder.
  for (let i = 0; i < 3; i++) {
    const fold = mesh(new Ring(0.186 - i * 0.004, 0.017, 7, 36), i === 1 ? shade() : stone, 0, 0.225 - i * 0.03, 0);
    fold.rotation.set(Math.PI / 2, 0.36, 0);
    g.add(fold);
  }
  return g;
}

function armourModel(b: Body): THREE.Group {
  const steel = metal(0xcdd3ea, 0.24);
  const dark = metal(0x7f86ad, 0.34);
  const trim = brass();
  const red = gloss(0xf02a4a, 0.55, 0.3);
  const g = group(
    // Breastplate, a skirt of plates, and the helmet.
    mesh(lathe(beanPoints(0.235, 0.24, 1.22, 0.46, 0.8), 36), steel),
    mesh(lathe([[0, 0.25], [0.15, 0.26], [0.22, 0.33], [0.262, 0.34], [0.258, 0.42], [0.246, 0.425], [0.25, 0.5], [0.236, 0.52]], 36), dark),
    mesh(new Ring(0.24, 0.017, 8, 36).rotateX(Math.PI / 2), trim, 0, 0.525, 0),
    mesh(lathe(beanPoints(0.232, 0.24, 1.22, 0.74, 1.03), 36), gloss(0x0d0a1c, 0.5, 0.2)),
    mesh(lathe([[0.246, 0.72], [0.262, 0.735], [0.262, 0.76], [0.256, 0.8], [0.238, 0.81]], 36), steel),
    mesh(lathe(beanPoints(0.254, 0.24, 1.25, 1.0), 36), steel),
    mesh(new Ring(0.257, 0.015, 8, 36).rotateX(Math.PI / 2), trim, 0, 1.0, 0),
    mesh(new Ring(0.262, 0.013, 8, 36).rotateX(Math.PI / 2), trim, 0, 0.748, 0),
    mesh(box(0.045, 0.27, 0.03, 0.012), trim, 0, 0.88, 0.25),
  );
  // The back and sides of the helmet close the gap that the eyes look through.
  const cheek = new THREE.LatheGeometry([new THREE.Vector2(0.251, 0.78), new THREE.Vector2(0.253, 0.9), new THREE.Vector2(0.253, 1.01)], 26, 1.05, Math.PI * 2 - 2.1);
  g.add(mesh(cheek, steel));
  // A crest along the top, with a plume that falls backwards.
  g.add(mesh(tube([[0, 1.06, 0.225], [0, 1.2, 0.15], [0, 1.262, 0], [0, 1.2, -0.15]], 0.017, 20, 7), trim));
  g.add(mesh(new Cylinder(0.022, 0.034, 0.08, 10), trim, 0, 1.28, -0.02));
  for (let i = 0; i < 9; i++) {
    const k = i / 8;
    const fat = 0.05 + Math.sin(k * 2.6) * 0.035;
    const feather = blob(fat * 0.8, fat * 1.05, fat * 1.15, red, [0, 1.33 + Math.sin(k * 2.7) * 0.105 - k * k * 0.15, -0.0 - k * 0.27], 12);
    g.add(feather);
  }
  for (const s of [-1, 1]) {
    g.add(
      // Boots with striped socks showing: even knights play in socks.
      mesh(new Cylinder(0.075, 0.07, 0.17, 14), dark, s * 0.115, 0.23, 0),
      mesh(new Cylinder(0.078, 0.078, 0.035, 14), gloss(0xffffff, 0.7, 0.1), s * 0.115, 0.145, 0),
      mesh(new Cylinder(0.078, 0.078, 0.03, 14), red, s * 0.115, 0.115, 0),
      blob(0.09, 0.066, 0.135, steel, [s * 0.12, 0.06, 0.045], 16),
      mesh(new Ring(0.078, 0.013, 6, 18).rotateX(Math.PI / 2), trim, s * 0.115, 0.17, 0),
      blob(0.095, 0.085, 0.1, steel, [s * 0.235, 0.67, 0], 16),
      blob(0.075, 0.05, 0.085, dark, [s * 0.262, 0.615, 0.005], 14),
    );
  }
  const hinge = (s: number) => mesh(new Cylinder(0.036, 0.036, 0.03, 14).rotateZ(Math.PI / 2), trim, s * 0.255, 0.9, 0.02);
  g.add(hinge(-1), hinge(1));
  // Right hand: a mop instead of a halberd. Left hand: a shield with a sock on it.
  const cotton = gloss(0xfff6e0, 0.85, 0);
  g.add(
    mesh(tube([[0.25, 0.63, 0], [0.31, 0.53, 0.07], [0.29, 0.52, 0.15]], 0.045, 12, 10), steel),
    blob(0.062, 0.06, 0.062, steel, [0.285, 0.53, 0.165], 14),
    mesh(new Cylinder(0.015, 0.015, 1.12, 8), gloss(0xc4632c, 0.4), 0.285, 0.58, 0.17),
    mesh(new Cylinder(0.05, 0.04, 0.07, 12), red, 0.285, 1.15, 0.17),
  );
  for (let i = 0; i < 9; i++) {
    const a = i * 2.4;
    const r = i ? 0.05 : 0;
    const strand = mesh(new Pill(0.02, 0.13, 3, 7), cotton, 0.285 + Math.cos(a) * r, 1.23 - r * 0.6, 0.17 + Math.sin(a) * r);
    strand.rotation.set(Math.sin(a) * 0.55, 0, -Math.cos(a) * 0.55);
    g.add(strand);
  }
  const board = new THREE.Shape();
  board.moveTo(-0.13, 0.14);
  board.quadraticCurveTo(0, 0.18, 0.13, 0.14);
  board.quadraticCurveTo(0.15, -0.07, 0, -0.18);
  board.quadraticCurveTo(-0.15, -0.07, -0.13, 0.14);
  const plate = (depth: number, material: THREE.Material, scale: number, z: number) => {
    const m = mesh(new THREE.ExtrudeGeometry(board, { depth, bevelSize: 0.008, bevelThickness: 0.008, bevelSegments: 2, curveSegments: 8 }), material, 0, 0, z);
    m.scale.set(scale, scale, 1);
    return m;
  };
  const badge = group(
    mesh(box(0.05, 0.12, 0.014, 0.006), gloss(0xffffff), -0.018, 0.03, 0.045),
    mesh(box(0.05, 0.022, 0.018, 0.006), red, -0.018, 0.075, 0.045),
    mesh(box(0.05, 0.022, 0.018, 0.006), red, -0.018, 0.03, 0.045),
    mesh(box(0.1, 0.05, 0.014, 0.02), gloss(0xffffff), 0.008, -0.035, 0.045),
    mesh(box(0.035, 0.05, 0.018, 0.016), red, 0.045, -0.035, 0.045),
  );
  const shield = group(plate(0.02, trim, 1, 0), plate(0.02, gloss(0x2f4fe6, 0.25, 0.9), 0.84, 0.016), badge);
  shield.position.set(-0.2, 0.5, 0.215);
  shield.rotation.set(-0.12, -0.42, 0.06);
  g.add(shield);

  // Somebody is in there.
  const eyes = [-1, 1].map((s) => {
    const eye = group(blob(0.074, 0.074, 0.05, gloss(0xffffff, 0.12, 1), [0, 0, 0], 18), blob(0.034, 0.038, 0.016, ink(), [0, 0, 0.043], 14));
    eye.add(blob(0.011, 0.011, 0.006, gloss(0xffffff, 0.2, 1), [0.012, 0.016, 0.058], 6));
    eye.position.set(s * 0.095, 0.9, 0.2);
    eye.rotation.y = s * 0.3;
    return moving(eye, 'eye');
  });
  g.add(...eyes);
  g.userData.animate = ((time, _dt, speed) => {
    const t = time + b.id * 1.37;
    // Mostly it stands still like a good exhibit, and now and then it looks round.
    const look = speed > 0.4 ? 0 : Math.round(Math.sin(t * 0.9)) * 0.38;
    const blink = t % 3.7 < 0.13 ? 0.1 : 1;
    eyes.forEach((e, i) => {
      e.rotation.y += ((i ? 0.3 : -0.3) + look - e.rotation.y) * 0.2;
      e.scale.set(1, blink * (speed > 0.4 ? 1.2 : 1), 1);
    });
  }) satisfies Animate;
  return g;
}

// --- Cases, seats and barriers ----------------------------------------------

let caseGlass: THREE.MeshPhysicalMaterial | undefined;
let caseLabel: THREE.MeshPhysicalMaterial | undefined;

function glassCaseModel(b: Body): THREE.Group {
  const w = b.hx * 2;
  const d = b.hy * 2;
  const low = 0.6;
  const wood = gloss(0x4a2bb0, 0.28, 0.8);
  const trim = brass();
  const g = group(
    mesh(box(w * 0.96, 0.08, d * 0.94, 0.02), gloss(0x1d1450, 0.4), 0, 0.04, 0),
    mesh(box(w * 0.92, low - 0.12, d * 0.9, 0.025), wood, 0, low / 2, 0),
    mesh(box(w, 0.07, d, 0.02), wood, 0, low - 0.035, 0),
    mesh(box(w * 0.95, 0.02, d * 0.93, 0.008), trim, 0, 0.09, 0),
    mesh(box(w * 0.98, 0.018, d * 0.98, 0.008), trim, 0, low + 0.004, 0),
    mesh(box(w * 0.9, 0.014, d * 0.88, 0.006), gloss(0xf5387f, 0.9, 0), 0, low + 0.012, 0),
  );
  // Gold edges: glass alone would vanish from the game's camera.
  const gx = w * 0.47;
  const gz = d * 0.46;
  const top = b.h - 0.012;
  const rail = 0.011;
  for (const s of [-1, 1]) {
    for (const t of [-1, 1]) g.add(mesh(new THREE.BoxGeometry(rail * 2, top - low, rail * 2), trim, s * gx, (top + low) / 2, t * gz));
    g.add(
      mesh(new THREE.BoxGeometry(gx * 2 + rail * 2, rail * 2, rail * 2), trim, 0, top, s * gz),
      mesh(new THREE.BoxGeometry(rail * 2, rail * 2, gz * 2), trim, s * gx, top, 0),
    );
  }
  caseGlass ??= new THREE.MeshPhysicalMaterial({ color: 0xbfe6ff, transparent: true, opacity: 0.17, roughness: 0.04, clearcoat: 1, depthWrite: false });
  g.add(mesh(new THREE.BoxGeometry(gx * 2, top - low - 0.01, gz * 2), caseGlass, 0, (top + low) / 2, 0, false));
  // Two streaks of light painted on the lid, as on any good cartoon window.
  const streak = new THREE.PlaneGeometry(0.06, gz * 1.5).rotateX(-Math.PI / 2);
  for (const [x, k] of [[gx * 0.55, 1], [gx * 0.72, 0.5]]) {
    const s = mesh(streak, caseGlass, x, top + 0.003, 0, false);
    s.rotation.y = -0.5;
    s.scale.x = k;
    g.add(s);
  }
  g.add(relicSock(low + 0.02));

  caseLabel ??= new THREE.MeshPhysicalMaterial({
    roughness: 0.35,
    clearcoat: 0.5,
    map: canvasTexture(512, 192, (c) => {
      c.fillStyle = '#ffc93d';
      c.fillRect(0, 0, 512, 192);
      c.strokeStyle = c.fillStyle = '#3a1c5c';
      c.lineWidth = 8;
      c.strokeRect(14, 14, 484, 164);
      c.textAlign = 'center';
      c.font = '900 62px "Bowlby One", "Arial Black", sans-serif';
      c.fillText('DO NOT SNIFF', 256, 92, 440);
      c.font = '700 36px Figtree, Arial, sans-serif';
      c.fillText('Sock, left. About 900 BC.', 256, 146, 440);
    }),
  });
  g.add(mesh(new THREE.PlaneGeometry(w * 0.56, w * 0.21), caseLabel, 0, 0.33, d * 0.45 + 0.003, false));
  return g;
}

/** A sock from the dawn of time, on gold pins. It has holes, a patch and a smell. */
function relicSock(y: number): THREE.Group {
  const wool = gloss(0xe9cf9a, 0.95, 0);
  const band = gloss(0xc8503a, 0.95, 0);
  const g = group(
    mesh(lathe([[0.17, 0], [0.17, 0.02], [0.15, 0.035], [0, 0.035]], 28), marble()),
    mesh(new Cylinder(0.008, 0.008, 0.14, 6), brass(), -0.06, 0.08, 0),
    mesh(new Cylinder(0.008, 0.008, 0.1, 6), brass(), 0.09, 0.07, 0),
  );
  // A leg of rings, each slightly out of line, then a heel, a foot and a bald toe.
  for (let i = 0; i < 8; i++) {
    const striped = i === 4 || i === 6;
    g.add(mesh(new Cylinder(striped ? 0.073 : 0.07, 0.068, 0.034, 16), striped ? band : wool, -0.075 + Math.sin(i * 2.3) * 0.004, 0.185 + i * 0.031, 0));
  }
  const foot = mesh(new Pill(0.066, 0.13, 6, 16).rotateZ(Math.PI / 2), wool, 0.02, 0.145, 0);
  g.add(
    foot,
    mesh(new Ring(0.066, 0.015, 7, 20).rotateX(Math.PI / 2), wool, -0.075, 0.42, 0),
    mesh(new Cylinder(0.06, 0.06, 0.004, 16), gloss(0x24140f, 1, 0), -0.075, 0.422, 0),
    blob(0.07, 0.07, 0.07, band, [-0.082, 0.142, 0], 16),
    blob(0.056, 0.069, 0.069, band, [0.105, 0.145, 0], 16),
    // The big toe has worn right through.
    blob(0.036, 0.036, 0.036, gloss(0xffa98a, 0.4, 0.4), [0.152, 0.16, 0.014], 12),
    blob(0.022, 0.006, 0.018, gloss(0x24140f, 1, 0), [0.035, 0.209, 0.012], 10),
  );
  const patch = mesh(box(0.06, 0.05, 0.012, 0.005), gloss(0x3f8cf2, 0.9, 0), 0.02, 0.15, 0.064);
  patch.rotation.set(-0.15, 0, 0.2);
  g.add(patch);
  // The smell, in glorious green.
  const reek = gloss(0x86f04a, 0.4, 0.4);
  for (const [x, z, k] of [[0.03, -0.03, 1], [0.1, 0.03, 0.8], [0.165, -0.02, 0.6]])
    g.add(mesh(tube([[x, 0.25, z], [x + 0.022, 0.25 + 0.05 * k, z], [x - 0.018, 0.25 + 0.1 * k, z], [x + 0.012, 0.25 + 0.16 * k, z]], 0.0085, 16, 6), reek));
  g.position.set(-0.03, y, 0);
  g.scale.setScalar(1.12);
  g.rotation.y = -0.2;
  return g;
}

function benchModel(b: Body): THREE.Group {
  const w = b.hx * 2;
  const d = b.hy * 2;
  const velvet = gloss(0xe02c7c, 0.6, 0.25);
  const seam = gloss(0xb01a5c, 0.7, 0.1);
  const seat = new THREE.BoxGeometry(w * 0.98, 0.13, d * 0.98, 60, 3, 20);
  const p = seat.attributes.position;
  const [nx, nz] = [6, 2];
  for (let i = 0; i < p.count; i++) {
    const u = p.getX(i) / (w * 0.98) + 0.5;
    const v = p.getZ(i) / (d * 0.98) + 0.5;
    const edge = Math.min(u * w, (1 - u) * w, v * d, (1 - v) * d);
    // Puffs between the buttons, and a soft edge all round.
    const puff = Math.sqrt(Math.abs(Math.sin(u * nx * Math.PI) * Math.sin(v * nz * Math.PI)));
    const k = (p.getY(i) + 0.065) / 0.13;
    p.setY(i, p.getY(i) + k * (puff * 0.03 - 0.03 * Math.max(0, 1 - edge / 0.05) ** 2));
  }
  seat.computeVertexNormals();
  const g = group(
    mesh(seat, velvet, 0, 0.363, 0),
    mesh(box(w, 0.045, d, 0.02), brass(), 0, 0.3, 0),
  );
  for (let i = 1; i < nx; i++) g.add(blob(0.018, 0.01, 0.018, brass(), [(i / nx - 0.5) * w * 0.98, 0.433, 0], 10));
  for (const s of [-1, 1]) {
    // Rolled ends in the same velvet.
    g.add(mesh(new Cylinder(0.042, 0.042, d * 0.94, 16).rotateX(Math.PI / 2), seam, s * (b.hx - 0.045), 0.415, 0));
    for (const t of [-1, 1]) {
      g.add(blob(0.028, 0.028, 0.014, brass(), [s * (b.hx - 0.045), 0.415, t * d * 0.47], 12));
      const leg = mesh(lathe([[0.022, 0], [0.032, 0.02], [0.018, 0.05], [0.026, 0.17], [0.042, 0.24], [0.042, 0.29]], 14), brass(), s * (b.hx - 0.1), 0, t * (b.hy - 0.06));
      g.add(leg);
    }
  }
  return g;
}

function ropePostModel(b: Body): THREE.Group {
  const trim = brass();
  const r = b.r;
  const h = b.h;
  const g = group(
    mesh(lathe([[r, 0], [r, 0.022], [r * 0.9, 0.04], [r * 0.45, 0.062], [0.03, 0.09], [0.022, 0.13], [0.022, h - 0.17], [0.036, h - 0.16], [0.036, h - 0.13], [0.024, h - 0.12], [0.024, h - 0.09], [0.04, h - 0.08], [0, h - 0.07]], 28), trim),
    mesh(new Ball(0.055, 18, 14), trim, 0, h - 0.05, 0),
    mesh(new Ring(r * 0.97, 0.012, 6, 32).rotateX(Math.PI / 2), gloss(0x24123f, 0.6, 0.1), 0, 0.012, 0),
  );
  const velvet = gloss(0xe81e44, 0.65, 0.2);
  for (const s of [-1, 1])
    g.add(
      // The rope is unhooked and hangs from its ring, so nothing sticks out to be bumped.
      mesh(new Ring(0.026, 0.008, 6, 16), trim, s * 0.055, h - 0.15, 0),
      mesh(new Cylinder(0.034, 0.028, 0.05, 12), trim, s * 0.078, h - 0.19, 0),
      mesh(tube([[s * 0.078, h - 0.2, 0], [s * 0.11, h - 0.33, 0.01], [s * 0.115, h - 0.45, 0.01]], 0.032, 14, 10), velvet),
      mesh(new Cylinder(0.034, 0.038, 0.045, 12), trim, s * 0.115, h - 0.47, 0.01),
      mesh(new THREE.ConeGeometry(0.04, 0.085, 10), gloss(0xffd35a, 0.7, 0.1), s * 0.115, h - 0.53, 0.01),
    );
  return g;
}

// --- Lasers -----------------------------------------------------------------

/** How high the beams run. The lenses on the posts sit at the same heights. */
export const LASER_HEIGHTS: readonly number[] = [0.25, 0.55, 0.85];

let lens: THREE.MeshStandardMaterial | undefined;

function laserPostModel(b: Body): THREE.Group {
  const dark = gloss(0x1c1536, 0.25, 0.9);
  lens ??= new THREE.MeshStandardMaterial({ color: 0xff2846, emissive: 0xff1e46, emissiveIntensity: 1.7, roughness: 0.2 });
  const r = b.r * 0.68;
  const g = group(
    mesh(lathe([[b.r * 1.08, 0], [b.r * 1.08, 0.02], [b.r * 0.95, 0.035], [r, 0.05]], 24), metal(0x8d86b8, 0.3)),
    mesh(new Cylinder(r, r, b.h - 0.08, 20), dark, 0, (b.h - 0.08) / 2 + 0.03, 0),
    mesh(new Ball(r, 18, 8, 0, Math.PI * 2, 0, Math.PI / 2), dark, 0, b.h - 0.05, 0),
    mesh(new Ball(0.024, 12, 8), lens, 0, b.h - 0.05 + r - 0.008, 0, false),
  );
  for (const y of LASER_HEIGHTS)
    // Lenses all the way round, so that a beam can leave at any angle.
    g.add(
      mesh(new Cylinder(r * 1.08, r * 1.08, 0.042, 20), lens, 0, y, 0, false),
      mesh(new Ring(r * 1.06, 0.009, 6, 22).rotateX(Math.PI / 2), metal(0x8d86b8, 0.3), 0, y + 0.028, 0),
      mesh(new Ring(r * 1.06, 0.009, 6, 22).rotateX(Math.PI / 2), metal(0x8d86b8, 0.3), 0, y - 0.028, 0),
    );
  return g;
}

export type LaserState = 'off' | 'on' | 'warning' | 'tripped';

/**
 * One material draws the core, the glow and the line on the floor. Each corner
 * is pushed out sideways to face the camera, so a beam is equally wide from
 * everywhere. The colour also covers a little of what is behind it: pure added
 * light would be lost on a white tile.
 */
const beamMaterial = new THREE.ShaderMaterial({
  uniforms: { power: { value: 1 }, wide: { value: 1 }, time: { value: 0 } },
  vertexShader: /* glsl */ `
    attribute vec2 side; // across the beam (-1 to 1), and 1 for the floor line
    uniform float wide;
    varying vec3 at;
    void main() {
      vec4 here = modelViewMatrix * vec4(position, 1.0);
      if (side.y < 0.5) {
        vec3 along = normalize((modelViewMatrix * vec4(1.0, 0.0, 0.0, 0.0)).xyz);
        here.xyz += normalize(cross(along, -here.xyz)) * side.x * 0.105 * wide;
      } else here.xyz += (modelViewMatrix * vec4(0.0, 0.0, 1.0, 0.0)).xyz * side.x * 0.2 * wide;
      at = vec3(position.x, side);
      gl_Position = projectionMatrix * here;
    }`,
  fragmentShader: /* glsl */ `
    uniform float power;
    uniform float time;
    varying vec3 at;
    void main() {
      float d = abs(at.y);
      float soft = pow(max(0.0, 1.0 - d), 2.2);
      vec4 c;
      if (at.z < 0.5) {
        float core = 1.0 - smoothstep(0.09, 0.2, d);
        float run = 0.9 + 0.1 * sin(at.x * 9.0 - time * 14.0);
        c = vec4(vec3(1.0, 0.012, 0.045) * soft * 0.9 * run + vec3(1.0, 0.5, 0.38) * core, min(1.0, soft * 0.85 + core));
      } else c = vec4(vec3(1.0, 0.015, 0.08) * soft * 0.5, soft * 0.45);
      gl_FragColor = c * power;
      #include <colorspace_fragment>
    }`,
  transparent: true,
  depthWrite: false,
  side: THREE.DoubleSide,
  blending: THREE.CustomBlending,
  blendSrc: THREE.OneFactor,
  blendDst: THREE.OneMinusSrcAlphaFactor,
  toneMapped: false,
});

/** Beams at every lens height, from the origin along +x. */
export class LaserBeam extends THREE.Group {
  state: LaserState = 'on';
  private readonly material = beamMaterial.clone();

  constructor(length: number) {
    super();
    const at: number[] = [];
    const side: number[] = [];
    const index: number[] = [];
    for (const [y, floor] of [[0.012, 1], ...LASER_HEIGHTS.map((h) => [h, 0])]) {
      const i = at.length / 3;
      for (const x of [0, length]) for (const s of [-1, 1]) at.push(x, y, 0), side.push(s, floor);
      index.push(i, i + 1, i + 2, i + 1, i + 3, i + 2);
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(at, 3));
    g.setAttribute('side', new THREE.Float32BufferAttribute(side, 2));
    g.setIndex(index);
    const beams = moving(new THREE.Mesh(g, this.material), 'beams');
    beams.renderOrder = 2;
    // The corners move in the shader, so the size that three.js works out is too thin.
    g.computeBoundingSphere();
    g.boundingSphere!.radius += 0.3;
    this.add(beams);
    this.userData.animate = ((time) => this.update(time)) satisfies Animate;
  }

  /** `off`, `on`, `warning` (flickers, about to change) or `tripped` (fat and pulsing). */
  set(state: LaserState): void {
    this.state = state;
  }

  update(time: number): void {
    const { power, wide, time: clock } = this.material.uniforms;
    clock.value = time;
    this.visible = this.state !== 'off';
    if (this.state === 'warning') {
      // Uneven, like a tube light that can't make up its mind.
      power.value = Math.sin(time * 31) + Math.sin(time * 17.3) > -0.2 ? 0.8 : 0.14;
      wide.value = 0.75;
    } else if (this.state === 'tripped') {
      const beat = 0.5 + 0.5 * Math.sin(time * 16);
      power.value = 1 + beat * 0.35;
      wide.value = 1.7 + beat * 0.7;
    } else {
      power.value = 0.94 + Math.sin(time * 5) * 0.06;
      wide.value = 1;
    }
  }

  dispose(): void {
    this.material.dispose();
    (this.children[0] as THREE.Mesh).geometry.dispose();
  }
}

/** Laser beams along +x. Put a `laserPost` at each end, and call `update` every frame. */
export const laserBeam = (length: number) => new LaserBeam(length);

// --- The guard's torch ------------------------------------------------------

const TORCH_Y = 0.72;

const torchMaterial = new THREE.ShaderMaterial({
  uniforms: { tint: { value: new THREE.Color(0xffc04a) }, power: { value: 1 } },
  vertexShader: /* glsl */ `
    attribute vec3 beam; // how far along, how far to the side, and 1 for the pool on the floor
    varying vec3 at;
    varying vec3 n;
    varying vec3 eye;
    void main() {
      at = beam;
      vec4 here = modelViewMatrix * vec4(position, 1.0);
      n = normalMatrix * normal;
      eye = -here.xyz;
      gl_Position = projectionMatrix * here;
    }`,
  fragmentShader: /* glsl */ `
    uniform vec3 tint;
    uniform float power;
    varying vec3 at;
    varying vec3 n;
    varying vec3 eye;
    void main() {
      float k;
      float cover;
      if (at.z < 0.5) {
        // Thin at the rim of the cone, so that it looks like air and not like paper.
        float face = abs(dot(normalize(n), normalize(eye)));
        k = pow(face, 1.6) * pow(1.0 - at.x, 1.5) * 0.4;
        cover = k * 0.25;
      } else {
        float edge = 1.0 - smoothstep(0.72, 1.0, abs(at.y));
        float far = smoothstep(0.04, 0.3, at.x) * (1.0 - smoothstep(0.86, 1.0, at.x));
        float ring = 0.72 + 0.28 * smoothstep(0.5, 0.78, abs(at.y));
        k = edge * far * ring * 0.78;
        cover = k * 0.95;
      }
      gl_FragColor = vec4(tint * k, cover) * power;
      #include <colorspace_fragment>
    }`,
  transparent: true,
  depthWrite: false,
  blending: THREE.CustomBlending,
  blendSrc: THREE.OneFactor,
  blendDst: THREE.OneMinusSrcAlphaFactor,
  toneMapped: false,
});

/** The guard's torch: the thing itself, light in the air, and a wedge of light on the floor. */
export class GuardTorch extends THREE.Group {
  private readonly material = torchMaterial.clone();
  private alarm = 0;

  constructor(reach: number, halfAngle: number) {
    super();
    const at: number[] = [];
    const normal: number[] = [];
    const beam: number[] = [];
    const index: number[] = [];
    // The wedge on the floor is exactly the area that the guard can see.
    const [steps, rings] = [24, 10];
    const grid = (rows: number, columns: number, start: number) => {
      for (let r = 0; r < rows; r++)
        for (let s = 0; s < columns; s++) {
          const i = start + r * (columns + 1) + s;
          index.push(i, i + 1, i + columns + 1, i + 1, i + columns + 2, i + columns + 1);
        }
    };
    for (let r = 0; r <= rings; r++)
      for (let s = 0; s <= steps; s++) {
        const k = r / rings;
        const v = (s / steps) * 2 - 1;
        const a = -v * halfAngle;
        at.push(Math.cos(a) * k * reach, 0.014, Math.sin(a) * k * reach);
        normal.push(0, 1, 0);
        beam.push(k, v, 1);
      }
    grid(rings, steps, 0);
    const start = at.length / 3;
    // The cone in the air starts at the lamp and comes down to that wedge.
    const from = new THREE.Vector3(0.42, TORCH_Y, 0);
    const to = new THREE.Vector3(reach * 0.82, 0.1, 0);
    const wide = Math.tan(halfAngle) * reach * 0.7;
    for (let r = 0; r <= 6; r++)
      for (let s = 0; s <= steps; s++) {
        const k = r / 6;
        const a = (s / steps) * Math.PI * 2;
        const w = 0.05 + (wide - 0.05) * k;
        const high = 0.05 + 0.2 * k;
        at.push(from.x + (to.x - from.x) * k, from.y + (to.y - from.y) * k + Math.cos(a) * high, Math.sin(a) * w);
        normal.push(0, Math.cos(a), Math.sin(a));
        beam.push(k, 0, 0);
      }
    grid(6, steps, start);
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(at, 3));
    g.setAttribute('normal', new THREE.Float32BufferAttribute(normal, 3));
    g.setAttribute('beam', new THREE.Float32BufferAttribute(beam, 3));
    g.setIndex(index);
    const light = moving(new THREE.Mesh(g, this.material), 'light');
    light.renderOrder = 1;

    const lamp = group(
      mesh(lathe([[0, -0.2], [0.034, -0.2], [0.034, 0.02], [0.062, 0.07], [0.062, 0.1], [0.05, 0.1]], 18), gloss(0x2b2440, 0.3, 0.8)),
      mesh(new Ring(0.06, 0.009, 6, 20).rotateX(Math.PI / 2), brass(), 0, 0.1, 0),
      mesh(new THREE.CircleGeometry(0.055, 18).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color: 0xfff3cc }), 0, 0.092, 0, false),
    );
    lamp.rotation.z = -Math.PI / 2 - 0.12;
    lamp.position.copy(from).x -= 0.09;
    this.add(light, lamp);
    this.userData.animate = ((time) => this.update(time)) satisfies Animate;
  }

  /** From 0 (all quiet, warm light) to 1 (somebody was seen, red light). */
  set(alarm: number): void {
    this.alarm = alarm;
  }

  update(time: number): void {
    const { tint, power } = this.material.uniforms;
    (tint.value as THREE.Color).setHex(0xffc04a).lerp(ALARM, this.alarm);
    power.value = 1 + Math.sin(time * 23) * 0.02 + this.alarm * (0.2 + 0.2 * Math.sin(time * 14));
  }
}
const ALARM = new THREE.Color(0xff3548);

/** Stands at the guard's feet and shines along +x. `reach` in metres and `halfAngle` in radians match what the guard sees. */
export const guardTorch = (reach = 4, halfAngle = 0.42) => new GuardTorch(reach, halfAngle);

export const museumProps = {
  pillar: pillarModel,
  plinth: plinthModel,
  goldenDuck: goldenDuckModel,
  vase: vaseModel,
  bust: bustModel,
  armour: armourModel,
  glassCase: glassCaseModel,
  bench: benchModel,
  ropePost: ropePostModel,
  laserPost: laserPostModel,
} satisfies Record<string, Builder>;
