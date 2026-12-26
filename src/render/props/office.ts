import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import type { Body } from '../../sim/world';
import { Ball, Cylinder, Ring, box, canvasTexture, compact, gloss, group, lathe, mesh, metal, moving, tube } from '../materials';
import type { Animate, Builder } from './builder';

/** Models for the office. Fronts (screens, drawers, taps) face the model's +z. */
const INK = 0x1b1722;
const WHITE = 0xf7f8ff;
const TEAL = 0x18c3c8;
const RED = 0xf2453f;
const BLUE = 0x2f62ee;
const YELLOW = 0xffc928;

/** A rounded box with fewer triangles than `box`, for small parts. */
const brick = (x: number, y: number, z: number, r = 0.012) => new RoundedBoxGeometry(x, y, z, 1, Math.min(r, x / 2, y / 2, z / 2));

const hash = (i: number) => {
  const s = Math.sin(i * 127.1 + 11.7) * 43758.5453;
  return s - Math.floor(s);
};

// ---------------------------------------------------------------- printed things

/** A piece of a shared picture, in pixels: left, top, width, height. */
export type Patch = readonly [number, number, number, number];
type Draw = (c: CanvasRenderingContext2D, w: number, h: number) => void;

export const headline = (px: number) => `${px}px "Bowlby One", "Arial Black", sans-serif`;
export const small = (px: number) => `600 ${px}px Figtree, Arial, sans-serif`;

/** One picture that holds many small ones. It is drawn again when the game's own fonts arrive. */
export function printSheet(w: number, h: number, patches: readonly (readonly [Patch, Draw])[]): THREE.CanvasTexture {
  const paint = (c: CanvasRenderingContext2D) => {
    c.clearRect(0, 0, w, h);
    for (const [[x, y, pw, ph], draw] of patches) {
      c.save();
      c.beginPath();
      c.rect(x, y, pw, ph);
      c.clip();
      c.translate(x, y);
      c.lineCap = c.lineJoin = 'round';
      c.textAlign = 'center';
      c.textBaseline = 'middle';
      draw(c, pw, ph);
      c.restore();
    }
  };
  const texture = canvasTexture(w, h, paint);
  const context = (texture.image as HTMLCanvasElement).getContext('2d')!;
  Promise.all([document.fonts.load(headline(20)), document.fonts.load(small(20))])
    .then(() => {
      paint(context);
      texture.needsUpdate = true;
    })
    .catch(() => undefined);
  return texture;
}

/** A flat rectangle that shows one patch of a sheet of `size` pixels. */
export function patchPlane(w: number, h: number, [x, y, pw, ph]: Patch, size: readonly [number, number]): THREE.PlaneGeometry {
  const g = new THREE.PlaneGeometry(w, h);
  const uv = g.attributes.uv;
  for (let i = 0; i < uv.count; i++)
    uv.setXY(i, (x + 1 + uv.getX(i) * (pw - 2)) / size[0], 1 - (y + 1 + (1 - uv.getY(i)) * (ph - 2)) / size[1]);
  return g;
}

/** The player's shape, for doodles. */
export function drawBean(c: CanvasRenderingContext2D, x: number, y: number, r: number, colour: string, lean = 0): void {
  c.save();
  c.translate(x, y);
  c.rotate(lean);
  c.fillStyle = colour;
  c.beginPath();
  c.roundRect(-r, -r * 1.25, r * 2, r * 2.5, r);
  c.fill();
  for (const side of [-1, 1]) {
    c.fillStyle = '#fff';
    c.beginPath();
    c.arc(side * r * 0.42, -r * 0.45, r * 0.36, 0, 7);
    c.fill();
    c.fillStyle = '#17121f';
    c.beginPath();
    c.arc(side * r * 0.42 + r * 0.1, -r * 0.42, r * 0.17, 0, 7);
    c.fill();
  }
  c.beginPath();
  c.ellipse(0, r * 0.28, r * 0.26, r * 0.32, 0, 0, 7);
  c.fill();
  c.restore();
}

export function drawSock(c: CanvasRenderingContext2D, x: number, y: number, s: number, colour: string): void {
  c.save();
  c.translate(x, y);
  c.scale(s, s);
  const outline = new Path2D('M-22 -46 L14 -46 L14 6 Q16 14 30 20 Q48 28 42 42 Q38 50 22 48 L-8 42 Q-24 36 -23 18 Z');
  c.fillStyle = '#ffffff';
  c.fill(outline);
  c.save();
  c.clip(outline);
  c.fillStyle = colour;
  for (const top of [-46, -28, -10]) c.fillRect(-30, top, 60, 9);
  c.beginPath();
  c.arc(40, 38, 20, 0, 7);
  c.arc(-24, 32, 17, 0, 7);
  c.fill();
  c.restore();
  c.strokeStyle = '#17121f';
  c.lineWidth = 5;
  c.stroke(outline);
  c.restore();
}

const SHEET = [1024, 1024] as const;
const SCREENS: Patch[] = [[0, 0, 512, 288], [512, 0, 512, 288], [0, 288, 512, 288], [512, 288, 512, 288]];
const SPRITES: Patch[] = [[0, 576, 128, 128], [128, 576, 128, 128], [256, 576, 128, 128], [384, 576, 128, 128]];
const PHOTOCOPY: Patch = [512, 576, 192, 256];
const PANEL: Patch = [720, 576, 160, 96];
const LABELS: Patch[] = [[0, 832, 256, 160], [256, 832, 256, 160], [512, 832, 256, 160]];

