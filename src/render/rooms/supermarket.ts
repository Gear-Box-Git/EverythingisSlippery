import * as THREE from 'three';
import { Ball, Cylinder, Ring, box, canvasTexture, gloss, group, mesh, metal, moving, tube } from '../materials';
import { type Sheet, burst, dot, fill, fruitHeap, hash, priceRail, print, printSheet, stockRow } from '../props/supermarket';
import { DAYLIGHT, type Room, WALL_H, kerb, waxFloor } from './parts';

const WALL = 0x5cc0bc;
const PINK = 0xff3f74;
const YELLOW = 0xffc51f;
const CREAM = 0xfff3dc;
const INK = 0x1f1a26;

/** Fittings that move by themselves. */
type Tick = (time: number) => void;

/** Walls, floor and fittings of the supermarket. Nothing here can be bumped into. */
export function buildSupermarket(width: number, depth: number): Room {
  const object = new THREE.Group();
  const ticks: Tick[] = [];
  object.add(
    waxFloor(width, depth, { a: '#fff1d2', b: '#ffd968', grout: 'rgba(120,80,40,.14)' }),
    kerb(width, depth, 0x2a1c26),
    ...backWall(width, ticks),
    ...sideWalls(width, depth),
  );
  return {
    object,
    background: 0x1f4a50,
    // Less light from everywhere than in other rooms, or this pale floor would swallow the shadows.
    // The sun stands behind the start, to light the sides of things that racers see.
    light: { ...DAYLIGHT, from: [-5, 13, 7], sky: 0xfffaf0, bounce: 0xffd9a0, fill: 0.5, shine: 0.42, sunStrength: 2.2, exposure: 0.92 },
    update: (time) => ticks.forEach((t) => t(time)),
  };
}

// ---------------------------------------------------------------- printed signs

const sign = (words: string, back: string, ink: string): [number, number, (c: CanvasRenderingContext2D, w: number, h: number) => void] => [
  512,
  112,
  (c, w, h) => {
    fill(c, back, w, h);
    print(c, words, w / 2, h / 2 + 4, 70, ink, w - 50);
  },
];

const poster = (back: string, rays: string, lines: [string, number, number, string][], art: (c: CanvasRenderingContext2D) => void): [number, number, (c: CanvasRenderingContext2D, w: number, h: number) => void] => [
  300,
  384,
  (c, w, h) => {
    fill(c, back, w, h);
    c.fillStyle = rays;
    for (let i = 0; i < 12; i++) {
      const a = (i / 12) * Math.PI * 2;
      c.beginPath();
      c.moveTo(w / 2, 220);
      c.lineTo(w / 2 + Math.cos(a) * 400, 220 + Math.sin(a) * 400);
      c.lineTo(w / 2 + Math.cos(a + 0.26) * 400, 220 + Math.sin(a + 0.26) * 400);
      c.fill();
    }
    art(c);
    for (const [words, y, size, ink] of lines) print(c, words, w / 2, y, size, ink, w - 28, '#1f1a26');
  },
];

/** How many aisle numbers there are before they start again. */
const NUMBERS = 20;

