import * as THREE from 'three';
import { toCreasedNormals } from 'three/addons/utils/BufferGeometryUtils.js';
import type { Body } from '../../sim/world';
import { Ball, Cylinder, Ring, box, canvasTexture, compact, gloss, group, lathe, mesh, metal, tube } from '../materials';
import type { Animate, Builder } from './builder';

/** Everything on sale in the supermarket. All brands are made up. */
const RED = 0xf5483f;
const BLUE = 0x2f6df2;
const GREEN = 0x2cbf5e;
const YELLOW = 0xffc51f;
const PURPLE = 0x7b45f0;
const PINK = 0xff4f8b;
const ORANGE = 0xff8a26;
const TEAL = 0x17b5a5;
const CREAM = 0xfff3dc;
const INK = 0x1f1a26;
const BRIGHT = [RED, BLUE, GREEN, PURPLE, ORANGE, PINK, TEAL, YELLOW, CREAM];
const css = (colour: number) => `#${colour.toString(16).padStart(6, '0')}`;

/** A number from 0 to 1 that is always the same for the same `n`. */
export const hash = (n: number) => {
  const s = Math.sin(n * 127.1 + 311.7) * 43758.5453;
  return s - Math.floor(s);
};
const pick = <T>(list: readonly T[], n: number): T => list[Math.floor(hash(n) * list.length) % list.length];

// ---------------------------------------------------------------- printed art

type Pen = CanvasRenderingContext2D;
/** Width and height in pixels, and what to draw there. */
export type Cell = [number, number, (c: Pen, w: number, h: number) => void];

export interface Sheet {
  material: THREE.MeshPhysicalMaterial;
  /** The same pictures, glowing. */
  lit: THREE.MeshBasicMaterial;
  /** A flat piece with one picture on it, facing +z. */
  plane(name: string, w: number, h: number): THREE.BufferGeometry;
  /** Moves the texture coordinates of a shape onto one picture. */
  wrap(name: string, g: THREE.BufferGeometry): THREE.BufferGeometry;
}

/** Puts many small pictures on one texture, so that everything printed in a model is one draw call. */
export function printSheet(width: number, height: number, cells: Record<string, Cell>): Sheet {
  const places = new Map<string, [number, number, number, number]>();
  let x = 0;
  let y = 0;
  let row = 0;
  for (const [name, [w, h]] of Object.entries(cells)) {
    if (x + w > width) {
      x = 0;
      y += row + 4;
      row = 0;
    }
    places.set(name, [x, y, w, h]);
    x += w + 4;
    row = Math.max(row, h);
  }
  if (y + row > height) console.warn(`The pictures need ${y + row} pixels, but the sheet has ${height}`);
  const paint = (c: Pen) => {
    c.clearRect(0, 0, width, height);
    for (const [name, [w, h, draw]] of Object.entries(cells)) {
      const [px, py] = places.get(name)!;
      c.save();
      c.translate(px, py);
      c.beginPath();
      c.rect(0, 0, w, h);
      c.clip();
      draw(c, w, h);
      c.restore();
    }
  };
  const map = canvasTexture(width, height, paint);
  // Draw it again when the lettering has arrived.
  void document.fonts.load('40px "Bowlby One"').then(() => {
    paint((map.image as HTMLCanvasElement).getContext('2d')!);
    map.needsUpdate = true;
  });
  const wrap = (name: string, g: THREE.BufferGeometry) => {
    const [px, py, w, h] = places.get(name)!;
    const uv = g.attributes.uv;
    for (let i = 0; i < uv.count; i++)
      uv.setXY(i, (px + 1 + uv.getX(i) * (w - 2)) / width, 1 - (py + 1 + (1 - uv.getY(i)) * (h - 2)) / height);
    return g;
  };
  return {
    material: new THREE.MeshPhysicalMaterial({ map, roughness: 0.42, clearcoat: 0.4, clearcoatRoughness: 0.2, alphaTest: 0.5 }),
    lit: new THREE.MeshBasicMaterial({ map, alphaTest: 0.5 }),
    wrap,
    plane: (name, w, h) => wrap(name, new THREE.PlaneGeometry(w, h)),
  };
}

/** Big round lettering, made narrower when it does not fit. */
export function print(c: Pen, words: string, x: number, y: number, size: number, fill: string, room = 9999, edge = ''): void {
  c.font = `${size}px "Bowlby One", "Arial Black", sans-serif`;
  c.textAlign = 'center';
  c.textBaseline = 'middle';
  c.lineJoin = 'round';
  if (edge) {
    c.strokeStyle = edge;
    c.lineWidth = size * 0.22;
    c.strokeText(words, x, y, room);
  }
  c.fillStyle = fill;
  c.fillText(words, x, y, room);
}

export function fill(c: Pen, colour: string, w: number, h: number): void {
  c.fillStyle = colour;
  c.fillRect(0, 0, w, h);
}

export function dot(c: Pen, colour: string, x: number, y: number, r: number, ry = r): void {
  c.fillStyle = colour;
  c.beginPath();
  c.ellipse(x, y, r, ry, 0, 0, Math.PI * 2);
  c.fill();
}

/** A pointed "special offer" star. */
export function burst(c: Pen, colour: string, x: number, y: number, r: number, points = 14): void {
  c.fillStyle = colour;
  c.beginPath();
  for (let i = 0; i < points * 2; i++) {
    const a = (i / (points * 2)) * Math.PI * 2;
    const k = i % 2 ? r * 0.82 : r;
    c.lineTo(x + Math.cos(a) * k, y + Math.sin(a) * k);
  }
  c.fill();
}

/** Two big eyes and a wide open mouth. */
function face(c: Pen, x: number, y: number, s: number): void {
  for (const side of [-1, 1]) {
    dot(c, '#fff', x + side * s * 0.5, y, s * 0.46);
    dot(c, '#1f1a26', x + side * s * 0.42, y + s * 0.06, s * 0.24);
    dot(c, '#fff', x + side * s * 0.42 - s * 0.08, y - s * 0.06, s * 0.08);
  }
  c.fillStyle = '#7a1230';
  c.beginPath();
  c.arc(x, y + s * 0.62, s * 0.5, 0, Math.PI);
  c.fill();
  dot(c, '#ff6f8f', x, y + s * 0.98, s * 0.24, s * 0.12);
}

const cereal = (back: string, sun: string, top: string, bottom: string, slogan: string, bit: string): Cell => [
  288,
  384,
  (c, w, h) => {
    fill(c, back, w, h);
    burst(c, sun, w / 2, 235, 175, 16);
    print(c, top, w / 2, 46, 58, '#fff', w - 24, '#1f1a26');
    print(c, bottom, w / 2, 104, 58, '#ffe14a', w - 24, '#1f1a26');
    face(c, w / 2, 178, 62);
    // The bowl.
    c.fillStyle = '#fff';
    c.beginPath();
    c.arc(w / 2, 268, 104, 0, Math.PI);
    c.fill();
    dot(c, '#fff8e6', w / 2, 268, 104, 24);
    for (let i = 0; i < 13; i++) {
      const x = w / 2 + (hash(i) - 0.5) * 160;
      c.strokeStyle = bit;
      c.lineWidth = 9;
      c.beginPath();
      c.arc(x, 264 + (hash(i + 40) - 0.5) * 24, 10, 0, Math.PI * 2);
      c.stroke();
    }
    c.fillStyle = '#1f1a26';
    c.fillRect(0, h - 38, w, 38);
    print(c, slogan, w / 2, h - 18, 20, '#fff', w - 20);
  },
];