const screenBack = (c: CanvasRenderingContext2D, w: number, h: number, colour = '#5cf2d6') => {
  c.fillStyle = colour;
  c.fillRect(0, 0, w, h);
  c.fillStyle = 'rgba(255,255,255,.22)';
  c.beginPath();
  for (const [x, y] of [[w * 0.55, 0], [w * 0.8, 0], [w * 0.42, h], [w * 0.17, h]]) c.lineTo(x, y);
  c.fill();
};

const label = (colour: string, big: string, line: string): Draw => (c, w, h) => {
  c.fillStyle = '#fffdf4';
  c.fillRect(0, 0, w, h);
  c.fillStyle = colour;
  c.fillRect(0, 0, w, 34);
  c.fillRect(0, h - 12, w, 12);
  c.fillStyle = '#17121f';
  c.font = headline(50);
  c.fillText(big, w / 2, 76, w - 20);
  c.font = small(27);
  c.fillText(line, w / 2, 122, w - 20);
};

function drawings(): [Patch, Draw][] {
  return [
    [SCREENS[0], (c, w, h) => screenBack(c, w, h)],
    [SCREENS[1], (c, w, h) => {
      // This month's figures.
      screenBack(c, w, h);
      c.fillStyle = '#0d5f6b';
      c.font = headline(38);
      c.fillText('SLIPS THIS WEEK', w / 2, 40);
      [0.3, 0.42, 0.38, 0.66, 1].forEach((k, i) => {
        c.fillStyle = ['#ff7a3c', '#7d55f5', '#ffffff', '#2f86f5', '#f2453f'][i];
        c.fillRect(56 + i * 84, h - 26 - k * 175, 62, k * 175);
      });
    }],
    [SCREENS[2], (c, w, h) => {
      screenBack(c, w, h, '#4fd8f5');
      c.fillStyle = '#ffffff';
      c.beginPath();
      c.roundRect(56, 56, w - 112, h - 112, 18);
      c.fill();
      c.fillStyle = '#f2453f';
      c.fillRect(56, 74, w - 112, 26);
      c.fillStyle = '#17121f';
      c.font = headline(52);
      c.fillText('ERROR 404', w / 2, 142);
      c.font = headline(30);
      c.fillText('grip not found', w / 2, 192);
    }],
    [SCREENS[3], (c, w, h) => {
      screenBack(c, w, h);
      c.fillStyle = '#0d5f6b';
      c.font = headline(42);
      c.fillText('LOADING GRIP', w / 2, 96);
      c.fillStyle = '#ffffff';
      c.beginPath();
      c.roundRect(60, 138, w - 120, 52, 26);
      c.fill();
      c.fillStyle = '#f2453f';
      c.beginPath();
      c.roundRect(68, 146, 48, 36, 18);
      c.fill();
      c.fillStyle = '#0d5f6b';
      c.font = headline(34);
      c.fillText('2%', w / 2, 228);
    }],
    [SPRITES[0], (c) => drawSock(c, 60, 64, 1.1, '#f2453f')],
    [SPRITES[1], (c) => drawBean(c, 64, 64, 38, '#7d55f5', 0.5)],
    [SPRITES[2], (c) => {
      // A mouse pointer.
      const arrow = new Path2D('M38 16 L38 100 L58 82 L72 112 L88 104 L74 76 L100 74 Z');
      c.fillStyle = '#ffffff';
      c.fill(arrow);
      c.strokeStyle = '#17121f';
      c.lineWidth = 7;
      c.stroke(arrow);
    }],
    [SPRITES[3], (c) => drawSock(c, 60, 64, 1.1, '#7d55f5')],
    [PHOTOCOPY, (c, w, h) => {
      // Somebody's face, pressed on the glass.
      c.fillStyle = '#fbfbff';
      c.fillRect(0, 0, w, h);
      drawBean(c, w / 2, h / 2 + 8, 66, '#9a9cab', -0.14);
      c.strokeStyle = 'rgba(40,40,60,.18)';
      c.lineWidth = 3;
      for (let y = 8; y < h; y += 14) c.strokeRect(-5, y, w + 10, 0);
    }],
    [PANEL, (c, w, h) => {
      c.fillStyle = '#12323a';
      c.fillRect(0, 0, w, h);
      c.fillStyle = '#7dffe0';
      c.font = headline(30);
      c.fillText('COPIES', w / 2, 30);
      c.fillText('999', w / 2, 66);
    }],
    [LABELS[0], label('#f2453f', 'GRIP', 'contents: none')],
    [LABELS[1], label('#2f86f5', 'SOCKS', 'extra slidey')],
    [LABELS[2], label('#ff9a1f', 'FRAGILE', 'ish')],
  ];
}

let art: { paper: THREE.Material; screen: THREE.Material; sprite: THREE.Material } | undefined;

/** Everything printed or shown on a screen in here shares one picture. */
function prints() {
  if (!art) {
    const map = printSheet(...SHEET, drawings());
    art = {
      paper: new THREE.MeshPhysicalMaterial({ map, roughness: 0.6, clearcoat: 0.2 }),
      screen: new THREE.MeshBasicMaterial({ map }),
      sprite: new THREE.MeshBasicMaterial({ map, transparent: true, depthWrite: false }),
    };
  }
  return art;
}

const printed = (w: number, h: number, patch: Patch) => mesh(patchPlane(w, h, patch, SHEET), prints().paper, 0, 0, 0, false);

// ---------------------------------------------------------------- desk and chair

let deskWood: THREE.Material | undefined;

