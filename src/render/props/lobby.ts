import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import type { Body } from '../../sim/world';
import { Ball, Cylinder, Pill, Ring, box, canvasTexture, gloss, group, lathe, mesh, metal, moving, tube } from '../materials';
import type { Animate, Builder } from './builder';

/** Models for the hotel lobby. */
export const GOLD = metal(0xffbd42, 0.24);
const MARBLE = gloss(0xfff6f4, 0.2, 0.9);
const CREAM = 0xffe6c2;
const MAHOGANY = 0x7d2c1c;

/** A box with one bevel, for small parts. It has a fifth of the triangles of `box`. */
export const chip = (x: number, y: number, z: number, r = 0.01) => new RoundedBoxGeometry(x, y, z, 1, Math.min(r, x / 2, y / 2, z / 2));

/** The same "random" number for the same index every time, from 0 to 1. */
const hash = (i: number) => {
  const s = Math.sin(i * 127.1 + 11.7) * 43758.5453;
  return s - Math.floor(s);
};

const velvets = new Map<number, THREE.MeshPhysicalMaterial>();

/** Plush cloth: matt, with a pale sheen where it curves away. */
function velvet(color: number): THREE.MeshPhysicalMaterial {
  let m = velvets.get(color);
  if (!m) {
    const sheenColor = new THREE.Color(color).lerp(new THREE.Color(0xffffff), 0.45);
    m = new THREE.MeshPhysicalMaterial({ color, roughness: 0.62, sheen: 0.35, sheenRoughness: 0.35, sheenColor });
    velvets.set(color, m);
  }
  return m;
}

// ---------------------------------------------------------------- fountain

/** Where the water is in the fountain: its height, and the inside radius of the basin. */
export const FOUNTAIN_WATER = { height: 0.35, radius: 1.22 } as const;

const JETS = 8;
const JET_LANDS = 0.98;
const BOWL_Y = 1.24;
const waterTime = { value: 0 };

/** Water that swells, with rings running out from where each jet lands. */
const pool = new THREE.MeshPhysicalMaterial({
  color: 0x1f9cf0,
  roughness: 0.08,
  clearcoat: 0.8,
  clearcoatRoughness: 0.08,
  transparent: true,
  opacity: 0.86,
});
pool.onBeforeCompile = (s) => {
  s.uniforms.uTime = waterTime;
  s.vertexShader = s.vertexShader
    .replace(
      '#include <common>',
      `#include <common>
      uniform float uTime;
      varying vec2 vPool;
      float swell(vec2 p) {
        float r = length(p);
        return 0.012 * sin(p.x * 7.0 + uTime * 2.3) + 0.012 * sin(p.y * 8.0 - uTime * 1.9) + 0.01 * sin(r * 15.0 - uTime * 5.0);
      }`,
    )
    .replace(
      '#include <beginnormal_vertex>',
      `vec2 dip = vec2(swell(position.xz + vec2(0.02, 0.0)), swell(position.xz + vec2(0.0, 0.02))) - swell(position.xz);
      vec3 objectNormal = normalize(vec3(-dip.x / 0.02, 1.0, -dip.y / 0.02));`,
    )
    .replace('#include <begin_vertex>', 'vPool = position.xz;\nvec3 transformed = position + vec3(0.0, swell(position.xz), 0.0);');
  s.fragmentShader = s.fragmentShader
    .replace('#include <common>', '#include <common>\nuniform float uTime;\nvarying vec2 vPool;')
    .replace(
      '#include <color_fragment>',
      `#include <color_fragment>
      float slice = ${((Math.PI * 2) / JETS).toFixed(5)};
      float turn = (floor(atan(vPool.y, vPool.x) / slice) + 0.5) * slice;
      float away = distance(vPool, ${JET_LANDS.toFixed(2)} * vec2(cos(turn), sin(turn)));
      float rings = smoothstep(0.35, 0.8, sin(away * 42.0 - uTime * 7.0)) * smoothstep(0.42, 0.05, away);
      float foam = smoothstep(0.1, 0.05, away);
      float shore = smoothstep(1.15, 1.21, length(vPool) + 0.018 * sin(turn * 9.0 + atan(vPool.y, vPool.x) * 14.0 + uTime));
      diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.62, 0.92, 1.0), clamp(rings * 0.55 + foam * 0.8 + shore * 0.7, 0.0, 1.0));`,
    );
};

/** The jets are tubes with bulges that run along them. */
const jetWater = new THREE.MeshPhysicalMaterial({ color: 0x37aef8, roughness: 0.08, clearcoat: 1, clearcoatRoughness: 0.08 });
jetWater.onBeforeCompile = (s) => {
  s.uniforms.uTime = waterTime;
  s.vertexShader = s.vertexShader
    .replace('#include <common>', '#include <common>\nuniform float uTime;')
    .replace('#include <begin_vertex>', 'vec3 transformed = position + normal * 0.006 * sin(uv.x * 30.0 - uTime * 15.0);');
};
const dropWater = new THREE.MeshPhysicalMaterial({ color: 0x2ba3f5, roughness: 0.08, clearcoat: 1, clearcoatRoughness: 0.08 });

function jets(): THREE.BufferGeometry {
  const parts: THREE.BufferGeometry[] = [];
  for (let j = 0; j < JETS; j++) {
    const a = ((j + 0.5) / JETS) * Math.PI * 2;
    const points: [number, number, number][] = [];
    for (let i = 0; i <= 8; i++) {
      const t = i / 8;
      const r = 0.5 + (JET_LANDS - 0.5) * t;
      // Up a little, over the edge, then down into the pool.
      points.push([Math.cos(a) * r, BOWL_Y + 0.72 * t - (0.72 + BOWL_Y - FOUNTAIN_WATER.height + 0.03) * t * t, Math.sin(a) * r]);
    }
    parts.push(tube(points, 0.026, 22, 6));
  }
  return mergeGeometries(parts);
}

