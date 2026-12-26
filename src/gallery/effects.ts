import * as THREE from 'three';
import type { Theme } from '../maps/map';
import { Effects } from '../render/effects';
import { buildRoom } from '../render/rooms';
import { DAYLIGHT, waxFloor } from '../render/rooms/parts';
import { SpillView } from '../render/spills';
import { Stage } from '../render/stage';
import { Floor } from '../sim/floor';
import { Surface } from '../sim/tuning';

/**
 * Spills and effects, repeated for ever. Development only.
 *
 *   ?room=museum               the floor and light of a room (default: a plain floor)
 *   &paint=trails,clean,all    what to paint: narrow butter trails, a mopped path, or every kind of puddle
 *   &show=foam,splash          which effects (default: all of them)
 *   &cam=yaw,pitch,distance&at=x,y,z
 *   &still=1                   waits for `gallery.draw(dt)`, as the gallery does
 */
const q = new URLSearchParams(location.search);
const [width, depth] = (q.get('size') ?? '14x10').split('x').map(Number);
const theme = q.get('room') as Theme | null;
const room = theme ? buildRoom(theme, width, depth) : null;
const stage = new Stage(document.querySelector<HTMLCanvasElement>('#view')!, width, depth, room?.light ?? DAYLIGHT);
const { scene, camera } = stage;
scene.background = new THREE.Color(room?.background ?? 0x3b1d2b);
scene.add(room?.object ?? waxFloor(width, depth, { a: '#ffe3bf', b: '#22bfae', grout: 'rgba(120,70,40,.16)' }));

const floor = new Floor(width, depth);
const spills = new SpillView(floor);
const effects = new Effects();
scene.add(spills.object, effects.object);

const paint = new Set((q.get('paint') ?? '').split(','));
if (paint.has('all')) {
  floor.splat(width * 0.24, depth * 0.42, 1.5, Surface.Suds, 1);
  floor.splat(width * 0.5, depth * 0.72, 1.3, Surface.Butter, 4);
  floor.splat(width * 0.8, depth * 0.5, 1.2, Surface.Honey, 2);
}
if (paint.has('trails')) {
  // From a single cell to the width that buttered socks leave.
  [0.07, 0.13, 0.2, 0.3].forEach((radius, i) => {
    for (let t = 0; t <= 1; t += 0.004) {
      floor.paint(1.5 + t * (width - 3), 2 + i * 1.6 + Math.sin(t * 9 + i) * 0.55, radius, i === 3 ? Surface.Honey : Surface.Butter);
    }
  });
  for (const [i, r] of [0.12, 0.2, 0.32].entries()) floor.splat(2 + i * 1.2, depth - 1, r, Surface.Butter, i);
}

const wanted = new Set((q.get('show') ?? 'all').split(','));
const on = (name: string) => wanted.has('all') || wanted.has(name);
/** Effects that happen once, with where they stand. They are repeated every two and a half seconds. */
const once: [string, () => void][] = [
  ['burst', () => effects.burst(1.5, 0.5, 2, 12, 2, 0xff6cab)],
  ['puff', () => effects.puff(3.2, 0.15, 2)],
  ['butter', () => effects.butterSplat(5, 0.2, 2)],
  ['honey', () => effects.honeySplat(6.8, 0.2, 2)],
  ['bubbles', () => effects.bubbles(8.6, 0.2, 2)],
  ['impact', () => effects.impact(10.4, 0.6, 2)],
  ['pickup', () => effects.pickup(12.2, 0.7, 2)],
  ['sweat', () => effects.sweat(1.5, 1.1, 5)],
  ['crumbs', () => effects.crumbs(3.2, 0.5, 5)],
  ['splash', () => effects.splash(5.2, 0.3, 5)],
  ['confetti', () => effects.confetti(12, 0.5, 6)],
];
let time = 0;
let round = -1;
function draw(dt: number, skip = false): void {
  time += dt;
  effects.update(dt);
  room?.update?.(time, dt);
  const now = Math.floor(time / 2.5);
  if (now !== round) {
    round = now;
    for (const [name, go] of once) if (on(name)) go();
  }
  const t = time % 2.5;
  if (on('dizzy')) effects.dizzy(0, 7.4, 1, 5);
  if (on('droplets')) effects.droplets(9, 0.8, 5, dt);
  if (on('sparkle')) effects.sparkle(10.6, 0.6, 5, 0.45, dt);
  if (on('foam')) effects.foam(6, 0.6, 7.2, -1, 0.1, dt);
  if (on('rain')) effects.confettiRain(width, depth, wanted.has('rain') ? dt : 0);
  if (on('streaks')) effects.streaks(6 + t * 2.4, 0, 8.6, 5, 0, dt);
  if (on('skid')) for (const foot of [0, 1]) effects.skid(foot, 6 + t * 2.4, 9.2 + foot * 0.22 + Math.sin(t * 2) * 0.4);
  // A polisher drives through the puddles and back.
  if (paint.has('clean')) floor.clean(1 + time * 4, depth * 0.72, 0.4);
  spills.update(floor, time);
  if (!skip) stage.render();
}

const look = new THREE.Vector3(width / 2, 0.4, depth / 2);
if (q.has('at')) look.set(...(q.get('at')!.split(',').map(Number) as [number, number, number]));
if (q.has('cam')) {
  const [yaw, pitch, far] = q.get('cam')!.split(',').map(Number);
  const a = THREE.MathUtils.degToRad(yaw);
  const b = THREE.MathUtils.degToRad(pitch);
  camera.position.set(Math.sin(a) * Math.cos(b), Math.sin(b), Math.cos(a) * Math.cos(b)).multiplyScalar(far).add(look);
  camera.lookAt(look);
}

Object.assign(window, { gallery: { draw, floor, spills, effects, scene, camera, info: stage.renderer.info } });
if (!q.has('still')) {
  let last = performance.now();
  stage.renderer.setAnimationLoop((now: number) => {
    draw(Math.min(0.05, (now - last) / 1000));
    last = now;
  });
}