function woodTop(): THREE.Material {
  deskWood ??= new THREE.MeshPhysicalMaterial({
    roughness: 0.36,
    clearcoat: 0.55,
    clearcoatRoughness: 0.2,
    map: canvasTexture(512, 256, (c) => {
      c.fillStyle = '#f2a04c';
      c.fillRect(0, 0, 512, 256);
      for (let i = 0; i < 26; i++) {
        // Long, lazy grain.
        const y = hash(i) * 256;
        const wave = 3 + hash(i + 40) * 9;
        c.strokeStyle = i % 3 ? 'rgba(206,112,34,.34)' : 'rgba(255,206,136,.5)';
        c.lineWidth = 1.5 + hash(i + 80) * 4;
        c.beginPath();
        for (let x = -10; x <= 522; x += 16) c.lineTo(x, y + Math.sin(x * 0.012 + i) * wave);
        c.stroke();
      }
    }),
  });
  return deskWood;
}

function deskModel(b: Body): THREE.Group {
  const w = b.hx * 2;
  const d = b.hy * 2;
  const h = b.h;
  const white = gloss(WHITE);
  const g = group(
    mesh(box(w + 0.05, 0.055, d + 0.05, 0.022), woodTop(), 0, h - 0.0275, 0),
    mesh(brick(w - 0.1, 0.035, d - 0.08), gloss(0xd9deee), 0, h - 0.07, 0),
    // A low back board, high enough to flop under.
    mesh(brick(w - 0.12, 0.13, 0.03), white, 0, h - 0.15, -b.hy + 0.09),
  );
  for (const side of [-1, 1])
    g.add(
      mesh(box(0.055, h - 0.055, d - 0.06, 0.018), white, side * (b.hx - 0.05), (h - 0.055) / 2, 0),
      mesh(brick(0.075, 0.035, d - 0.03), gloss(0xc3cbe2), side * (b.hx - 0.05), 0.0175, 0),
    );
  // A shallow drawer hangs from the top, and nothing else gets in the way.
  const dx = b.hx - 0.33;
  const front = gloss([TEAL, RED, BLUE][b.id % 3]);
  g.add(
    mesh(brick(0.42, 0.13, d * 0.75), gloss(0xe6eaf6), dx, h - 0.145, 0.02),
    mesh(brick(0.44, 0.14, 0.03), front, dx, h - 0.145, b.hy - 0.05),
    mesh(brick(0.15, 0.025, 0.03, 0.01), metal(), dx, h - 0.135, b.hy - 0.025),
  );
  // A reminder stuck on the edge.
  const note = mesh(new THREE.BoxGeometry(0.1, 0.1, 0.004), gloss(0xffe14a, 0.7, 0.1), -b.hx + 0.27, h - 0.07, b.hy + 0.028);
  note.rotation.set(-0.12, 0, 0.12);
  g.add(note);
  return g;
}

function officeChairModel(b: Body): THREE.Group {
  const cloth = gloss([TEAL, RED, BLUE][b.id % 3], 0.45, 0.35);
  const black = gloss(INK, 0.32);
  const chrome = metal();
  const g = group(
    mesh(new Cylinder(0.05, 0.062, 0.07, 14), black, 0, 0.115, 0),
    mesh(new Cylinder(0.036, 0.036, 0.16, 12), black, 0, 0.2, 0),
    mesh(new Cylinder(0.022, 0.022, 0.12, 12), chrome, 0, 0.3, 0),
  );
  for (let i = 0; i < 5; i++) {
    const a = (i / 5) * Math.PI * 2 + 0.3;
    const spoke = group();
    const arm = mesh(brick(0.25, 0.035, 0.05, 0.015), black, 0.14, 0.095, 0);
    arm.rotation.z = -0.13;
    const wheel = (z: number) => mesh(new Cylinder(0.036, 0.036, 0.022, 12).rotateX(Math.PI / 2), black, 0.262, 0.036, z);
    spoke.add(arm, wheel(-0.018), wheel(0.018), mesh(new Cylinder(0.012, 0.012, 0.05, 6), chrome, 0.25, 0.07, 0));
    spoke.rotation.y = a;
    g.add(spoke);
  }

  // The seat turns on the post. Its back is on the model's -x side.
  const cushion = mesh(box(0.47, 0.09, 0.47, 0.045), cloth, 0.025, 0.5, 0);
  const back = mesh(box(0.075, 0.5, 0.42, 0.037), cloth, -0.245, 0.825, 0);
  back.rotation.z = 0.12;
  const seat = group(
    cushion,
    back,
    mesh(brick(0.3, 0.035, 0.3), black, 0, 0.445, 0),
    mesh(tube([[-0.05, 0.44, 0], [-0.22, 0.45, 0], [-0.275, 0.54, 0], [-0.275, 0.72, 0]], 0.022, 14, 6), black),
    mesh(tube([[0.05, 0.44, 0.1], [0.08, 0.43, 0.27]], 0.009, 4, 5), chrome),
    mesh(new Ball(0.018, 8, 6), black, 0.08, 0.43, 0.275),
  );
  for (const side of [-1, 1])
    seat.add(
      mesh(tube([[0.02, 0.45, side * 0.18], [0.0, 0.47, side * 0.262], [-0.02, 0.6, side * 0.27], [-0.02, 0.685, side * 0.265]], 0.015, 12, 6), black),
      mesh(brick(0.25, 0.034, 0.055, 0.016), black, 0, 0.695, side * 0.262),
    );
  // The top of the cushion is 0.45 m up, which is where players sit.
  for (const part of seat.children) part.position.y -= 0.095;
  compact(seat);
  g.add(moving(seat, 'seat'));

  // A shove sets the seat turning, and it finds its way back to the front.
  let angle = 0;
  let spin = 0;
  g.userData.animate = ((_time, dt, speed) => {
    if (speed > 0.6) spin += (Math.min(speed, 6) * 0.8 - spin) * Math.min(1, dt * 3);
    else {
      const off = Math.atan2(Math.sin(angle), Math.cos(angle));
      spin += (-off * 16 - spin * 2.6) * dt;
    }
    angle += spin * dt;
    seat.rotation.y = angle;
  }) satisfies Animate;
  return g;
}