let sheet: Sheet | undefined;
const signs = (): Sheet =>
  (sheet ??= printSheet(2048, 1024, {
    save: poster('#ff3f74', '#ff5f8c', [['MASSIVE', 50, 56, '#fff'], ['SAVINGS', 106, 56, '#ffe14a'], ['MIND YOUR STEP', 350, 32, '#fff']], (c) => {
      burst(c, '#ffd21f', 150, 226, 98);
      print(c, '-7p', 150, 230, 92, '#e0203a', 160);
    }),
    melons: poster('#2cbf5e', '#45d076', [['MELONS', 52, 64, '#fff'], ['THEY ROLL!', 346, 40, '#ffe14a']], (c) => {
      dot(c, '#14692f', 150, 200, 96);
      dot(c, '#eaffd0', 150, 200, 84);
      dot(c, '#ff4a5a', 150, 200, 76);
      for (let i = 0; i < 9; i++) dot(c, '#1f1a26', 150 + Math.cos(i * 2.4) * (20 + (i % 3) * 18), 200 + Math.sin(i * 2.4) * (20 + (i % 3) * 18), 5, 8);
    }),
    tins: poster('#2f6df2', '#4a86ff', [['TINNED', 50, 60, '#fff'], ['SOMETHING', 104, 50, '#ffe14a'], ['4 FOR 5!', 346, 48, '#fff']], (c) => {
      for (const [x, y] of [[106, 246], [194, 246], [150, 160]]) {
        c.fillStyle = '#dfe6ea';
        c.fillRect(x - 38, y - 44, 76, 84);
        for (let i = 0; i < 5; i++) {
          c.fillStyle = i % 2 ? '#fff6e6' : '#f0382f';
          c.fillRect(x - 38, y - 35 + i * 14, 76, 14);
        }
      }
    }),
    socks: poster('#ffd21f', '#ffe05a', [['NO SHOES', 50, 56, '#fff'], ['NO GRIP', 106, 56, '#ff3f74'], ['NO REFUNDS', 348, 42, '#fff']], (c) => {
      c.lineCap = c.lineJoin = 'round';
      for (const [colour, wide] of [['#1f1a26', 84], ['#ffffff', 68]] as const) {
        c.strokeStyle = colour;
        c.lineWidth = wide;
        c.beginPath();
        c.moveTo(122, 176);
        c.lineTo(122, 262);
        c.lineTo(196, 278);
        c.stroke();
      }
      c.fillStyle = '#e8323c';
      for (const y of [160, 188, 216]) c.fillRect(88, y, 68, 14);
    }),
    lost: poster('#8250f2', '#9266ff', [['CLEAN-UP', 50, 54, '#fff'], ['AISLE 3', 106, 56, '#ffe14a'], ['AGAIN', 348, 56, '#fff']], (c) => {
      for (const [x, y, r] of [[96, 258, 38], [150, 244, 52], [206, 262, 36], [124, 206, 24], [184, 196, 18], [150, 166, 11]]) {
        dot(c, '#dff4ff', x, y, r);
        dot(c, '#ffffff', x - r * 0.3, y - r * 0.35, r * 0.28);
      }
    }),
    outside: [
      400,
      384,
      (c, w, h) => {
        fill(c, '#9be4ff', w, h);
        dot(c, '#fff3b0', 320, 70, 34);
        for (const [x, y] of [[70, 80], [230, 120]]) for (let i = 0; i < 4; i++) dot(c, '#ffffff', x + i * 24, y - (i % 2) * 12, 24, 18);
        for (let i = 0; i < 9; i++) dot(c, i % 2 ? '#4cc24a' : '#38a94a', i * 52, 250, 44, 48);
        c.fillStyle = '#8d93a3';
        c.fillRect(0, 262, w, h);
        c.fillStyle = '#fff';
        for (let i = 0; i < 6; i++) c.fillRect(i * 80, 290, 8, 90);
        c.fillStyle = '#f5483f';
        c.fillRect(96, 252, 130, 38);
        dot(c, '#f5483f', 160, 252, 46, 32);
        dot(c, '#c8f2ff', 160, 250, 34, 20);
        dot(c, '#1f1a26', 122, 292, 16);
        dot(c, '#1f1a26', 200, 292, 16);
      },
    ],
    dairy: sign('DAIRY-ISH', '#2f6df2', '#ffffff'),
    drinks: sign('WOBBLY DRINKS', '#7b45f0', '#ffffff'),
    bakery: sign('BAKERY', '#ff8a26', '#ffffff'),
    fruit: sign('FRUIT & VEG', '#2cbf5e', '#ffffff'),
    offers: sign('BIG OFFERS', '#ff3f74', '#ffe14a'),
    doors: sign('SLIPPY MART', '#ffd21f', '#e0203a'),
    checkout: [
      1000,
      190,
      (c, w, h) => {
        // Letters only, to stick on the pink.
        print(c, 'CHECKOUT', w / 2, h / 2 + 7, 140, '#ffffff', w - 60);
      },
    ],
    aisle: [
      128,
      60,
      (c, w, h) => {
        fill(c, '#ffffff', w, h);
        print(c, 'AISLE', w / 2, h / 2 + 3, 36, '#1f1a26', w - 12);
      },
    ],
    ...Object.fromEntries(
      Array.from({ length: NUMBERS }, (_, i) => i + 1).map((n) => [
        `n${n}`,
        [
          128,
          128,
          (c: CanvasRenderingContext2D, w: number, h: number) => {
            fill(c, '#ffffff', w, h);
            print(c, `${n}`, w / 2, h / 2 + 5, 108, ['#e0203a', '#2348c8'][n % 2], w - 14);
          },
        ] as [number, number, (c: CanvasRenderingContext2D, w: number, h: number) => void],
      ]),
    ),
  }));

