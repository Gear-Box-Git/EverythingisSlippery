import * as THREE from 'three';
import { Ball, Cylinder, Ring, box, canvasTexture, compact, gloss, group, lathe, mesh, metal, moving, tube } from '../materials';
import { burgerModel, cakeModel, jellyModel, plateModel } from '../props/restaurant';
import { drinkModel, glowTexture, lettering, once } from '../props/shared';
import { DAYLIGHT, type Room, WALL_H, kerb, waxFloor } from './parts';

type Tick = (time: number, dt: number) => void;

const THICK = 0.22;
const HATCH_W = 3.2;
/** The hole in the wall for the hatch. */
const SILL = 1.14;
const LINTEL = 2.5;
const DEEP = 0.62;
/** Height of the cream boards. */
const BOARDS = 0.95;

const CREAM = 0xffefd2;
const WHITE = 0xfffaf0;

/** Walls, floor and fittings of the restaurant. Nothing here can be bumped into. */
export function buildRestaurant(width: number, depth: number): Room {
  const ticks: Tick[] = [];
  const object = group(
    waxFloor(width, depth, { a: '#ffe3bf', b: '#22bfae', grout: 'rgba(120,70,40,.16)' }),
    kerb(width, depth, 0x2a1c26),
    backWall(width, ticks),
    sideWall(depth, false, ticks),
    sideWall(depth, true, ticks),
  );
  // Turned so that a side wall's fittings can be placed like the back wall's: x to the right, z into the room.
  const [left, right] = object.children.slice(-2);
  left.position.set(0, 0, depth);
  left.rotation.y = Math.PI / 2;
  right.position.set(width, 0, 0);
  right.rotation.y = -Math.PI / 2;
  return {
    object,
    background: 0x3b1d2b,
    light: DAYLIGHT,
    update: (time, dt) => ticks.forEach((t) => t(time, dt)),
  };
}

// ---------------------------------------------------------------- walls

const stripes = once(() => {
  // Broad stripes that are only just there: calm behind the action, but not flat. The top is lit, the bottom less so.
  const t = canvasTexture(256, 512, (c) => {
    c.fillStyle = '#f4604c';
    c.fillRect(0, 0, 256, 512);
    c.fillStyle = 'rgba(255,196,160,.13)';
    c.fillRect(0, 0, 128, 512);
    const fade = c.createLinearGradient(0, 0, 0, 512);
    fade.addColorStop(0, 'rgba(255,190,140,.16)');
    fade.addColorStop(0.35, 'rgba(255,190,140,0)');
    fade.addColorStop(0.69, 'rgba(150,10,40,.16)');
    c.fillStyle = fade;
    c.fillRect(0, 0, 256, 512);
  });
  t.wrapS = THREE.RepeatWrapping;
  return t;
});

/** The wall that has the sun behind it gets some light of its own, or it would be brown. */
const paper = [0, 0.2].map((lift) =>
  once(() => new THREE.MeshPhysicalMaterial({ map: stripes(), roughness: 0.75, emissive: 0xff5a48, emissiveIntensity: lift })),
);

/** A papered wall from x0 to x1, in one piece so that no joints show, with a hole for the hatch if it is given. Its front is at z = 0. */
function papered(x0: number, x1: number, shade: number, hole?: [number, number]): THREE.Mesh {
  const outline = (a: number, b: number, low: number, high: number) => [[a, low], [b, low], [b, high], [a, high]].map(([x, y]) => new THREE.Vector2(x, y));
  const shape = new THREE.Shape(outline(x0, x1, 0, WALL_H));
  if (hole) shape.holes.push(new THREE.Path(outline(hole[0], hole[1], SILL, LINTEL)));
  const g = new THREE.ExtrudeGeometry(shape, { depth: THICK, bevelEnabled: false });
  const at = g.attributes.position;
  const uv = g.attributes.uv;
  for (let i = 0; i < at.count; i++) uv.setXY(i, at.getX(i) / 0.9, at.getY(i) / WALL_H);
  return mesh(g, paper[shade](), 0, 0, -THICK);
}

/** Cream boards with a rail on top and a skirting that stands on the floor, so no gap shows. */
function boards(length: number): THREE.Group {
  const g = group(
    mesh(new THREE.BoxGeometry(length, BOARDS, 0.03), gloss(CREAM, 0.6, 0.1), length / 2, BOARDS / 2 - 0.01, 0.012),
    mesh(box(length, 0.085, 0.1, 0.03), gloss(WHITE), length / 2, BOARDS + 0.01, 0.03),
    mesh(new THREE.BoxGeometry(length, 0.03, 0.05), gloss(WHITE), length / 2, BOARDS - 0.055, 0.035),
    mesh(box(length, 0.17, 0.06, 0.02), gloss(WHITE), length / 2, 0.07, 0.03),
  );
  const groove = gloss(0xe2bd8a, 0.8, 0);
  const count = Math.round(length / 0.35);
  for (let i = 1; i < count; i++) g.add(mesh(new THREE.BoxGeometry(0.022, BOARDS - 0.2, 0.004), groove, (i / count) * length, BOARDS / 2 + 0.03, 0.028, false));
  return g;
}

