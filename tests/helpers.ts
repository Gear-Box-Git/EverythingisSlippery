import { len } from '../src/sim/math';
import { stepWorld } from '../src/sim/step';
import { Surface } from '../src/sim/tuning';
import { type Body, Button, type Input, NO_INPUT, type World, addPlayer, createWorld } from '../src/sim/world';

export const { Shove, Grab, Flop } = Button;
export const RIGHT = 0;
export const LEFT = Math.PI;

/** A huge empty floor with one player in the middle. */
export function openFloor(surface: Surface = Surface.Wax) {
  const w = createWorld(160, 20);
  w.floor.cells.fill(surface);
  const p = addPlayer(w, 80, 10, RIGHT);
  return { w, p, b: w.bodies[p.body] };
}

export const press = (buttons: number, x = 0, y = 0): Input => ({ x, y, buttons });

export function run(w: World, ticks: number, input: Input = NO_INPUT, player = 0): void {
  for (let i = 0; i < ticks; i++) stepWorld(w, w.players.map((_, k) => (k === player ? input : NO_INPUT)));
}

/** Steps until everything is still. */
export function settle(w: World, max = 60 * 60): number {
  let t = 0;
  while (t < max && w.bodies.some((b) => b.alive && (b.vx || b.vy || b.vz))) {
    run(w, 1);
    t++;
  }
  return t;
}

/** Winds up a push to notch 1, 2 or 3 and lets go. */
export function shove(w: World, notch = 3, player = 0): void {
  run(w, [3, 14, 32][notch - 1], press(Shove), player);
  run(w, 1, NO_INPUT, player);
}

export const speed = (b: Body) => len(b.vx, b.vy);