// ---------------------------------------------------------------- on the desk

function computerModel(b: Body): THREE.Group {
  const black = gloss(INK, 0.28);
  const keys = gloss(WHITE, 0.5, 0.2);
  const [w, h] = [0.5, 0.281];
  const monitor = group(
    mesh(box(w + 0.036, h + 0.036, 0.034, 0.013), black),
    mesh(brick(0.26, 0.17, 0.04, 0.018), black, 0, -0.01, -0.025),
    mesh(patchPlane(w, h, SCREENS[b.id % 4], SHEET), prints().screen, 0, 0, 0.0178, false),
  );
  monitor.position.set(0, 0.262, -0.035);
  monitor.rotation.x = -0.05;
  const g = group(
    monitor,
    mesh(brick(0.055, 0.14, 0.022, 0.008), black, 0, 0.08, -0.068),
    mesh(new Cylinder(0.085, 0.1, 0.016, 20).scale(1.25, 1, 0.75), black, 0, 0.009, -0.04),
    mesh(brick(0.36, 0.018, 0.115, 0.008), gloss(0xdfe4f2), -0.03, 0.011, 0.105),
    mesh(new Ball(0.026, 12, 8).scale(0.8, 0.6, 1.25), keys, 0.205, 0.012, 0.105),
  );
  for (let row = 0; row < 3; row++) {
    // The bottom row is mostly space bar, and one key is the panic button.
    const sizes = row === 2 ? [0.05, 0.18, 0.05] : Array<number>(9).fill(0.027);
    let x = -0.03 - 0.16;
    const gap = (0.32 - sizes.reduce((a, v) => a + v, 0)) / (sizes.length - 1);
    sizes.forEach((size, i) => {
      const key = row === 0 && i === 8 ? gloss(RED) : keys;
      g.add(mesh(new THREE.BoxGeometry(size, 0.012, 0.025), key, x + size / 2, 0.023, 0.072 + row * 0.033, false));
      x += size + gap;
    });
  }
  const s = 0.105;
  const sprite = mesh(patchPlane(s, s, SPRITES[b.id % 4], SHEET), prints().sprite, 0, 0, 0.0192, false);
  monitor.add(moving(sprite, 'sprite'));
  // It slides from edge to edge, as everything here does.
  const there = (t: number) => 1 - 2 * Math.abs((((t % 2) + 2) % 2) - 1);
  let t = hash(b.id) * 9;
  g.userData.animate = ((_time, dt, speed) => {
    t += dt * (0.22 + Math.min(speed, 8) * 0.35);
    sprite.position.x = (there(t) * (w - s)) / 2;
    sprite.position.y = (there(t * 1.37 + 0.4) * (h - s)) / 2;
  }) satisfies Animate;
  return g;
}

function mugModel(b: Body): THREE.Group {
  const colour = [RED, 0x7d55f5, WHITE, TEAL][b.id % 4];
  const china = gloss(colour, 0.16, 1);
  const cup = lathe([[0, 0], [0.05, 0], [0.058, 0.008], [0.06, 0.03], [0.06, 0.112], [0.057, 0.12], [0.052, 0.112], [0.052, 0.09]], 22);
  const handle = mesh(new Ring(0.029, 0.0095, 7, 16, Math.PI * 1.16), china, 0.06, 0.064, 0);
  handle.rotation.z = -Math.PI * 0.58;
  const g = group(
    mesh(cup, china),
    mesh(new Cylinder(0.053, 0.053, 0.004, 20), gloss(0x4a2412, 0.08, 1), 0, 0.099, 0),
    // The cream has nowhere to hold on to either.
    mesh(new Ball(0.017, 10, 6).scale(1.3, 0.15, 0.8), gloss(0xffe9cf, 0.2, 1), -0.012, 0.1012, 0.01, false),
    handle,
  );
  // A surprised face on the front.
  const face = gloss(colour === WHITE ? INK : 0xffffff);
  for (const side of [-1, 1]) g.add(mesh(new Ball(0.0085, 8, 6).scale(1, 1.3, 0.5), face, side * 0.018, 0.074, 0.0575, false));
  g.add(mesh(new Ring(0.009, 0.0035, 5, 12), face, 0, 0.047, 0.06, false));
  return g;
}

function paperStackModel(b: Body): THREE.Group {
  const g = group();
  const sheet = gloss(0xffffff, 0.7, 0.1);
  const colours = [sheet, gloss(0xe9edfb, 0.7, 0.1), sheet, gloss([0xffc928, 0xff7fb8, 0x4fd8f5][b.id % 3], 0.6, 0.2)];
  let y = 0;
  for (let i = 0; i < 8; i++) {
    const t = 0.0095 + hash(i + b.id) * 0.004;
    const page = mesh(new THREE.BoxGeometry(0.21, t - 0.0015, 0.297), colours[i % 4], (hash(i * 3 + b.id) - 0.5) * 0.035, y + t / 2, (hash(i * 5 + b.id) - 0.5) * 0.035);
    page.rotation.y = (hash(i * 7 + b.id) - 0.5) * 0.42;
    g.add(page);
    y += t;
  }
  // The top page is curling up and about to leave.
  const curl = new THREE.PlaneGeometry(0.21, 0.297, 4, 8).rotateX(-Math.PI / 2);
  const p = curl.attributes.position;
  for (let i = 0; i < p.count; i++) p.setY(i, 0.004 + Math.max(0, p.getZ(i) * 0.7 + p.getX(i)) ** 2 * 0.62);
  curl.computeVertexNormals();
  const top = group(mesh(curl, sheetMaterial()));
  const ink = gloss(0x8f9ac0, 0.8, 0);
  for (let i = 0; i < 6; i++) top.add(mesh(new THREE.BoxGeometry(i ? 0.13 - (i % 3) * 0.022 : 0.08, 0.002, i ? 0.009 : 0.018), i ? ink : gloss(RED), i ? -0.02 : -0.045, 0.005, -0.115 + i * 0.026, false));
  top.position.y = y;
  top.rotation.y = 0.2;
  g.add(top);
  return g;
}

