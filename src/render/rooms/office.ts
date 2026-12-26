import * as THREE from 'three';
import { Ball, Cylinder, Pill, Ring, box, canvasTexture, compact, gloss, group, lathe, mesh, metal, moving, tube } from '../materials';
import { type Patch, drawBean, drawSock, headline, patchPlane, printSheet, small } from '../props/office';
import { type Room, type RoomLight, WALL_H, kerb, waxFloor } from './parts';

/** The office, which is also the tutorial. At the end are arrows, a target and a flag for teaching. */

const YELLOW = 0xf7cf00;
const WHITE = 0xf8f9ff;
const INK = 0x1b1722;
const RED = 0xf2453f;
const BLUE = 0x2f62ee;
const TEAL = 0x18c3c8;
const PURPLE = 0x7d55f5;

/** A fresh, bright morning. */
const MORNING: RoomLight = {
  sky: 0xf4f9ff,
  bounce: 0xdfe8f7,
  fill: 0.65,
  sun: 0xfff6e2,
  sunStrength: 2.6,
  // From the side, so that shadows fall where the camera can see them.
  from: [-7, 12, 4.5],
  shine: 0.55,
  exposure: 1.02,
};

type Update = (time: number, dt: number) => void;

/** The lift doors, from 0 (shut) to 1 (wide open). They glide there. With null they open a crack now and then. */
export interface Lift {
  open: number | null | undefined;
}

export interface OfficeRoom extends Room {
  lift: Lift;
}

/** Walls, floor and fittings of the office. Nothing here can be bumped into. */
export function buildOffice(width: number, depth: number): OfficeRoom {
  const lift: Lift = { open: null };
  const object = new THREE.Group();
  const updates: Update[] = [];
  object.add(
    waxFloor(width, depth, { a: '#b4deff', b: '#83c1fa', grout: 'rgba(40,90,170,.16)' }),
    kerb(width, depth, 0x23306b),
    ...backWall(width, lift, updates),
    leftWall(depth),
    rightWall(width, depth, updates),
  );
  return {
    object,
    lift,
    background: 0x1d2a63,
    light: MORNING,
    update: (time, dt) => updates.forEach((u) => u(time, dt)),
  };
}

// ---------------------------------------------------------------- walls

/** How far behind the wall the painted city hangs. */
const BEHIND = 0.5;
const SKIRTING = 0.26;

interface Hole {
  from: number;
  to: number;
  low: number;
  high: number;
}

/** A yellow wall from x = 0 to `length`, facing +z, with holes for windows and doors in order from left to right. */
function wall(length: number, holes: Hole[] = [], paint: THREE.Material = gloss(YELLOW, 0.7, 0.05)): THREE.Group {
  // One piece with holes cut in it, so that no seams show.
  const outline = new THREE.Shape();
  outline.moveTo(0, 0);
  for (const h of holes.filter((o) => o.low === 0)) outline.lineTo(h.from, 0).lineTo(h.from, h.high).lineTo(h.to, h.high).lineTo(h.to, 0);
  outline.lineTo(length, 0).lineTo(length, WALL_H).lineTo(0, WALL_H);
  for (const h of holes.filter((o) => o.low > 0)) {
    const hole = new THREE.Path();
    hole.moveTo(h.from, h.low).lineTo(h.from, h.high).lineTo(h.to, h.high).lineTo(h.to, h.low);
    outline.holes.push(hole);
  }
  const g = group(mesh(new THREE.ExtrudeGeometry(outline, { depth: 0.16, bevelEnabled: false }), paint, 0, 0, -0.16));
  const skirting = (x0: number, x1: number) => {
    g.add(
      mesh(new THREE.BoxGeometry(x1 - x0, SKIRTING + 0.06, 0.055), gloss(WHITE, 0.4), (x0 + x1) / 2, SKIRTING / 2 - 0.03, 0.0275),
      mesh(new THREE.BoxGeometry(x1 - x0, 0.03, 0.07), gloss(WHITE, 0.4), (x0 + x1) / 2, SKIRTING, 0.035),
    );
  };
  let skirt = 0;
  for (const h of holes)
    if (h.low < SKIRTING) {
      skirting(skirt, h.from - 0.12);
      skirt = h.to + 0.12;
    }
  skirting(skirt, length);
  return g;
}

/** The thick white top edge of a wall. */
const cap = (length: number, thick: number) => mesh(new THREE.BoxGeometry(length, 0.09, thick), gloss(WHITE, 0.4), 0, WALL_H + 0.045, 0);

/** Middles of the windows and of the lift, as parts of the width. The office map puts its desks below the windows. */
const WINDOWS_AT = [2.2 / 14, 5.4 / 14, 12.2 / 14];
const LIFT_AT = 0.66;
const LIFT_W = 1.8;