const printed = (name: string, w: number, h: number, x = 0, y = 0, z = 0, lit = false): THREE.Mesh => {
  const m = mesh(signs().plane(name, w, h), lit ? signs().lit : signs().material, x, y, z);
  m.castShadow = false;
  return m;
};

// ---------------------------------------------------------------- walls

const lamp = new THREE.MeshStandardMaterial({ color: 0xfffaf0, emissive: 0xfff3dc, emissiveIntensity: 1.1 });
const paint = gloss(WALL, 0.8, 0);

/** A stretch of plain wall with its skirting, a stripe, and a strip light along the top. Its middle is at x = 0. */
function plainWall(length: number, bottom = 0): THREE.Group {
  const g = group(
    mesh(new THREE.BoxGeometry(length + 0.02, WALL_H - bottom, 0.2), paint, 0, (WALL_H + bottom) / 2, -0.14),
    mesh(new THREE.BoxGeometry(length, 0.08, 0.26), gloss(CREAM), 0, WALL_H + 0.03, -0.12),
    mesh(box(length * 0.72, 0.07, 0.2, 0.02), gloss(0xffffff), 0, 2.98, 0.08),
    mesh(new THREE.BoxGeometry(length * 0.7, 0.05, 0.17), lamp, 0, 2.94, 0.1, false),
  );
  if (!bottom)
    g.add(
      mesh(new THREE.BoxGeometry(length, 0.2, 0.05), gloss(CREAM), 0, 0.1, -0.02),
      mesh(new THREE.BoxGeometry(length, 0.1, 0.03), gloss(YELLOW), 0, 0.95, -0.03),
      mesh(new THREE.BoxGeometry(length, 0.05, 0.03), gloss(PINK), 0, 0.85, -0.03),
    );
  return g;
}

/** The department's name on a thick board. */
function board(name: string, width: number, y = 2.58): THREE.Group {
  const w = Math.min(2.9, width * 0.86);
  const h = w * (112 / 512) * 0.82;
  const g = group(mesh(box(w + 0.1, h + 0.1, 0.09, 0.04), gloss(0xffffff)), printed(name, w, h, 0, 0, 0.047));
  g.position.set(0, y, 0.06);
  return g;
}

