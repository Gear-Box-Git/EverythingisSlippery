import * as THREE from 'three';
import { Ball, Cylinder, Ring, canvasTexture, gloss, group, lathe, mesh, moving, tube } from '../materials';
import { GOLD, chip } from '../props/lobby';
import { type Room, type RoomLight, WALL_H, kerb, waxFloor } from './parts';

/** Late afternoon in a grand hotel: gold from the lamps, and pink off the walls. */
const GLAMOUR: RoomLight = {
  sky: 0xffeedd,
  bounce: 0xff9db8,
  fill: 0.5,
  sun: 0xffe2b8,
  sunStrength: 2.7,
  // Low from the left, where the windows are, so that shadows show beside things and not behind them.
  from: [-8, 12, 5.5],
  shine: 0.5,
  exposure: 0.9,
};

/** What is round the model of the room. */
const DUSK = 0x43152c;
const RAIL = 1.05;
const PINK = gloss(0xf9a3bb, 0.7, 0.05);
const PALE = gloss(0xffb4c8, 0.7, 0.05);
const DEEP = gloss(0xee5f8a, 0.55, 0.15);
const DEEPER = gloss(0xe24b79, 0.55, 0.15);
const WHITE = gloss(0xfff6f0, 0.35);
const RED = gloss(0xc71d38, 0.5, 0.2);
const LIFT = { width: 1.5, height: 2.12 };
const ARCH = { width: 2.2, spring: 1.72 };

export interface LobbyRoom extends Room {
  /** The lift doors, left to right. 0 is shut and 1 is open; null leaves a door to its own timing. */
  doors: { open: number | null }[];
}

/** Where things stand along the back wall. The desk belongs in front of `reception`, with room for someone behind it. */
export function lobbyLayout(width: number) {
  // At 16 m the lifts are at 8.6 and 11.0, where the map lets things out of them.
  const first = width * 0.5375;
  return { reception: width * 0.25, clock: width * 0.434, lifts: [first, first + width * 0.15], picture: width * 0.9 };
}

/** Walls, floor and fittings of the lobby. Nothing here can be bumped into. */
export function buildLobby(width: number, depth: number): LobbyRoom {
  const object = new THREE.Group();
  const at = lobbyLayout(width);
  const updates: ((time: number, dt: number) => void)[] = [];

  const back = wall(width, at.lifts.map((x) => ({ x: x - width / 2, width: LIFT.width, height: LIFT.height })), 0.24);
  back.position.set(width / 2, 0, 0);
  const rack = keyRack(Math.min(3.6, width * 0.2));
  rack.position.set(at.reception, 0, 0);
  const clock = bigClock();
  clock.object.position.set(at.clock, 1.98, 0);
  clock.object.scale.setScalar(Math.min(1, width / 16));
  updates.push(clock.update);
  object.add(back, rack, clock.object);
  const doors: LobbyRoom['doors'] = at.lifts.map(() => ({ open: null }));
  at.lifts.forEach((x, i) => {
    const l = lift(i, doors[i]);
    l.object.position.x = x;
    object.add(l.object);
    updates.push(l.update);
  });
  const lampsAt = [at.reception - rack.userData.half - 0.35, at.reception + rack.userData.half + 0.35, at.lifts[1] + LIFT.width / 2 + 0.55];
  for (const x of lampsAt) object.add(place(wallLamp(), x, 1.72, 0));
  const art = picture();
  object.add(place(art, Math.max(at.picture, at.lifts[1] + 2.05), 1.85, 0));

  // The way in is on the right, and tall windows are on the left.
  const door = depth * 0.5;
  const right = wall(depth, [{ x: door - depth / 2, width: ARCH.width, height: ARCH.spring, arch: true }]);
  right.position.set(width, 0, depth / 2);
  right.rotation.y = -Math.PI / 2;
  const entrance = revolvingDoor();
  entrance.object.position.set(width, 0, door);
  entrance.object.rotation.y = -Math.PI / 2;
  updates.push(entrance.update);
  const left = wall(depth, []);
  left.position.set(0, 0, depth / 2);
  left.rotation.y = Math.PI / 2;
  const windows = [0.27, 0.73].map((k) => place(archWindow(), 0, 0, depth * k, Math.PI / 2));
  // The sun comes from this side, and must not leave half of the floor in the dark.
  for (const o of [left, ...windows]) o.traverse((part) => (part.castShadow = false));
  object.add(right, left, entrance.object, ...windows);
  object.add(place(wallLamp(), 0, 1.72, depth * 0.5, Math.PI / 2));
  for (const k of [0.2, 0.8]) object.add(place(wallLamp(), width, 1.72, depth * k, -Math.PI / 2));

  object.add(waxFloor(width, depth, { a: '#fff0de', b: '#f98db2', grout: 'rgba(150,50,80,.16)' }), kerb(width, depth, 0x5a1a34));
  return {
    object,
    doors,
    background: DUSK,
    light: GLAMOUR,
    update: (time, dt) => updates.forEach((u) => u(time, dt)),
  };
}