function backWall(width: number, lift: Lift, updates: Update[]): THREE.Object3D[] {
  const parts: THREE.Object3D[] = [];
  const pane = Math.min(2.3, width * 0.127);
  const windows: Hole[] = WINDOWS_AT.map((k) => ({ from: width * k - pane / 2, to: width * k + pane / 2, low: 1.3, high: 2.72 }));
  const door: Hole = { from: width * LIFT_AT - LIFT_W / 2, to: width * LIFT_AT + LIFT_W / 2, low: 0, high: 2.15 };
  const holes = [...windows, door];
  for (const h of windows) parts.push(at(windowFrame(pane, 1.42), (h.from + h.to) / 2, 2.01, 0));
  // The rest hangs in the gaps, as large as it fits. `w` is how wide it was made.
  const hang = (thing: THREE.Object3D, w: number, from: number, to: number) => {
    thing.scale.setScalar(Math.min(1, (to - from - 0.1) / w));
    parts.push(at(thing, (from + to) / 2, 1.95, 0));
  };
  const sill = 0.15;
  hang(noticeBoard(), 1.3, 0.02, windows[0].from - sill);
  hang(framed(0.75, 1.0, POSTERS[4], WHITE), 0.84, windows[0].to + sill, windows[1].from - sill);
  hang(whiteboard(), 1.9, windows[1].to + sill, door.from - 0.1);
  // How far a door can slide before it would show in a window.
  const slide = Math.min(LIFT_W / 2 - 0.08, windows[2].from - door.to, door.from - windows[1].to);
  parts.push(
    wall(width, holes),
    at(cap(width + 0.4, BEHIND + 0.2), width / 2, 0, -BEHIND / 2 - 0.04),
    // Closes the space behind the wall at both ends.
    mesh(new THREE.BoxGeometry(0.2, WALL_H, BEHIND + 0.16), gloss(YELLOW, 0.7, 0.05), -0.1, WALL_H / 2, -BEHIND / 2 - 0.05),
    mesh(new THREE.BoxGeometry(0.2, WALL_H, BEHIND + 0.16), gloss(YELLOW, 0.7, 0.05), width + 0.1, WALL_H / 2, -BEHIND / 2 - 0.05),
    city(width),
    at(liftDoors(LIFT_W, slide, lift, updates), width * LIFT_AT, 0, 0),
  );
  // It stays left of the lift, which has no room for it.
  const from = windows[0].from + 0.3;
  const to = windows[1].to - 0.3;
  const blimp = airship();
  parts.push(blimp);
  updates.push((time) => {
    // To and fro behind the wall, turning round at each end.
    const k = time * 0.045 + 0.62;
    const way = Math.cos(k * Math.PI);
    blimp.position.set(from + (to - from) * (0.5 + 0.5 * Math.sin(k * Math.PI)), 1.82 + Math.sin(time * 0.7) * 0.03, -0.34);
    blimp.scale.x = THREE.MathUtils.clamp(way * 6, -1, 1) || 0.01;
    blimp.rotation.z = Math.sin(time * 0.9) * 0.05;
  });
  // The wall stands a hair behind the edge of the floor.
  for (const p of parts) p.position.z -= 0.04;
  return parts;
}

function at<T extends THREE.Object3D>(o: T, x: number, y: number, z: number): T {
  o.position.x += x;
  o.position.y += y;
  o.position.z += z;
  return o;
}

/** The city outside, drawn 16 m wide so that every window shows another piece of it. */
function city(width: number): THREE.Mesh {
  const px = 128;
  const h = 2.2;
  const view = canvasTexture(2048, 280, (c) => {
    const sky = c.createLinearGradient(0, 0, 0, 280);
    sky.addColorStop(0, '#2f9bf6');
    sky.addColorStop(1, '#a5deff');
    c.fillStyle = sky;
    c.fillRect(0, 0, 2048, 280);
    c.fillStyle = 'rgba(255,255,255,.92)';
    for (let i = 0; i < 9; i++) {
      const x = 90 + i * 235 + noise(i) * 60;
      const y = 74 + noise(i + 9) * 44;
      c.beginPath();
      for (const [dx, dy, r] of [[-26, 4, 13], [-8, -5, 18], [14, 0, 15], [31, 5, 10]]) c.arc(x + dx, y + dy, r, 0, 7);
      c.fill();
      c.fillRect(x - 27, y + 6, 60, 10);
    }
    // Three rows of towers, the nearest one the darkest.
    ['#83c8fb', '#4fa6f3', '#2b7fe3'].forEach((colour, row) => {
      let x = -20;
      for (let i = 0; x < 2060; i++) {
        const w = 34 + noise(i * 3 + row * 50) * 46;
        const top = 108 + row * 42 + noise(i * 5 + row * 31) * 58;
        c.fillStyle = colour;
        c.fillRect(x, top, w, 280);
        if (i % 4 === 1) c.fillRect(x + w / 2 - 2, top - 20, 4, 20);
        if (i % 5 === 2) {
          c.beginPath();
          c.arc(x + w / 2, top, w / 2 - 2, Math.PI, 0);
          c.fill();
        }
        c.fillStyle = row === 2 ? '#ffe89a' : 'rgba(255,255,255,.5)';
        for (let wy = top + 10; wy < 270; wy += 15)
          for (let wx = x + 7; wx < x + w - 10; wx += 13) if (noise(wx * 3 + wy) > (row === 2 ? 0.6 : 0.35)) c.fillRect(wx, wy, 6, 8);
        x += w + (noise(i + row * 7) > 0.6 ? 10 : 1);
      }
    });
  });
  view.wrapS = THREE.RepeatWrapping;
  view.repeat.x = (width * px) / 2048;
  return mesh(new THREE.PlaneGeometry(width, h), new THREE.MeshBasicMaterial({ map: view }), width / 2, 0.75 + h / 2, -BEHIND, false);
}

function noise(i: number): number {
  const s = Math.sin(i * 91.7 + 3.1) * 43758.5453;
  return s - Math.floor(s);
}