/** Tall fridges let into the wall, lit from inside. */
function fridges(name: string, width: number, seed: number, bottles: boolean): THREE.Group {
  const g = plainWall(width, 2.2);
  const deep = 0.42;
  const white = gloss(0xffffff, 0.4);
  const inside = new THREE.MeshStandardMaterial({ color: 0xdff6ff, emissive: 0xbfeaff, emissiveIntensity: 0.35 });
  const w = width - 0.1;
  g.add(
    mesh(new THREE.BoxGeometry(width, 2.2, 0.06), inside, 0, 1.1, -deep - 0.03),
    mesh(new THREE.BoxGeometry(width, 0.24, deep + 0.05), gloss(bottles ? 0x7b45f0 : 0x2f6df2), 0, 0.12, -deep / 2 + 0.02),
    mesh(new THREE.BoxGeometry(width, 0.12, 0.1), white, 0, 2.18, 0.0),
    mesh(new THREE.BoxGeometry(w, 0.05, 0.05), lamp, 0, 2.1, -0.1, false),
  );
  for (let level = 0; level < 4; level++) {
    const y = 0.26 + level * 0.46;
    g.add(mesh(new THREE.BoxGeometry(w, 0.025, deep - 0.06), white, 0, y, -deep / 2 - 0.02));
    for (const o of priceRail(w, y, -0.065, 1, seed + level)) g.add(o);
    for (const o of stockRow(-w / 2 + 0.03, w / 2 - 0.03, y + 0.013, -0.1, 0.36, 1, seed * 3 + level * 11, bottles ? 'bottles' : level % 2 ? 'boxes' : 'mixed')) g.add(o);
  }
  const doors = Math.max(2, Math.round(width / 0.9));
  const pane = new THREE.PlaneGeometry(width / doors - 0.08, 1.9);
  for (let i = 0; i <= doors; i++) {
    const x = (i / doors - 0.5) * width;
    g.add(mesh(new THREE.BoxGeometry(0.06, 1.96, 0.05), white, THREE.MathUtils.clamp(x, -width / 2 + 0.03, width / 2 - 0.03), 1.18, 0));
    if (i === doors) break;
    g.add(mesh(pane, glass, x + width / doors / 2, 1.18, 0, false));
    g.add(mesh(new Cylinder(0.016, 0.016, 0.5, 6), metal(), x + 0.1, 1.2, 0.05));
  }
  g.add(board(name, width));
  return g;
}

const glass = new THREE.MeshPhysicalMaterial({ color: 0xd8f6ff, transparent: true, opacity: 0.16, roughness: 0.04, depthWrite: false });

/** Sloping trays of fruit, with a pair of scales whose needle can't make up its mind. */
function fruitStand(width: number, seed: number, ticks: Tick[]): THREE.Group {
  const g = plainWall(width);
  const w = width * 0.88;
  const trays = Math.max(2, Math.round(w / 0.8));
  for (let row = 0; row < 2; row++)
    for (let i = 0; i < trays; i++) {
      const tray = w / trays;
      const hx = tray / 2 - 0.03;
      const t = group(
        mesh(new THREE.BoxGeometry(hx * 2, 0.04, 0.36), gloss(0xc07f3c, 0.6, 0.15)),
        mesh(new THREE.BoxGeometry(hx * 2 + 0.04, 0.13, 0.03), gloss(0xe0a45c, 0.6, 0.15), 0, 0.045, 0.19),
        ...fruitHeap(hx - 0.02, 0.17, 0.08, 0.072, i + row * 2 + Math.floor(seed), seed + i * 7 + row),
      );
      t.position.set((i + 0.5) * tray - w / 2, 0.68 + row * 0.55, 0.17 - row * 0.05);
      t.rotation.x = 0.42;
      g.add(t);
    }
  g.add(mesh(new THREE.BoxGeometry(w, 0.5, 0.26), gloss(0x2cbf5e), 0, 0.25, 0.08));
  for (const s of [-1, 1]) g.add(mesh(box(0.06, 1.45, 0.3, 0.02), gloss(0xe0a45c, 0.6, 0.15), (s * (w + 0.06)) / 2, 0.72, 0.08));
  // The scales hang from a bracket.
  const scales = group(
    mesh(new Cylinder(0.012, 0.012, 0.3, 6), metal(), 0, 0.33, 0),
    mesh(new Cylinder(0.17, 0.17, 0.08, 24).rotateX(Math.PI / 2), gloss(PINK), 0, 0.05, 0),
    mesh(new Cylinder(0.14, 0.14, 0.085, 24).rotateX(Math.PI / 2), gloss(0xffffff), 0, 0.05, 0.002),
    mesh(new Ball(0.19, 18, 6, 0, Math.PI * 2, Math.PI / 2, Math.PI / 2).scale(1, 0.45, 1), scoop, 0, -0.27, 0),
    mesh(new Ring(0.19, 0.012, 6, 22).rotateX(Math.PI / 2), metal(), 0, -0.27, 0),
    mesh(tube([[-0.18, -0.26, 0], [0, -0.08, 0], [0.18, -0.26, 0]], 0.008, 10, 5), metal()),
    mesh(new Ball(0.07, 10, 8), gloss(0xff8a26, 0.25, 1), 0.03, -0.27, 0.03),
  );
  for (let i = 0; i < 8; i++) {
    const a = (i / 8) * Math.PI * 2;
    scales.add(mesh(new THREE.BoxGeometry(0.014, 0.014, 0.01), gloss(INK), Math.cos(a) * 0.115, 0.05 + Math.sin(a) * 0.115, 0.044));
  }
  const needle = moving(group(mesh(new THREE.BoxGeometry(0.016, 0.11, 0.008), gloss(0xe0203a), 0, 0.045, 0)), 'needle');
  needle.position.set(0, 0.05, 0.052);
  scales.add(needle);
  ticks.push((time) => (needle.rotation.z = Math.sin(time * 1.3 + seed) * 0.8 + Math.sin(time * 7.1) * 0.12));
  scales.position.set(width * 0.34, 1.98, 0.3);
  g.add(scales, mesh(box(0.05, 0.04, 0.36, 0.012), metal(), width * 0.34, 2.44, 0.14), board('fruit', width));
  return g;
}
const scoop = new THREE.MeshPhysicalMaterial({ color: 0xe3e8ec, metalness: 0.9, roughness: 0.25, side: THREE.DoubleSide });