function place<T extends THREE.Object3D>(o: T, x: number, y: number, z: number, turn = 0): T {
  o.position.set(x, y, z);
  o.rotation.y = turn;
  return o;
}

interface Gap {
  /** The middle of the gap, from the middle of the wall. */
  x: number;
  width: number;
  height: number;
  /** With a half circle on top. */
  arch?: boolean;
}

/** A two-tone wall that faces +z, with doorways cut out. `over` closes the corners. Its face is at z = 0 and its middle at x = 0. */
function wall(length: number, gaps: Gap[], over = 0.04): THREE.Group {
  const g = new THREE.Group();
  const outline = new THREE.Shape();
  const end = length / 2 + over;
  outline.moveTo(-end, 0);
  for (const { x, width, height, arch } of gaps) {
    const r = width / 2;
    outline.lineTo(x - r, 0).lineTo(x - r, height);
    if (arch) outline.absarc(x, height, r, Math.PI, 0, true);
    else outline.lineTo(x + r, height);
    outline.lineTo(x + r, 0);
  }
  outline.lineTo(end, 0).lineTo(end, WALL_H).lineTo(-end, WALL_H).closePath();
  g.add(mesh(new THREE.ExtrudeGeometry(outline, { depth: 0.2, bevelEnabled: false, curveSegments: 20 }), PINK, 0, 0, -0.24));

  // The lower half and its rails run between the gaps.
  const edges = [-length / 2, ...gaps.flatMap(({ x, width }) => [x - width / 2, x + width / 2]), length / 2];
  for (let i = 0; i < edges.length; i += 2) {
    const run = edges[i + 1] - edges[i];
    const middle = (edges[i] + edges[i + 1]) / 2;
    g.add(
      mesh(new THREE.BoxGeometry(run, RAIL, 0.05), DEEP, middle, RAIL / 2, -0.025),
      mesh(chip(run, 0.06, 0.1, 0.025), GOLD, middle, RAIL, 0),
      mesh(chip(run, 0.14, 0.08, 0.02), WHITE, middle, 0.07, -0.01),
      mesh(new THREE.BoxGeometry(run, 0.018, 0.09), GOLD, middle, 0.15, -0.01),
    );
    const count = Math.max(1, Math.round(run / 1.05));
    for (let k = 0; k < count; k++) {
      const w = run / count - 0.2;
      if (w < 0.2) continue;
      const x = edges[i] + ((k + 0.5) * run) / count;
      g.add(mesh(chip(w, 0.66, 0.03, 0.012), DEEPER, x, 0.6, 0), mesh(chip(w - 0.08, 0.58, 0.045, 0.018), DEEP, x, 0.6, 0));
    }
  }
  // Pale stripes, like silk wallpaper. They stop above a doorway.
  const stripes = Math.round(length / 0.5);
  for (let i = 0; i < stripes; i += 2) {
    const x = ((i + 0.5) / stripes - 0.5) * length;
    const gap = gaps.find((q) => Math.abs(q.x - x) < q.width / 2 + 0.13);
    const from = gap ? gap.height + (gap.arch ? gap.width / 2 : 0) + 0.02 : RAIL;
    if (from < 2.8) g.add(mesh(new THREE.BoxGeometry(length / stripes, 2.86 - from, 0.012), PALE, x, (2.86 + from) / 2, -0.036));
  }
  // The cornice.
  g.add(
    mesh(chip(length, 0.16, 0.16, 0.04), WHITE, 0, WALL_H - 0.12, 0),
    mesh(chip(length, 0.05, 0.2, 0.02), GOLD, 0, WALL_H - 0.02, 0),
    mesh(chip(length, 0.03, 0.12, 0.012), GOLD, 0, WALL_H - 0.215, -0.01),
  );
  return g;
}