const CEREALS = [
  { colour: RED, name: 'cereal0' },
  { colour: BLUE, name: 'cereal1' },
  { colour: PURPLE, name: 'cereal2' },
];

/** Small labels for the stock: a white patch with a shape on it. */
const label = (i: number): Cell => [
  64,
  80,
  (c, w, h) => {
    fill(c, i % 4 === 3 ? '#ffe14a' : '#ffffff', w, h);
    const colour = css(BRIGHT[(i * 3) % 8]);
    if (i % 5 === 0) burst(c, colour, w / 2, 32, 24, 7);
    else if (i % 5 === 1) dot(c, colour, w / 2, 32, 22);
    else if (i % 5 === 2) {
      c.fillStyle = colour;
      for (let k = 0; k < 3; k++) c.fillRect(8, 10 + k * 16, w - 16, 9);
    } else if (i % 5 === 3) {
      dot(c, colour, w / 2 - 9, 26, 13);
      dot(c, colour, w / 2 + 9, 26, 13);
      c.beginPath();
      c.moveTo(10, 32);
      c.lineTo(w - 10, 32);
      c.lineTo(w / 2, 56);
      c.fill();
    } else {
      dot(c, colour, w / 2, 32, 24);
      dot(c, '#fff', w / 2 - 8, 28, 5);
      dot(c, '#fff', w / 2 + 8, 28, 5);
    }
    c.fillStyle = '#1f1a26';
    c.fillRect(10, 64, w - 20, 6);
  },
];

const priceTag = (words: string, offer: boolean): Cell => [
  96,
  52,
  (c, w, h) => {
    fill(c, offer ? '#f5263f' : '#ffffff', w, h);
    print(c, words, w / 2, h / 2 + 2, 32, offer ? '#ffffff' : '#1f1a26', w - 10);
  },
];

const numberDisc = (n: number): Cell => [
  128,
  128,
  (c, w) => {
    dot(c, '#ffffff', w / 2, w / 2, 63);
    print(c, `${n}`, w / 2, w / 2 + 4, 84, '#1f1a26');
  },
];

const offer = (top: string, big: string, back: string, ink: string): Cell => [
  256,
  256,
  (c, w) => {
    burst(c, back, w / 2, w / 2, 126, 15);
    print(c, top, w / 2, 84, 40, ink, 150);
    print(c, big, w / 2, 144, 74, ink, 196);
  },
];

let sheet: Sheet | undefined;
/** Everything printed on the props. Made when it is first needed. */
export const labels = (): Sheet =>
  (sheet ??= printSheet(2048, 1024, {
    cereal0: cereal('#f5333f', '#ffb21c', 'HONEY', 'WHOOPS', 'NOW WITH 0% GRIP!', '#e08a1a'),
    cereal1: cereal('#2467f0', '#45d0ff', 'CAPTAIN', 'WOBBLE', 'FREE SPOON (BENT)', '#f5488f'),
    cereal2: cereal('#7a3cf0', '#ff7ac0', 'SOCK', 'POPS', 'SMELLS FINE!', '#2cbf5e'),
    pizza: [
      256,
      256,
      (c, w, h) => {
        fill(c, '#fff3dc', w, h);
        c.fillStyle = '#f5333f';
        c.fillRect(0, 0, w, 62);
        print(c, 'FLOPPA', w / 2, 33, 46, '#fff', w - 16);
        dot(c, '#d98a35', w / 2, 158, 90);
        dot(c, '#e23a24', w / 2, 158, 77);
        dot(c, '#ffd25a', w / 2, 158, 72);
        for (let i = 0; i < 9; i++) {
          const a = i * 2.4;
          const r = 14 + (i % 3) * 21;
          dot(c, i % 4 === 3 ? '#3fae49' : '#d42a22', w / 2 + Math.cos(a) * r, 158 + Math.sin(a) * r, 13);
        }
      },
    ],
    peas: [
      192,
      256,
      (c, w, h) => {
        fill(c, '#1fa84f', w, h);
        for (let i = 0; i < 40; i++) dot(c, i % 2 ? '#8be04a' : '#6acb35', hash(i) * w, 130 + hash(i + 60) * 120, 15);
        dot(c, '#fff', w / 2, 72, 84, 46);
        print(c, 'GIVE', w / 2, 52, 36, '#1f8a40', 120);
        print(c, 'PEAS', w / 2, 90, 42, '#1f8a40', 140);
      },
    ],
    milk: [
      192,
      240,
      (c, w, h) => {
        fill(c, '#ffffff', w, h);
        dot(c, '#1f1a26', 16, 40, 40, 30);
        dot(c, '#1f1a26', 180, 120, 34, 44);
        dot(c, '#1f1a26', 20, 200, 30, 26);
        dot(c, '#ffb3c7', w / 2, 200, 56, 32);
        for (const s of [-1, 1]) {
          dot(c, '#c2486b', w / 2 + s * 20, 200, 8, 11);
          dot(c, '#fff', w / 2 + s * 26, 142, 22);
          dot(c, '#1f1a26', w / 2 + s * 23, 146, 12);
        }
        print(c, 'MOO', w / 2, 70, 74, '#2467f0', w - 20, '#fff');
      },
    ],
    burst0: offer('ONLY', '99p', '#ffd21f', '#e0203a'),
    burst1: offer('2 FOR', '3!', '#ffd21f', '#2348c8'),
    burst2: offer('BIG', 'WOW', '#ffffff', '#e0203a'),
    melon: [
      256,
      128,
      (c, w, h) => {
        fill(c, '#4cc24a', w, h);
        for (let i = 0; i < 8; i++) {
          c.strokeStyle = '#14692f';
          c.lineWidth = 13;
          c.beginPath();
          for (let y = -8; y <= h + 8; y += 8) c.lineTo((i + 0.5) * 32 + (y / 8 % 2 ? 5 : -5), y);
          c.stroke();
        }
      },
    ],
    bread: [
      256,
      128,
      (c, w, h) => {
        fill(c, '#f5333f', w, h);
        c.fillStyle = '#ffd21f';
        c.fillRect(0, 0, w, 12);
        c.fillRect(0, h - 12, w, 12);
        print(c, 'LOAFERS', w / 2, h / 2 + 3, 50, '#fff', w - 24);
      },
    ],
    loo: [
      256,
      128,
      (c, w, h) => {
        fill(c, '#2f86f5', w, h);
        for (const [x, r] of [[50, 26], [84, 36], [128, 44], [172, 36], [206, 26]]) dot(c, '#fff', x, 70, r);
        print(c, 'SOFT', w / 2, 52, 34, '#2467f0', 130);
        print(c, 'LANDING', w / 2, 86, 30, '#ff4f8b', 170);
      },
    ],
    logo: [
      256,
      96,
      (c, w, h) => {
        fill(c, '#ffd21f', w, h);
        print(c, 'SLIPPY', w / 2, 32, 40, '#e0203a', w - 20);
        print(c, 'MART', w / 2, 70, 34, '#1f1a26', w - 20);
      },
    ],
    screen: [
      160,
      110,
      (c, w, h) => {
        fill(c, '#123b4a', w, h);
        c.fillStyle = '#5ff0c0';
        for (let i = 0; i < 4; i++) c.fillRect(12, 12 + i * 15, 54 + hash(i) * 50, 7);
        print(c, 'OOPS', w / 2, 88, 28, '#ffe14a');
      },
    ],
    facts: [
      96,
      200,
      (c, w, h) => {
        fill(c, '#ffffff', w, h);
        c.fillStyle = '#1f1a26';
        for (let i = 0; i < 9; i++) c.fillRect(10, 14 + i * 14, 40 + hash(i) * 36, 6);
        for (let i = 0; i < 16; i++) c.fillRect(12 + i * 4.6, 150, 1 + hash(i + 9) * 2.6, 38);
      },
    ],
    tub: [
      128,
      128,
      (c, w) => {
        dot(c, '#ff7ac0', w / 2, w / 2, 63);
        dot(c, '#fff', w / 2, w / 2, 50);
        for (const [x, y, k] of [[46, 74, '#8a4a2a'], [82, 74, '#ff9ac8'], [64, 48, '#fff0b8']] as const) {
          dot(c, '#d8b48a', x, y, 23);
          dot(c, k, x, y, 20);
        }
      },
    ],
    ...Object.fromEntries([1, 2, 3, 4, 5, 6, 7, 8, 9].map((n) => [`n${n}`, numberDisc(n)])),
    ...Object.fromEntries(Array.from({ length: 12 }, (_, i) => [`label${i}`, label(i)])),
    tag0: priceTag('99p', false),
    tag1: priceTag('£1.50', false),
    tag2: priceTag('2 for 3', true),
    tag3: priceTag('£2', false),
    tag4: priceTag('WOW', true),
  }));