function backWall(width: number, ticks: Tick[]): THREE.Group {
  const g = boards(width);
  const hasHatch = width >= 6;
  const hatchX = hasHatch ? Math.max(HATCH_W / 2 + 0.45, width * 0.24) : 0;
  const from = hatchX - HATCH_W / 2;
  const to = hatchX + HATCH_W / 2;
  // It runs on behind the side walls, which closes the corners.
  g.add(papered(-THICK, width + THICK, 0, hasHatch ? [from, to] : undefined));
  if (hasHatch) {
    const h = hatch(ticks);
    h.position.x = hatchX;
    g.add(h, lamp(hatchX - 1.12, 0, ticks), lamp(hatchX + 1.12, 1, ticks));
  }

  if (hasHatch && from > 1.45) {
    const menu = menuBoard();
    menu.position.set(from / 2 - 0.02, 1.92, 0.02);
    g.add(menu);
  }
  // Windows fill what is left, with a clock before the first.
  const start = hasHatch ? to + 0.72 : 0.2;
  const room = width - 0.15 - start;
  const count = Math.max(0, Math.floor(room / 2.55));
  const pitch = room / Math.max(1, count);
  for (let i = 0; i < count; i++) {
    const w = windowModel(i);
    w.position.x = start + pitch * (i + 0.5);
    g.add(w);
    if (i) g.add(lamp(start + pitch * i, i + 1, ticks));
  }
  if (hasHatch && count) {
    const c = clock(ticks);
    c.position.set(to + 0.56 + Math.max(0, pitch - 2.55) / 4, 2.18, 0.02);
    g.add(c);
  }
  return g;
}

/** Both side walls start at x = 0. On the left one that is the front of the room, on the right one the back. */
function sideWall(depth: number, right: boolean, ticks: Tick[]): THREE.Group {
  const g = boards(depth);
  g.add(papered(0, depth, right ? 1 : 0));
  g.add(bunting(depth, ticks));
  // Distance from the back wall to a place along this one.
  const at = (back: number) => (right ? back : depth - back);
  const hang = (o: THREE.Object3D, back: number, y: number) => {
    o.position.set(at(back), y, 0.02);
    g.add(o);
  };
  if (right) {
    const door = swingDoor(ticks);
    if (depth >= 5) hang(door, depth * 0.27, 0);
    const room = depth * 0.6 - 0.9;
    const count = Math.max(1, Math.floor(room / 1.35));
    for (let i = 0; i < count; i++) hang(picture(i), depth * 0.4 + 0.75 + ((i + 0.5) * room) / count, i % 2 ? 1.72 : 1.86);
  } else {
    hang(shelf(), Math.min(2.1, depth * 0.21), 1.72);
    const room = depth - 4;
    const count = Math.max(0, Math.floor(room / 1.5));
    for (let i = 0; i < count; i++) hang(picture(i + 3), 3.7 + ((i + 0.5) * room) / count, i % 2 ? 1.86 : 1.72);
  }
  return g;
}

// ---------------------------------------------------------------- the kitchen

const kitchenGlow = once(() => {
  const t = canvasTexture(512, 256, (c) => {
    const fade = c.createLinearGradient(0, 0, 0, 256);
    fade.addColorStop(0, '#ff9b45');
    fade.addColorStop(0.45, '#ffbd6b');
    fade.addColorStop(1, '#ffd694');
    c.fillStyle = fade;
    c.fillRect(0, 0, 512, 256);
    // Tiles.
    c.strokeStyle = 'rgba(255,240,205,.5)';
    c.lineWidth = 3;
    for (let y = 0; y <= 8; y++) {
      c.strokeRect(-9, y * 32, 540, 0);
      for (let x = 0; x < 9; x++) c.strokeRect(x * 64 + (y % 2) * 32, y * 32, 0, 32);
    }
  });
  return new THREE.MeshBasicMaterial({ map: t });
});

/** The shadow of a chef in a tall hat, looking to the right. */
const chefShadow = once(() => {
  const t = canvasTexture(256, 384, (c) => {
    c.fillStyle = '#ffffff';
    c.filter = 'blur(3px)';
    for (const [x, y, r] of [[92, 66, 40], [138, 50, 44], [180, 74, 36]]) {
      c.beginPath();
      c.arc(x, y, r, 0, Math.PI * 2);
      c.fill();
    }
    c.fillRect(88, 70, 98, 74);
    c.beginPath();
    c.roundRect(60, 128, 150, 330, 74);
    c.fill();
    // A nose and a moustache.
    c.beginPath();
    c.ellipse(212, 206, 21, 17, 0, 0, Math.PI * 2);
    c.ellipse(208, 234, 27, 11, 0.5, 0, Math.PI * 2);
    c.fill();
  });
  return new THREE.MeshBasicMaterial({ map: t, color: 0xb4501e, transparent: true, opacity: 0.62, depthWrite: false });
});