function windowFrame(w: number, h: number): THREE.Group {
  const white = gloss(0xffffff, 0.35);
  const bar = (bw: number, bh: number, x: number, y: number, z = 0, deep = 0.12) => mesh(box(bw, bh, deep, 0.02), white, x, y, z);
  const g = group(
    bar(w + 0.2, 0.11, 0, h / 2 + 0.035, 0.02),
    bar(0.11, h + 0.1, -w / 2 - 0.035, 0, 0.02),
    bar(0.11, h + 0.1, w / 2 + 0.035, 0, 0.02),
    // The sill.
    bar(w + 0.3, 0.085, 0, -h / 2 - 0.03, 0.05, 0.22),
    bar(w, 0.05, 0, h * 0.2, -0.06, 0.05),
  );
  const count = Math.max(2, Math.round(w / 0.95));
  for (let i = 1; i < count; i++) g.add(bar(0.055, h, (i / count - 0.5) * w, 0, -0.06, 0.06));
  // Bright streaks on the glass.
  const shine = new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.17, depthWrite: false });
  for (let i = 0; i < count; i++) {
    const x = ((i + 0.5) / count - 0.5) * w;
    const s = new THREE.Shape([[-0.2, -0.5], [-0.06, -0.5], [0.24, 0.26], [0.1, 0.26]].map(([px, py]) => new THREE.Vector2(px, py)));
    g.add(mesh(new THREE.ShapeGeometry(s), shine, x, 0, -0.07, false));
  }
  return g;
}

function airship(): THREE.Object3D {
  const g = group(
    mesh(new Ball(0.17, 24, 14).scale(1.9, 1, 0.45), gloss(RED)),
    mesh(new Ball(0.172, 24, 4, 0, Math.PI * 2, Math.PI * 0.42, Math.PI * 0.16).scale(1.9, 1, 0.46), gloss(0xffffff)),
    mesh(box(0.16, 0.06, 0.06, 0.02), gloss(INK), 0.02, -0.18, 0),
  );
  for (const y of [-1, 1]) g.add(mesh(box(0.11, 0.12, 0.02, 0.01), gloss(0xffd21f), -0.28, y * 0.09, 0));
  compact(g);
  return moving(g, 'airship');
}

// ---------------------------------------------------------------- printed things

const PRINTS = [2048, 1024] as const;
const BOARD: Patch = [0, 0, 1024, 620];
const NOTES: Patch = [1040, 0, 600, 460];
const CLOCK: Patch = [1660, 0, 384, 384];
const LIFT: Patch = [1040, 480, 320, 100];
const MIND: Patch = [1740, 740, 210, 280];
const POSTERS: Patch[] = [0, 1, 2, 3, 4].map((i) => [i * 300, 640, 288, 384]);
const DAYS: Patch = [1660, 480, 384, 240];

let printsMaterial: THREE.Material | undefined;

const print = (w: number, h: number, patch: Patch) => {
  printsMaterial ??= new THREE.MeshStandardMaterial({
    roughness: 0.6,
    map: printSheet(...PRINTS, [
      [BOARD, drawBoard],
      [NOTES, drawNotes],
      [CLOCK, drawClock],
      [LIFT, (c, w, h) => {
        c.fillStyle = '#241a2c';
        c.fillRect(0, 0, w, h);
        c.fillStyle = '#ffb52e';
        c.font = headline(58);
        c.fillText('▲ LIFT-OFF', w / 2, h / 2 + 4, w - 30);
      }],
      [MIND, (c, w, h) => {
        c.fillStyle = '#f2453f';
        c.fillRect(0, 0, w, h);
        c.fillStyle = '#ffffff';
        c.font = headline(44);
        ['MIND', 'THE', 'EVERY-', 'THING'].forEach((t, i) => c.fillText(t, w / 2, 50 + i * 60, w - 16));
      }],
      [POSTERS[0], poster('#7d55f5', '#ffffff', ['HANG IN', 'THERE'], 'there is no rail', (c) => {
        c.strokeStyle = '#ffffff';
        c.lineWidth = 9;
        c.strokeRect(40, 128, 208, 0);
        drawBean(c, 150, 236, 36, '#ff8a3c', 0.6);
        c.strokeStyle = '#ff8a3c';
        c.lineWidth = 14;
        for (const [x, y] of [[112, 160], [168, 150]]) {
          c.beginPath();
          c.moveTo(145, 215);
          c.lineTo(x, y);
          c.stroke();
        }
      })],
      [POSTERS[1], poster('#18b7c0', '#ffffff', ['TEAMWORK'], 'falling over, together', (c) => {
        drawBean(c, 78, 220, 34, '#ff8a3c', 0.5);
        drawBean(c, 146, 226, 34, '#ffd21f', 0.95);
        drawBean(c, 216, 238, 34, '#ff5f9e', 1.4);
      })],
      [POSTERS[2], poster('#ff5a4a', '#ffffff', ['GRIP'], 'it was here yesterday', (c) => {
        c.strokeStyle = '#ffffff';
        c.lineWidth = 7;
        c.setLineDash([16, 15]);
        c.strokeRect(74, 120, 140, 150);
        c.setLineDash([]);
        c.fillStyle = '#ffffff';
        c.font = headline(96);
        c.fillText('?', 144, 200);
      })],
      [POSTERS[3], poster('#2f86f5', '#ffffff', ['AIM HIGH'], 'stop eventually', (c) => {
        drawSock(c, 160, 184, 1.35, '#ff5a4a');
        c.strokeStyle = '#ffffff';
        c.lineWidth = 9;
        for (const y of [150, 184, 218]) c.strokeRect(38, y, 52, 0);
      })],
      [POSTERS[4], poster('#ff8a1f', '#ffffff', ['LEAN IN'], 'you have no choice', (c) => {
        drawBean(c, 150, 208, 58, '#7d55f5', 0.75);
        c.strokeStyle = '#ffffff';
        c.lineWidth = 9;
        for (const y of [190, 222, 254]) c.strokeRect(34, y, 44, 0);
      })],
      [DAYS, (c, w, h) => {
        c.fillStyle = '#1f9d55';
        c.fillRect(0, 0, w, h);
        c.fillStyle = '#ffffff';
        c.beginPath();
        c.roundRect(24, 24, 130, h - 48, 16);
        c.fill();
        c.font = headline(42);
        ['DAYS', 'WITHOUT', 'A SLIP'].forEach((t, i) => c.fillText(t, 266, 62 + i * 58, 200));
        c.fillStyle = '#f2453f';
        c.font = headline(130);
        c.fillText('0', 89, h / 2 + 6);
      }],
    ]),
  });
  return mesh(patchPlane(w, h, patch, PRINTS), printsMaterial, 0, 0, 0, false);
};