/** A printed picture stuck on something, facing +z until it is turned. */
export const sticker = (name: string, w: number, h: number, x = 0, y = 0, z = 0, turn = 0): THREE.Mesh => {
  const m = mesh(labels().plane(name, w, h), labels().material, x, y, z);
  m.castShadow = false;
  m.rotation.y = turn;
  return m;
};

// ---------------------------------------------------------------- stock

/** A box without the two sides that nobody can see: its back and its bottom. Its front is +z. */
const packShape = (() => {
  const g = new THREE.BoxGeometry(1, 1, 1).translate(0, 0.5, 0);
  const all = Array.from(g.index!.array);
  g.setIndex([...all.slice(0, 18), ...all.slice(24, 30)]);
  g.clearGroups();
  return g;
})();
const bottleShape = lathe([[0.5, 0], [0.5, 0.6], [0.2, 0.8], [0.2, 0.92]], 9);
const capShape = new Cylinder(0.25, 0.25, 0.14, 8).translate(0, 0.94, 0);
const bandShape = new Cylinder(0.52, 0.52, 0.26, 9, 1, true).translate(0, 0.32, 0);
const tinShape = new Cylinder(0.5, 0.5, 1, 10).translate(0, 0.5, 0);
const tinBand = new Cylinder(0.51, 0.51, 0.34, 10, 1, true).translate(0, 0.5, 0);

export type Goods = 'mixed' | 'bottles' | 'boxes';

/**
 * Fills a length of shelf from x0 to x1 with runs of the same product. The
 * front of the stock is at `z`, and it faces +z, or -z when `side` is -1.
 */
export function stockRow(x0: number, x1: number, y: number, z: number, tall: number, side: 1 | -1, seed: number, goods: Goods = 'mixed'): THREE.Object3D[] {
  const out: THREE.Object3D[] = [];
  let x = x0 + 0.015;
  let colour = Math.floor(hash(seed + 5) * 9);
  for (let run = 0; x < x1 - 0.08; run++) {
    const s = seed + run * 17.3;
    const roll = hash(s);
    const kind = goods === 'bottles' ? 'bottle' : goods === 'boxes' || roll < 0.68 ? 'pack' : roll < 0.84 ? 'bottle' : 'tin';
    colour = (colour + 1 + Math.floor(hash(s + 1) * 7)) % BRIGHT.length;
    const paint = gloss(BRIGHT[colour]);
    const light = colour === BRIGHT.length - 1 ? gloss(RED) : gloss(0xffffff);
    const w = kind === 'pack' ? 0.1 + hash(s + 2) * 0.09 : kind === 'tin' ? 0.13 : 0.1;
    const h = kind === 'tin' ? 0.15 : tall * (0.7 + hash(s + 3) * 0.28);
    const art = `label${Math.floor(hash(s + 4) * 12)}`;
    for (let n = 2 + Math.floor(hash(s + 6) * 3); n > 0 && x + w < x1; n--, x += w + 0.012) {
      const at = x + w / 2;
      if (kind === 'pack') {
        const pack = mesh(packShape, paint, at, y, z - side * 0.1);
        // Now and then somebody has put one back in a hurry.
        const hh = h * (n % 2 ? 1 : 0.985);
        pack.scale.set(w, hh, 0.2);
        pack.rotation.y = (side < 0 ? Math.PI : 0) + (hash(s + n) > 0.85 ? 0.12 : 0);
        out.push(pack, sticker(art, w * 0.62, Math.min(hh * 0.5, w * 0.8), at, y + hh * 0.56, z + side * 0.006, side < 0 ? Math.PI : 0));
      } else {
        const parts = kind === 'bottle' ? ([[bottleShape, paint], [bandShape, light], [capShape, light]] as const) : ([[tinShape, paint], [tinBand, light]] as const);
        // Two tins high looks better than one.
        for (let level = 0; level < (kind === 'tin' && tall > 0.28 ? 2 : 1); level++)
          for (const [shape, material] of parts) {
            const m = mesh(shape, material, at, y + level * h, z - side * w * 0.55);
            m.scale.set(w, h, w);
            out.push(m);
          }
      }
    }
    x += 0.012;
  }
  return out;
}

/** The yellow front of a shelf board with its price tags. */
export function priceRail(length: number, y: number, z: number, side: 1 | -1, seed: number): THREE.Object3D[] {
  const out: THREE.Object3D[] = [mesh(new THREE.BoxGeometry(length, 0.065, 0.02), gloss(YELLOW), 0, y, z)];
  const count = Math.max(2, Math.round(length / 0.34));
  for (let i = 0; i < count; i++) {
    const x = ((i + 0.5 + (hash(seed + i) - 0.5) * 0.4) / count - 0.5) * length;
    out.push(sticker(`tag${Math.floor(hash(seed + i * 3) * 5)}`, 0.105, 0.055, x, y, z + side * 0.0125, side < 0 ? Math.PI : 0));
  }
  return out;
}

/** Shelves stand between the aisles, so they are drawn lower than they are for bumping into: people behind stay in view. */
const SHELF_TOP = 1.2;
const SHELF_END_TOP = 1.3;

function shelfModel(b: Body): THREE.Group {
  const w = b.hx * 2;
  const top = Math.min(b.h, SHELF_TOP);
  // Shelves in one row match, and the next row has another colour.
  const alongX = Math.abs(Math.cos(b.angle)) > 0.5;
  const base = [TEAL, RED, BLUE][Math.round((alongX ? b.y : b.x) / 4.6) % 3];
  const white = gloss(0xfff8ec);
  const g = group(
    mesh(new THREE.BoxGeometry(w, 0.13, b.hy * 2 - 0.02), gloss(base), 0, 0.065, 0),
    mesh(new THREE.BoxGeometry(w, top - 0.13, 0.04), white, 0, (top + 0.13) / 2 - 0.02, 0),
    mesh(new THREE.BoxGeometry(w + 0.01, 0.05, 0.1), gloss(base), 0, top - 0.025, 0),
  );
  const levels = 2;
  const step = (top - 0.15) / levels;
  // A long shelf is made of bays, with a post between them, so the stock starts afresh in each.
  const bays = Math.max(1, Math.round(w / 2.2));
  const bay = w / bays;
  for (let level = 0; level < levels; level++) {
    const y = 0.15 + level * step;
    // The upper shelf is a little less deep, so the camera sees both.
    const deep = b.hy - level * 0.03;
    g.add(mesh(new THREE.BoxGeometry(w, 0.03, deep * 2 - 0.02), white, 0, y, 0));
    for (const side of [1, -1] as const) {
      const seed = b.id * 31.7 + level * 7.1 + side * 3;
      g.add(...priceRail(w, y - 0.01, side * (deep - 0.005), side, seed));
      for (let i = 0; i < bays; i++) {
        const left = -b.hx + i * bay;
        g.add(...stockRow(left + 0.03, left + bay - 0.03, y + 0.015, side * (deep - 0.045), step - 0.1, side, seed + i * 53.9));
      }
    }
  }
  for (let i = 0; i <= bays; i++) {
    const x = THREE.MathUtils.clamp(-b.hx + i * bay, -b.hx + 0.02, b.hx - 0.02);
    g.add(mesh(new THREE.BoxGeometry(0.04, top - 0.15, b.hy * 1.1), white, x, (top + 0.13) / 2 - 0.03, 0));
    g.add(mesh(new THREE.BoxGeometry(0.05, 0.05, b.hy * 1.1 + 0.01), gloss(base), x, top - 0.026, 0));
  }
  return g;
}