let sheetFinish: THREE.Material | undefined;
let sheetShape: THREE.BufferGeometry | undefined;

function sheetMaterial(): THREE.Material {
  sheetFinish ??= new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.7, side: THREE.DoubleSide });
  return sheetFinish;
}

/** One loose sheet of paper to scatter on the floor. All of them share one shape and one material. */
export function paperSheet(): THREE.Mesh {
  if (!sheetShape) {
    sheetShape = new THREE.PlaneGeometry(0.3, 0.42, 3, 4).rotateX(-Math.PI / 2);
    const p = sheetShape.attributes.position;
    // Two corners lift a little, so that it catches the light.
    for (let i = 0; i < p.count; i++) p.setY(i, 0.008 + Math.max(0, p.getX(i) + p.getZ(i) - 0.12) ** 2 * 0.7 + Math.max(0, -p.getX(i) - p.getZ(i) - 0.2) ** 2 * 1.2);
    sheetShape.computeVertexNormals();
  }
  return mesh(sheetShape, sheetMaterial());
}

// ---------------------------------------------------------------- on the floor

const crumples: THREE.BufferGeometry[] = [];

/** Screwed-up paper: a rough ball with flat faces. */
function crumple(i: number): THREE.BufferGeometry {
  const k = i % 3;
  if (!crumples[k]) {
    const g = new THREE.IcosahedronGeometry(1, 1);
    const p = g.attributes.position;
    for (let v = 0; v < p.count; v++) {
      const [x, y, z] = [p.getX(v), p.getY(v), p.getZ(v)];
      const r = 0.8 + 0.32 * hash(Math.round(x * 50) + Math.round(y * 50) * 3 + Math.round(z * 50) * 7 + k);
      p.setXYZ(v, x * r, y * r, z * r);
    }
    g.computeVertexNormals();
    crumples[k] = g;
  }
  return crumples[k];
}

function binModel(b: Body): THREE.Group {
  const colour = [BLUE, TEAL, 0x7d55f5][b.id % 3];
  const plastic = gloss(colour);
  const dark = gloss(new THREE.Color(colour).multiplyScalar(0.45).getHex(), 0.6, 0.1);
  const g = group(
    mesh(lathe([[0, 0], [0.108, 0], [0.118, 0.015], [0.146, 0.335], [0.162, 0.342], [0.165, 0.362], [0.155, 0.372], [0.143, 0.362], [0.136, 0.26], [0, 0.26]], 26), plastic),
  );
  // Slots all round, as in a wire basket.
  for (let i = 0; i < 14; i++)
    for (const [y, len] of [[0.105, 0.11], [0.24, 0.11]]) {
      const slot = mesh(brick(0.014, len, 0.008, 0.004), dark, 0, y, 0.1185 + (y - 0.015) * 0.0875, false);
      slot.rotation.x = 0.087;
      const turn = group(slot);
      turn.rotation.y = ((i + 0.5) / 14) * Math.PI * 2;
      g.add(turn);
    }
  const paper = gloss(0xffffff, 0.8, 0);
  const pink = gloss(0xffb6d2, 0.8, 0);
  [[0, 0.33, 0, 0.066], [0.075, 0.32, 0.03, 0.055], [-0.07, 0.325, 0.04, 0.058], [-0.02, 0.32, -0.08, 0.056], [0.03, 0.385, 0.012, 0.05]].forEach(([x, y, z, r], i) => {
    const ball = mesh(crumple(i), i === 2 ? pink : paper, x, y, z);
    ball.scale.setScalar(r);
    ball.rotation.set(i, i * 2, 0);
    g.add(ball);
  });
  // Somebody had a banana. It could not have ended well.
  const peel = gloss(0xffd21f);
  for (let i = 0; i < 3; i++) {
    const strip = mesh(tube([[0, 0.02, 0], [0.04, 0.025, 0], [0.075, -0.005, 0], [0.085, -0.05, 0]], 0.014, 8, 5), peel);
    strip.scale.z = 1.5;
    const turn = group(strip);
    turn.rotation.y = i * 1.25 - 1.6;
    turn.position.set(0.06, 0.375, 0.075);
    g.add(turn);
  }
  g.add(mesh(new Cylinder(0.008, 0.014, 0.04, 6), gloss(0x7a4a1c), 0.06, 0.41, 0.075));
  return g;
}