function fountainModel(): THREE.Group {
  const rose = gloss(0xffc4d2, 0.25, 0.8);
  const g = group(
    // The basin is open inside, so that people can fall in.
    mesh(lathe([[1.36, 0], [1.46, 0.02], [1.47, 0.1], [1.41, 0.15], [1.4, 0.36], [1.45, 0.42]], 72), rose),
    mesh(lathe([[1.4, 0.4], [1.49, 0.43], [1.51, 0.49], [1.48, 0.545], [1.4, 0.56], [1.29, 0.55], [1.25, 0.51], [1.235, 0.44], [1.23, 0.3]], 72), MARBLE),
    mesh(lathe([[1.232, 0.42], [1.225, 0.1], [1.15, 0.045], [0, 0.04]], 56), gloss(0x3fb4f2, 0.3)),
    // The stem and the upper bowl.
    mesh(lathe([[0.36, 0.04], [0.36, 0.38], [0.33, 0.43], [0.2, 0.47], [0.14, 0.56], [0.12, 0.8], [0.15, 0.97], [0.2, 1.02]], 32), MARBLE),
    mesh(lathe([[0.12, 1.0], [0.3, 1.04], [0.52, 1.14], [0.61, 1.22], [0.62, 1.265], [0.58, 1.285], [0.54, 1.25], [0.4, 1.16], [0, 1.14]], 48), MARBLE),
    mesh(lathe([[0.17, 1.14], [0.16, 1.27], [0.09, 1.31], [0.07, 1.36], [0, 1.36]], 24), MARBLE),
    mesh(new Ball(0.13, 24, 16), GOLD, 0, 1.46, 0),
  );
  for (const [r, y] of [[1.415, 0.385], [0.36, 0.41], [0.145, 0.98]]) {
    const band = mesh(new Ring(r, 0.017, 8, r > 1 ? 72 : 32), GOLD, 0, y, 0);
    band.rotation.x = Math.PI / 2;
    g.add(band);
  }
  // Marble ribs round the outside keep the big plain wall from looking like a tub.
  for (let i = 0; i < 20; i++) {
    const a = (i / 20) * Math.PI * 2;
    const rib = mesh(chip(0.05, 0.22, 0.1, 0.02), MARBLE, Math.cos(a) * 1.405, 0.255, Math.sin(a) * 1.405);
    rib.rotation.y = -a;
    g.add(rib);
  }
  for (let i = 0; i < JETS; i++) {
    const a = ((i + 0.5) / JETS) * Math.PI * 2;
    g.add(mesh(new Ball(0.045, 8, 6), GOLD, Math.cos(a) * 0.5, BOWL_Y - 0.01, Math.sin(a) * 0.5));
  }

  const surface = (r: number, y: number, rings: number) => {
    const m = moving(mesh(new THREE.RingGeometry(0.02, r, 48, rings).rotateX(-Math.PI / 2), pool, 0, y, 0), 'water');
    m.castShadow = false;
    return m;
  };
  g.add(surface(FOUNTAIN_WATER.radius + 0.006, FOUNTAIN_WATER.height, 14), surface(0.55, BOWL_Y - 0.01, 5));
  g.add(moving(mesh(jets(), jetWater), 'jets'));

  const each = 7;
  const drops = moving(new THREE.InstancedMesh(new Ball(1, 7, 5), dropWater, JETS * each), 'drops');
  drops.castShadow = true;
  drops.frustumCulled = false;
  const o = new THREE.Object3D();
  const splash = (time: number) => {
    for (let i = 0; i < drops.count; i++) {
      const a = ((Math.floor(i / each) + 0.5) / JETS) * Math.PI * 2;
      // Every drop hops up from its landing place and falls back, over and over.
      const life = 0.55 + hash(i) * 0.35;
      const t = (time / life + hash(i + 90)) % 1;
      const way = hash(i + 40) * Math.PI * 2;
      const far = (0.05 + 0.13 * hash(i + 60)) * (0.3 + t);
      const size = (0.022 + 0.032 * hash(i + 20)) * Math.min(1, 6 * (1 - t));
      o.position.set(
        Math.cos(a) * JET_LANDS + Math.cos(way) * far,
        FOUNTAIN_WATER.height + (0.5 + hash(i + 7) * 0.9) * t * (1 - t),
        Math.sin(a) * JET_LANDS + Math.sin(way) * far,
      );
      o.scale.setScalar(size);
      o.updateMatrix();
      drops.setMatrixAt(i, o.matrix);
    }
    drops.instanceMatrix.needsUpdate = true;
  };
  splash(0);
  g.add(drops);
  g.userData.animate = ((time) => {
    waterTime.value = time;
    splash(time);
  }) satisfies Animate;
  return g;
}

// ---------------------------------------------------------------- reception

function bellModel(): THREE.Group {
  return group(
    mesh(lathe([[0, 0], [0.088, 0], [0.09, 0.012], [0.078, 0.024], [0, 0.026]], 24), gloss(0x3a1420, 0.3)),
    mesh(lathe([[0.074, 0.024], [0.078, 0.03], [0.07, 0.056], [0.045, 0.08], [0, 0.088]], 24), GOLD),
    mesh(new Cylinder(0.008, 0.008, 0.02, 8), GOLD, 0, 0.094, 0),
    mesh(new Ball(0.014, 10, 8), GOLD, 0, 0.104, 0),
  );
}