function shelfEndModel(b: Body): THREE.Group {
  // Not every other one: a map often lists shelf, end, shelf, end.
  const colour = pick([RED, BLUE], b.id);
  const h = Math.min(b.h, SHELF_END_TOP);
  const w = b.hx * 2;
  const d = b.hy * 2;
  const n = `n${(b.id % 9) + 1}`;
  const g = group(
    mesh(box(w, h, d, 0.05), gloss(colour), 0, h / 2, 0),
    mesh(box(w + 0.03, 0.1, d + 0.03, 0.03), gloss(YELLOW), 0, 0.05, 0),
    mesh(box(w + 0.02, 0.05, d + 0.02, 0.02), gloss(0xffffff), 0, h - 0.1, 0),
  );
  for (const side of [1, -1]) {
    const turn = (side * Math.PI) / 2;
    const x = side * (b.hx + 0.002);
    // The broad sides: the aisle number above an offer.
    g.add(sticker(n, 0.36, 0.36, x, h - 0.33, 0, turn));
    g.add(sticker(`burst${b.id % 3}`, Math.min(0.6, d * 0.5), Math.min(0.6, d * 0.5), x, 0.45, 0, turn));
    // The number is on the narrow edge as well, because the camera often sees only that.
    g.add(sticker(n, w * 0.86, w * 0.86, 0, h - 0.27, side * (b.hy + 0.002), side > 0 ? 0 : Math.PI));
  }
  return g;
}

// ---------------------------------------------------------------- trolley

type Point = [number, number, number];

/** A straight piece of round rod between two points. */
function rod(a: Point, b: Point, r: number, sides = 4, material: THREE.Material = metal(0xe9eef2, 0.25)): THREE.Mesh {
  const from = new THREE.Vector3(...a);
  const way = new THREE.Vector3(...b).sub(from);
  const m = mesh(new Cylinder(r, r, way.length(), sides, 1, true), material);
  m.position.copy(from).addScaledVector(way, 0.5);
  m.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), way.normalize());
  return m;
}

/**
 * The space inside a trolley's basket, for riders and groceries. `floor` is
 * the height of its bottom and `rim` that of its lowest edge. The half sizes
 * are those of the bottom, round the point `x` on the trolley's long axis.
 */
export const TROLLEY_BASKET = { x: 0.025, floor: 0.4, rim: 0.78, hx: 0.41, hy: 0.26 } as const;

const mix = (a: number, b: number, t: number) => a + (b - a) * t;
/** A point on the basket: u from back to front, v from side to side (-1 to 1), t from bottom to rim (0 to 1). */
function onBasket(u: number, v: number, t: number): Point {
  const k = (u + 1) / 2;
  const half = mix(mix(0.285, 0.325, t), mix(0.265, 0.305, t), k);
  return [mix(mix(-0.4, -0.44, t), mix(0.45, 0.505, t), k), mix(mix(0.385, 0.86, t), mix(0.4, 0.78, t), k), v * half];
}

/** One mesh made from a few still parts, to be drawn several times. */
function joined(...parts: THREE.Object3D[]): THREE.Mesh {
  return compact(group(...parts)).children[0] as THREE.Mesh;
}
let castor: { fork: THREE.Mesh; wheel: THREE.Mesh } | undefined;
const castorParts = () =>
  (castor ??= {
    fork: joined(
      mesh(new Cylinder(0.02, 0.02, 0.05, 8), gloss(0x7f8994), 0, 0.15, 0),
      mesh(new THREE.BoxGeometry(0.06, 0.018, 0.07), gloss(0x7f8994), -0.015, 0.132, 0),
      ...[-1, 1].map((s) => {
        const arm = mesh(new THREE.BoxGeometry(0.03, 0.09, 0.01), gloss(0x7f8994), -0.026, 0.095, s * 0.031);
        arm.rotation.z = -0.25;
        return arm;
      }),
    ),
    wheel: joined(
      mesh(new Cylinder(0.064, 0.064, 0.044, 16).rotateX(Math.PI / 2), gloss(0x24202c, 0.5)),
      mesh(new Cylinder(0.034, 0.034, 0.05, 6).rotateX(Math.PI / 2), gloss(0xffffff)),
      mesh(new THREE.BoxGeometry(0.095, 0.016, 0.047), gloss(0x8d96a0)),
    ),
  });