/** Pigeonholes with a key in each. `userData.half` is half of its width. */
function keyRack(width: number): THREE.Group {
  const wood = gloss(0x6b2416, 0.35);
  const hole = gloss(0x3f120d, 0.6, 0.1);
  const rows = 4;
  const columns = Math.round(width / 0.36);
  const cell = (width - 0.12) / columns;
  const tall = 0.33;
  const bottom = 1.22;
  const height = rows * tall + 0.1;
  const g = group(
    mesh(chip(width, height, 0.1, 0.03), hole, 0, bottom + height / 2, 0.02),
    mesh(chip(width + 0.16, 0.09, 0.3, 0.03), wood, 0, bottom - 0.01, 0.12),
    mesh(chip(width + 0.16, 0.1, 0.3, 0.03), wood, 0, bottom + height + 0.02, 0.12),
    mesh(chip(width + 0.1, 0.03, 0.24, 0.012), GOLD, 0, bottom + height + 0.08, 0.11),
  );
  for (const side of [-1, 1]) g.add(mesh(chip(0.09, height, 0.26, 0.03), wood, side * (width / 2), bottom + height / 2, 0.11));
  for (let c = 1; c < columns; c++) g.add(mesh(new THREE.BoxGeometry(0.028, height, 0.17), wood, -width / 2 + 0.06 + c * cell, bottom + height / 2, 0.12));
  for (let r = 1; r < rows; r++) g.add(mesh(new THREE.BoxGeometry(width, 0.03, 0.2), wood, 0, bottom + 0.05 + r * tall, 0.12));
  const tags = [gloss(0xff4b6e), gloss(0x21b8a8), gloss(0xffc638), gloss(0x3f7df5)];
  for (let r = 0; r < rows; r++)
    for (let c = 0; c < columns; c++) {
      const n = r * columns + c;
      const x = -width / 2 + 0.06 + (c + 0.5) * cell;
      const y = bottom + 0.05 + (r + 0.5) * tall;
      // Some guests have their key with them, and some have post.
      if (n % 7 === 3) {
        const letter = mesh(chip(0.2, 0.14, 0.012, 0.004), WHITE, x, y - 0.06, 0.12);
        letter.rotation.z = ((n % 3) - 1) * 0.12;
        g.add(letter, mesh(new Cylinder(0.022, 0.022, 0.012, 10).rotateX(Math.PI / 2), tags[0], x, y - 0.06, 0.127));
      } else g.add(place(roomKey(tags[n % 4]), x, y, 0.13));
    }
  g.userData.half = width / 2;
  return g;
}

function roomKey(tag: THREE.Material): THREE.Group {
  return group(
    mesh(new Ring(0.036, 0.013, 6, 14), GOLD, 0, 0.075, 0),
    mesh(new Cylinder(0.013, 0.013, 0.15, 6), GOLD, 0, -0.03, 0),
    mesh(new THREE.BoxGeometry(0.045, 0.022, 0.016), GOLD, 0.024, -0.09, 0),
    mesh(new THREE.BoxGeometry(0.035, 0.02, 0.016), GOLD, 0.02, -0.055, 0),
    mesh(chip(0.05, 0.085, 0.014, 0.006), tag, -0.05, -0.01, 0.012),
  );
}

type Fitting = { object: THREE.Object3D; update(time: number, dt: number): void };

const liftLight = new THREE.MeshStandardMaterial({ color: 0xffe9c0, emissive: 0xffd694, emissiveIntensity: 0.9 });
// Satin, and only half metal: a flat door that mirrors a dark corner would look brown.
const brass = new THREE.MeshPhysicalMaterial({ color: 0xffbe45, roughness: 0.36, metalness: 0.5, clearcoat: 0.4 });
const sunset = new THREE.MeshStandardMaterial({ color: 0xffc999, emissive: 0xff9a7a, emissiveIntensity: 0.5, roughness: 0.2 });

const smooth = (t: number) => THREE.MathUtils.smoothstep(t, 0, 1);