/** An open book with a red cover and a pen. */
function guestBook(): THREE.Group {
  const page = gloss(0xfffaf0, 0.8, 0);
  const g = group(mesh(chip(0.44, 0.018, 0.3, 0.008), gloss(0xc01f38), 0, 0.009, 0));
  for (const side of [-1, 1]) {
    const leaf = mesh(chip(0.2, 0.026, 0.27, 0.012), page, side * 0.102, 0.03, 0);
    leaf.rotation.z = side * 0.09;
    g.add(leaf);
    for (let i = 0; i < 4; i++) {
      const line = mesh(new THREE.BoxGeometry(0.13 - 0.03 * hash(i + side), 0.002, 0.009), gloss(0x5b6fb5, 0.8, 0), side * 0.1, 0.045, -0.08 + i * 0.05, false);
      line.rotation.z = side * 0.09;
      g.add(line);
    }
  }
  g.add(mesh(new THREE.BoxGeometry(0.02, 0.008, 0.33), gloss(0xf2ae2e), 0, 0.036, 0.02));
  return g;
}

function receptionDeskModel(b: Body): THREE.Group {
  const w = b.hx * 2;
  const d = b.hy * 2;
  const wood = gloss(MAHOGANY, 0.32);
  const inset = gloss(0x9c3820, 0.35);
  const bodyH = b.h - 0.08;
  const g = group(
    mesh(box(w - 0.12, bodyH, d - 0.12, 0.03), wood, 0, bodyH / 2, 0),
    mesh(box(w - 0.06, 0.1, d - 0.06, 0.02), gloss(0x4e1812, 0.4), 0, 0.05, 0),
    mesh(box(w + 0.08, 0.085, d + 0.08, 0.035), MARBLE, 0, b.h - 0.043, 0),
    mesh(box(w - 0.08, 0.03, d - 0.08, 0.01), GOLD, 0, b.h - 0.105, 0),
    mesh(box(w - 0.1, 0.022, d - 0.1, 0.01), GOLD, 0, 0.115, 0),
  );
  /** A raised panel with a bevelled heart, on one of the desk's sides. */
  const panel = (width: number, x: number, z: number, turn: number) => {
    const p = group(
      mesh(chip(width, 0.62, 0.03, 0.012), gloss(0x5f1f15, 0.35)),
      mesh(chip(width - 0.05, 0.57, 0.05, 0.02), inset),
      mesh(chip(width - 0.17, 0.45, 0.066, 0.025), gloss(0xae4224, 0.32)),
    );
    p.position.set(x, 0.49, z);
    p.rotation.y = turn;
    g.add(p);
  };
  const count = Math.max(1, Math.round((w - 0.2) / 0.56));
  const step = (w - 0.2) / count;
  for (let i = 0; i < count; i++) {
    panel(step - 0.09, (i - (count - 1) / 2) * step, d / 2 - 0.06, 0);
    if (i) g.add(mesh(new Cylinder(0.018, 0.018, 0.66, 8), GOLD, (i - count / 2) * step, 0.49, d / 2 - 0.055));
  }
  for (const side of [-1, 1]) panel(d - 0.26, side * (w / 2 - 0.06), 0, (side * Math.PI) / 2);

  const book = guestBook();
  book.position.set(-w * 0.18, b.h, 0.04);
  book.rotation.y = 0.12;
  const bell = bellModel();
  bell.scale.setScalar(1.35);
  bell.position.set(w * 0.16, b.h, 0.12);
  // A pen that stands in its holder.
  const pen = group(
    mesh(new Cylinder(0.035, 0.045, 0.035, 14), GOLD, 0, 0.018, 0),
    mesh(new Cylinder(0.009, 0.005, 0.2, 8), gloss(0x2f56e0), 0.03, 0.12, 0),
  );
  pen.children[1].rotation.z = -0.35;
  pen.position.set(-w * 0.18 + 0.32, b.h, 0);
  g.add(book, bell, pen);
  return g;
}

// ---------------------------------------------------------------- luggage

/** Things on the luggage cart stand at this height. */
export const CART_DECK = 0.25;

function luggageCartModel(b: Body): THREE.Group {
  const { hx, hy, h } = b;
  const g = group(
    mesh(box(hx * 2, 0.07, hy * 2, 0.035), GOLD, 0, 0.19, 0),
    mesh(box(hx * 2 - 0.05, 0.05, hy * 2 - 0.05, 0.024), gloss(0xd9203a, 0.75, 0.05), 0, CART_DECK - 0.025, 0),
    mesh(box(hx * 2 - 0.02, 0.05, hy * 2 - 0.02, 0.02), gloss(0xa81530, 0.5), 0, 0.15, 0),
  );
  const x = hx - 0.05;
  const z = hy - 0.06;
  const top = h - 0.045;
  for (const side of [-1, 1]) {
    // One hoop in front and one behind, as on a birdcage.
    g.add(
      mesh(
        tube(
          [[-x, 0.2, side * z], [-x, 0.75, side * z], [-x + 0.02, 1.15, side * z], [-x + 0.17, top - 0.06, side * z * 0.8], [-x + 0.42, top, side * z * 0.7], [x - 0.42, top, side * z * 0.7], [x - 0.17, top - 0.06, side * z * 0.8], [x - 0.02, 1.15, side * z], [x, 0.75, side * z], [x, 0.2, side * z]],
          0.024,
          56,
          8,
        ),
        GOLD,
      ),
    );
    const bar = mesh(new Cylinder(0.018, 0.018, z * 1.4, 8), GOLD, side * (x - 0.42), top, 0);
    bar.rotation.x = Math.PI / 2;
    const rail = mesh(new Cylinder(0.018, 0.018, z * 2, 8), GOLD, side * x, 0.72, 0);
    rail.rotation.x = Math.PI / 2;
    g.add(bar, rail);
    for (const end of [-1, 1]) {
      g.add(
        mesh(new Cylinder(0.04, 0.045, 0.05, 12), GOLD, end * x, CART_DECK + 0.015, side * z),
        mesh(new Cylinder(0.02, 0.02, 0.07, 8), metal(), end * (hx - 0.12), 0.115, side * (hy - 0.1)),
      );
      const wheel = mesh(new Cylinder(0.065, 0.065, 0.05, 16), gloss(0x221a26, 0.4), end * (hx - 0.12), 0.065, side * (hy - 0.1));
      const hub = mesh(new Cylinder(0.028, 0.028, 0.06, 10), GOLD, end * (hx - 0.12), 0.065, side * (hy - 0.1));
      wheel.rotation.x = hub.rotation.x = Math.PI / 2;
      wheel.rotation.z = hub.rotation.z = end * side * 0.5;
      g.add(wheel, hub);
    }
  }
  // A bar for coats down the middle, with a ball on top.
  const coats = mesh(new Cylinder(0.016, 0.016, (x - 0.42) * 2, 8), GOLD, 0, top, 0);
  coats.rotation.z = Math.PI / 2;
  g.add(coats, mesh(new Ball(0.045, 14, 10), GOLD, 0, top + 0.02, 0));
  return g;
}