function trolleyModel(b: Body): THREE.Group {
  const steel = metal(0xe9eef2, 0.25);
  const colour = [PINK, BLUE, YELLOW, GREEN, ORANGE, PURPLE][b.id % 6];
  const plastic = gloss(colour);
  const g = group();
  const line = (a: Point, c: Point, r = 0.0075) => g.add(rod(a, c, r, r > 0.01 ? 7 : 4));
  const spread = (n: number) => Array.from({ length: n }, (_, i) => (i / (n - 1)) * 2 - 1);

  for (const v of [-1, 1]) {
    for (const u of spread(10)) line(onBasket(u, v, 0), onBasket(u, v, 1));
    for (const t of [0.3, 0.62]) line(onBasket(-1, v, t), onBasket(1, v, t));
  }
  for (const u of [-1, 1]) {
    for (const v of spread(7).slice(1, -1)) line(onBasket(u, v, 0), onBasket(u, v, 1));
    for (const t of [0.3, 0.62]) line(onBasket(u, -1, t), onBasket(u, 1, t));
  }
  for (const v of spread(7).slice(1, -1)) line(onBasket(-1, v, 0), onBasket(1, v, 0));
  for (const u of spread(10).slice(1, -1)) line(onBasket(u, -1, 0), onBasket(u, 1, 0));
  for (const t of [0, 1]) {
    const r = t ? 0.017 : 0.012;
    const corners = [onBasket(-1, -1, t), onBasket(1, -1, t), onBasket(1, 1, t), onBasket(-1, 1, t)];
    corners.forEach((p, i) => {
      line(p, corners[(i + 1) % 4], r);
      g.add(mesh(new Ball(r, 8, 6), steel, ...p));
    });
  }

  // Frame: down from the back of the basket, then forward along the floor.
  const feet: Point[] = [];
  for (const v of [-1, 1]) {
    const back: Point = [-0.36, 0.175, v * 0.265];
    const front: Point = [0.4, 0.175, v * 0.23];
    feet.push(back, front);
    g.add(
      mesh(tube([onBasket(-1, v, 0.35), [-0.415, 0.4, v * 0.295], [-0.4, 0.22, v * 0.285], [-0.34, 0.185, v * 0.262], [0.05, 0.18, v * 0.25], front], 0.016, 20, 7), steel),
      rod([0.1, 0.18, v * 0.248], onBasket(0.55, v, 0), 0.012, 6),
    );
    // Arms up to the handle.
    g.add(mesh(tube([onBasket(-0.9, v, 1), [-0.45, 0.9, v * 0.31], [-0.5, 0.93, v * 0.3]], 0.015, 8, 7), steel));
    g.add(mesh(box(0.06, 0.06, 0.05, 0.02), gloss(INK), -0.5, 0.93, v * 0.3));
    // Bumpers on the front corners.
    g.add(mesh(new Ball(0.032, 10, 8), plastic, ...onBasket(1, v, 1)));
  }
  line([-0.35, 0.18, -0.265], [-0.35, 0.18, 0.265], 0.012);
  line([0.36, 0.18, -0.23], [0.36, 0.18, 0.23], 0.012);
  g.add(mesh(new Cylinder(0.026, 0.026, 0.56, 12).rotateX(Math.PI / 2), plastic, -0.5, 0.93, 0));

  // The child seat, folded up against the back.
  const flap = mesh(box(0.022, 0.23, 0.46, 0.01), plastic, -0.4, 0.72, 0);
  flap.rotation.z = 0.085;
  g.add(flap);
  // The shop's name on the front.
  const plate = group(mesh(box(0.3, 0.13, 0.014, 0.006), gloss(YELLOW)), sticker('logo', 0.29, 0.115, 0, 0, 0.0085));
  const [px, py] = onBasket(1, 0, 0.62);
  plate.position.set(px + 0.016, py, 0);
  plate.rotation.set(0, Math.PI / 2, 0);
  g.add(plate);

  const { fork, wheel } = castorParts();
  const forks = new THREE.InstancedMesh(fork.geometry, fork.material, 4);
  const wheels = new THREE.InstancedMesh(wheel.geometry, wheel.material, 4);
  forks.castShadow = wheels.castShadow = true;
  g.add(forks, wheels);
  const pose = new THREE.Object3D();
  pose.rotation.order = 'YXZ';
  let rolled = 0;
  const animate = ((time, dt, speed) => {
    rolled += (speed * dt) / 0.064;
    feet.forEach(([x, , z], i) => {
      // There is one bad wheel on every trolley.
      const shimmy = (i === b.id % 4 ? 0.7 : 0.1) * Math.min(1, speed / 2);
      const turn = Math.sin(b.id * 2.7 + i * 1.9) * 0.3 * (1 - Math.min(1, speed / 2)) + Math.sin(time * 26 + i * 2) * shimmy;
      pose.position.set(x, 0, z);
      pose.rotation.set(0, turn, 0);
      pose.updateMatrix();
      forks.setMatrixAt(i, pose.matrix);
      pose.position.set(x - Math.cos(turn) * 0.034, 0.064, z + Math.sin(turn) * 0.034);
      pose.rotation.z = -rolled;
      pose.updateMatrix();
      wheels.setMatrixAt(i, pose.matrix);
    });
    forks.instanceMatrix.needsUpdate = wheels.instanceMatrix.needsUpdate = true;
  }) satisfies Animate;
  animate(0, 0, 0);
  g.userData.animate = animate;
  return g;
}

// ---------------------------------------------------------------- big fittings

const glass = new THREE.MeshPhysicalMaterial({ color: 0xc8f2ff, transparent: true, opacity: 0.3, roughness: 0.05, side: THREE.DoubleSide, depthWrite: false });

function freezerModel(b: Body): THREE.Group {
  const w = b.hx * 2;
  const d = b.hy * 2;
  const top = b.h - 0.13;
  const white = gloss(0xfffaf0);
  const wall = 0.08;
  const g = group(
    mesh(box(w, 0.42, d, 0.05), white, 0, 0.26, 0),
    mesh(new THREE.BoxGeometry(w - 0.06, 0.1, d - 0.06), gloss(INK), 0, 0.05, 0),
    mesh(new THREE.BoxGeometry(w - 0.1, 0.02, d - 0.1), gloss(0x8fdcf0), 0, 0.475, 0),
  );
  const panes: THREE.Mesh[] = [];
  for (const s of [-1, 1]) {
    g.add(mesh(new THREE.BoxGeometry(w - 0.02, top - 0.42, wall), white, 0, (top + 0.42) / 2, s * (b.hy - wall / 2)));
    g.add(mesh(new THREE.BoxGeometry(wall, top - 0.42, d - 0.02), white, s * (b.hx - wall / 2), (top + 0.42) / 2, 0));
    // A bright band all round, a chrome lip, and glass above it.
    g.add(mesh(new THREE.BoxGeometry(w + 0.012, 0.11, 0.02), gloss(PINK), 0, 0.36, s * b.hy));
    g.add(mesh(new THREE.BoxGeometry(0.02, 0.11, d + 0.012), gloss(PINK), s * b.hx, 0.36, 0));
    g.add(mesh(box(w + 0.02, 0.045, wall + 0.03, 0.018), metal(), 0, top, s * (b.hy - wall / 2)));
    g.add(mesh(box(wall + 0.03, 0.045, d + 0.02, 0.018), metal(), s * (b.hx - wall / 2), top, 0));
    panes.push(mesh(new THREE.BoxGeometry(w - 0.06, 0.11, 0.014), glass, 0, top + 0.07, s * (b.hy - 0.035), false));
    panes.push(mesh(new THREE.BoxGeometry(0.014, 0.11, d - 0.08), glass, s * (b.hx - 0.035), top + 0.07, 0, false));
    for (const z of [-1, 1]) g.add(mesh(new Cylinder(0.014, 0.014, 0.13, 6), metal(), s * (b.hx - 0.035), top + 0.065, z * (b.hy - 0.035)));
    g.add(mesh(new Cylinder(0.011, 0.011, w - 0.06, 6).rotateZ(Math.PI / 2), metal(), 0, b.h - 0.008, s * (b.hy - 0.035)));
  }
  g.add(...panes);

  // One bay after another: pizzas, tubs, peas.
  const bays = Math.max(1, Math.round(w / 0.72));
  const bay = (w - wall * 2) / bays;
  for (let i = 0; i < bays; i++) {
    const x = -b.hx + wall + (i + 0.5) * bay;
    if (i) g.add(mesh(new THREE.BoxGeometry(0.02, 0.22, d - wall * 2), metal(), x - bay / 2, 0.58, 0));
    const kind = (i + b.id) % 3;
    for (const z of [-0.21, 0.21]) {
      const seed = b.id * 9.7 + i * 3.1 + z;
      if (kind === 0) g.add(pizzaPile(x, z, 2 + Math.floor(hash(seed) * 2), seed));
      else if (kind === 1) for (const dx of [-0.16, 0.16]) g.add(tub(x + dx, z, pick([PINK, BLUE, GREEN], seed + dx)), tub(x + dx + 0.01, z, pick([YELLOW, PURPLE, ORANGE], seed - dx), 0.12));
      else for (let k = 0; k < 4; k++) g.add(peaBag(x - 0.2 + k * 0.12, z, seed + k));
    }
  }
  for (const s of [-1, 1]) g.add(sticker('burst2', 0.36, 0.36, -b.hx + 0.3, 0.33, s * (b.hy + 0.014), s > 0 ? 0 : Math.PI));
  return g;
}

