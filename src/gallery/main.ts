import '@fontsource/bowlby-one/latin-400.css';
import '@fontsource/figtree/latin-600.css';
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import type { Theme } from '../maps/map';
import { Character } from '../render/character';
import { LOOKS, OUTFIT_FOR, type Outfit } from '../render/looks';
import { modelFor } from '../render/props';
import type { Animate } from '../render/props/builder';
import { buildRoom } from '../render/rooms';
import { DAYLIGHT, waxFloor } from '../render/rooms/parts';
import { SpillView } from '../render/spills';
import { Stage } from '../render/stage';
import { KINDS, type Kind } from '../sim/kinds';
import { Surface } from '../sim/tuning';
import { type World, addBody, addPlayer, createWorld } from '../sim/world';

/**
 * Every model, character and room by itself. Development only.
 *
 *   ?props=trolley,can        a row of props (`&box=1` draws the collision shapes)
 *   ?room=museum              a room, `&size=14x10`, `&put=plinth@3,4,0.5;vase@5,5`, `&cast=1` adds players,
 *                             `&spills=1` adds butter, suds and honey
 *   ?cast=waiter              the characters in an outfit
 *   &cam=yaw,pitch,distance   degrees and metres, `&at=x,y,z` what to look at
 */
const q = new URLSearchParams(location.search);
const canvas = document.querySelector<HTMLCanvasElement>('#view')!;
const THEMES: Theme[] = ['restaurant', 'supermarket', 'museum', 'lobby', 'office'];
const OUTFITS: Outfit[] = ['waiter', 'chef', 'office', 'grocer', 'thief', 'guard', 'bellhop'];

const theme = q.get('room') as Theme | null;
const [width, depth] = (q.get('size') ?? (theme ? '14x10' : '12x8')).split('x').map(Number);
const world: World = createWorld(width, depth);
const room = theme ? buildRoom(theme, width, depth) : null;
const stage = new Stage(canvas, width, depth, room?.light ?? DAYLIGHT);
const { scene, camera } = stage;
scene.background = new THREE.Color(room?.background ?? 0xffe9c9);
scene.add(room?.object ?? waxFloor(width, depth, { a: '#fff6e6', b: '#ffe3bf', grout: 'rgba(120,70,40,.12)' }));

const animated: Animate[] = [];
const tags: { at: THREE.Vector3; el: HTMLElement }[] = [];

function put(kind: Kind, x: number, y: number, angle = 0, z = 0): void {
  const b = addBody(world, kind, x, y, { angle, z });
  const model = modelFor(b);
  if (!model) return;
  model.position.set(x, z, y);
  model.rotation.y = -angle;
  scene.add(model);
  model.traverse((o) => o.userData.animate && animated.push(o.userData.animate));
  if (q.has('box')) {
    const d = KINDS[kind];
    const shape = d.r ? new THREE.CylinderGeometry(d.r, d.r, b.h, 24) : new THREE.BoxGeometry(b.hx * 2, b.h, b.hy * 2);
    const wire = new THREE.Mesh(shape, new THREE.MeshBasicMaterial({ color: 0xff0055, wireframe: true }));
    wire.position.set(x, z + b.h / 2, y);
    wire.rotation.y = -angle;
    scene.add(wire);
  }
}
function tag(text: string, x: number, y: number, z: number): void {
  const el = document.createElement('div');
  el.className = 'tag';
  el.textContent = text;
  document.body.append(el);
  tags.push({ at: new THREE.Vector3(x, y, z), el });
}

const look = new THREE.Vector3(width / 2, 0.5, depth / 2);
let distance = 0;
const people: Character[] = [];
let outfit: Outfit = theme ? OUTFIT_FOR[theme] : 'waiter';