const LUGGAGE = [0xffb52e, 0x2f86f5, 0x17b8a6, 0x8a4cf0, 0xff5c9a];
const STICKERS = [0xffffff, 0xff4b5c, 0xffd21f, 0x4ade80, 0x7fd8ff];

function suitcaseModel(b: Body): THREE.Group {
  const colour = LUGGAGE[b.id % LUGGAGE.length];
  const shell = gloss(colour, 0.34);
  const trim = gloss(new THREE.Color(colour).multiplyScalar(0.62).getHex(), 0.4);
  const strap = gloss(CREAM, 0.55, 0.2);
  const w = b.hx * 2;
  const d = b.hy * 2;
  const small = b.hx < 0.27;
  const h = b.h - (small ? 0.045 : 0.06);
  const foot = 0.018;
  const y = foot + (h - foot) / 2;
  const g = group(
    mesh(box(w, h - foot, d, 0.055), shell, 0, y, 0),
    // The seam where it opens.
    mesh(box(w + 0.008, h - foot + 0.008, 0.026, 0.012), trim, 0, y, 0),
  );
  const strapX = w * 0.29;
  for (const side of [-1, 1]) {
    g.add(
      mesh(chip(0.042, h - foot + 0.022, d + 0.02, 0.03), strap, side * strapX, y, 0),
      mesh(chip(0.062, 0.05, 0.014, 0.006), GOLD, side * strapX, h * 0.7, d / 2 + 0.012),
      mesh(chip(0.062, 0.05, 0.014, 0.006), GOLD, side * strapX, h * 0.7, -d / 2 - 0.012),
      mesh(new Cylinder(0.02, 0.02, 0.036, 10), gloss(0x221a26), side * w * 0.36, 0.018, d * 0.28),
      mesh(new Cylinder(0.02, 0.02, 0.036, 10), gloss(0x221a26), side * w * 0.36, 0.018, -d * 0.28),
      mesh(chip(0.05, 0.022, 0.05, 0.008), GOLD, side * w * 0.14, h + 0.006, 0),
    );
  }
  const grip = small ? 0.055 : 0.07;
  g.add(
    mesh(
      tube([[-w * 0.14, h, 0], [-w * 0.13, h + grip * 0.7, 0], [-w * 0.06, h + grip, 0], [w * 0.06, h + grip, 0], [w * 0.13, h + grip * 0.7, 0], [w * 0.14, h, 0]], small ? 0.015 : 0.019, 18, 8),
      gloss(0x1d1822, 0.35),
    ),
  );
  // Stickers from past trips, on both faces.
  for (const face of [1, -1]) {
    const s = b.id * 3 + (face > 0 ? 0 : 7);
    const size = small ? 0.042 : 0.058;
    const round = mesh(new Cylinder(size, size, 0.006, 20), gloss(STICKERS[s % 5]), -w * 0.06, h * 0.62, face * (d / 2 + 0.001), false);
    const dot = mesh(new Cylinder(size * 0.55, size * 0.55, 0.009, 16), gloss(STICKERS[(s + 1) % 5]), -w * 0.06, h * 0.62, face * (d / 2 + 0.001), false);
    round.rotation.x = dot.rotation.x = Math.PI / 2;
    const card = mesh(new THREE.BoxGeometry(size * 2, size * 1.3, 0.006), gloss(STICKERS[(s + 2) % 5]), w * 0.08, h * 0.3, face * (d / 2 + 0.001), false);
    const stripe = mesh(new THREE.BoxGeometry(size * 2, size * 0.4, 0.009), gloss(STICKERS[(s + 4) % 5]), w * 0.08, h * 0.3, face * (d / 2 + 0.001), false);
    card.rotation.z = stripe.rotation.z = face * 0.25;
    g.add(round, dot, card, stripe);
  }
  return g;
}