function filingCabinetModel(b: Body): THREE.Group {
  const w = b.hx * 2;
  const d = b.hy * 2;
  const chrome = metal();
  const g = group(
    mesh(box(w, b.h - 0.03, d - 0.03, 0.025), gloss(0xe9edfa), 0, (b.h - 0.03) / 2 + 0.03, -0.015),
    mesh(brick(w - 0.05, 0.05, d - 0.08), gloss(0x8d97bb), 0, 0.025, -0.01),
  );
  const palette = [TEAL, YELLOW, RED];
  const each = (b.h - 0.11) / 3;
  const open = b.id % 2 ? 1 : 2;
  for (let i = 0; i < 3; i++) {
    const out = i === open ? 0.15 : 0;
    const drawer = group(
      mesh(box(w - 0.045, each - 0.022, 0.035, 0.014), gloss(palette[(i + b.id) % 3])),
      mesh(brick(0.16, 0.075, 0.008, 0.003), chrome, 0, 0.055, 0.018),
      mesh(new THREE.BoxGeometry(0.135, 0.05, 0.008), gloss(0xffffff, 0.7, 0), 0, 0.055, 0.0205, false),
      mesh(new THREE.BoxGeometry(0.095, 0.009, 0.004), gloss(INK), 0, 0.063, 0.025, false),
      mesh(new THREE.BoxGeometry(0.06, 0.007, 0.004), gloss(0x8f9ac0), -0.016, 0.046, 0.025, false),
      mesh(tube([[-0.075, -0.045, 0.012], [-0.07, -0.045, 0.042], [0.07, -0.045, 0.042], [0.075, -0.045, 0.012]], 0.011, 14, 6), chrome),
    );
    drawer.position.set(0, 0.085 + each * (i + 0.5), d / 2 - 0.02 + out);
    if (out) {
      const inside = gloss(0xb6bfdb, 0.6, 0.1);
      drawer.add(mesh(new THREE.BoxGeometry(w - 0.1, 0.012, out), inside, 0, -0.09, -out / 2));
      for (const side of [-1, 1]) drawer.add(mesh(new THREE.BoxGeometry(0.012, 0.2, out), inside, side * (w / 2 - 0.05), -0.01, -out / 2));
      // Folders that nobody filed properly.
      [0xff9a1f, 0xffffff, 0x4fd8f5, 0xff7fb8].forEach((colour, k) => {
        const file = mesh(new THREE.BoxGeometry(w - 0.14, 0.2, 0.012), gloss(colour, 0.6, 0.1), (k % 2) * 0.012, 0.022 + (k % 3) * 0.018, -0.04 - k * 0.028);
        file.rotation.set(-0.08 - k * 0.03, 0, (hash(k + 2) - 0.5) * 0.12);
        file.add(mesh(new THREE.BoxGeometry(0.08, 0.03, 0.012), gloss(colour, 0.6, 0.1), -0.11 + k * 0.07, 0.112, 0));
        g.add(drawer);
        drawer.add(file);
      });
    }
    g.add(drawer);
  }
  return g;
}

let bottleFinish: THREE.Material | undefined;

function waterCoolerModel(b: Body): THREE.Group {
  const white = gloss(WHITE);
  const grey = gloss(0xc3cbe2);
  bottleFinish ??= new THREE.MeshPhysicalMaterial({ color: 0x4db4ff, roughness: 0.08, clearcoat: 1, transparent: true, opacity: 0.5, depthWrite: false });
  const g = group(
    mesh(box(0.33, 0.7, 0.32, 0.05), white, 0, 0.375, -0.015),
    mesh(brick(0.29, 0.05, 0.28), gloss(0x8d97bb), 0, 0.025, -0.01),
    // The part with the taps, and the tray that catches some of it.
    mesh(box(0.25, 0.21, 0.03, 0.014), gloss(BLUE), 0, 0.565, 0.142),
    mesh(brick(0.25, 0.026, 0.1), grey, 0, 0.4, 0.17),
    mesh(brick(0.2, 0.006, 0.07, 0.003), gloss(0x6b7599), 0, 0.414, 0.174),
    mesh(new Cylinder(0.115, 0.145, 0.045, 24), grey, 0, 0.742, -0.015),
  );
  for (const [x, colour] of [[-0.06, RED], [0.06, 0x4fd8f5]])
    g.add(
      mesh(new Cylinder(0.017, 0.017, 0.05, 10).rotateX(Math.PI / 2), white, x, 0.57, 0.17),
      mesh(new Cylinder(0.013, 0.015, 0.045, 10), white, x, 0.55, 0.192),
      mesh(brick(0.038, 0.02, 0.05, 0.008), gloss(colour), x, 0.593, 0.185),
    );
  // Cups in a tube at the side.
  const cups = group(mesh(new Cylinder(0.034, 0.034, 0.17, 12, 1, true), grey, 0, 0.09, 0), mesh(new Cylinder(0.031, 0.022, 0.05, 12), white, 0, -0.005, 0));
  for (let i = 0; i < 3; i++) cups.add(mesh(new Ring(0.03, 0.006, 5, 14).rotateX(Math.PI / 2), white, 0, 0.18 + i * 0.014, 0));
  cups.position.set(0.185, 0.47, 0.02);
  g.add(cups);

  const bottle: [number, number][] = [[0.05, 0.752], [0.055, 0.775], [0.13, 0.82], [0.147, 0.85], [0.147, 0.92], [0.138, 0.932], [0.138, 0.942], [0.147, 0.955], [0.147, 1.03], [0.138, 1.042], [0.138, 1.052], [0.147, 1.065], [0.147, 1.115], [0.128, 1.145], [0, 1.15]];
  // The water inside is a solid core, and the bubbles climb between it and the bottle.
  const water: [number, number][] = [[0, 0.76], [0.045, 0.77], [0.108, 0.83], [0.115, 0.86], [0.115, 1.06], [0, 1.06]];
  const shell = mesh(lathe(bottle, 26), bottleFinish, 0, 0, -0.015);
  shell.renderOrder = 1;
  g.add(mesh(lathe(water, 22), gloss(0x37a4ff, 0.1, 1), 0, 0, -0.015), shell);

  const count = 9;
  const bubbles = new THREE.InstancedMesh(new Ball(1, 8, 6), gloss(0xeafaff, 0.1, 1), count);
  bubbles.frustumCulled = false;
  g.add(moving(bubbles, 'bubbles'));
  const o = new THREE.Object3D();
  g.userData.animate = ((time, _dt, speed) => {
    for (let i = 0; i < count; i++) {
      const k = (time * (0.22 + hash(i) * 0.2 + Math.min(speed, 6) * 0.04) + hash(i + 20)) % 1;
      const a = i * 2.4 + Math.sin(time * 3 + i) * 0.12;
      const r = 0.085 + 0.037 * Math.min(1, k * 5);
      o.position.set(Math.cos(a) * r, 0.81 + k * 0.26, Math.sin(a) * r - 0.015);
      o.scale.setScalar((0.007 + hash(i + 5) * 0.009) * Math.min(1, k * 6, (1 - k) * 9) + 1e-4);
      o.updateMatrix();
      bubbles.setMatrixAt(i, o.matrix);
    }
    bubbles.instanceMatrix.needsUpdate = true;
  }) satisfies Animate;
  // A cooler that has not been drawn yet needs its bubbles in place too.
  (g.userData.animate as Animate)(b.id, 0, 0);
  return g;
}