/** A hole in the wall with a warm kitchen behind it. The middle of the opening is at x = 0. */
function hatch(ticks: Tick[]): THREE.Group {
  const white = gloss(WHITE, 0.4);
  const steel = metal(0xdfe5ea, 0.25);
  const warm = gloss(0xffb566, 0.6, 0.1);
  const w = HATCH_W;
  const h = LINTEL - SILL;
  const middle = (SILL + LINTEL) / 2;
  const back = -DEEP - THICK;
  const g = group(
    mesh(new THREE.PlaneGeometry(w, h + 0.3), kitchenGlow(), 0, middle, back, false),
    mesh(new THREE.BoxGeometry(0.03, h + 0.1, DEEP + THICK), warm, -w / 2 - 0.01, middle, back / 2),
    mesh(new THREE.BoxGeometry(0.03, h + 0.1, DEEP + THICK), warm, w / 2 + 0.01, middle, back / 2),
    mesh(new THREE.BoxGeometry(w, 0.03, DEEP + THICK), warm, 0, LINTEL + 0.01, back / 2),
    // One steel worktop from the stove to the front of the ledge.
    mesh(box(w + 0.24, 0.06, DEEP + THICK + 0.36, 0.022), steel, 0, SILL, (back + 0.36) / 2),
    // The frame.
    mesh(box(w + 0.26, 0.13, 0.09, 0.03), white, 0, LINTEL + 0.05, 0.02),
  );
  for (const side of [-1, 1]) {
    g.add(mesh(box(0.13, h + 0.1, 0.09, 0.03), white, side * (w / 2 + 0.05), middle + 0.02, 0.02));
    const bracket = mesh(box(0.05, 0.16, 0.2, 0.02), steel, side * (w / 2 - 0.3), SILL - 0.1, 0.12);
    g.add(bracket);
  }

  // Orders on a rail under the lintel.
  g.add(mesh(new Cylinder(0.014, 0.014, w - 0.1, 8).rotateZ(Math.PI / 2), steel, 0, LINTEL - 0.07, 0.03));
  const papers = [-1.2, -0.95, -0.35, 0.5, 0.78, 1.25].map((x, i) => {
    const note = moving(group(mesh(new THREE.BoxGeometry(0.15, 0.2, 0.004).translate(0, -0.1, 0), gloss([0xffffff, 0xfff0a8, 0xffd3de][i % 3], 0.8, 0))), 'note');
    for (let k = 0; k < 3; k++) note.add(mesh(new THREE.BoxGeometry(0.09 - k * 0.02, 0.012, 0.002), gloss(0x6b5560, 0.8, 0), 0, -0.06 - k * 0.04, 0.003, false));
    compact(note);
    note.position.set(x, LINTEL - 0.07, 0.048);
    return note;
  });
  g.add(...papers);

  // What is ready to go out.
  const dishes: [THREE.Object3D, number, number][] = [
    [burgerModel(), -1.22, 0xffcf66],
    [jellyModel(), -0.6, 0xffffff],
    [burgerModel(), 0.02, 0x74dcc6],
    [cakeModel(), 0.64, 0xff9fb8],
  ];
  for (const [food, x, rim] of dishes) {
    const dish = group(plateModel(rim), food);
    food.position.y = 0.018;
    dish.position.set(x, SILL + 0.03, 0.12);
    dish.scale.setScalar(1.3);
    g.add(dish);
    const wobble = food.userData.animate as ((time: number, dt: number, speed: number) => void) | undefined;
    if (wobble) ticks.push((time, dt) => wobble(time, dt, 0));
  }
  const soda = drinkModel();
  soda.position.set(1.02, SILL + 0.03, 0.05);
  soda.scale.setScalar(1.25);
  g.add(soda);

  // The bell. It rings by itself when an order is up.
  const brass = metal(0xf2b33a, 0.18);
  const bell = moving(group(mesh(lathe([[0.1, 0], [0.1, 0.02], [0.088, 0.055], [0.05, 0.088], [0, 0.097]], 24), brass), mesh(new Ball(0.018, 8, 6), brass, 0, 0.108, 0)), 'bell');
  compact(bell);
  bell.position.set(1.36, SILL + 0.05, 0.17);
  g.add(bell, mesh(new Cylinder(0.11, 0.115, 0.022, 24), gloss(0x241c2b), 1.36, SILL + 0.04, 0.17));

  // The stove: a pot that steams, and a pan.
  const pot = group(
    mesh(lathe([[0, 0], [0.17, 0], [0.18, 0.02], [0.18, 0.2], [0.192, 0.205], [0.192, 0.22], [0.165, 0.22], [0.165, 0.17], [0, 0.17]], 28), gloss(0xe8303a, 0.2, 1)),
    mesh(new Cylinder(0.164, 0.164, 0.01, 24), gloss(0xffd27a, 0.2, 1), 0, 0.18, 0),
  );
  for (const side of [-1, 1]) pot.add(mesh(new Ring(0.04, 0.012, 6, 14).rotateX(Math.PI / 2), gloss(0x241c2b), side * 0.2, 0.17, 0));
  pot.position.set(-0.95, SILL + 0.03, -0.5);
  g.add(pot);
  const puffs = [0, 1, 2, 3, 4].map((i) => {
    const m = new THREE.SpriteMaterial({ map: glowTexture(), color: 0xffffff, transparent: true, depthWrite: false });
    return moving(new THREE.Sprite(m), `puff${i}`);
  });
  g.add(...puffs);

  const chef = moving(group(mesh(new THREE.PlaneGeometry(0.72, 1.08), chefShadow(), 0, 0, 0, false)), 'chef');
  const pan = moving(
    group(
      mesh(lathe([[0, 0], [0.12, 0], [0.15, 0.035], [0.14, 0.035], [0.115, 0.01], [0, 0.01]], 22), gloss(0x3a2430, 0.4)),
      mesh(new Cylinder(0.014, 0.014, 0.24, 8).rotateZ(Math.PI / 2), gloss(0x3a2430, 0.4), -0.25, 0.03, 0),
    ),
    'pan',
  );
  const pancake = moving(mesh(new Cylinder(0.085, 0.085, 0.022, 18), gloss(0xf0a03c, 0.5), 0, 0, 0), 'pancake');
  compact(pan);
  g.add(chef, pan, pancake);

  ticks.push((time) => {
    papers.forEach((p, i) => (p.rotation.x = -0.06 + 0.07 * Math.sin(time * 1.7 + i * 1.3)));
    puffs.forEach((p, i) => {
      const k = (time * 0.32 + i / puffs.length) % 1;
      p.position.set(-0.95 + Math.sin(time * 0.9 + i * 2) * 0.07 * k, SILL + 0.22 + k * 0.85, -0.45);
      p.scale.setScalar(0.18 + k * 0.4);
      p.material.opacity = 0.95 * Math.sin(k * Math.PI);
    });
    // The chef goes to and fro along the stove, and turns round at the ends.
    const walk = Math.sin(time * 0.42);
    const right = Math.cos(time * 0.42) >= 0 ? 1 : -1;
    chef.position.set(0.1 + walk * 0.7, SILL + 0.21 + Math.abs(Math.sin(time * 4)) * 0.025, back + 0.03);
    chef.scale.x += (right - chef.scale.x) * 0.2;
    // A pancake every other second.
    const k = Math.min(1, ((time * 0.6) % 1) / 0.65);
    pan.position.set(0.62, SILL + 0.12 + 0.05 * Math.sin(Math.min(1, k * 4) * Math.PI), -0.45);
    pan.rotation.z = 0.25 * Math.sin(Math.min(1, k * 4) * Math.PI);
    pancake.position.set(0.62, pan.position.y + 0.025 + 4 * k * (1 - k) * 0.52, -0.45);
    pancake.rotation.x = k * Math.PI * 3;
    // Two quick dings.
    const ding = (time % 9) - 6;
    const hit = ding > 0 && ding < 0.9 ? Math.exp(-ding * 4) : 0;
    bell.scale.y = 1 - 0.2 * hit * Math.abs(Math.sin(ding * 16));
    bell.rotation.z = 0.16 * hit * Math.sin(ding * 42);
  });
  return g;
}

