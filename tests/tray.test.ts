import { describe, expect, it } from 'vitest';
import { pileOf, stackOn } from '../src/sim/moves';
import { forecast } from '../src/sim/predict';
import { addBody, cloneWorld, hashWorld } from '../src/sim/world';
import { Flop, Grab, openFloor, press, run, shove } from './helpers';

/** A player with a tray of `dishes` in one hand. */
function waiter(dishes: number) {
  const o = openFloor();
  const tray = addBody(o.w, 'tray', o.b.x, o.b.y);
  tray.heldBy = 0;
  o.p.carrying = tray.id;
  o.b.mass += tray.mass;
  for (let i = 0; i < dishes; i++) stackOn(o.w, 0, addBody(o.w, 'burger', o.b.x, o.b.y));
  return { ...o, tray };
}

describe('a tray in one hand', () => {
  it('leaves the other hand to shove with', () => {
    const { w, p, b } = waiter(3);
    addBody(w, 'wall', b.x + 1.45, b.y);
    shove(w, 3);
    expect(b.vx).toBeLessThan(-4);
    expect(p.carrying).toBeGreaterThan(0);
    expect(pileOf(w, 0)).toHaveLength(3);
  });

  it('throws the top dish when there is nothing to push, and that moves you', () => {
    const { w, p, b } = waiter(3);
    const top = pileOf(w, 0)[2];
    const mass = b.mass;
    shove(w, 3);
    expect(top.heldBy).toBe(-1);
    expect(top.vx).toBeGreaterThan(4);
    expect(b.vx).toBeLessThan(-0.7);
    expect(b.mass).toBe(mass - top.mass);
    expect(p.carrying).toBeGreaterThan(0);
    expect(pileOf(w, 0)).toHaveLength(2);
  });

  it('leaves the other hand to hang on with', () => {
    const { w, p, b } = waiter(2);
    const wall = addBody(w, 'wall', b.x + 1.45, b.y);
    addBody(w, 'burger', b.x + 0.4, b.y + 0.2);
    run(w, 5, press(Grab));
    expect(p.gripping).toBe(wall.id);
    expect(pileOf(w, 0)).toHaveLength(2);
  });

  it('spills the whole pile when its player goes down, and they weigh what they did before', () => {
    const { w, p, b } = waiter(5);
    run(w, 1, press(Flop));
    expect(p.carrying).toBe(-1);
    expect(pileOf(w, 0)).toHaveLength(0);
    expect(b.mass).toBe(40);
  });

  it('is on the slide line', () => {
    const { w, b } = waiter(3);
    run(w, 32, press(1));
    const line = forecast(w, 0).me.points;
    run(w, 1);
    run(w, 119);
    expect(b.x).toBeCloseTo(line[120], 9);
  });

  it('can be copied and replayed', () => {
    const { w } = waiter(4);
    const copy = cloneWorld(w);
    for (const x of [w, copy]) shove(x, 2), run(x, 60);
    expect(hashWorld(copy)).toBe(hashWorld(w));
  });
});