const scanLight = new THREE.MeshBasicMaterial({ color: 0xb6ffe9 });
const scanGlow = new THREE.MeshBasicMaterial({ color: 0x3dffc9, transparent: true, opacity: 0.45, depthWrite: false });

function copierModel(b: Body): THREE.Group {
  const w = b.hx * 2;
  const white = gloss(WHITE);
  const grey = gloss(0xc3cbe2);
  const dark = gloss(0x3a4160, 0.35);
  const top = 0.765;
  const g = group(
    mesh(box(w - 0.02, 0.6, 0.62, 0.035), white, 0, 0.35, -0.02),
    mesh(brick(w - 0.08, 0.06, 0.56), dark, 0, 0.03, -0.02),
    mesh(box(w, 0.13, 0.64, 0.035), gloss(BLUE), 0, top - 0.065, -0.02),
    // The dark glass that faces get pressed on.
    mesh(brick(0.56, 0.012, 0.46, 0.005), gloss(0x14323c, 0.08, 1), -0.09, top + 0.002, -0.04),
  );
  // Paper drawers.
  [TEAL, YELLOW].forEach((colour, i) => {
    const y = 0.17 + i * 0.165;
    g.add(mesh(box(w - 0.1, 0.145, 0.03, 0.012), gloss(colour), 0, y, 0.297), mesh(brick(0.2, 0.028, 0.03, 0.01), white, 0, y + 0.025, 0.31));
  });
  // The slot, with a copy sliding out of it.
  g.add(mesh(brick(0.52, 0.075, 0.03), dark, -0.09, 0.535, 0.283), mesh(brick(0.5, 0.018, 0.13), grey, -0.09, 0.5, 0.33));
  const copies = group();
  for (let i = 0; i < 3; i++) {
    const page = mesh(new THREE.BoxGeometry(0.24, 0.004, 0.3), gloss(0xffffff, 0.7, 0.1), i * 0.012 - 0.01, i * 0.006, i * 0.02);
    page.rotation.y = (i - 1) * 0.1;
    copies.add(page);
  }
  const face = printed(0.23, 0.29, PHOTOCOPY);
  face.rotation.set(-Math.PI / 2, 0, 0.1);
  face.rotation.order = 'YXZ';
  face.rotation.set(-Math.PI / 2, 0.1, 0);
  face.position.set(0.014, 0.0155, 0.04);
  copies.add(face);
  copies.position.set(-0.09, 0.52, 0.32);
  copies.rotation.x = 0.16;
  g.add(copies);

  // Buttons.
  const panel = group(mesh(brick(0.19, 0.03, 0.44), white));
  const display = printed(0.13, 0.078, PANEL);
  display.rotation.x = -Math.PI / 2;
  display.position.set(0, 0.0165, -0.13);
  panel.add(display);
  for (let i = 0; i < 6; i++) panel.add(mesh(new Cylinder(0.015, 0.015, 0.016, 10), dark, -0.045 + (i % 3) * 0.045, 0.018, -0.04 + Math.floor(i / 3) * 0.05));
  panel.add(mesh(new Cylinder(0.036, 0.038, 0.024, 16), gloss(0x3fd05a), 0, 0.02, 0.12));
  panel.position.set(b.hx - 0.115, top + 0.012, -0.02);
  g.add(panel);

  // The lid is propped open by a page that somebody left in.
  const lid = group(
    mesh(box(0.6, 0.05, 0.48, 0.022), white, 0, 0.025, 0.24),
    mesh(brick(0.54, 0.012, 0.42), grey, 0, -0.002, 0.24),
    mesh(brick(0.26, 0.022, 0.04, 0.01), dark, 0, 0.025, 0.482),
  );
  lid.position.set(-0.09, top + 0.03, -0.31);
  lid.rotation.x = -0.42;
  g.add(lid);
  for (const x of [-0.29, 0.11]) g.add(mesh(new Cylinder(0.022, 0.022, 0.08, 10).rotateZ(Math.PI / 2), dark, x, top + 0.018, -0.305));
  const original = mesh(new THREE.BoxGeometry(0.21, 0.004, 0.24), gloss(0xffe27a, 0.7, 0.1), -0.22, top + 0.016, 0.115);
  original.rotation.set(0.12, 0.35, 0);
  g.add(original);

  const scan = group(
    mesh(new THREE.BoxGeometry(0.026, 0.012, 0.44), scanLight, 0, 0, 0, false),
    mesh(new THREE.PlaneGeometry(0.13, 0.44).rotateX(-Math.PI / 2), scanGlow, 0, 0.004, 0, false),
  );
  scan.position.set(-0.09, top + 0.0065, -0.04);
  g.add(moving(scan, 'scan'));
  g.userData.animate = ((time) => {
    scan.position.x = -0.09 - 0.22 * Math.cos(time * 1.7 + b.id);
  }) satisfies Animate;
  return g;
}