// ---------------------------------------------------------------- on the walls

const sunset = once(() => {
  const t = canvasTexture(384, 352, (c) => {
    const sky = c.createLinearGradient(0, 0, 0, 352);
    sky.addColorStop(0, '#ffdf9c');
    sky.addColorStop(1, '#ffc987');
    c.fillStyle = sky;
    c.fillRect(0, 0, 384, 352);
    c.fillStyle = '#ff9c7c';
    c.beginPath();
    c.arc(250, 212, 84, 0, Math.PI * 2);
    c.fill();
    // Two clouds, and the roofs across the street.
    c.fillStyle = 'rgba(255,246,222,.85)';
    for (const [x, y, s] of [[92, 92, 1], [300, 128, 0.8]]) {
      c.beginPath();
      c.roundRect(x - 58 * s, y - 13 * s, 116 * s, 26 * s, 13 * s);
      c.roundRect(x - 30 * s, y - 32 * s, 64 * s, 40 * s, 20 * s);
      c.fill();
    }
    c.fillStyle = '#f2936a';
    for (const [x, y, w] of [[0, 292, 70], [70, 268, 62], [132, 304, 84], [216, 280, 60], [276, 300, 108]]) c.fillRect(x, y, w, 90);
    c.fillStyle = '#ffd98f';
    for (const [x, y] of [[20, 312], [88, 288], [104, 288], [160, 322], [236, 300], [310, 318], [340, 318]]) c.fillRect(x, y, 9, 13);
  });
  return new THREE.MeshPhysicalMaterial({ map: t, emissiveMap: t, emissive: 0xffffff, emissiveIntensity: 0.42, roughness: 0.25 });
});