function pizzaPile(x: number, z: number, count: number, seed: number): THREE.Group {
  const g = group();
  for (let i = 0; i < count; i++) {
    const lid = mesh(labels().plane('pizza', 0.37, 0.37).rotateX(-Math.PI / 2), labels().material, 0, 0.027, 0);
    const p = group(mesh(new THREE.BoxGeometry(0.38, 0.05, 0.38), gloss([RED, GREEN][i % 2]), 0, 0, 0), lid);
    p.position.set(0, 0.52 + i * 0.054, 0);
    p.rotation.y = (hash(seed + i) - 0.5) * 0.3;
    g.add(p);
  }
  g.position.set(x, 0, z);
  return g;
}

function tub(x: number, z: number, colour: number, y = 0): THREE.Group {
  const lid = mesh(labels().plane('tub', 0.26, 0.26).rotateX(-Math.PI / 2), labels().material, 0, 0.131, 0);
  const g = group(
    mesh(new Cylinder(0.135, 0.11, 0.1, 16), gloss(0xffffff), 0, 0.05, 0),
    mesh(new Cylinder(0.142, 0.142, 0.03, 16), gloss(colour), 0, 0.115, 0),
    lid,
  );
  g.position.set(x, 0.485 + y, z);
  return g;
}

function peaBag(x: number, z: number, seed: number): THREE.Group {
  const bag = new Ball(0.5, 10, 8);
  bag.scale(0.27, 0.34, 0.12);
  const g = group(
    mesh(bag, gloss(GREEN, 0.25, 1)),
    mesh(new THREE.BoxGeometry(0.24, 0.05, 0.012), gloss(0x1b8a42), 0, 0.165, 0),
    sticker('peas', 0.2, 0.25, 0, 0, 0.062),
  );
  // They stand in a row like files, leaning back.
  g.rotation.set(-0.4, (hash(seed + 2) - 0.5) * 0.3, (hash(seed) - 0.5) * 0.2, 'YXZ');
  g.position.set(x + 0.02, 0.6, z + (hash(seed) - 0.5) * 0.06);
  return g;
}

let belt: THREE.MeshPhysicalMaterial | undefined;
function beltMaterial(): THREE.MeshPhysicalMaterial {
  if (!belt) {
    const map = canvasTexture(128, 32, (c) => {
      fill(c, '#2a2631', 128, 32);
      c.fillStyle = '#4d4759';
      c.fillRect(0, 0, 10, 32);
      c.fillStyle = '#17141c';
      c.fillRect(10, 0, 5, 32);
    });
    map.wrapS = map.wrapT = THREE.RepeatWrapping;
    belt = new THREE.MeshPhysicalMaterial({ map, roughness: 0.55, clearcoat: 0.2 });
  }
  return belt;
}

function checkoutModel(b: Body): THREE.Group {
  const w = b.hx * 2;
  const d = b.hy * 2;
  const top = b.h - 0.12;
  const n = (b.id % 9) + 1;
  const colour = [TEAL, BLUE, PINK][b.id % 3];
  const chrome = metal();
  const g = group(
    mesh(box(w, top - 0.1, d, 0.06), gloss(CREAM), 0, (top - 0.1) / 2 + 0.08, 0),
    mesh(new THREE.BoxGeometry(w - 0.08, 0.1, d - 0.08), gloss(INK), 0, 0.05, 0),
    mesh(box(w + 0.02, 0.2, d + 0.02, 0.05), gloss(colour), 0, top - 0.2, 0),
    mesh(box(w + 0.03, 0.05, d + 0.03, 0.02), chrome, 0, top - 0.03, 0),
  );
  // The belt runs from the customer's end (-x) to the till.
  const length = w * 0.62;
  const middle = -b.hx + 0.06 + length / 2;
  const material = beltMaterial();
  const face = new THREE.PlaneGeometry(length, d * 0.6).rotateX(-Math.PI / 2);
  const uv = face.attributes.uv;
  for (let i = 0; i < uv.count; i++) uv.setX(i, (uv.getX(i) * length) / 0.16);
  const z = 0.06;
  g.add(mesh(face, material, middle, top + 0.022, z));
  for (const s of [-1, 1]) {
    g.add(mesh(box(length + 0.06, 0.045, 0.035, 0.015), chrome, middle, top + 0.015, z + s * (d * 0.3 + 0.015)));
    g.add(mesh(new Cylinder(0.022, 0.022, d * 0.6, 10).rotateX(Math.PI / 2), chrome, middle + (s * length) / 2, top + 0.004, z));
  }
  // "Next, please."
  const bar = group(mesh(new Cylinder(0.035, 0.035, d * 0.52, 3).rotateX(Math.PI / 2), gloss(YELLOW), 0, 0.02, 0));
  bar.position.set(middle + length * 0.2, top + 0.022, z);
  bar.rotation.y = 0.12;
  g.add(bar);

  // Glass to scan things over, and a steel tray for the bags.
  g.add(mesh(new THREE.BoxGeometry(0.2, 0.012, 0.26), gloss(0xe0203a, 0.1, 1), middle + length / 2 + 0.15, top, z));
  g.add(mesh(new THREE.BoxGeometry(b.hx * 0.42, 0.014, d * 0.6), metal(0xb7c1c9, 0.35), b.hx * 0.77, top, z));

  const till = group(
    mesh(box(0.3, 0.09, 0.24, 0.025), gloss(INK), 0, 0.045, 0),
    mesh(box(0.05, 0.16, 0.05, 0.015), gloss(INK), 0, 0.14, -0.04),
  );
  const screen = group(mesh(box(0.32, 0.23, 0.035, 0.015), gloss(0xffffff)));
  const picture = mesh(labels().plane('screen', 0.28, 0.19), labels().lit, 0, 0, 0.0185, false);
  screen.add(picture);
  screen.position.set(0, 0.27, -0.03);
  screen.rotation.x = -0.35;
  till.add(screen);
  for (let i = 0; i < 9; i++) till.add(mesh(new THREE.BoxGeometry(0.04, 0.02, 0.035), gloss(i === 8 ? GREEN : 0xffffff), -0.06 + (i % 3) * 0.06, 0.094, 0.0 + Math.floor(i / 3) * 0.045));
  till.position.set(b.hx * 0.45, top, -b.hy + 0.17);
  g.add(till);
  const reader = group(
    mesh(new Cylinder(0.014, 0.014, 0.16, 6), chrome, 0, 0.08, 0),
    mesh(box(0.1, 0.035, 0.15, 0.014), gloss(INK), 0, 0.17, 0),
    mesh(new THREE.BoxGeometry(0.075, 0.01, 0.045), gloss(0x7cf0c8), 0, 0.186, -0.04),
    mesh(new THREE.BoxGeometry(0.075, 0.01, 0.065), gloss(0xffffff), 0, 0.186, 0.028),
  );
  reader.position.set(b.hx * 0.45 + 0.3, top, b.hy - 0.13);
  reader.children.slice(1).forEach((o) => (o.rotation.x = 0.25));
  g.add(reader);

  // The lane light. Its pole is thin and nothing bumps into it.
  const lamp = group(
    mesh(new Cylinder(0.02, 0.02, 0.62, 8), chrome, 0, 0.31, 0),
    mesh(new Cylinder(0.05, 0.05, 0.02, 12), chrome, 0, 0.01, 0),
    mesh(box(0.34, 0.34, 0.12, 0.05), gloss(colour), 0, 0.77, 0),
  );
  for (const s of [1, -1]) {
    const m = mesh(labels().plane(`n${n}`, 0.27, 0.27), labels().lit, 0, 0.77, s * 0.0615, false);
    m.rotation.y = s > 0 ? 0 : Math.PI;
    lamp.add(m);
  }
  lamp.position.set(b.hx - 0.12, top, -b.hy + 0.1);
  g.add(lamp);
  for (const s of [1, -1]) g.add(sticker('logo', 0.5, 0.19, -b.hx * 0.4, 0.34, s * (b.hy + 0.002), s > 0 ? 0 : Math.PI));

  // All belts share a material, and all run at the same speed.
  g.userData.animate = ((time) => {
    material.map!.offset.x = -((time * 1.4) % 1);
  }) satisfies Animate;
  return g;
}