function hatBoxModel(b: Body): THREE.Group {
  const sets = [[0xff6fa5, 0xfff3e2, 0x7a3ff0], [0x35c4b5, 0xfff3e2, 0xff4b6e], [0xffc638, 0xfff3e2, 0x2f86f5]];
  const [main, pale, bow] = sets[b.id % sets.length];
  const r = b.r ?? 0.2;
  const lidY = b.h - 0.085;
  const ribbon = gloss(bow, 0.3);
  const g = group(mesh(new Cylinder(r - 0.012, r - 0.012, 0.012, 32), gloss(main), 0, 0.006, 0));
  const stripes = 20;
  for (let i = 0; i < stripes; i++)
    g.add(mesh(new Cylinder(r - 0.012, r - 0.012, lidY, 2, 1, true, (i / stripes) * Math.PI * 2, (Math.PI * 2) / stripes), gloss(i % 2 ? main : pale), 0, lidY / 2, 0));
  g.add(mesh(lathe([[r - 0.012, lidY - 0.02], [r, lidY - 0.02], [r + 0.002, lidY + 0.02], [r - 0.012, lidY + 0.034], [0, lidY + 0.036]], 36), gloss(main)));
  // The ribbon goes over the lid and down four sides.
  for (const turn of [0, Math.PI / 2]) {
    const over = mesh(chip(r * 2 + 0.012, 0.03, 0.045, 0.01), ribbon, 0, lidY + 0.026, 0);
    over.rotation.y = turn;
    g.add(over);
    for (const side of [0, Math.PI]) {
      const down = group(mesh(chip(0.012, lidY, 0.045, 0.005), ribbon, r - 0.004, lidY / 2, 0));
      down.rotation.y = turn + side;
      g.add(down);
    }
  }
  for (const side of [-1, 1]) {
    const loop = mesh(new Ring(0.036, 0.015, 8, 18), ribbon, side * 0.048, lidY + 0.062, 0);
    loop.scale.set(1.25, 0.75, 1.7);
    loop.rotation.set(-0.4, 0, side * 0.35);
    const tail = mesh(chip(0.1, 0.01, 0.036, 0.004), ribbon, side * 0.06, lidY + 0.047, 0.045);
    tail.rotation.set(0, side * -0.6, side * -0.12);
    g.add(loop, tail);
  }
  g.add(mesh(new Ball(0.024, 12, 8), ribbon, 0, lidY + 0.062, 0));
  return g;
}

// ---------------------------------------------------------------- seats

/** A buttoned cushion standing upright: deep diamonds with a button where the creases meet. */
function tufted(w: number, h: number, thick: number, material: THREE.Material, buttons: THREE.Material): THREE.Group {
  const across = Math.max(2, Math.round(w / 0.24));
  const down = 2;
  const geometry = new THREE.PlaneGeometry(w, h, across * 8, down * 8);
  const p = geometry.attributes.position;
  for (let i = 0; i < p.count; i++) {
    const u = p.getX(i) / w + 0.5;
    const v = p.getY(i) / h + 0.5;
    const a = Math.abs(Math.sin(Math.PI * (u * across + v * down) * 0.5));
    const c = Math.abs(Math.sin(Math.PI * (u * across - v * down) * 0.5));
    const pillow = Math.pow(a * c, 0.4);
    // Round it off at the edges.
    const edge = THREE.MathUtils.clamp(Math.min(Math.min(u, 1 - u) * w, Math.min(v, 1 - v) * h) * 14, 0, 1);
    p.setZ(i, thick * Math.sqrt(1 - (1 - edge) ** 2) * (0.5 + 0.5 * pillow));
  }
  geometry.computeVertexNormals();
  const g = group(mesh(geometry, material));
  for (let i = 1; i < across; i++)
    for (let k = 1; k < down; k++)
      if ((i + k) % 2 === 0) g.add(mesh(new Ball(0.018, 8, 6), buttons, (i / across - 0.5) * w, (k / down - 0.5) * h, thick * 0.55));
  return g;
}

/** A sofa or an armchair, by width. Its back is on the model's -z side. */
function seat(b: Body, colour: number, cushion: number, pillow: number): THREE.Group {
  const { hx, hy, h } = b;
  const plush = velvet(colour);
  const deep = velvet(new THREE.Color(colour).multiplyScalar(0.72).getHex());
  const armW = 0.2;
  const inner = hx * 2 - armW * 2;
  const g = group(
    mesh(box(hx * 2 - 0.06, 0.2, hy * 2 - 0.06, 0.05), deep, 0, 0.18, 0),
    // The back, with a fat roll along the top.
    mesh(box(hx * 2 - 0.08, h - 0.2, 0.17, 0.07), plush, 0, 0.14 + (h - 0.2) / 2, -hy + 0.11),
  );
  const roll = mesh(new Pill(0.09, hx * 2 - 0.24, 6, 16), plush, 0, h - 0.09, -hy + 0.1);
  roll.rotation.z = Math.PI / 2;
  const back = tufted(inner + 0.06, h - 0.44, 0.1, plush, GOLD);
  back.position.set(0, 0.41 + (h - 0.44) / 2, -hy + 0.17);
  back.rotation.x = -0.06;
  g.add(roll, back);
  for (const side of [-1, 1]) {
    const x = side * (hx - armW / 2);
    const armRoll = mesh(new Pill(0.105, hy * 2 - 0.26, 6, 16), plush, x, 0.52, 0.01);
    armRoll.rotation.x = Math.PI / 2;
    const button = mesh(new Cylinder(0.05, 0.055, 0.02, 16), GOLD, x, 0.52, hy - 0.012);
    button.rotation.x = Math.PI / 2;
    g.add(mesh(box(armW - 0.04, 0.4, hy * 2 - 0.08, 0.05), plush, x, 0.3, 0.01), armRoll, button);
    for (const z of [-1, 1]) g.add(mesh(lathe([[0, 0], [0.028, 0], [0.045, 0.05], [0.04, 0.09], [0, 0.09]], 12), GOLD, side * (hx - 0.12), 0, z * (hy - 0.11)));
  }
  const seats = Math.max(1, Math.round(inner / 0.75));
  for (let i = 0; i < seats; i++) {
    const w = inner / seats;
    const pad = mesh(new THREE.SphereGeometry(1, 28, 14), velvet(cushion), (i - (seats - 1) / 2) * w, 0.345, 0.07);
    // A superellipsoid: a box as soft as a marshmallow.
    const p = pad.geometry.attributes.position;
    const soft = (t: number) => Math.sign(t) * Math.pow(Math.abs(t), 0.42);
    for (let k = 0; k < p.count; k++) p.setXYZ(k, soft(p.getX(k)) * (w / 2) * 0.86, soft(p.getY(k)) * 0.085 + 0.012, soft(p.getZ(k)) * (hy - 0.09) * 0.86);
    pad.geometry.computeVertexNormals();
    g.add(pad);
  }
  for (const side of inner > 1 ? [-1, 1] : []) {
    const throwPillow = mesh(new Ball(0.17, 18, 12), velvet(pillow), side * (inner / 2 - 0.14), 0.56, -0.05);
    throwPillow.scale.set(1, 1, 0.42);
    throwPillow.rotation.set(-0.35, side * -0.5, side * 0.2);
    g.add(throwPillow);
  }
  return g;
}