const cloth = once(() => new THREE.MeshPhysicalMaterial({ color: 0xffbf12, roughness: 0.75, side: THREE.DoubleSide }));

const curtainGeometry = once(() => {
  const g = new THREE.PlaneGeometry(0.44, 1.62, 44, 14);
  const p = g.attributes.position;
  for (let i = 0; i < p.count; i++) {
    const down = 0.5 - p.getY(i) / 1.62;
    p.setZ(i, 0.045 * Math.sin(p.getX(i) * 72) * (0.7 + down * 0.4));
    // Gathered where the tie holds it.
    p.setX(i, p.getX(i) * (1 - 0.42 * Math.exp(-(((down - 0.62) / 0.13) ** 2))));
  }
  g.computeVertexNormals();
  return g;
});

function windowModel(i: number): THREE.Group {
  const white = gloss(WHITE, 0.4);
  const y = 1.87;
  const g = group(
    mesh(new THREE.PlaneGeometry(1.5, 1.36), sunset(), 0, y, 0.03),
    mesh(box(0.05, 1.4, 0.05, 0.015), white, 0, y, 0.045),
    mesh(box(1.54, 0.05, 0.05, 0.015), white, 0, y, 0.045),
    mesh(box(1.84, 0.07, 0.24, 0.03), white, 0, y - 0.75, 0.1),
    mesh(box(1.7, 0.1, 0.09, 0.03), white, 0, y + 0.71, 0.03),
    // The curtain rail.
    mesh(new Cylinder(0.022, 0.022, 2.24, 10).rotateZ(Math.PI / 2), metal(0xf2b33a, 0.2), 0, y + 0.86, 0.14),
  );
  for (const side of [-1, 1]) {
    const c = mesh(curtainGeometry(), cloth(), side * 0.94, y + 0.05, 0.14);
    c.scale.x = side;
    g.add(
      mesh(box(0.1, 1.5, 0.09, 0.03), white, side * 0.8, y, 0.03),
      c,
      mesh(new Ball(0.05, 12, 8), metal(0xf2b33a, 0.2), side * 1.13, y + 0.86, 0.14),
      mesh(new Ring(0.135, 0.022, 6, 20).scale(1, 0.5, 1).rotateX(Math.PI / 2), gloss(0xe8303a), side * 0.94, y - 0.145, 0.14),
    );
  }
  // Something on every other sill.
  if (i % 2 === 0) {
    const tub = group(mesh(lathe([[0, 0], [0.06, 0], [0.08, 0.1], [0.088, 0.1], [0.088, 0.125], [0, 0.125]], 18), gloss(0x22bfae)));
    for (let k = 0; k < 7; k++) {
      const a = k * 2.4;
      const r = k ? 0.055 : 0;
      tub.add(mesh(new Ball(0.045, 8, 6), gloss(0x35a94a), Math.cos(a) * r, 0.15, Math.sin(a) * r));
      if (k % 2) tub.add(mesh(new Ball(0.026, 8, 6), gloss(k % 4 === 1 ? 0xff5f8f : 0xffffff), Math.cos(a) * 0.07, 0.195, Math.sin(a) * 0.07));
    }
    tub.position.set(-0.4, y - 0.715, 0.12);
    g.add(tub);
  }
  return g;
}