/** Two gold doors, and a dial that shows which floor it is on. They open when the needle points at the lobby. */
function lift(index: number, driven: LobbyRoom['doors'][number]): Fitting {
  const { width: w, height: h } = LIFT;
  const g = new THREE.Group();
  // Inside: a small velvet room behind the wall.
  const inside = 0.95;
  g.add(
    mesh(new THREE.BoxGeometry(w, h, 0.05), RED, 0, h / 2, -inside),
    mesh(new THREE.BoxGeometry(w * 0.8, 0.05, 0.06), GOLD, 0, 0.95, -inside + 0.06),
    mesh(new THREE.BoxGeometry(w * 0.72, 0.75, 0.02), liftLight, 0, 1.5, -inside + 0.035, false),
    mesh(new THREE.BoxGeometry(w, 0.04, inside), gloss(0xffe0b0), 0, -0.015, -inside / 2 + 0.02),
    mesh(new THREE.BoxGeometry(w, 0.05, inside - 0.2), liftLight, 0, h, -inside / 2 - 0.1, false),
    mesh(new THREE.BoxGeometry(0.05, h, inside - 0.2), RED, -w / 2, h / 2, -inside / 2 - 0.1),
    mesh(new THREE.BoxGeometry(0.05, h, inside - 0.2), RED, w / 2, h / 2, -inside / 2 - 0.1),
  );
  // The frame, in steps.
  for (const side of [-1, 1])
    g.add(
      mesh(chip(0.15, h + 0.1, 0.16, 0.03), GOLD, side * (w / 2 + 0.045), (h + 0.1) / 2, 0.01),
      mesh(chip(0.06, h + 0.16, 0.1, 0.02), GOLD, side * (w / 2 + 0.14), (h + 0.16) / 2, 0),
    );
  g.add(mesh(chip(w + 0.34, 0.17, 0.18, 0.03), GOLD, 0, h + 0.06, 0.02), mesh(chip(w + 0.42, 0.05, 0.22, 0.02), GOLD, 0, h + 0.16, 0.03));

  // Each door hangs on its own side, and folds away towards it.
  const line = gloss(0xb9741a, 0.4);
  const doors = [-1, 1].map((side) => {
    const half = w / 2;
    const door = moving(new THREE.Group(), 'door');
    const x = (-side * half) / 2;
    door.add(
      mesh(chip(half - 0.003, h, 0.05, 0.012), brass, x, h / 2, 0),
      mesh(chip(half - 0.16, h - 0.24, 0.062, 0.012), line, x, h / 2, 0),
      mesh(chip(half - 0.185, h - 0.265, 0.07, 0.012), brass, x, h / 2, 0),
    );
    // A diamond with a stud in it, over two bars.
    const diamond = (size: number, deep: number, m: THREE.Material) => {
      const d = mesh(chip(size, size, deep, 0.008).rotateZ(Math.PI / 4), m, x, h * 0.64, 0);
      d.scale.y = 1.5;
      return d;
    };
    door.add(
      diamond(0.27, 0.078, line),
      diamond(0.225, 0.086, brass),
      mesh(new Ball(0.04, 12, 8), RED, x, h * 0.64, 0.045),
      mesh(chip(half - 0.3, 0.03, 0.078, 0.008), line, x, 0.62, 0),
      mesh(chip(half - 0.3, 0.03, 0.078, 0.008), line, x, 0.54, 0),
    );
    door.position.set(side * half, 0, -0.09);
    g.add(door);
    return door;
  });

  // The dial.
  const lamp = new THREE.MeshStandardMaterial({ color: 0xfff4dc, emissive: 0xffe2a8, emissiveIntensity: 0.35 });
  const dial = new THREE.Group();
  const halfDisc = (r: number, deep: number) => new Cylinder(r, r, deep, 32, 1, false, 0, Math.PI).rotateX(Math.PI / 2).rotateZ(Math.PI / 2);
  dial.add(mesh(halfDisc(0.43, 0.09), GOLD), mesh(halfDisc(0.36, 0.1), lamp, 0, 0.025, 0.005));
  for (let i = 0; i < 7; i++) {
    const a = (i / 6) * (Math.PI - 0.5) + 0.25;
    const tick = mesh(new THREE.BoxGeometry(0.06, i ? 0.02 : 0.04, 0.012), i ? gloss(0x6b2416) : gloss(0xe8234a), -Math.cos(a) * 0.295, 0.03 + Math.sin(a) * 0.295, 0.06, false);
    tick.rotation.z = -a;
    dial.add(tick);
  }
  const needle = moving(new THREE.Group(), 'needle');
  const red = gloss(0xe8234a);
  needle.add(mesh(chip(0.035, 0.27, 0.018, 0.008), red, 0, 0.12, 0), mesh(new Ball(0.045, 14, 10), GOLD));
  needle.position.set(0, 0.035, 0.075);
  dial.add(needle);
  dial.position.set(0, h + 0.18, 0.04);
  g.add(dial);

  const stops = index ? [0, 0, 2, 5, 3, 6, 4, 1] : [3, 6, 4, 1, 0, 0, 2, 5];
  let shown = stops[0];
  let open = 0;
  const update = (time: number, dt: number) => {
    const t = (time / 2.4) % stops.length;
    const i = Math.floor(t);
    const next = stops[(i + 1) % stops.length];
    // A driven lift waits at the lobby. The needle hurries there, and back to its own rounds afterwards.
    const floor = driven.open === null ? stops[i] + (next - stops[i]) * smooth((t - i) * 1.35 - 0.2) : 0;
    shown += (floor - shown) * Math.min(1, dt * 12);
    needle.rotation.z = Math.PI / 2 - (0.25 + (shown / 6) * (Math.PI - 0.5));
    // At the lobby for one whole step: open, wait, close.
    const own = stops[i] === 0 && next === 0 ? smooth((t - i) * 4) * smooth((1 - (t - i)) * 4) : 0;
    const wanted = driven.open === null ? own : THREE.MathUtils.clamp(driven.open, 0, 1);
    // The mode sets the pace, but a door that changes hands must not jump.
    open += THREE.MathUtils.clamp(wanted - open, -dt * 5, dt * 5);
    for (const door of doors) door.scale.x = 1 - open * 0.86;
    lamp.emissiveIntensity = 0.3 + open * 0.5;
  };
  update(0, 0);
  return { object: g, update };
}