const SOFAS: [number, number, number][] = [[0x0b8f86, 0x10a79b, 0xffa51e], [0x7a3fe0, 0x8b52f0, 0xff7fb0], [0x2467e0, 0x3a7df5, 0xffc638]];
const ARMCHAIRS: [number, number, number][] = [[0xf7a21b, 0xffb93a, 0x12a596], [0x8240e6, 0x9657f5, 0xffb52e], [0x12a596, 0x17bcab, 0xff7fb0]];

// ---------------------------------------------------------------- lamp and palm

const lampGlow = new THREE.MeshStandardMaterial({ color: 0xffd9a0, emissive: 0xffa94d, emissiveIntensity: 0.75, roughness: 0.7, side: THREE.DoubleSide });
const bulbGlow = new THREE.MeshStandardMaterial({ color: 0xfff6dc, emissive: 0xffe6ae, emissiveIntensity: 1.6 });

function floorLampModel(): THREE.Group {
  const g = group(
    mesh(lathe([[0, 0], [0.185, 0], [0.195, 0.02], [0.18, 0.045], [0.07, 0.065], [0.035, 0.1], [0.03, 0.14], [0, 0.14]], 28), GOLD),
    mesh(new Cylinder(0.021, 0.024, 1.1, 12), GOLD, 0, 0.65, 0),
    mesh(lathe([[0.24, 1.13], [0.225, 1.2], [0.175, 1.38], [0.135, 1.48]], 32), lampGlow),
    mesh(new Ball(0.07, 14, 10), bulbGlow, 0, 1.27, 0, false),
    mesh(new Ball(0.028, 12, 8), GOLD, 0, 1.515, 0),
    mesh(new Cylinder(0.133, 0.133, 0.006, 24), GOLD, 0, 1.478, 0),
    mesh(new Cylinder(0.004, 0.004, 0.2, 5), GOLD, 0.11, 1.07, 0.05),
    mesh(new Ball(0.018, 8, 6), gloss(0xff4b6e), 0.11, 0.965, 0.05),
  );
  for (const y of [0.4, 0.95]) g.add(mesh(new Ball(0.036, 12, 8), GOLD, 0, y, 0));
  for (const [r, y] of [[0.24, 1.13], [0.136, 1.48]]) {
    const trim = mesh(new Ring(r, 0.012, 6, 32), gloss(0xe8395f), 0, y, 0);
    trim.rotation.x = Math.PI / 2;
    g.add(trim);
  }
  // Tassels hang from the shade.
  for (let i = 0; i < 16; i++) {
    const a = (i / 16) * Math.PI * 2;
    g.add(mesh(new Ball(0.014, 6, 5), gloss(0xffd86b), Math.cos(a) * 0.24, 1.105, Math.sin(a) * 0.24));
  }
  return g;
}

function palmModel(): THREE.Group {
  const pot = gloss(0x2540d8, 0.28, 0.8);
  const g = group(
    mesh(lathe([[0, 0], [0.2, 0], [0.215, 0.02], [0.27, 0.36], [0.32, 0.37], [0.33, 0.4], [0.325, 0.46], [0.3, 0.475], [0.28, 0.46], [0.27, 0.41], [0, 0.41]], 36), pot),
    mesh(new Cylinder(0.272, 0.272, 0.02, 24), gloss(0x4b2a1b, 0.9, 0), 0, 0.42, 0),
    mesh(new Cylinder(0.035, 0.06, 0.34, 10), gloss(0x2a7f3a), 0, 0.57, 0),
  );
  // A flat paddle, bent down at the tip and folded a little along the middle. It grows along +z.
  const paddle = new Ball(1, 10, 6);
  const p = paddle.attributes.position;
  for (let i = 0; i < p.count; i++) {
    const [x, y, z] = [p.getX(i), p.getY(i), p.getZ(i)];
    const along = (z + 1) / 2;
    p.setXYZ(i, x * 0.125 * (1.1 - along * 0.2), y * 0.012 - along * along * 0.08 + Math.abs(x) * 0.02, along * 0.36);
  }
  paddle.computeVertexNormals();
  const greens = [0x23a344, 0x35c155, 0x188a3c];
  const stems = 10;
  for (let s = 0; s < stems; s++) {
    const inner = s >= 6;
    const a = inner ? (s / 4) * Math.PI * 2 + 0.5 : (s / 6) * Math.PI * 2 + 0.2;
    const out = inner ? 0.2 : 0.42 + 0.06 * hash(s);
    const up = inner ? 1.6 : 1.22 + 0.16 * hash(s + 5);
    const stem = new THREE.CatmullRomCurve3(
      [[0.02, 0.55], [out * 0.28, 0.55 + (up - 0.55) * 0.65], [out * 0.65, up], [out, up - 0.02 - (inner ? 0 : 0.06)]].map(([r, y]) => new THREE.Vector3(Math.cos(a) * r, y, Math.sin(a) * r)),
    );
    g.add(mesh(new THREE.TubeGeometry(stem, 10, 0.016, 6), gloss(0x238a3d)));
    const leaves: [number, number, number][] = inner
      ? [[1, 0, 0.95], [0.75, 1.1, 0.8]]
      : [[1, 0, 1.1], [0.8, 1, 0.95], [0.8, -1, 0.95]];
    leaves.forEach(([t, turn, size], i) => {
      const at = stem.getPoint(t);
      const leaf = mesh(paddle, gloss(greens[(s + i) % 3], 0.25, 0.8), at.x, at.y, at.z);
      leaf.rotation.set(0.02 + 0.2 * hash(s * 5 + i), Math.PI / 2 - a + turn, 0, 'YXZ');
      leaf.scale.setScalar(size);
      g.add(leaf);
    });
  }
  return g;
}