function menuBoard(): THREE.Group {
  const t = lettering(384, 512, (c) => {
    c.fillStyle = '#24404a';
    c.fillRect(0, 0, 384, 512);
    c.textAlign = 'center';
    c.fillStyle = '#ffd66b';
    c.font = "76px 'Bowlby One', 'Arial Black', sans-serif";
    c.fillText('MENU', 192, 96);
    c.fillStyle = '#ffffff';
    c.fillRect(60, 120, 264, 7);
    // A drawing and a chalk line for each dish.
    const row = (y: number, draw: () => void, long: number) => {
      c.save();
      c.translate(88, y);
      draw();
      c.restore();
      c.fillStyle = '#ffffff';
      c.fillRect(160, y - 16, long, 12);
      c.fillStyle = '#8fe3d6';
      c.fillRect(160, y + 10, long * 0.6, 12);
    };
    const dome = (r: number, y: number) => {
      c.beginPath();
      c.arc(0, y, r, Math.PI, 0);
      c.fill();
    };
    row(192, () => {
      c.fillStyle = '#ffb04f';
      dome(42, 0);
      c.fillRect(-42, 20, 84, 14);
      c.fillStyle = '#7be05a';
      c.fillRect(-46, 5, 92, 10);
    }, 150);
    row(302, () => {
      c.fillStyle = '#ff8fb5';
      c.fillRect(-42, 0, 84, 34);
      c.fillRect(-26, -26, 52, 28);
      c.fillStyle = '#ff4a5e';
      c.beginPath();
      c.arc(0, -36, 11, 0, Math.PI * 2);
      c.fill();
    }, 120);
    row(412, () => {
      c.fillStyle = '#ff5a72';
      dome(32, 6);
      c.fillRect(-38, 6, 76, 24);
      c.fillStyle = '#ffffff';
      c.fillRect(-50, 32, 100, 8);
    }, 160);
  });
  const slate = new THREE.MeshPhysicalMaterial({ map: t, roughness: 0.7 });
  const g = group(mesh(box(1.0, 1.3, 0.07, 0.03), gloss(0x8a3f22, 0.35, 0.7), 0, 0, 0.02), mesh(new THREE.PlaneGeometry(0.86, 1.15), slate, 0, 0, 0.0565, false));
  return g;
}

function clock(ticks: Tick[]): THREE.Group {
  const face = new THREE.MeshPhysicalMaterial({
    map: canvasTexture(256, 256, (c) => {
      c.fillStyle = '#fffaf0';
      c.fillRect(0, 0, 256, 256);
      c.translate(128, 128);
      for (let i = 0; i < 12; i++) {
        c.fillStyle = i % 3 ? '#17121f' : '#e8303a';
        c.fillRect(i % 3 ? -4 : -8, -112, i % 3 ? 8 : 16, i % 3 ? 18 : 30);
        c.rotate(Math.PI / 6);
      }
    }),
    roughness: 0.2,
    clearcoat: 1,
  });
  const dark = gloss(0x17121f);
  const hand = (long: number, thick: number, z: number, colour = dark) =>
    moving(mesh(new THREE.BoxGeometry(thick, long, 0.012).translate(0, long / 2 - 0.03, 0), colour, 0, 0, z, false), 'hand');
  const hour = hand(0.17, 0.036, 0.06);
  const minute = hand(0.25, 0.028, 0.072);
  const second = hand(0.26, 0.013, 0.084, gloss(0xe8303a));
  ticks.push((time) => {
    // Lunch goes by quickly here: an hour takes a minute.
    minute.rotation.z = (-time / 60) * Math.PI * 2;
    hour.rotation.z = (-time / 720 - 1 / 6) * Math.PI * 2;
    // The last hand jumps from one mark to the next and shivers.
    const tick = time % 1;
    second.rotation.z = -(Math.floor(time) + 0.2 * Math.exp(-tick * 9) * Math.sin(tick * 50)) * (Math.PI / 30);
  });
  return group(
    mesh(new Cylinder(0.32, 0.33, 0.06, 36).rotateX(Math.PI / 2), gloss(0x18b8a6), 0, 0, 0.02),
    mesh(new Ring(0.312, 0.034, 10, 40), gloss(0x18b8a6, 0.25, 1), 0, 0, 0.05),
    mesh(new THREE.CircleGeometry(0.3, 36), face, 0, 0, 0.0515, false),
    mesh(new Ball(0.024, 10, 8), gloss(0xe8303a), 0, 0, 0.09, false),
    hour,
    minute,
    second,
  );
}