function bigClock(): Fitting {
  const face = canvasTexture(384, 384, (c) => {
    c.fillStyle = '#fff8ea';
    c.fillRect(0, 0, 384, 384);
    c.translate(192, 192);
    c.strokeStyle = '#f0a93a';
    c.lineWidth = 5;
    c.beginPath();
    c.arc(0, 0, 112, 0, Math.PI * 2);
    c.stroke();
    c.fillStyle = '#5a1a34';
    c.font = '700 46px Georgia, serif';
    c.textAlign = 'center';
    c.textBaseline = 'middle';
    ['XII', 'I', 'II', 'III', 'IV', 'V', 'VI', 'VII', 'VIII', 'IX', 'X', 'XI'].forEach((n, i) => {
      c.save();
      c.rotate((i / 12) * Math.PI * 2);
      c.fillText(n, 0, -146);
      c.restore();
    });
  });
  const g = group(
    mesh(new Cylinder(0.5, 0.52, 0.1, 40).rotateX(Math.PI / 2), RED, 0, 0, 0.02),
    mesh(new Ring(0.47, 0.055, 10, 44), GOLD, 0, 0, 0.07),
    mesh(new THREE.CircleGeometry(0.44, 40), new THREE.MeshStandardMaterial({ map: face, roughness: 0.5 }), 0, 0, 0.075, false),
    mesh(new Ball(0.06, 14, 10), GOLD, 0, 0.56, 0.05),
  );
  for (const side of [-1, 1]) {
    // Curls on both shoulders.
    const curl = tube([[side * 0.08, 0.55, 0.05], [side * 0.26, 0.58, 0.05], [side * 0.42, 0.45, 0.05], [side * 0.54, 0.3, 0.05], [side * 0.6, 0.38, 0.05]], 0.026, 24, 7);
    g.add(mesh(curl, GOLD));
  }
  const ink = gloss(0x2a1226, 0.4);
  const hand = (length: number, width: number, z: number) => {
    const h = moving(mesh(chip(width, length, 0.014, 0.006).translate(0, length / 2 - 0.05, 0), ink, 0, 0, z), 'hand');
    g.add(h);
    return h;
  };
  const hours = hand(0.27, 0.042, 0.088);
  const minutes = hand(0.4, 0.028, 0.1);
  g.add(mesh(new Ball(0.032, 12, 8), GOLD, 0, 0, 0.11));
  const update = (time: number) => {
    // A minute passes every second, with a tick. It starts at ten past ten, as clocks in shops do.
    const beat = Math.floor(time) + smooth(Math.min(1, (time % 1) * 8));
    const total = 610 + beat;
    minutes.rotation.z = (-total / 60) * Math.PI * 2;
    hours.rotation.z = (-total / 720) * Math.PI * 2;
  };
  update(0);
  return { object: g, update };
}