const poster = (back: string, ink: string, title: string[], line: string, picture: (c: CanvasRenderingContext2D) => void) =>
  (c: CanvasRenderingContext2D, w: number, h: number) => {
    c.fillStyle = back;
    c.fillRect(0, 0, w, h);
    c.fillStyle = 'rgba(255,255,255,.16)';
    c.beginPath();
    c.arc(w / 2, 205, 108, 0, 7);
    c.fill();
    picture(c);
    c.fillStyle = ink;
    c.font = headline(title.length > 1 ? 44 : 50);
    title.forEach((t, i) => c.fillText(t, w / 2, 44 + i * 46, w - 28));
    c.font = small(26);
    c.fillText(line, w / 2, h - 34, w - 24);
  };

function drawBoard(c: CanvasRenderingContext2D, w: number, h: number): void {
  c.fillStyle = '#fdfeff';
  c.fillRect(0, 0, w, h);
  c.fillStyle = '#17121f';
  c.font = headline(58);
  c.fillText('GRIP FORECAST', 330, 62);
  // The axes, and a line that starts well.
  c.strokeStyle = '#17121f';
  c.lineWidth = 11;
  c.beginPath();
  c.moveTo(74, 118);
  c.lineTo(70, 540);
  c.lineTo(600, 532);
  c.stroke();
  c.strokeStyle = '#f2453f';
  c.lineWidth = 17;
  c.beginPath();
  for (let i = 0; i <= 60; i++) {
    const k = i / 60;
    c.lineTo(96 + k * 480, 190 + 320 * k ** 0.75 + Math.sin(k * 24) * 26 * (1 - k * 0.5));
  }
  c.stroke();
  c.fillStyle = '#2f62ee';
  c.font = small(38);
  c.fillText('us', 552, 440);
  c.strokeStyle = '#2f62ee';
  c.lineWidth = 7;
  c.beginPath();
  c.moveTo(552, 462);
  c.lineTo(566, 496);
  c.stroke();
  // Somebody sliding down a slope, arms optional.
  c.strokeStyle = '#18b7c0';
  c.lineWidth = 13;
  c.beginPath();
  c.moveTo(650, 210);
  c.quadraticCurveTo(740, 430, 985, 440);
  c.stroke();
  drawBean(c, 800, 308, 58, '#7d55f5', -0.55);
  c.strokeStyle = '#7d55f5';
  c.lineWidth = 9;
  for (const [x, y] of [[686, 196], [716, 176], [668, 226]]) {
    c.beginPath();
    c.moveTo(x, y);
    c.lineTo(x + 42, y + 46);
    c.stroke();
  }
  c.fillStyle = '#ff8a1f';
  c.font = headline(52);
  c.fillText('wheee', 850, 150);
  c.fillStyle = '#17121f';
  c.font = small(40);
  c.fillText('plan: lean the other way', 790, 520, 370);
}

function drawNotes(c: CanvasRenderingContext2D, w: number, h: number): void {
  c.fillStyle = '#d9a066';
  c.fillRect(0, 0, w, h);
  for (let i = 0; i < 500; i++) {
    c.fillStyle = i % 2 ? 'rgba(150,90,40,.4)' : 'rgba(255,225,170,.5)';
    c.fillRect(noise(i) * w, noise(i + 500) * h, 5, 4);
  }
  const words = [['shoes', 'are for', 'closers'], ['who', 'waxed', 'the wax?'], ['brake', 'room', '→'], ['sock', 'swap', 'friday'], ['lost:', 'my', 'balance'], ['HR says', 'please', 'stop']];
  const colours = ['#ffe14a', '#ff8fc0', '#7fe8ff', '#a6f07a', '#ffb35c', '#ffffff'];
  words.forEach((lines, i) => {
    c.save();
    c.translate(108 + (i % 3) * 192, 122 + Math.floor(i / 3) * 214);
    c.rotate((noise(i + 3) - 0.5) * 0.24);
    c.fillStyle = 'rgba(80,40,10,.3)';
    c.fillRect(-76, -76, 162, 168);
    c.fillStyle = colours[i];
    c.fillRect(-82, -84, 164, 168);
    c.fillStyle = '#17121f';
    c.font = small(37);
    lines.forEach((t, k) => c.fillText(t, 0, -42 + k * 44, 150));
    c.fillStyle = '#f2453f';
    c.beginPath();
    c.arc(0, -76, 12, 0, 7);
    c.fill();
    c.restore();
  });
}

function drawClock(c: CanvasRenderingContext2D, w: number): void {
  c.fillStyle = '#ffffff';
  c.fillRect(0, 0, w, w);
  c.translate(w / 2, w / 2);
  c.fillStyle = '#17121f';
  c.font = headline(54);
  // The numbers have slid down a little.
  for (let i = 1; i <= 12; i++) {
    const a = (i / 12) * Math.PI * 2;
    c.save();
    c.translate(Math.sin(a) * 140, -Math.cos(a) * 140 + 8);
    c.rotate((noise(i) - 0.5) * 0.7);
    c.fillText(String(i), 0, 0);
    c.restore();
  }
}

// ---------------------------------------------------------------- fittings