if (theme) {
  for (const item of (q.get('put') ?? '').split(';').filter(Boolean)) {
    const [kind, where] = item.split('@');
    const [x, y, angle = 0, z = 0] = where.split(',').map(Number);
    put(kind as Kind, x, y, angle, z);
  }
  if (q.has('cast')) for (let i = 0; i < 5; i++) addPlayer(world, width * (0.2 + i * 0.15), depth * (0.55 + (i % 2) * 0.15), Math.PI / 2 - 0.4 + i * 0.2);
  if (q.has('spills')) {
    world.floor.splat(width * 0.3, depth * 0.45, 1.2, Surface.Suds, 1);
    world.floor.splat(width * 0.45, depth * 0.72, 1.2, Surface.Butter, 4);
    world.floor.splat(width * 0.8, depth * 0.55, 1, Surface.Honey, 2);
  }
} else if (q.has('cast')) {
  outfit = (q.get('cast') || 'waiter') as Outfit;
  LOOKS.forEach((l, i) => {
    const x = width / 2 + (i - (LOOKS.length - 1) / 2) * 1.35;
    addPlayer(world, x, depth / 2, Math.PI / 2);
    tag(l.name, x, 0, depth / 2 + 0.55);
  });
  look.y = 0.6;
  distance = 13;
} else {
  const kinds = (q.get('props')?.split(',') ?? Object.keys(KINDS).filter((k) => k !== 'player' && k !== 'wall')) as Kind[];
  const sizes = kinds.map((k) => Math.max(0.35, (KINDS[k].hx ?? KINDS[k].r!) * 2) + 0.3);
  const perRow = q.has('props') ? Infinity : 9;
  let x = 0;
  let z = 0;
  let widest = 0;
  kinds.forEach((k, i) => {
    if (i && i % perRow === 0) {
      x = 0;
      z += 2.4;
    }
    put(k, x + sizes[i] / 2, z);
    tag(k, x + sizes[i] / 2, 0, z + (KINDS[k].hy ?? KINDS[k].r!) + 0.12);
    x += sizes[i];
    widest = Math.max(widest, x);
  });
  look.set(widest / 2, 0.35, z / 2);
  distance = Math.max(2.2, widest * 1.35, z * 2.6);
  // The floor follows the props.
  scene.children.find((o) => o instanceof THREE.Group)!.position.set(widest / 2 - width / 2, 0, z / 2 - depth / 2);
}

for (let i = 0; i < world.players.length; i++) {
  const c = new Character(LOOKS[i % LOOKS.length], outfit);
  people.push(c);
  scene.add(c.object);
}
const spills = new SpillView(world.floor);
scene.add(spills.object);

if (q.has('at')) look.set(...(q.get('at')!.split(',').map(Number) as [number, number, number]));
const [yaw, pitch, far] = (q.get('cam') ?? '').split(',').map(Number);
if (!theme || q.has('cam') || q.has('at')) {
  const a = THREE.MathUtils.degToRad(yaw || 0);
  const b = THREE.MathUtils.degToRad(Number.isFinite(pitch) ? pitch : 25);
  camera.position.set(Math.sin(a) * Math.cos(b), Math.sin(b), Math.cos(a) * Math.cos(b)).multiplyScalar(far || distance || 12).add(look);
  camera.near = 0.1;
  camera.updateProjectionMatrix();
}
// A room starts from the camera that the game uses, until someone drags it.
const controls = theme && !q.has('cam') && !q.has('at') && q.has('still') ? null : new OrbitControls(camera, canvas);
controls?.target.copy(look);
controls?.update();

const links = document.querySelector('#links')!;
const link = (text: string, href: string) => {
  const a = document.createElement('a');
  a.textContent = text;
  a.href = href;
  links.append(a);
};
link('All props', '?');
for (const t of THEMES) link(`Room: ${t}`, `?room=${t}&cast=1&spills=1`);
for (const o of OUTFITS) link(`Outfit: ${o}`, `?cast=${o}`);
if (q.has('bare')) links.remove();

let time = 0;
/** `skip` moves everything on without the slow part, the picture. */
function draw(dt: number, skip = false): void {
  time += dt;
  room?.update?.(time, dt);
  for (const a of animated) a(time, dt, 0);
  people.forEach((c, i) => {
    const p = world.players[i];
    const b = world.bodies[p.body];
    c.update(world, p, b, b.x, b.y, b.z, p.facing, dt, time);
  });
  if (skip) return;
  spills.update(world.floor);
  stage.render();
  for (const t of tags) {
    const s = t.at.clone().project(camera);
    t.el.style.left = `${((s.x + 1) / 2) * innerWidth}px`;
    t.el.style.top = `${((1 - s.y) / 2) * innerHeight}px`;
  }
}

// `&still=1` draws nothing by itself, so that a script can step the clock.
Object.assign(window, { gallery: { draw, world, people, scene, camera, info: stage.renderer.info } });
if (!q.has('still')) {
  let last = performance.now();
  stage.renderer.setAnimationLoop((now: number) => {
    controls?.update();
    draw(Math.min(0.05, (now - last) / 1000));
    last = now;
  });
}