// ---------------------------------------------------------------- the grand rug

export interface GrandRug {
  object: THREE.Object3D;
  /** `vx` and `vz` are how fast the rug goes, in its own directions, in metres per second. */
  update(time: number, dt: number, vx: number, vz: number): void;
}

const FRINGE = 0.34;
const RUG_TOP = 0.026;

/** The pattern of the big red rug. */
export function rugArt(hx: number, hy: number): THREE.CanvasTexture {
  const scale = 1536 / (hx * 2);
  return canvasTexture(1536, Math.round(hy * 2 * scale), (c) => {
    c.scale(scale, scale);
    c.translate(hx, hy);
    const line = (inset: number, width: number, colour: string) => {
      c.strokeStyle = colour;
      c.lineWidth = width;
      c.strokeRect(-hx + inset, -hy + inset, (hx - inset) * 2, (hy - inset) * 2);
    };
    const diamond = (r: number, colour: string) => {
      c.fillStyle = colour;
      c.beginPath();
      for (const [x, y] of [[0, -r], [r, 0], [0, r], [-r, 0]]) c.lineTo(x, y);
      c.fill();
    };
    const disc = (r: number, colour: string) => {
      c.fillStyle = colour;
      c.beginPath();
      c.arc(0, 0, r, 0, Math.PI * 2);
      c.fill();
    };
    c.fillStyle = '#b80c24';
    c.fillRect(-hx, -hy, hx * 2, hy * 2);
    c.fillStyle = '#d6142e';
    c.fillRect(-hx + 0.27, -hy + 0.27, (hx - 0.27) * 2, (hy - 0.27) * 2);
    line(0.24, 0.055, '#ffbb33');
    line(0.33, 0.018, '#ffbb33');

    // Three medallions, or more on a longer rug.
    const size = Math.min(0.5, hy * 0.36);
    const count = Math.max(1, Math.floor((hx * 2 - 0.9) / (size * 2.5)));
    for (let i = 0; i < count; i++) {
      c.save();
      c.translate(((i - (count - 1) / 2) * (hx * 2 - 0.9)) / count, 0);
      diamond(size * 1.12, '#ffbb33');
      diamond(size, '#fff0d2');
      disc(size * 0.6, '#f7a823');
      diamond(size * 0.42, '#e01a33');
      diamond(size * 0.16, '#ffe2a6');
      c.restore();
    }
    // Quarter flowers in the corners.
    for (const [sx, sy] of [[1, 1], [1, -1], [-1, 1], [-1, -1]]) {
      c.save();
      c.translate(sx * (hx - 0.36), sy * (hy - 0.36));
      c.beginPath();
      c.rect(0, 0, -sx, -sy);
      c.clip();
      disc(0.32, '#ffbb33');
      disc(0.265, '#d6142e');
      disc(0.17, '#fff0d2');
      disc(0.09, '#f7a823');
      c.restore();
    }
  });
}

/**
 * The big rug of "Last One on the Rug". It lies flat until it moves, and then
 * a fold runs along it from the front to the back, faster when it goes faster.
 */