/** Loaves, rings and buns on wooden shelves under a striped awning. */
function bakery(width: number, seed: number): THREE.Group {
  const g = plainWall(width);
  const w = width * 0.86;
  const wood = gloss(0xc9803a, 0.6, 0.15);
  g.add(mesh(new THREE.BoxGeometry(w, 1.5, 0.05), gloss(0xffe3b0, 0.7, 0.1), 0, 1.0, 0));
  g.add(mesh(new THREE.BoxGeometry(w, 0.3, 0.3), gloss(0xff8a26), 0, 0.15, 0.1));
  for (const s of [-1, 1]) g.add(mesh(box(0.06, 1.75, 0.34, 0.02), wood, (s * w) / 2, 0.88, 0.12));
  const crust = [0xd98a3a, 0xc4702a, 0xe8a552];
  const loaf = new Ball(0.13, 12, 8).scale(1.35, 0.75, 0.8);
  const long = new Ball(0.1, 10, 8).scale(2.6, 0.6, 0.7);
  const bun = new Ball(0.1, 12, 8).scale(1, 0.8, 1);
  const ring = new Ring(0.075, 0.042, 8, 16).rotateX(Math.PI / 2 - 0.5);
  const score = new THREE.BoxGeometry(0.02, 0.02, 0.12);
  for (let level = 0; level < 3; level++) {
    const y = 0.36 + level * 0.45;
    const shelf = group(mesh(box(w, 0.04, 0.32, 0.012), wood));
    const kind = (level + Math.floor(seed)) % 4;
    const step = [0.4, 0.56, 0.24, 0.27][kind];
    const count = Math.floor((w - 0.1) / step);
    for (let i = 0; i < count; i++) {
      const x = (i - (count - 1) / 2) * step;
      const colour = gloss(crust[(i * 2 + level) % 3], 0.5, 0.35);
      const top = [0.12, 0.08, 0.1, 0.085][kind];
      const item = mesh([loaf, long, bun, ring][kind], kind === 3 ? gloss([0xff6fae, 0x8a4a2a, 0xfff0d0][i % 3], 0.2, 1) : colour, x, top, 0.02);
      item.rotation.y = (hash(seed + i + level * 9) - 0.5) * 0.4;
      shelf.add(item);
      if (kind < 2) for (const k of [-0.09, 0, 0.09]) shelf.add(mesh(score, gloss(0xffe3b0, 0.8, 0), x + k * (kind ? 1.5 : 1), top + (kind ? 0.056 : 0.094), 0.02));
    }
    for (const o of priceRail(w, 0, 0.17, 1, seed + level * 5)) shelf.add(o);
    shelf.position.set(0, y, 0.12);
    // Tipped forward to show the bread.
    shelf.rotation.x = 0.16;
    g.add(shelf);
  }
  const stripes = Math.max(6, Math.round(w / 0.26));
  for (let i = 0; i < stripes; i++) {
    const colour = gloss(i % 2 ? 0xffffff : 0xff5a3c, 0.5);
    const x = ((i + 0.5) / stripes - 0.5) * (w + 0.16);
    const flap = mesh(new THREE.BoxGeometry((w + 0.16) / stripes, 0.03, 0.42), colour, x, 1.98, 0.18);
    flap.rotation.x = 0.62;
    g.add(flap, mesh(new Cylinder((w + 0.16) / stripes / 2, (w + 0.16) / stripes / 2, 0.025, 12).rotateX(Math.PI / 2), colour, x, 1.85, 0.355));
  }
  g.add(board('bakery', width));
  return g;
}