function cardboardBoxModel(b: Body): THREE.Group {
  const card = gloss(0xdf9f5c, 0.75, 0.08);
  const edge = gloss(0xb87738, 0.8, 0);
  const tape = gloss(0xffe9b8, 0.25, 0.7);
  const w = b.hx * 2;
  const d = b.hy * 2;
  const h = b.h - 0.012;
  const g = group(mesh(box(w, h, d, 0.014), card, 0, h / 2, 0));
  // Two flaps that do not quite lie flat, and tape that does its best.
  for (const side of [-1, 1]) {
    const flap = mesh(new THREE.BoxGeometry(w - 0.012, 0.008, d / 2 - 0.004), card, 0, 0, (-side * d) / 4);
    const hinge = group(flap, mesh(new THREE.BoxGeometry(w - 0.012, 0.0085, 0.006), edge, 0, 0, -side * (d / 2 - 0.004)));
    hinge.position.set(0, h + 0.003, side * (d / 2 - 0.003));
    hinge.rotation.x = side * (side > 0 ? 0.045 : 0.03);
    g.add(hinge);
  }
  g.add(mesh(new THREE.BoxGeometry(w + 0.006, 0.006, 0.075), tape, 0, h + 0.014, 0));
  for (const side of [-1, 1]) {
    g.add(mesh(new THREE.BoxGeometry(0.005, 0.11, 0.075), tape, side * (w / 2 + 0.001), h - 0.042, 0));
    // Holes to carry it by.
    g.add(mesh(brick(0.006, 0.032, 0.1, 0.003), gloss(0x5e3413, 0.9, 0), side * (w / 2 + 0.0005), h * 0.42, 0));
  }
  const patch = LABELS[b.id % 3];
  const front = printed(0.27, 0.169, patch);
  front.position.set(-0.05, h * 0.48, d / 2 + 0.002);
  front.rotation.z = b.id % 2 ? 0.06 : -0.05;
  const lid = printed(0.2, 0.125, patch);
  lid.rotation.order = 'YXZ';
  lid.rotation.set(-Math.PI / 2 + 0.045, 0.12, 0);
  lid.position.set(-0.11, h + 0.0135, d / 2 - 0.075);
  const rear = printed(0.27, 0.169, patch);
  rear.position.set(0.03, h * 0.48, -d / 2 - 0.002);
  rear.rotation.y = Math.PI;
  g.add(front, lid, rear);
  // "This way up", pointing the wrong way.
  const red = gloss(RED, 0.7, 0.1);
  const arrow = group(mesh(new THREE.BoxGeometry(0.018, 0.055, 0.003), red, 0, 0.018, 0), mesh(new THREE.CircleGeometry(0.03, 3).rotateZ(Math.PI / 6), red, 0, -0.02, 0.0015));
  arrow.position.set(0.17, h * 0.5, d / 2 + 0.002);
  g.add(arrow);
  return g;
}

let postPaint: THREE.Material | undefined;

/** The post that people swing round, in office colours. The same shape as the restaurant's column. */
export function officeColumn(b: Body): THREE.Group {
  if (!postPaint) {
    const map = canvasTexture(128, 256, (c) => {
      c.fillStyle = '#ffffff';
      c.fillRect(0, 0, 128, 256);
      c.fillStyle = '#ffc400';
      for (const y of [-128, 0, 128, 256]) {
        c.beginPath();
        for (const [px, py] of [[0, y + 128], [128, y], [128, y + 64], [0, y + 192]]) c.lineTo(px, py);
        c.fill();
      }
    });
    map.wrapS = map.wrapT = THREE.RepeatWrapping;
    map.repeat.set(1, 1.2);
    postPaint = new THREE.MeshPhysicalMaterial({ map, roughness: 0.3, clearcoat: 0.7 });
  }
  const trim = gloss(BLUE, 0.25, 0.8);
  const r = b.r;
  // Cut short, so that it never hides anyone behind it.
  const h = 1.5;
  return group(
    mesh(new Cylinder(r * 0.8, r * 0.8, h, 28), postPaint, 0, h / 2, 0),
    mesh(lathe([[r * 1.12, 0], [r * 1.14, 0.03], [r * 1.05, 0.06], [r * 0.95, 0.075], [r * 0.93, 0.13], [r * 0.82, 0.15]]), trim),
    mesh(lathe([[r * 0.82, h - 0.07], [r * 0.95, h - 0.05], [r, h], [r * 0.95, h + 0.04], [r * 0.6, h + 0.06], [r * 0.45, h + 0.08]]), trim),
    mesh(new Ball(r * 0.76, 24, 16), trim, 0, h + 0.19, 0),
  );
}

export const officeProps = {
  desk: deskModel,
  officeChair: officeChairModel,
  computer: computerModel,
  mug: mugModel,
  paperStack: paperStackModel,
  bin: binModel,
  filingCabinet: filingCabinetModel,
  waterCooler: waterCoolerModel,
  copier: copierModel,
  cardboardBox: cardboardBoxModel,
} satisfies Record<string, Builder>;