function whiteboard(): THREE.Group {
  const silver = metal(0xdfe5ec, 0.3);
  const face = print(1.8, 1.09, BOARD);
  face.position.z = 0.036;
  const g = group(mesh(box(1.9, 1.19, 0.05, 0.02), silver, 0, 0, 0.008), face, mesh(box(1.3, 0.035, 0.12, 0.012), silver, 0, -0.6, 0.06));
  [RED, BLUE, 0x1f9d55].forEach((colour, i) => {
    const pen = mesh(new Pill(0.015, 0.12, 3, 8).rotateZ(Math.PI / 2), gloss(colour), -0.4 + i * 0.2, -0.568, 0.07 + (i % 2) * 0.02);
    pen.rotation.y = (noise(i) - 0.5) * 0.6;
    g.add(pen);
  });
  g.add(mesh(box(0.17, 0.05, 0.07, 0.015), gloss(PURPLE), 0.4, -0.555, 0.07));
  for (const [x, y, colour] of [[-0.84, 0.48, RED], [0.84, 0.48, TEAL], [0.84, -0.46, 0xffc928]]) g.add(mesh(new Cylinder(0.032, 0.032, 0.02, 14).rotateX(Math.PI / 2), gloss(colour), x, y, 0.045));
  return g;
}

function noticeBoard(): THREE.Group {
  const face = print(1.18, 0.905, NOTES);
  face.position.z = 0.036;
  return group(mesh(box(1.3, 1.02, 0.05, 0.02), gloss(TEAL), 0, 0, 0.008), face);
}

function liftDoors(w: number, slide: number, lift: Lift, updates: Update[]): THREE.Group {
  const steel = metal(0xd5dfeb, 0.32);
  const white = gloss(0xffffff, 0.35);
  const h = 2.15;
  const warm = new THREE.MeshBasicMaterial({ color: 0xffe3a6 });
  const sign = print(0.92, 0.29, LIFT);
  sign.position.set(0, h + 0.26, 0.066);
  const notice = print(0.6, 0.8, MIND);
  notice.position.set(0, 1.25, -BEHIND + 0.03);
  const g = group(
    mesh(box(0.13, h + 0.1, 0.13, 0.03), white, -w / 2 - 0.03, h / 2 + 0.05, 0.01),
    mesh(box(0.13, h + 0.1, 0.13, 0.03), white, w / 2 + 0.03, h / 2 + 0.05, 0.01),
    mesh(box(w + 0.2, 0.14, 0.13, 0.03), white, 0, h + 0.04, 0.01),
    mesh(box(1.0, 0.35, 0.06, 0.025), gloss(INK), 0, h + 0.26, 0.03),
    sign,
    // Inside.
    mesh(new THREE.BoxGeometry(w, h, 0.02), warm, 0, h / 2, -BEHIND + 0.015, false),
    mesh(new THREE.BoxGeometry(w, 0.02, BEHIND), gloss(0x8d97bb), 0, -0.008, -BEHIND / 2),
    notice,
    mesh(new THREE.BoxGeometry(w, 0.025, 0.09), steel, 0, 0.004, -0.02),
    // The buttons.
    mesh(box(0.12, 0.28, 0.03, 0.014), steel, w / 2 + 0.2, 1.12, 0.012),
  );
  for (const [y, colour] of [[1.18, 0xffc928], [1.06, WHITE]]) g.add(mesh(new Cylinder(0.034, 0.034, 0.025, 14).rotateX(Math.PI / 2), gloss(colour), w / 2 + 0.2, y, 0.03));
  const doors = [-1, 1].map((side) => {
    const leaf = group(
      mesh(new THREE.BoxGeometry(w / 2 - 0.004, h, 0.05), steel),
      mesh(box(w / 2 - 0.16, h - 0.3, 0.02, 0.01), metal(0xb4c3d6, 0.38), 0, 0, 0.022),
      mesh(new THREE.BoxGeometry(0.014, h, 0.056), gloss(INK), (-side * (w / 2 - 0.014)) / 2, 0, 0),
    );
    compact(leaf);
    leaf.position.set((side * w) / 4, h / 2, -0.21);
    g.add(moving(leaf, 'lift door'));
    return leaf;
  });
  let open = 0;
  updates.push((time, dt) => {
    // Left alone, they open a crack now and then, have a look, and think better of it.
    const t = time % 11;
    const peek = 0.45 * THREE.MathUtils.smoothstep(t, 5, 6.2) * (1 - THREE.MathUtils.smoothstep(t, 8, 8.7));
    open += (THREE.MathUtils.clamp(lift.open ?? peek, 0, 1) - open) * Math.min(1, dt * 8);
    doors.forEach((d, i) => (d.position.x = (i ? 1 : -1) * (w / 4 + open * slide)));
  });
  return g;
}

function framed(w: number, h: number, patch: Patch, colour: number): THREE.Group {
  const face = print(w, h, patch);
  face.position.z = 0.032;
  return group(mesh(box(w + 0.09, h + 0.09, 0.045, 0.018), gloss(colour), 0, 0, 0.008), face);
}

/** Puts a wall and what hangs on it at the left or right edge. x runs along the wall, seen from inside the room. */
function side(depth: number, right: number | null, things: THREE.Object3D[]): THREE.Group {
  // The sun never reaches the left wall, so its paint glows a little to stay as fresh as the others.
  const shady = new THREE.MeshStandardMaterial({ color: YELLOW, roughness: 0.8, emissive: YELLOW, emissiveIntensity: 0.2 });
  const shell = group(wall(depth, [], right === null ? shady : undefined), at(cap(depth + 0.1, 0.24), depth / 2, 0, -0.1));
  // These walls let the sun through, or the edge of the floor would lie in the dark.
  shell.traverse((o) => (o.castShadow = false));
  const g = group(shell, ...things);
  g.position.set(right === null ? -0.04 : right + 0.04, 0, right === null ? depth : 0);
  g.rotation.y = right === null ? Math.PI / 2 : -Math.PI / 2;
  return g;
}