const globe = new THREE.MeshStandardMaterial({ color: 0xfff0d0, emissive: 0xffd48a, emissiveIntensity: 0.95, roughness: 0.4 });
const halo = (() => {
  let material: THREE.MeshBasicMaterial | undefined;
  // Made on first use, because it needs a canvas.
  return () =>
    (material ??= new THREE.MeshBasicMaterial({
      map: canvasTexture(128, 128, (c) => {
        const fade = c.createRadialGradient(64, 64, 4, 64, 64, 64);
        fade.addColorStop(0, 'rgba(255,214,140,.75)');
        fade.addColorStop(0.4, 'rgba(255,196,130,.3)');
        fade.addColorStop(1, 'rgba(255,180,130,0)');
        c.fillStyle = fade;
        c.fillRect(0, 0, 128, 128);
      }),
      transparent: true,
      depthWrite: false,
    }));
})();

/** Two glass globes on a brass bracket, with a pool of light on the wall behind. */
function wallLamp(): THREE.Group {
  const g = group(
    mesh(new THREE.PlaneGeometry(1.5, 1.5), halo(), 0, 0.12, -0.02, false),
    mesh(chip(0.11, 0.34, 0.05, 0.024), GOLD, 0, 0, 0),
    mesh(new Ball(0.04, 12, 8), GOLD, 0, -0.2, 0.02),
  );
  for (const side of [-1, 1]) {
    g.add(
      mesh(tube([[0, -0.05, 0.02], [side * 0.08, -0.1, 0.1], [side * 0.16, -0.06, 0.13], [side * 0.17, 0.04, 0.13]], 0.016, 16, 7), GOLD),
      mesh(lathe([[0.02, 0], [0.06, 0.02], [0.065, 0.045], [0.04, 0.05]], 16), GOLD, side * 0.17, 0.03, 0.13),
      mesh(new Ball(0.095, 18, 14), globe, side * 0.17, 0.15, 0.13, false),
    );
  }
  return g;
}

/** A gold frame with a picture of the hotel's own fountain. */
function picture(): THREE.Group {
  const art = canvasTexture(320, 384, (c) => {
    const sky = c.createLinearGradient(0, 0, 0, 384);
    sky.addColorStop(0, '#2a3f9e');
    sky.addColorStop(0.65, '#f58fb0');
    sky.addColorStop(1, '#ffcf7a');
    c.fillStyle = sky;
    c.fillRect(0, 0, 320, 384);
    c.fillStyle = '#fff3c9';
    c.beginPath();
    c.arc(236, 82, 34, 0, Math.PI * 2);
    c.fill();
    c.strokeStyle = '#a8ecff';
    c.lineWidth = 9;
    c.lineCap = 'round';
    for (const x of [-96, -54, 54, 96]) {
      c.beginPath();
      c.moveTo(160, 170);
      c.quadraticCurveTo(160 + x * 0.8, 110, 160 + x, 290);
      c.stroke();
    }
    c.fillStyle = '#fff6f4';
    c.fillRect(146, 170, 28, 130);
    c.beginPath();
    c.ellipse(160, 304, 128, 34, 0, 0, Math.PI * 2);
    c.fill();
    c.fillStyle = '#2f9df0';
    c.beginPath();
    c.ellipse(160, 298, 108, 22, 0, 0, Math.PI * 2);
    c.fill();
    c.fillStyle = '#ffb52e';
    c.beginPath();
    c.arc(160, 158, 20, 0, Math.PI * 2);
    c.fill();
  });
  return group(
    mesh(chip(1, 1.16, 0.09, 0.04), GOLD, 0, 0, 0.02),
    mesh(chip(0.86, 1.02, 0.11, 0.03), RED, 0, 0, 0.02),
    mesh(chip(0.8, 0.96, 0.115, 0.02), GOLD, 0, 0, 0.022),
    mesh(new THREE.PlaneGeometry(0.74, 0.9), new THREE.MeshStandardMaterial({ map: art, roughness: 0.5 }), 0, 0, 0.083, false),
  );
}