const PICTURES: ((c: CanvasRenderingContext2D) => void)[] = [
  // A fish that is pleased with itself.
  (c) => {
    c.fillStyle = '#8fd8ff';
    c.fillRect(0, 0, 256, 256);
    c.fillStyle = '#ff8a2a';
    c.beginPath();
    c.ellipse(116, 132, 74, 48, 0, 0, Math.PI * 2);
    c.fill();
    c.beginPath();
    for (const [x, y] of [[172, 132], [232, 84], [232, 180]]) c.lineTo(x, y);
    c.fill();
    dot(c, 84, 118, 17, '#ffffff');
    dot(c, 80, 118, 8, '#17121f');
  },
  // A banana skin: the staff's enemy.
  (c) => {
    c.fillStyle = '#c9b2ff';
    c.fillRect(0, 0, 256, 256);
    c.strokeStyle = '#ffd21f';
    c.lineWidth = 36;
    c.lineCap = 'round';
    for (const [x, y] of [[40, 186], [128, 214], [216, 186]]) {
      c.beginPath();
      c.moveTo(128, 88);
      c.quadraticCurveTo((x + 128) / 2 + (x - 128) * 0.3, 96, x, y);
      c.stroke();
    }
    c.fillStyle = '#7a4a1e';
    c.fillRect(117, 44, 22, 34);
  },
  // Two hills and a sun.
  (c) => {
    c.fillStyle = '#ffe08a';
    c.fillRect(0, 0, 256, 256);
    dot(c, 178, 88, 38, '#ff7a5a');
    dot(c, 70, 262, 110, '#2fbf8f');
    dot(c, 206, 280, 106, '#1c9a7c');
  },
  // The chef.
  (c) => {
    c.fillStyle = '#ffc3d4';
    c.fillRect(0, 0, 256, 256);
    dot(c, 128, 210, 84, '#3f8cf2');
    for (const [x, y] of [[88, 84], [128, 66], [168, 84]]) dot(c, x, y, 36, '#ffffff');
    c.fillStyle = '#ffffff';
    c.fillRect(74, 88, 108, 52);
    for (const x of [100, 156]) {
      dot(c, x, 176, 20, '#ffffff');
      dot(c, x + 4, 178, 9, '#17121f');
    }
  },
  // A slice of melon.
  (c) => {
    c.fillStyle = '#a8efdf';
    c.fillRect(0, 0, 256, 256);
    for (const [r, colour] of [[104, '#2fa84a'], [90, '#eafad0'], [80, '#ff4f64']] as const) {
      c.fillStyle = colour;
      c.beginPath();
      c.arc(128, 90, r, 0, Math.PI);
      c.fill();
    }
    for (const [x, y] of [[90, 112], [128, 138], [166, 112], [128, 106]]) dot(c, x, y, 7, '#17121f');
  },
];

function dot(c: CanvasRenderingContext2D, x: number, y: number, r: number, colour: string): void {
  c.fillStyle = colour;
  c.beginPath();
  c.arc(x, y, r, 0, Math.PI * 2);
  c.fill();
}

const FRAMES = [0xffc61a, 0xfffaf0, 0x18b8a6];

function picture(i: number): THREE.Group {
  const art = new THREE.MeshPhysicalMaterial({ map: canvasTexture(256, 256, PICTURES[i % PICTURES.length]), roughness: 0.25, clearcoat: 0.8 });
  const size = i % 2 ? 0.62 : 0.8;
  const g = group(
    mesh(box(size + 0.16, size + 0.16, 0.08, 0.03), gloss(FRAMES[i % 3], 0.25, 0.9), 0, 0, 0.02),
    mesh(new THREE.PlaneGeometry(size, size), art, 0, 0, 0.061, false),
  );
  // Nothing hangs quite straight in here.
  g.rotation.z = Math.sin(i * 5.3) * 0.07;
  return g;
}

/** Plates and cups above the sink. */
function shelf(): THREE.Group {
  const wood = gloss(0x8a3f22, 0.35, 0.7);
  const g = group(mesh(box(1.5, 0.055, 0.26, 0.02), wood, 0, 0, 0.12));
  for (const side of [-1, 1]) g.add(mesh(box(0.05, 0.18, 0.18, 0.02), wood, side * 0.6, -0.1, 0.08));
  [0xffcf66, 0x74dcc6, 0xff9fb8].forEach((rim, i) => {
    const p = plateModel(rim);
    p.scale.setScalar(1.35);
    p.rotation.x = Math.PI / 2 - 0.15;
    p.position.set(-0.5 + i * 0.36, 0.255, 0.06);
    g.add(p);
  });
  for (const [x, colour] of [[0.42, 0xe8303a], [0.6, 0x3f8cf2]])
    g.add(
      mesh(lathe([[0, 0.028], [0.055, 0.028], [0.068, 0.15], [0.058, 0.15], [0.05, 0.05], [0, 0.05]], 18), gloss(colour, 0.2, 1), x, 0, 0.13),
      mesh(new Ring(0.032, 0.01, 6, 14), gloss(colour, 0.2, 1), x + 0.08, 0.09, 0.13),
    );
  return g;
}