function leftWall(depth: number): THREE.Group {
  // From the front of the room to the back.
  return side(depth, null, [
    at(framed(0.75, 1.0, POSTERS[0], WHITE), depth * 0.2, 1.85, 0),
    at(framed(0.75, 1.0, POSTERS[2], WHITE), depth * 0.36, 1.85, 0),
    at(coatHooks(), depth * 0.58, 1.72, 0),
    at(framed(0.75, 1.0, POSTERS[1], WHITE), depth * 0.82, 1.85, 0),
  ]);
}

function rightWall(width: number, depth: number, updates: Update[]): THREE.Group {
  // From the back of the room to the front.
  return side(depth, width, [
    at(clock(updates), depth * 0.13, 2.15, 0),
    at(binderShelf(), depth * 0.36, 1.62, 0),
    at(framed(1.12, 0.7, DAYS, WHITE), depth * 0.6, 1.9, 0),
    at(framed(0.75, 1.0, POSTERS[3], WHITE), depth * 0.8, 1.85, 0),
  ]);
}

function clock(updates: Update[]): THREE.Group {
  const r = 0.36;
  const face = mesh(new THREE.CircleGeometry(r, 36), print(1, 1, CLOCK).material as THREE.Material, 0, 0, 0.05, false);
  const uv = face.geometry.attributes.uv;
  for (let i = 0; i < uv.count; i++) uv.setXY(i, (CLOCK[0] + uv.getX(i) * CLOCK[2]) / PRINTS[0], 1 - (CLOCK[1] + (1 - uv.getY(i)) * CLOCK[3]) / PRINTS[1]);
  const hand = (len: number, thick: number, colour: number, z: number) => {
    const m = mesh(new THREE.BoxGeometry(thick, len, 0.012).translate(0, len / 2 - 0.03, 0), gloss(colour), 0, 0, z, false);
    return moving(m, 'hand');
  };
  const hour = hand(0.19, 0.034, INK, 0.062);
  const minute = hand(0.27, 0.026, INK, 0.075);
  const second = hand(0.3, 0.014, RED, 0.088);
  const g = group(
    mesh(new Cylinder(r + 0.02, r + 0.02, 0.06, 36).rotateX(Math.PI / 2), gloss(RED), 0, 0, 0.015),
    mesh(new Ring(r + 0.01, 0.035, 10, 40), gloss(RED), 0, 0, 0.05),
    face,
    hour,
    minute,
    second,
    mesh(new Cylinder(0.026, 0.026, 0.05, 12).rotateX(Math.PI / 2), gloss(RED), 0, 0, 0.075),
  );
  hour.rotation.z = -Math.PI * 1.55;
  updates.push((time) => {
    // The second hand struggles up one side and slips down the other.
    const a = (time / 6) * Math.PI * 2;
    second.rotation.z = -(a - 0.75 * Math.sin(a + 0.4));
    minute.rotation.z = -time * 0.02 - 0.6;
  });
  return g;
}

function binderShelf(): THREE.Group {
  const g = group(mesh(box(1.7, 0.05, 0.27, 0.018), gloss(WHITE), 0, 0, 0.14));
  for (const x of [-0.65, 0.65]) g.add(mesh(box(0.04, 0.16, 0.2, 0.015), gloss(0xc3cbe2), x, -0.09, 0.11));
  const colours = [RED, BLUE, 0xff8a1f, TEAL, PURPLE, 0x3fd05a, RED];
  colours.forEach((colour, i) => {
    const leans = i === colours.length - 1;
    const tall = 0.33 + noise(i) * 0.05;
    const folder = group(
      mesh(box(0.085, tall, 0.22, 0.012), gloss(colour), 0, tall / 2, 0),
      mesh(box(0.05, 0.12, 0.01, 0.004), gloss(0xffffff), 0, tall * 0.62, 0.11),
      mesh(new Cylinder(0.014, 0.014, 0.01, 10).rotateX(Math.PI / 2), gloss(INK), 0, 0.06, 0.111),
    );
    folder.position.set(-0.76 + i * 0.093 + (leans ? 0.09 : 0), 0.027, 0.14);
    if (leans) folder.rotation.z = 0.3;
    g.add(folder);
  });
  // First prize for second place: a golden sock.
  const gold = metal(0xffc23a, 0.2);
  const sock = group(
    mesh(new Pill(0.05, 0.13, 4, 12), gold, 0, 0.26, 0),
    mesh(new Pill(0.05, 0.09, 4, 12).rotateZ(Math.PI / 2 - 0.15), gold, 0.055, 0.175, 0),
    mesh(new Ring(0.05, 0.014, 6, 16).rotateX(Math.PI / 2), gold, 0, 0.355, 0),
    mesh(box(0.2, 0.1, 0.14, 0.015), gloss(INK), 0.02, 0.075, 0),
  );
  sock.position.set(0.28, 0, 0.14);
  const pot = group(
    mesh(lathe([[0, 0], [0.065, 0], [0.085, 0.12], [0.075, 0.12], [0, 0.11]], 18), gloss(0xff8a1f)),
    mesh(new Pill(0.05, 0.11, 4, 12), gloss(0x35b34a), 0, 0.2, 0),
    mesh(new Pill(0.024, 0.05, 3, 8), gloss(0x4cca58), 0.07, 0.22, 0),
    mesh(new Ball(0.024, 8, 6), gloss(0xff7fb8), 0, 0.315, 0),
  );
  pot.position.set(0.64, 0.025, 0.14);
  g.add(sock, pot);
  return g;
}