/** Posters in frames, hung a little crooked. */
function offers(width: number, seed: number): THREE.Group {
  const g = plainWall(width);
  const names = ['save', 'melons', 'tins', 'socks', 'lost'];
  const count = Math.max(1, Math.floor(width / 1.25));
  for (let i = 0; i < count; i++) {
    const p = framed(names[(i * 2 + Math.floor(seed)) % 5], 1.0);
    p.position.set((i - (count - 1) / 2) * 1.22, 1.6, 0);
    p.rotation.z = (hash(seed + i * 5) - 0.5) * 0.07;
    g.add(p);
  }
  g.add(board('offers', width));
  return g;
}

function framed(name: string, w: number): THREE.Group {
  const h = w * 1.28;
  return group(mesh(box(w + 0.08, h + 0.08, 0.05, 0.02), gloss(0xffffff), 0, 0, 0), printed(name, w, h, 0, 0, 0.027));
}

/** Glass doors that open for nobody at all. */
function doors(width: number, ticks: Tick[]): THREE.Group {
  const g = plainWall(width, 2.2);
  const w = Math.min(2.7, width - 0.5);
  const side = (width - w) / 2;
  for (const s of [-1, 1]) {
    const x = s * (w / 2 + side / 2);
    g.add(
      mesh(new THREE.BoxGeometry(side, 2.2, 0.2), paint, x, 1.1, -0.14),
      mesh(new THREE.BoxGeometry(side, 0.2, 0.05), gloss(CREAM), x, 0.1, -0.02),
      mesh(box(0.1, 2.2, 0.26, 0.03), gloss(0xffffff), s * (w / 2 + 0.02), 1.1, -0.06),
    );
  }
  g.add(printed('outside', w + 0.3, 2.25, 0, 1.1, -0.5, true));
  g.add(mesh(new THREE.BoxGeometry(w + 0.2, 0.02, 0.5), gloss(0x8d93a3, 0.8, 0), 0, -0.012, -0.26));
  g.add(mesh(box(w + 0.24, 0.16, 0.26, 0.04), gloss(PINK), 0, 2.2, -0.04));
  g.add(mesh(new Ball(0.035, 10, 8), gloss(0xe0203a, 0.1, 1), 0, 2.2, 0.1));
  // A mat to wipe your socks on.
  g.add(mesh(box(w * 0.7, 0.014, 0.55, 0.006), gloss(0x2a6f78, 0.95, 0), 0, 0.009, 0.36));
  const leaves = [-1, 1].map((s) => {
    const steel = metal(0xe3e8ec, 0.3);
    const lw = w / 2;
    const leaf = moving(
      group(
        mesh(new THREE.PlaneGeometry(lw - 0.06, 2.0), glass, 0, 1.08, 0, false),
        mesh(new THREE.BoxGeometry(lw, 0.09, 0.05), steel, 0, 0.055, 0),
        mesh(new THREE.BoxGeometry(lw, 0.06, 0.05), steel, 0, 2.1, 0),
        mesh(new THREE.BoxGeometry(lw - 0.1, 0.07, 0.012), gloss(YELLOW), 0, 1.15, 0.006),
      ),
      'door',
    );
    for (const e of [-1, 1]) leaf.add(mesh(new THREE.BoxGeometry(0.05, 2.1, 0.05), steel, e * (lw / 2 - 0.025), 1.07, 0));
    leaf.position.set((s * lw) / 2, 0, -0.16);
    g.add(leaf);
    return leaf;
  });
  const shut = w / 4;
  ticks.push((time) => {
    // Shut, open, wait, and shut again, with a little shudder at the start.
    const t = time % 9;
    const open = THREE.MathUtils.smoothstep(t, 4, 5) - THREE.MathUtils.smoothstep(t, 7.4, 8.4);
    const shake = t > 3.5 && t < 4 ? Math.sin(t * 90) * 0.012 : 0;
    leaves.forEach((leaf, i) => (leaf.position.x = (i ? 1 : -1) * (shut + open * w * 0.36) + shake));
  });
  g.add(board('doors', width, 2.62));
  return g;
}