/** Two leaves with portholes. Somebody comes through every so often, and they swing for a while after that. */
function swingDoor(ticks: Tick[]): THREE.Group {
  const white = gloss(WHITE, 0.4);
  const teal = gloss(0x18b8a6, 0.3, 0.8);
  const leafW = 0.62;
  const h = 2.12;
  const g = group(
    mesh(new THREE.PlaneGeometry(leafW * 2, h), new THREE.MeshBasicMaterial({ color: 0xffb25a }), 0, h / 2, 0.022, false),
    mesh(box(leafW * 2 + 0.28, 0.14, 0.12, 0.03), white, 0, h + 0.07, 0.04),
  );
  const leaves = [-1, 1].map((side) => {
    const middle = -side * (leafW / 2);
    const leaf = moving(
      group(
        mesh(box(leafW - 0.015, h - 0.04, 0.05, 0.02), teal, middle, h / 2 + 0.01, 0),
        mesh(box(leafW - 0.1, 0.34, 0.056, 0.02), metal(), middle, 0.28, 0),
        mesh(new Ring(0.165, 0.03, 8, 28), metal(), middle, 1.55, 0.026),
        mesh(new THREE.CircleGeometry(0.16, 24), new THREE.MeshPhysicalMaterial({ color: 0xffc46b, emissive: 0xffa040, emissiveIntensity: 0.5, roughness: 0.1 }), middle, 1.55, 0.03, false),
        mesh(box(0.05, 0.3, 0.02, 0.01), metal(), -side * (leafW - 0.1), 1.05, 0.032),
      ),
      'leaf',
    );
    compact(leaf);
    leaf.position.set(side * leafW, 0, 0.055);
    g.add(mesh(box(0.13, h + 0.1, 0.12, 0.03), white, side * (leafW + 0.06), (h + 0.1) / 2, 0.04), leaf);
    return leaf;
  });
  ticks.push((time) => {
    const since = (time + 9) % 13;
    // They only open into the room. The far side of each swing is lost behind the frame.
    const push = since < 0.35 ? since / 0.35 : Math.exp(-(since - 0.35) * 0.9) * Math.abs(Math.cos((since - 0.35) * 3.4));
    leaves.forEach((l, i) => (l.rotation.y = (i ? 1 : -1) * push * (i ? 0.5 : 0.62)));
  });
  return g;
}

/** Flags on a string along a side wall. */
function bunting(length: number, ticks: Tick[]): THREE.Group {
  const g = group();
  const swags = Math.max(1, Math.round(length / 2.5));
  const span = length / swags;
  const y = WALL_H - 0.16;
  const sag = (k: number) => 0.24 * 4 * k * (1 - k);
  const shape = new THREE.Shape([new THREE.Vector2(-0.12, 0), new THREE.Vector2(0, -0.27), new THREE.Vector2(0.12, 0)]);
  const flag = new THREE.ExtrudeGeometry(shape, { depth: 0.012, bevelEnabled: false });
  const colours = [0xffd21f, 0xfffaf0, 0x22bfae, 0x3f8cf2];
  const flags: THREE.Object3D[] = [];
  for (let s = 0; s < swags; s++) {
    const points = [0, 0.25, 0.5, 0.75, 1].map((k): [number, number, number] => [(s + k) * span, y - sag(k), 0.06]);
    g.add(mesh(tube(points, 0.011, 14, 5), gloss(WHITE)), mesh(new Ball(0.03, 8, 6), metal(0xf2b33a), s * span, y, 0.05));
    const count = Math.max(3, Math.round(span / 0.36));
    // One moving group for a whole swag keeps the number of draw calls down.
    const row = moving(group(), 'flags');
    for (let i = 0; i < count; i++) {
      const k = (i + 0.5) / count;
      const f = mesh(flag, gloss(colours[(i + s) % 4], 0.6, 0.2), k * span, -sag(k), 0);
      f.rotation.z = -0.18 * (1 - 2 * k) * 2;
      row.add(f);
    }
    row.position.set(s * span, y, 0.055);
    compact(row);
    flags.push(row);
    g.add(row);
  }
  ticks.push((time) => flags.forEach((f, i) => (f.rotation.x = -0.05 + 0.05 * Math.sin(time * 1.4 + i * 1.9))));
  return g;
}

/** Red lamps on long wires, close to the back wall and higher than anybody's head. */
function lamp(x: number, i: number, ticks: Tick[]): THREE.Object3D {
  const wire = 1.0;
  const g = moving(
    group(
      mesh(lathe([[0.25, 0], [0.256, 0.012], [0.21, 0.075], [0.11, 0.16], [0.05, 0.19], [0.045, 0.24], [0, 0.245]], 30), gloss(0xe3203a, 0.22, 1), 0, -wire, 0),
      mesh(lathe([[0.03, 0.17], [0.1, 0.15], [0.2, 0.068], [0.246, 0.006]].reverse() as [number, number][], 24), inside(), 0, -wire, 0, false),
      mesh(new Ball(0.085, 14, 10), bulb(), 0, -wire + 0.02, 0, false),
      mesh(new Cylinder(0.01, 0.01, wire - 0.2, 6), gloss(0x17121f), 0, -(wire - 0.2) / 2, 0),
    ),
    'lamp',
  );
  compact(g);
  g.position.set(x, 3.5, 0.5);
  ticks.push((time) => (g.rotation.z = 0.035 * Math.sin(time * 1.25 + i * 1.7)));
  return g;
}

const inside = once(() => new THREE.MeshPhysicalMaterial({ color: 0xfff0d0, emissive: 0xffd58a, emissiveIntensity: 0.6, side: THREE.DoubleSide }));
const bulb = once(() => new THREE.MeshPhysicalMaterial({ color: 0xfff3cf, emissive: 0xffe2a0, emissiveIntensity: 1.2 }));