function coatHooks(): THREE.Group {
  const g = group(mesh(box(1.7, 0.13, 0.04, 0.018), gloss(WHITE), 0, 0.2, 0.02));
  const hook = (x: number) => mesh(tube([[x, 0.2, 0.03], [x, 0.18, 0.1], [x, 0.23, 0.13]], 0.014, 8, 6), metal());
  for (const x of [-0.7, -0.23, 0.24, 0.7]) g.add(hook(x));
  // A yellow raincoat.
  const coat = (colour: number, x: number) => {
    const cloth = gloss(colour, 0.5, 0.4);
    const body = lathe([[0, -0.5], [0.175, -0.56], [0.19, -0.55], [0.165, -0.1], [0.15, 0.08], [0.075, 0.17], [0, 0.2]], 24);
    const p = body.attributes.position;
    for (let i = 0; i < p.count; i++) {
      const a = Math.atan2(p.getZ(i), p.getX(i));
      const k = 1 + 0.09 * Math.sin(a * 7) * THREE.MathUtils.clamp(0.1 - p.getY(i), 0, 1);
      p.setX(i, p.getX(i) * k);
      p.setZ(i, p.getZ(i) * k * 0.6);
    }
    body.computeVertexNormals();
    const c = group(mesh(body, cloth));
    for (const s of [-1, 1]) {
      const sleeve = mesh(new Pill(0.05, 0.38, 4, 10), cloth, s * 0.18, -0.12, 0.015);
      sleeve.rotation.z = s * 0.12;
      c.add(sleeve);
    }
    for (let i = 0; i < 3; i++) c.add(mesh(new Ball(0.017, 8, 6), gloss(0xffffff), 0, -0.02 - i * 0.14, 0.103 + i * 0.003));
    c.position.set(x, 0.02, 0.13);
    return c;
  };
  g.add(coat(BLUE, -0.7), coat(RED, 0.24));
  // A long stripy scarf.
  for (let i = 0; i < 8; i++)
    for (const s of [-1, 1]) if (s < 0 || i < 6) g.add(mesh(box(0.09, 0.085, 0.03, 0.012), gloss(i % 2 ? WHITE : PURPLE, 0.8, 0), -0.23 + s * 0.05, 0.17 - i * 0.082, 0.11 + s * 0.012));
  // A hat with nobody in it.
  g.add(
    mesh(new Ball(0.13, 18, 9, 0, Math.PI * 2, 0, Math.PI / 2), gloss(TEAL), 0.7, 0.19, 0.15),
    mesh(new Cylinder(0.2, 0.21, 0.02, 22), gloss(TEAL), 0.7, 0.19, 0.15),
    mesh(new Cylinder(0.133, 0.133, 0.035, 20, 1, true), gloss(0xffffff), 0.7, 0.215, 0.15),
  );
  return g;
}

// ---------------------------------------------------------------- teaching

/** Something that marks a lesson. Call `update` every frame. */
export interface TeachingPiece {
  object: THREE.Group;
  update(time: number, dt: number): void;
}

/**
 * A flat arrow that lies just above the floor. Its middle is at 0, 0 and it
 * points along +x. `bend` moves the middle of the curve that many metres
 * towards +z. The pictures use white for the thing and 0xff4d73 for the player.
 */
export function floorArrow(length: number, colour: number, bend = 0): TeachingPiece {
  const half = THREE.MathUtils.clamp(length * 0.055, 0.08, 0.17);
  const wing = half * 2.5;
  const headLength = Math.min(length * 0.4, wing * 1.75);
  const spine = (k: number) => {
    const x = (k - 0.5) * length;
    const y = -bend * (1 - (2 * k - 1) ** 2);
    const slope = (4 * bend * (2 * k - 1)) / length;
    const n = Math.hypot(1, slope);
    return { x, y, nx: -slope / n, ny: 1 / n, tx: 1 / n, ty: slope / n };
  };
  const neck = 1 - headLength / length;
  const top: THREE.Vector2[] = [];
  const bottom: THREE.Vector2[] = [];
  for (let i = 0; i <= 18; i++) {
    const p = spine((i / 18) * neck);
    // Thinner at the tail, like a stroke of paint.
    const w = half * (0.8 + 0.2 * (i / 18));
    top.push(new THREE.Vector2(p.x + p.nx * w, p.y + p.ny * w));
    bottom.push(new THREE.Vector2(p.x - p.nx * w, p.y - p.ny * w));
  }
  const n = spine(neck);
  const outline = [
    ...bottom,
    new THREE.Vector2(n.x - n.nx * wing, n.y - n.ny * wing),
    new THREE.Vector2(n.x + n.tx * headLength, n.y + n.ty * headLength),
    new THREE.Vector2(n.x + n.nx * wing, n.y + n.ny * wing),
    ...top.reverse(),
  ];
  const slab = new THREE.ExtrudeGeometry(new THREE.Shape(outline), { depth: 0.035, bevelEnabled: true, bevelSize: 0.014, bevelThickness: 0.012, bevelSegments: 2 });
  slab.rotateX(-Math.PI / 2);
  // Its own material, because it glows in its own time.
  const paint = new THREE.MeshPhysicalMaterial({ color: colour, roughness: 0.35, clearcoat: 0.5, emissive: colour, emissiveIntensity: 0.1 });
  const arrow = moving(mesh(slab, paint), 'arrow');
  const object = group(arrow);
  const update = (time: number) => {
    const beat = 0.5 + 0.5 * Math.sin(time * 3.4);
    arrow.position.set((beat - 0.5) * 0.12, 0.032 + beat * 0.02, 0);
    arrow.scale.setScalar(1 + (beat - 0.5) * 0.04);
    paint.emissiveIntensity = 0.06 + beat * 0.24;
  };
  update(0);
  return { object, update };
}