/** A number on two rods, sticking out from the wall so that it can be read along the aisle. */
function aisleNumber(n: number): THREE.Group {
  const g = group(mesh(box(0.44, 0.6, 0.08, 0.03), gloss(n % 2 ? 0x2f6df2 : 0xf5483f)));
  g.add(printed(`n${((n - 1) % NUMBERS) + 1}`, 0.36, 0.36, 0, -0.08, 0.042), printed('aisle', 0.36, 0.13, 0, 0.19, 0.042));
  for (const x of [-0.14, 0.14]) g.add(mesh(new Cylinder(0.008, 0.008, 0.42, 5), metal(), x, 0.5, 0));
  g.add(mesh(box(0.34, 0.03, 0.05, 0.012), metal(), 0, 0.7, 0), mesh(new THREE.BoxGeometry(0.04, 0.03, 0.46), metal(), 0, 0.7, -0.22));
  return g;
}

/** The departments along the back wall. A short room gets the first few, and a long one goes round again. */
const ORDER = ['dairy', 'fruit', 'doors', 'bakery', 'offers', 'drinks', 'fruit', 'dairy', 'offers', 'bakery', 'drinks'] as const;

function backWall(width: number, ticks: Tick[]): THREE.Object3D[] {
  const count = Math.max(1, Math.round(width / 3.6));
  const w = width / count;
  const parts: THREE.Object3D[] = [];
  for (let i = 0; i < count; i++) {
    const seed = i * 13.7 + 2;
    const module = {
      dairy: () => fridges('dairy', w, seed, false),
      drinks: () => fridges('drinks', w, seed, true),
      fruit: () => fruitStand(w, seed, ticks),
      bakery: () => bakery(w, seed),
      offers: () => offers(w, seed),
      doors: () => doors(w, ticks),
    }[ORDER[i % ORDER.length]]();
    module.position.x = (i + 0.5) * w;
    parts.push(module);
    if (i) {
      const n = aisleNumber(i);
      n.position.set(i * w, 2.35, 0.42);
      parts.push(n);
    }
  }
  return parts;
}

function sideWalls(width: number, depth: number): THREE.Object3D[] {
  return [0, 1].map((right) => {
    const g = plainWall(depth);
    // Thick coloured ends, like the ends of the shelves.
    g.add(mesh(box(0.34, WALL_H + 0.12, 0.34, 0.06), gloss(right ? 0x2f6df2 : 0xf5483f), right ? -depth / 2 + 0.1 : depth / 2 - 0.1, WALL_H / 2, -0.14));
    const names = right ? ['tins', 'lost', 'save'] : ['socks', 'melons', 'save'];
    const count = Math.max(1, Math.floor(depth / 3));
    for (let i = 0; i < count; i++) {
      const p = framed(names[i % 3], 1.05);
      p.position.set(((i + 0.5) / count - 0.5) * depth, 1.72, 0);
      g.add(p);
    }
    g.position.set(right ? width + 0.04 : -0.04, 0, depth / 2);
    g.rotation.y = right ? -Math.PI / 2 : Math.PI / 2;
    return g;
  });
}

// ---------------------------------------------------------------- finish line

/**
 * The pink CHECKOUT banner over a finish line. Its middle is at 0, 0 and it
 * spans `width` metres along z, so anyone going along x passes under it.
 */