/** A tall window with the evening outside and red curtains. It faces +z, and hangs on the wall. */
function archWindow(): THREE.Group {
  const r = 0.62;
  const base = 1.2;
  const spring = 2.02;
  const pane = (grow: number) => {
    const s = new THREE.Shape();
    s.moveTo(-r - grow, base - grow).lineTo(-r - grow, spring);
    s.absarc(0, spring, r + grow, Math.PI, 0, true);
    s.lineTo(r + grow, base - grow).closePath();
    return s;
  };
  const deep = (grow: number, depth: number) => new THREE.ExtrudeGeometry(pane(grow), { depth, bevelEnabled: false, curveSegments: 18 });
  const g = group(
    mesh(deep(0.1, 0.07), GOLD, 0, 0, -0.04),
    mesh(deep(0.05, 0.09), WHITE, 0, 0, -0.04),
    mesh(deep(0, 0.1), sunset, 0, 0, -0.04),
    mesh(chip(0.045, 1.4, 0.05, 0.01), WHITE, 0, 1.9, 0.06),
    mesh(chip(r * 2, 0.045, 0.05, 0.01), WHITE, 0, spring, 0.06),
    mesh(chip(r * 2, 0.045, 0.05, 0.01), WHITE, 0, 1.62, 0.06),
    mesh(chip(r * 2 + 0.4, 0.07, 0.2, 0.025), WHITE, 0, base - 0.12, 0.07),
  );
  const cloth = gloss(0xd31f3e, 0.7, 0.1);
  for (const side of [-1, 1]) {
    // Pleats, drawn in at the waist by a gold cord.
    const curtain = new THREE.PlaneGeometry(0.4, 2.2, 28, 12);
    const p = curtain.attributes.position;
    for (let i = 0; i < p.count; i++) {
      const down = 0.5 - p.getY(i) / 2.2;
      const tight = 1 - 0.55 * Math.exp(-(((down - 0.62) / 0.16) ** 2));
      const x = p.getX(i);
      p.setX(i, side * 0.2 + (x - side * 0.2) * tight);
      p.setZ(i, 0.045 * Math.sin(x * 62) * tight);
    }
    curtain.computeVertexNormals();
    g.add(mesh(curtain, cloth, side * (r + 0.16), 1.78, 0.13), mesh(chip(0.22, 0.05, 0.12, 0.02), GOLD, side * (r + 0.24), 1.52, 0.13));
  }
  const pole = mesh(new Cylinder(0.028, 0.028, r * 2 + 0.9, 10), GOLD, 0, 2.8, 0.13);
  pole.rotation.z = Math.PI / 2;
  g.add(pole);
  for (const side of [-1, 1]) g.add(mesh(new Ball(0.055, 12, 8), GOLD, side * (r + 0.45), 2.8, 0.13));
  return g;
}