// ---------------------------------------------------------------- groceries

const FRUIT = [
  { colour: ORANGE, squash: 0.95, stalk: 0x3fae49 },
  { colour: 0xe8283a, squash: 0.9, stalk: 0x6b3f1f },
  { colour: 0xffd92e, squash: 1.25, stalk: 0xd9b01a },
  { colour: 0x86d13a, squash: 0.92, stalk: 0x6b3f1f },
];

/** A heap of round fruit in a tray of half sizes hx, hz, with its top layer on `y`. */
export function fruitHeap(hx: number, hz: number, y: number, r: number, type: number, seed: number): THREE.Object3D[] {
  const { colour, squash, stalk } = FRUIT[type % FRUIT.length];
  const shape = new Ball(r, 10, 7);
  if (squash > 1) shape.rotateZ(Math.PI / 2).scale(squash, 0.95, 0.95);
  else shape.scale(1, squash, 1);
  const out: THREE.Object3D[] = [];
  const layer = (nx: number, nz: number, level: number) => {
    for (let i = 0; i < nx * nz; i++) {
      const s = seed + i * 3.3 + level * 50;
      const x = ((i % nx) + 0.5) / nx - 0.5;
      const z = (Math.floor(i / nx) + 0.5) / nz - 0.5;
      const inset = level ? 0.72 : 1;
      const m = mesh(shape, gloss(colour, 0.25, 1), x * hx * 2 * inset, y + level * r * 1.15 + (hash(s) - 0.5) * r * 0.3, z * hz * 2 * inset);
      m.rotation.set(hash(s + 1) * 0.6 - 0.3, hash(s + 2) * 6, hash(s + 3) * 0.6 - 0.3);
      m.add(mesh(new Cylinder(r * 0.08, r * 0.11, r * 0.3, 5), gloss(stalk), 0, r * squash * (squash > 1 ? 0.76 : 1), 0));
      out.push(m);
    }
  };
  const nx = Math.max(1, Math.floor((hx * 2) / (r * 1.95)));
  const nz = Math.max(1, Math.floor((hz * 2) / (r * 1.95)));
  layer(nx, nz, 0);
  if (nx > 1 && nz > 1) layer(nx - 1, nz - 1, 1);
  return out;
}

function crateModel(b: Body): THREE.Group {
  const w = b.hx * 2;
  const d = b.hy * 2;
  const pine = gloss(0xe0a45c, 0.6, 0.15);
  const dark = gloss(0xc07f3c, 0.6, 0.15);
  const side = b.h * 0.8;
  const g = group(mesh(new THREE.BoxGeometry(w - 0.03, 0.03, d - 0.03), dark, 0, 0.03, 0));
  const board = side / 3 - 0.018;
  for (let i = 0; i < 3; i++) {
    const y = 0.012 + board / 2 + i * (board + 0.02);
    for (const s of [-1, 1]) {
      g.add(mesh(box(w, board, 0.022, 0.008), i % 2 ? dark : pine, 0, y, s * (b.hy - 0.012)));
      g.add(mesh(box(0.022, board, d - 0.03, 0.008), i % 2 ? dark : pine, s * (b.hx - 0.014), y, 0));
    }
  }
  for (const x of [-1, 1]) for (const z of [-1, 1]) g.add(mesh(box(0.05, side + 0.02, 0.05, 0.012), dark, x * (b.hx - 0.045), side / 2, z * (b.hy - 0.045)));
  g.add(mesh(new THREE.BoxGeometry(w - 0.06, 0.02, d - 0.06), gloss(0x3f9a4a, 0.8, 0), 0, side * 0.62, 0));
  g.add(...fruitHeap(b.hx - 0.04, b.hy - 0.04, side * 0.88, 0.076, b.id, b.id * 7));
  for (const s of [1, -1]) g.add(sticker(`label${(b.id * 5) % 12}`, 0.15, 0.17, 0, side * 0.48, s * (b.hy + 0.002), s > 0 ? 0 : Math.PI));
  return g;
}

const tinLid = lathe([[0.087, 0.184], [0.091, 0.19], [0.09, 0.198], [0.083, 0.2], [0.08, 0.19], [0.066, 0.19], [0.06, 0.195], [0.054, 0.19], [0, 0.19]], 20);
const tinFoot = lathe([[0, 0.002], [0.089, 0], [0.091, 0.01], [0.087, 0.016]], 20);
const tinStripe = new Cylinder(0.087, 0.087, 0.0337, 20, 1, true);

/** Red, yellow and blue paint, white paint, and chrome. */
const TIN_COLOURS = [0xf0382f, 0xf7b125, 0x2b7de8, 0xfff6e6, 0xe4e9ed];
const CHROME = 4;
let tin: THREE.MeshPhysicalMaterial | undefined;

/** Paint and chrome in one material, picked by texture coordinates, so that a whole tin is one draw call. */
function tinMaterial(): THREE.MeshPhysicalMaterial {
  if (!tin) {
    const swatches = (colour: (i: number) => string) => {
      const t = canvasTexture(TIN_COLOURS.length * 8, 8, (c) => TIN_COLOURS.forEach((_, i) => ((c.fillStyle = colour(i)), c.fillRect(i * 8, 0, 8, 8))));
      t.magFilter = t.minFilter = THREE.NearestFilter;
      t.generateMipmaps = false;
      return t;
    };
    // Red is the clear coat, green the roughness and blue the metal.
    const finish = swatches((i) => (i === CHROME ? 'rgb(0,56,242)' : 'rgb(255,76,0)'));
    finish.colorSpace = THREE.NoColorSpace;
    tin = new THREE.MeshPhysicalMaterial({
      map: swatches((i) => css(TIN_COLOURS[i])),
      clearcoatMap: finish,
      roughnessMap: finish,
      metalnessMap: finish,
      clearcoat: 0.8,
      clearcoatRoughness: 0.2,
      roughness: 1,
      metalness: 1,
    });
  }
  return tin;
}

function canModel(b: Body): THREE.Group {
  const part = (shape: THREE.BufferGeometry, swatch: number, y = 0) => {
    const g = shape.clone();
    const uv = g.attributes.uv;
    for (let i = 0; i < uv.count; i++) uv.setXY(i, (swatch + 0.5) / TIN_COLOURS.length, 0.5);
    return mesh(g, tinMaterial(), 0, y, 0);
  };
  const stripes = [0, 1, 2, 3, 4].map((i) => part(tinStripe, i % 2 ? 3 : b.id % 3, 0.0158 + (i + 0.5) * 0.0337));
  return group(part(tinLid, CHROME), part(tinFoot, CHROME), ...stripes);
}