/** A target on the floor with the middle at 0, 0: "stop here". Set `held` from 0 to 1 while somebody manages to. */
export function goalMat(radius: number): TeachingPiece & { held: number } {
  const face = canvasTexture(512, 512, (c) => {
    c.translate(256, 256);
    [[256, '#14b98a'], [232, '#ffffff'], [196, '#2fe0ab'], [138, '#ffffff'], [118, '#14b98a']].forEach(([r, colour]) => {
      c.fillStyle = String(colour);
      c.beginPath();
      c.arc(0, 0, Number(r), 0, 7);
      c.fill();
    });
    // Two footprints in socks, side by side and standing still.
    for (const s of [-1, 1]) {
      c.save();
      c.scale(s, 1);
      c.translate(38, 0);
      c.rotate(0.1);
      c.fillStyle = '#ffffff';
      c.beginPath();
      c.ellipse(2, -26, 27, 38, 0, 0, 7);
      c.ellipse(-1, 44, 20, 25, 0, 0, 7);
      c.fill();
      c.fillRect(-19, -20, 38, 62);
      c.restore();
    }
    // Four marks that point inwards.
    c.fillStyle = '#ffffff';
    for (let i = 0; i < 4; i++) {
      c.rotate(Math.PI / 2);
      c.beginPath();
      for (const [x, y] of [[-26, -190], [26, -190], [0, -150]]) c.lineTo(x, y);
      c.fill();
    }
  });
  const mat = new THREE.MeshPhysicalMaterial({ map: face, emissiveMap: face, emissive: 0xffffff, emissiveIntensity: 0.15, roughness: 0.4, clearcoat: 0.4 });
  const top = mesh(new THREE.CircleGeometry(radius, 56).rotateX(-Math.PI / 2), mat, 0, 0.017, 0);
  top.castShadow = false;
  const glow = new THREE.MeshBasicMaterial({ color: 0x19d79c, transparent: true, opacity: 0.6, depthWrite: false, side: THREE.DoubleSide });
  const ripple = moving(mesh(new THREE.RingGeometry(0.93, 1, 56).rotateX(-Math.PI / 2), glow, 0, 0.022, 0, false), 'ripple');
  // A low curtain of light, solid at the floor and gone at the top.
  const fade = canvasTexture(4, 64, (c) => {
    const g = c.createLinearGradient(0, 0, 0, 64);
    g.addColorStop(0, 'rgba(255,255,255,0)');
    g.addColorStop(1, 'rgba(255,255,255,1)');
    c.fillStyle = g;
    c.fillRect(0, 0, 4, 64);
  });
  const light = new THREE.MeshBasicMaterial({ color: 0x3dffc0, map: fade, transparent: true, opacity: 0.5, depthWrite: false, side: THREE.DoubleSide });
  const curtain = moving(mesh(new Cylinder(radius, radius, 1, 48, 1, true).translate(0, 0.5, 0), light, 0, 0.02, 0, false), 'curtain');
  const rim = mesh(new Ring(radius, 0.022, 6, 64).rotateX(Math.PI / 2), gloss(0x14b98a), 0, 0.014, 0);
  const object = group(top, rim, ripple, curtain);
  const piece = {
    object,
    held: 0,
    update(time: number) {
      const beat = 0.5 + 0.5 * Math.sin(time * 3.4);
      // Rings close in on the middle, which is where to be.
      const k = (time * 0.6) % 1;
      ripple.scale.setScalar(radius * (1.28 - k * 0.5));
      glow.opacity = Math.sin(k * Math.PI) * 0.75;
      mat.emissiveIntensity = 0.1 + beat * 0.12 + piece.held * 0.35;
      curtain.scale.y = 0.24 + beat * 0.06 + piece.held * 0.75;
      light.opacity = 0.42 + piece.held * 0.4;
    },
  };
  piece.update(0);
  return piece;
}

/** A chequered flag on a weighted stand. It stands at 0, 0 and flies towards +x. */
export function finishFlag(): TeachingPiece {
  const [w, h] = [0.95, 0.62];
  const chequers = canvasTexture(384, 256, (c) => {
    for (let y = 0; y < 4; y++)
      for (let x = 0; x < 6; x++) {
        c.fillStyle = (x + y) % 2 ? '#ffffff' : '#1b1722';
        c.fillRect(x * 64, y * 64, 64, 64);
      }
  });
  const cloth = new THREE.PlaneGeometry(w, h, 18, 5).translate(w / 2, 0, 0);
  const flag = moving(mesh(cloth, new THREE.MeshStandardMaterial({ map: chequers, roughness: 0.7, side: THREE.DoubleSide }), 0.03, 1.48, 0), 'flag');
  const object = group(
    mesh(lathe([[0.21, 0], [0.215, 0.03], [0.2, 0.05], [0.09, 0.085], [0.06, 0.12], [0, 0.12]], 28), gloss(RED)),
    mesh(new Cylinder(0.026, 0.03, 1.76, 14), gloss(WHITE), 0, 0.95, 0),
    mesh(new Ball(0.06, 16, 12), metal(0xffc23a, 0.2), 0, 1.86, 0),
    flag,
  );
  compact(object);
  const p = cloth.attributes.position;
  const flat = Float32Array.from(p.array);
  const update = (time: number) => {
    for (let i = 0; i < p.count; i++) {
      const x = flat[i * 3];
      const y = flat[i * 3 + 1];
      const loose = x / w;
      p.setXYZ(i, x * (1 - 0.05 * loose), y - 0.05 * loose * loose + Math.sin(time * 4 - x * 5) * 0.022 * loose, Math.sin(time * 5.2 - x * 7.5 + y * 1.4) * 0.12 * loose ** 0.7);
    }
    p.needsUpdate = true;
    cloth.computeVertexNormals();
  };
  update(0);
  return { object, update };
}