/** Four glass wings that turn in the archway, with the town behind them. All of it is outside, behind z = 0. */
function revolvingDoor(): Fitting {
  const g = new THREE.Group();
  const r = ARCH.width / 2;
  const h = ARCH.spring;
  const middle = -1.12;
  const glass = new THREE.MeshPhysicalMaterial({ color: 0xcff3ff, roughness: 0.05, transparent: true, opacity: 0.28, depthWrite: false, side: THREE.DoubleSide });

  // The surround.
  const half = (radius: number, thick: number) => new Ring(radius, thick, 10, 32, Math.PI);
  g.add(mesh(half(r + 0.06, 0.085), GOLD, 0, h, 0), mesh(half(r + 0.2, 0.05), WHITE, 0, h, -0.01));
  for (const side of [-1, 1])
    g.add(
      mesh(chip(0.17, h, 0.17, 0.04), GOLD, side * (r + 0.06), h / 2, 0),
      mesh(chip(0.1, h, 0.1, 0.03), WHITE, side * (r + 0.2), h / 2, -0.01),
      mesh(chip(0.34, 0.16, 0.24, 0.04), WHITE, side * (r + 0.12), 0.08, 0.02),
      mesh(chip(0.34, 0.09, 0.22, 0.03), GOLD, side * (r + 0.12), h, 0.02),
    );
  g.add(mesh(new Ball(0.12, 16, 12), GOLD, 0, h + r + 0.08, 0.03));
  // A fan of glass over the door.
  g.add(mesh(chip(r * 2, 0.1, 0.12, 0.03), GOLD, 0, h, -0.1), mesh(new THREE.CircleGeometry(r, 28, 0, Math.PI), glass, 0, h, -0.12, false));
  for (let i = 1; i < 6; i++) {
    const a = (i / 6) * Math.PI;
    const ray = mesh(chip(r, 0.035, 0.05, 0.01), GOLD, (Math.cos(a) * r) / 2, h + (Math.sin(a) * r) / 2, -0.11);
    ray.rotation.z = a;
    g.add(ray);
  }
  g.add(mesh(new Cylinder(0.24, 0.24, 0.06, 24, 1, false, Math.PI / 2, Math.PI).rotateX(Math.PI / 2), GOLD, 0, h, -0.1));

  // The drum round the wings, and the ground outside.
  for (const side of [0, Math.PI]) {
    const curve = new Cylinder(1.08, 1.08, h, 20, 1, true, side + Math.PI / 2 - 0.75, 1.5);
    g.add(mesh(curve, glass, 0, h / 2, middle, false));
  }
  g.add(
    mesh(new THREE.BoxGeometry(3.6, 0.04, 2.5), gloss(0xffd9c2, 0.4), 0, -0.022, -1.25),
    mesh(new Cylinder(1.08, 1.08, 0.02, 36), gloss(0xc71d38, 0.8, 0), 0, 0.002, middle),
    mesh(new Cylinder(1.1, 1.1, 0.06, 36), GOLD, 0, h + 0.02, middle),
  );
  const town = canvasTexture(1024, 384, (c) => {
    const sky = c.createLinearGradient(0, 0, 0, 384);
    sky.addColorStop(0, '#6d5fd0');
    sky.addColorStop(0.5, '#ff94b4');
    sky.addColorStop(1, '#ffd089');
    c.fillStyle = sky;
    c.fillRect(0, 0, 1024, 384);
    for (let i = 0; i < 14; i++) {
      const tall = 110 + ((i * 73) % 130);
      const x = i * 76 - 10;
      c.fillStyle = i % 2 ? '#7a4bb8' : '#9457c2';
      c.fillRect(x, 384 - tall, 70, tall);
      c.fillStyle = '#ffe59a';
      for (let y = 384 - tall + 14; y < 360; y += 30) for (let k = 0; k < 3; k++) if ((i * 5 + k * 3 + y) % 4) c.fillRect(x + 10 + k * 19, y, 11, 15);
    }
  });
  g.add(mesh(new THREE.PlaneGeometry(3.4, 2.4), new THREE.MeshBasicMaterial({ map: town }), 0, 1.2, -2.42, false));
  // A porch closes it off. The camera sees over the wall, so from outside it has the colour of nothing.
  const porch = new THREE.MeshBasicMaterial({ color: DUSK, toneMapped: false });
  g.add(mesh(new THREE.BoxGeometry(3.7, 0.08, 2.3), porch, 0, WALL_H - 0.05, -1.37), mesh(new THREE.BoxGeometry(3.7, WALL_H, 0.08), porch, 0, WALL_H / 2, -2.5));
  for (const side of [-1, 1]) g.add(mesh(new THREE.BoxGeometry(0.08, WALL_H, 2.3), porch, side * 1.81, WALL_H / 2, -1.37));

  const wings = moving(new THREE.Group(), 'wings');
  wings.position.set(0, 0, middle);
  wings.add(mesh(new Cylinder(0.05, 0.05, h, 12), GOLD, 0, h / 2, 0));
  for (let i = 0; i < 4; i++) {
    const wing = group(
      mesh(new THREE.PlaneGeometry(0.92, h - 0.1), glass, 0.51, h / 2, 0, false),
      mesh(chip(0.05, h - 0.04, 0.05, 0.015), GOLD, 1, h / 2, 0),
      mesh(chip(0.98, 0.16, 0.05, 0.015), GOLD, 0.51, 0.1, 0),
      mesh(chip(0.98, 0.07, 0.05, 0.015), GOLD, 0.51, h - 0.06, 0),
      mesh(new Cylinder(0.022, 0.022, 0.7, 8).rotateZ(Math.PI / 2), GOLD, 0.52, 0.95, 0.06),
    );
    wing.rotation.y = (i / 4) * Math.PI * 2;
    wings.add(wing);
  }
  g.add(wings);
  return {
    object: g,
    update: (time) => {
      wings.rotation.y = 0.4 + time * 0.55;
    },
  };
}