function cerealModel(b: Body): THREE.Group {
  const { colour, name } = CEREALS[b.id % 3];
  const w = b.hx * 2;
  const d = b.hy * 2;
  const g = group(
    mesh(box(w, b.h, d, 0.008), gloss(colour), 0, b.h / 2, 0),
    mesh(new THREE.BoxGeometry(w * 0.4, 0.004, d * 0.5), gloss(0xffffff), 0, b.h, 0),
  );
  for (const s of [1, -1]) {
    g.add(sticker(name, w - 0.008, b.h - 0.008, 0, b.h / 2, s * (b.hy + 0.0015), s > 0 ? 0 : Math.PI));
    g.add(sticker('facts', d * 0.75, b.h * 0.7, s * (b.hx + 0.0015), b.h * 0.48, 0, (s * Math.PI) / 2));
  }
  return g;
}

function milkModel(b: Body): THREE.Group {
  const colour = gloss([BLUE, GREEN, RED][b.id % 3]);
  const w = b.hx * 2;
  const body = 0.205;
  const slope = new THREE.Shape([new THREE.Vector2(-b.hx, 0), new THREE.Vector2(b.hx, 0), new THREE.Vector2(0.006, 0.07), new THREE.Vector2(-0.006, 0.07)]);
  // The roof's ridge runs along x.
  const roof = new THREE.ExtrudeGeometry(slope, { depth: w, bevelEnabled: false }).translate(0, 0, -b.hx).rotateY(Math.PI / 2);
  const cap = mesh(new Cylinder(0.026, 0.026, 0.03, 12), gloss(0xffffff), 0, body + 0.047, 0.047);
  cap.rotation.x = 0.72;
  const g = group(
    mesh(box(w, body, w, 0.008), gloss(0xffffff), 0, body / 2, 0),
    mesh(new THREE.BoxGeometry(w + 0.003, 0.025, w + 0.003), colour, 0, 0.0135, 0),
    mesh(roof, colour, 0, body - 0.002, 0),
    mesh(box(w, 0.034, 0.016, 0.005), gloss(0xffffff), 0, 0.282, 0),
    cap,
  );
  for (let i = 0; i < 4; i++) {
    const a = (i * Math.PI) / 2;
    g.add(sticker('milk', w - 0.006, 0.175, Math.sin(a) * (b.hx + 0.001), 0.115, Math.cos(a) * (b.hx + 0.001), a));
  }
  return g;
}

function melonModel(): THREE.Group {
  const skin = labels().wrap('melon', new Ball(0.17, 24, 14)).scale(1, 0.89, 1);
  const stalk = tube([[0, 0.145, 0], [0.008, 0.164, 0], [0.03, 0.174, 0.01]], 0.009, 6, 6);
  // It leans a little, so that the stripes meet where they can be seen.
  const melon = group(mesh(skin, labels().material), mesh(stalk, gloss(0x7a9a3a)));
  melon.position.y = 0.155;
  melon.rotation.set(0.3, 0, -0.2);
  return group(melon);
}

const bagFilm = new THREE.MeshPhysicalMaterial({ color: 0xffffff, transparent: true, opacity: 0.22, roughness: 0.12, clearcoat: 1, depthWrite: false });

/** The outline of a slice of bread, `k` times as big. */
function slice(k: number): THREE.Shape {
  const s = new THREE.Shape();
  s.moveTo(-0.055 * k, 0);
  s.lineTo(0.055 * k, 0);
  s.lineTo(0.058 * k, 0.07 * k);
  s.bezierCurveTo(0.09 * k, 0.1 * k, 0.06 * k, 0.132 * k, 0, 0.13 * k);
  s.bezierCurveTo(-0.06 * k, 0.132 * k, -0.09 * k, 0.1 * k, -0.058 * k, 0.07 * k);
  return s;
}
const loafPiece = (k: number, x: number, length: number) =>
  toCreasedNormals(new THREE.ExtrudeGeometry(slice(k), { depth: length, bevelEnabled: false, curveSegments: 7 }), 0.9).rotateY(Math.PI / 2).translate(x, 0.005, 0);

function breadModel(): THREE.Group {
  const g = group();
  // One loaf, with pale lines where it has been sliced.
  g.add(mesh(loafPiece(1, -0.17, 0.267), gloss(0xcf7a2c, 0.5, 0.4)));
  for (let i = 0; i < 9; i++) g.add(mesh(loafPiece(1.012, -0.145 + i * 0.027, 0.004), gloss(0xffe3b0, 0.8, 0)));
  for (const x of [-0.1715, 0.0975]) g.add(mesh(loafPiece(0.9, x, 0.001), gloss(0xffe3b0, 0.8, 0)));
  const film = mesh(loafPiece(1.06, -0.178, 0.29), bagFilm, 0, -0.003, 0, false);
  const band = mesh(loafPiece(1.075, -0.095, 0.12), gloss(RED, 0.25, 1), 0, -0.004, 0);
  g.add(film, band);
  for (const s of [1, -1]) g.add(sticker('bread', 0.118, 0.056, -0.035, 0.041, s * 0.0645, s > 0 ? 0 : Math.PI));
  const onTop = mesh(labels().plane('bread', 0.118, 0.07).rotateX(-Math.PI / 2), labels().material, -0.035, 0.1445, 0);
  g.add(onTop);
  // The twisted end of the bag and its clip.
  const end = new Cylinder(0.014, 0.052, 0.045, 10, 1, true).rotateZ(-Math.PI / 2);
  const frill = new Cylinder(0.042, 0.012, 0.035, 10, 1, true).rotateZ(-Math.PI / 2);
  const plastic = gloss(0xffd9c2, 0.15, 1);
  g.add(mesh(end, plastic, 0.128, 0.06, 0), mesh(frill, plastic, 0.166, 0.06, 0), mesh(new Ring(0.015, 0.007, 6, 12).rotateY(Math.PI / 2), gloss(BLUE), 0.15, 0.06, 0));
  return g;
}

function looRollModel(b: Body): THREE.Group {
  const r = 0.066;
  const h = b.h / 2 - 0.006;
  const roll = lathe([[0.024, 0], [r - 0.006, 0], [r, 0.008], [r, h - 0.008], [r - 0.006, h], [0.024, h], [0.022, h - 0.03]], 16);
  const paper = gloss(0xffffff, 0.8, 0.1);
  const g = group();
  for (let i = 0; i < 6; i++) {
    const x = ((i % 3) - 1) * 0.132;
    const z = i < 3 ? -0.069 : 0.069;
    g.add(mesh(roll, paper, x, 0.004, z), mesh(roll, paper, x, h + 0.008, z));
    g.add(mesh(new Cylinder(0.024, 0.024, 0.01, 10), gloss(0x8a5a35, 0.9, 0), x, h * 2 - 0.012, z));
  }
  g.add(mesh(box(b.hx * 2, b.h, b.hy * 2, 0.04), bagFilm, 0, b.h / 2, 0, false));
  g.add(mesh(box(b.hx * 2 + 0.004, 0.13, b.hy * 2 + 0.004, 0.035), gloss(0x2f86f5), 0, b.h / 2, 0));
  for (const s of [1, -1]) g.add(sticker('loo', 0.25, 0.128, 0, b.h / 2, s * (b.hy + 0.0035), s > 0 ? 0 : Math.PI));
  // A handle to carry it by.
  g.add(mesh(new Ring(0.05, 0.007, 5, 14, Math.PI), gloss(0x2f86f5), 0, b.h - 0.012, 0));
  return g;
}

export const supermarketProps = {
  trolley: trolleyModel,
  shelf: shelfModel,
  shelfEnd: shelfEndModel,
  freezer: freezerModel,
  checkout: checkoutModel,
  crate: crateModel,
  can: canModel,
  cereal: cerealModel,
  milk: milkModel,
  melon: melonModel,
  bread: breadModel,
  looRoll: looRollModel,
} satisfies Record<string, Builder>;