export function checkoutBanner(width: number): THREE.Group {
  const checks = canvasTexture(64, 64, (c) => {
    fill(c, '#fff8ea', 64, 64);
    c.fillStyle = '#1f1a26';
    c.fillRect(0, 0, 32, 32);
    c.fillRect(32, 32, 32, 32);
  });
  checks.wrapS = checks.wrapT = THREE.RepeatWrapping;
  checks.magFilter = THREE.NearestFilter;
  const checked = new THREE.MeshPhysicalMaterial({ map: checks, roughness: 0.4, clearcoat: 0.4, emissive: 0xffffff, emissiveMap: checks, emissiveIntensity: 0.25 });
  /** A flat checked strip, `long` along its x, with squares of the given size. */
  const strip = (long: number, wide: number, square: number) => {
    const g = new THREE.PlaneGeometry(long, wide);
    const uv = g.attributes.uv;
    for (let i = 0; i < uv.count; i++) uv.setXY(i, (uv.getX(i) * Math.round(long / square)) / 2, (uv.getY(i) * Math.round(wide / square)) / 2);
    return g;
  };
  // It glows a little, so that it is just as pink on its shady side.
  const pink = new THREE.MeshPhysicalMaterial({ color: PINK, roughness: 0.38, clearcoat: 0.5, emissive: PINK, emissiveIntensity: 0.3 });
  const chrome = metal();
  // High enough for someone standing in a trolley with their hands up.
  const low = 2.3;
  const deep = 0.2;
  const g = group(
    mesh(box(deep, 0.75, width - 0.1, 0.03), pink, 0, low + 0.62, 0),
    mesh(new THREE.BoxGeometry(deep - 0.02, 0.25, width - 0.12), gloss(INK), 0, low + 0.125, 0),
  );
  for (const s of [-1, 1]) {
    const face = group();
    // On a very wide line the word is repeated instead of stretched.
    const words = Math.max(1, Math.round(width / 5));
    const w = Math.min(3.6, (width / words) * 0.9);
    for (let i = 0; i < words; i++) face.add(printed('checkout', w, w * 0.19, ((i + 0.5) / words - 0.5) * width, low + 0.625, 0.004, true));
    face.add(mesh(strip(width - 0.12, 0.25, 0.125), checked, 0, low + 0.125, 0));
    face.position.x = s * (deep / 2);
    face.rotation.y = (s * Math.PI) / 2;
    g.add(face);

    // Poles, each with a small flag for those who look from the side.
    const z = s * (width / 2);
    g.add(
      mesh(new Cylinder(0.06, 0.06, low + 1.05, 14), chrome, 0, (low + 1.05) / 2, z),
      mesh(new Cylinder(0.2, 0.24, 0.07, 20), pink, 0, 0.035, z),
      mesh(new Ball(0.1, 14, 10), gloss(YELLOW), 0, low + 1.1, z),
    );
  }
  // From above and from the front it reads as a finish line too.
  const top = mesh(strip(width - 0.12, deep - 0.03, 0.085).rotateX(-Math.PI / 2).rotateY(Math.PI / 2), checked, 0, low + 0.997, 0);
  // The game's camera looks along the banner and sees only its end, so that end carries a sign turned up to face it.
  // It has flat colours, because the sun would glare on anything shiny at that angle.
  const plate = group(
    mesh(box(2.1, 0.62, 0.07, 0.03), pink),
    mesh(new THREE.PlaneGeometry(2.03, 0.55), new THREE.MeshBasicMaterial({ color: PINK }), 0, 0, 0.0355, false),
    printed('checkout', 1.96, 0.372, 0, 0.08, 0.037, true),
    mesh(strip(2.03, 0.15, 0.075), new THREE.MeshBasicMaterial({ map: checks }), 0, -0.2, 0.0365, false),
  );
  plate.position.set(0, low + 0.72, width / 2 + 0.16);
  plate.rotation.x = -0.6;
  const line = mesh(strip(width - 0.3, 0.6, 0.2).rotateX(-Math.PI / 2).rotateY(Math.PI / 2), checked, 0, 0.006, 0);
  line.castShadow = false;
  g.add(top, plate, line);
  return g;
}