export function buildGrandRug(hx: number, hy: number): GrandRug {
  const nx = Math.min(110, Math.round(hx * 36));
  const nz = Math.min(16, Math.round(hy * 7));
  const flat: number[] = [];
  const uv: number[] = [];
  const index: number[] = [];
  const add = (x: number, y: number, z: number) => {
    flat.push(x, y, z);
    uv.push(x / (hx * 2) + 0.5, 0.5 - z / (hy * 2));
    return flat.length / 3 - 1;
  };
  for (let j = 0; j <= nz; j++) for (let i = 0; i <= nx; i++) add((i / nx - 0.5) * hx * 2, RUG_TOP, (j / nz - 0.5) * hy * 2);
  for (let j = 0; j < nz; j++)
    for (let i = 0; i < nx; i++) {
      const k = j * (nx + 1) + i;
      index.push(k, k + nx + 1, k + 1, k + 1, k + nx + 1, k + nx + 2);
    }
  // The cut edge all round, with its own corners so that it catches the light by itself.
  const rim = (from: [number, number], to: [number, number], steps: number) => {
    for (let i = 0; i <= steps; i++) {
      const x = from[0] + ((to[0] - from[0]) * i) / steps;
      const z = from[1] + ((to[1] - from[1]) * i) / steps;
      const k = add(x, RUG_TOP, z);
      add(x, 0.002, z);
      if (i < steps) index.push(k, k + 1, k + 2, k + 2, k + 1, k + 3);
    }
  };
  rim([-hx, hy], [hx, hy], nx);
  rim([hx, hy], [hx, -hy], nz);
  rim([hx, -hy], [-hx, -hy], nx);
  rim([-hx, -hy], [-hx, hy], nz);
  const cloth = new THREE.BufferGeometry();
  const position = new THREE.Float32BufferAttribute(flat, 3);
  position.setUsage(THREE.DynamicDrawUsage);
  cloth.setAttribute('position', position);
  cloth.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  cloth.setIndex(index);
  cloth.computeVertexNormals();

  const pile = new THREE.MeshPhysicalMaterial({ map: rugArt(hx, hy), roughness: 0.85, sheen: 0.15, sheenRoughness: 0.5, sheenColor: new THREE.Color(0xff6070) });
  const top = mesh(cloth, pile);
  // The underside only shows where a fold lifts it.
  const under = mesh(cloth, new THREE.MeshStandardMaterial({ color: 0x8a0f22, roughness: 1, side: THREE.BackSide }));
  under.castShadow = false;
  top.frustumCulled = under.frustumCulled = false;

  // The fringe that people hang on to: a knot and a long strand each.
  const strand = mergeGeometries([
    new Pill(0.017, FRINGE - 0.05, 2, 6).rotateZ(Math.PI / 2).translate(FRINGE / 2 + 0.01, 0, 0),
    new Ball(0.029, 8, 6).translate(0.015, 0, 0),
    new Ball(0.023, 7, 5).scale(1.5, 0.8, 1).translate(FRINGE - 0.01, 0, 0),
  ]);
  const each = Math.round((hy * 2) / 0.068);
  const fringe = new THREE.InstancedMesh(strand, gloss(0xfff0cf, 0.8, 0), each * 2);
  fringe.castShadow = fringe.receiveShadow = true;
  fringe.frustumCulled = false;

  let strength = 0;
  let travel = 0;
  let dirX = 1;
  let dirZ = 0;
  let trailX = 0;
  let trailZ = 0;
  let lastX = 0;
  let lastZ = 0;
  /** The height of the cloth above where it lies. */
  const lift = (x: number, z: number): number => {
    if (strength < 0.002) return 0;
    const reach = Math.abs(dirX) * hx + Math.abs(dirZ) * hy;
    const u = (x * dirX + z * dirZ) / reach;
    const ends = 1 - Math.min(1, Math.abs(u)) ** 6;
    // One proud fold, with a low one half a rug behind it.
    const ridge = (offset: number) => {
      const c = 1.15 - ((travel + offset) % 1) * 2.3;
      const d = ((u - c) * reach) / 0.15;
      // The cloth beside the fold puckers a little.
      return Math.exp(-d * d) + 0.13 * Math.exp(-d * d * 0.09) * (1 + Math.cos(d * 2.6));
    };
    // The edges stay low, where feet and hands are, and the fringed ends lowest of all.
    const sides = 1 - 0.6 * (Math.abs(x) / hx) ** 6 - 0.3 * (Math.abs(z) / hy) ** 6;
    return strength * ends * sides * Math.min(0.1, 0.105 * ridge(0) + 0.035 * ridge(0.5));
  };

  const o = new THREE.Object3D();
  o.rotation.order = 'YZX';
  const shape = (time: number) => {
    for (let i = 0; i < position.count; i++) position.setY(i, flat[i * 3 + 1] + lift(flat[i * 3], flat[i * 3 + 2]));
    position.needsUpdate = true;
    cloth.computeVertexNormals();
    for (let i = 0; i < fringe.count; i++) {
      const side = i % 2 ? 1 : -1;
      const z = ((Math.floor(i / 2) + 0.5) / each - 0.5) * (hy * 2 - 0.04);
      const wave = Math.min(1, Math.hypot(trailX, trailZ)) * Math.sin(time * 13 + i * 1.7) * 0.09;
      // Strands drag behind the rug when it goes sideways, and spread or shorten when it goes along.
      const swing = Math.sin(i * 7.1) * 0.13 + side * trailZ * 0.55 + wave;
      o.position.set(side * hx, 0.024 + lift(side * hx, z), z);
      o.rotation.set(0, side > 0 ? swing : Math.PI + swing, -0.012);
      o.scale.set(0.94 + 0.12 * hash(i), 1, 1);
      o.updateMatrix();
      fringe.setMatrixAt(i, o.matrix);
    }
    fringe.instanceMatrix.needsUpdate = true;
  };
  shape(0);

  let resting = true;
  return {
    object: group(top, under, fringe),
    update(time, dt, vx, vz) {
      const speed = Math.hypot(vx, vz);
      // It bunches up most while the speed changes, and keeps some of the fold while it slides.
      const push = dt > 0 ? Math.hypot(vx - lastX, vz - lastZ) / dt : 0;
      lastX = vx;
      lastZ = vz;
      const wanted = speed < 0.12 ? 0 : Math.min(1, speed * 0.3 + push * 0.12);
      strength += (wanted - strength) * Math.min(1, dt * (wanted > strength ? 7 : 2.5));
      const blend = Math.min(1, dt * 5);
      trailX += (THREE.MathUtils.clamp(vx * 0.4, -1, 1) - trailX) * blend;
      trailZ += (THREE.MathUtils.clamp(vz * 0.4, -1, 1) - trailZ) * blend;
      if (speed > 0.12) {
        // Turn the fold only while it is low, or it would sweep over the rug like a clock hand.
        const turn = Math.min(1, dt * (strength < 0.15 ? 20 : 2));
        dirX += (vx / speed - dirX) * turn;
        dirZ += (vz / speed - dirZ) * turn;
        const long = Math.hypot(dirX, dirZ);
        if (long > 0.05) {
          dirX /= long;
          dirZ /= long;
        } else [dirX, dirZ] = [vx / speed, vz / speed];
      }
      travel = (travel + dt * (0.25 + Math.min(1.1, speed * 0.28))) % 1;
      const still = strength < 0.002 && Math.abs(trailX) + Math.abs(trailZ) < 0.004;
      // Lying still costs nothing.
      if (still && resting) return;
      resting = still;
      if (still) strength = trailX = trailZ = 0;
      shape(time);
    },
  };
}

export const lobbyProps = {
  fountain: fountainModel,
  receptionDesk: receptionDeskModel,
  luggageCart: luggageCartModel,
  suitcase: suitcaseModel,
  suitcaseSmall: suitcaseModel,
  hatBox: hatBoxModel,
  sofa: (b) => seat(b, ...SOFAS[b.id % SOFAS.length]),
  armchair: (b) => seat(b, ...ARMCHAIRS[b.id % ARMCHAIRS.length]),
  floorLamp: floorLampModel,
  palm: palmModel,
  deskBell: bellModel,
} satisfies Record<string, Builder>;
