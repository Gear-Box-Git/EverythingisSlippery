import { describe, expect, it } from 'vitest';
import { practice } from '../src/modes/practice';
import { startMode } from '../src/modes/run';
import { giveGrippySock, runawayPolisher } from '../src/sim/hazards';
import { LINE_STRIDE, forecast } from '../src/sim/predict';
import { random } from '../src/sim/random';
import { itemsIn, stow } from '../src/sim/ride';
import { stepWorld } from '../src/sim/step';
import { Surface } from '../src/sim/tuning';
import { type World, addBody, addPlayer, cloneWorld, hashWorld } from '../src/sim/world';
import { Flop, Grab, LEFT, Shove, openFloor, press, run, settle, shove, speed } from './helpers';

function inTrolley(cans = 0) {
  const o = openFloor();
  const trolley = addBody(o.w, 'trolley', 81, 10);
  for (let i = 0; i < cans; i++) stow(o.w, addBody(o.w, 'can', 85, 10), trolley);
  run(o.w, 1, press(Flop));
  run(o.w, 1);
  return { ...o, trolley };
}

/** Checks the line against what then happens. */
function lineIsTrue(w: World, player = 0) {
  const line = forecast(w, player);
  const b = w.bodies[w.players[player].body];
  for (let i = 1; i < Math.min(60, line.me.points.length / 2); i++) {
    for (let k = 0; k < LINE_STRIDE; k++) stepWorld(w, []);
    expect([b.x, b.y]).toEqual([line.me.points[i * 2], line.me.points[i * 2 + 1]]);
  }
}

describe('trolleys', () => {
  it('flop hops in, and flop again hops out', () => {
    const { w, p, b, trolley } = inTrolley();
    expect(p.riding).toBe(trolley.id);
    expect(b.x).toBe(trolley.x);
    expect(trolley.mass).toBe(62);
    run(w, 1, press(Flop));
    expect(p.riding).toBe(-1);
    expect(trolley.mass).toBe(22);
    expect(Math.hypot(b.x - trolley.x, b.y - trolley.y)).toBeGreaterThan(0.7);
  });

  it('rolls about twice as far as socks', () => {
    const { w, trolley } = inTrolley();
    trolley.vx = 4;
    settle(w);
    expect(trolley.x - 81).toBeGreaterThan(24);
    expect(trolley.x - 81).toBeLessThan(30);
  });

  it('throws groceries one way to go the other', () => {
    const { w, p, trolley } = inTrolley(4);
    const heavy = trolley.mass;
    p.facing = LEFT;
    run(w, 32, press(Shove));
    const line = cloneWorld(w);
    run(w, 1);
    expect(itemsIn(w, trolley.id).length).toBe(3);
    expect(trolley.mass).toBe(heavy - 4);
    expect(trolley.vx).toBeGreaterThan(0.6);
    lineIsTrue(line);
  });

  it('a rider can push off a wall', () => {
    const { w, p, trolley } = inTrolley();
    addBody(w, 'wall', 79.6, 10, { hx: 0.5, hy: 2 });
    p.facing = LEFT;
    shove(w);
    expect(trolley.vx).toBeGreaterThan(3);
  });

  it('a crash bounces something out, and a hard one tips the rider out', () => {
    for (const [v, riding] of [[3.8, true], [6, false]] as const) {
      const { w, p, trolley } = inTrolley(4);
      addBody(w, 'wall', 84, 10, { hx: 0.5, hy: 3 });
      trolley.vx = v;
      run(w, 60);
      expect(itemsIn(w, trolley.id).length).toBeLessThan(4);
      expect(p.riding >= 0).toBe(riding);
    }
  });

  it('things dropped over the basket land in it', () => {
    const { w } = openFloor();
    const trolley = addBody(w, 'trolley', 84, 10);
    addBody(w, 'can', 84.1, 10, { z: 1.6 });
    run(w, 60);
    expect(itemsIn(w, trolley.id).length).toBe(1);
  });

  it('pushing one by the handle is slow but goes where you look', () => {
    const { w, b, p } = openFloor();
    const trolley = addBody(w, 'trolley', 81, 10);
    run(w, 150, press(Grab, 127));
    expect(p.gripping).toBe(trolley.id);
    expect(b.vx).toBeGreaterThan(2);
    expect(b.vx).toBeLessThan(3);
    run(w, 100, press(Grab, 0, 127));
    expect(b.vy).toBeGreaterThan(1.8);
    expect(trolley.y - b.y).toBeGreaterThan(0.6);
  });

  it('chairs can be ridden too', () => {
    const { w, p } = openFloor();
    const chair = addBody(w, 'officeChair', 80.9, 10);
    run(w, 1, press(Flop));
    expect(p.riding).toBe(chair.id);
  });
});

it('any mashing of buttons near trolleys and chairs is safe', () => {
  const { w } = openFloor();
  for (let i = 1; i < 5; i++) addPlayer(w, 80 + i * 1.5, 11, 0);
  for (let i = 0; i < 5; i++) {
    addBody(w, 'trolley', 79 + i * 1.6, 9);
    addBody(w, 'officeChair', 79 + i * 1.6, 12.4);
    addBody(w, 'can', 79.7 + i * 1.6, 10);
  }
  let seed = 5;
  const next = () => (seed = (seed * 48271) % 2147483647) / 2147483647;
  let inputs = w.players.map(() => press(0));
  for (let t = 0; t < 60 * 120; t++) {
    if (t % 15 === 0)
      inputs = w.players.map(() => press(Math.floor(next() * 8), Math.round(next() * 254 - 127), Math.round(next() * 254 - 127)));
    stepWorld(w, inputs);
    if (!w.bodies.every((b) => Number.isFinite(b.x + b.y + b.z + b.vx + b.mass) && b.mass >= 0)) throw new Error(`broken at ${t}`);
  }
});

describe('floor polisher', () => {
  it('cleans its path, knocks people over, and leaves', () => {
    const { w, p } = openFloor(Surface.Butter);
    const polisher = runawayPolisher(w, { x: 76, y: 10 }, { x: 86, y: 10 });
    run(w, 60);
    expect(w.floor.at(78, 10)).toBe(Surface.Wax);
    expect(w.floor.at(78, 12)).toBe(Surface.Butter);
    expect(p.pose).toBe(3);
    run(w, 200);
    expect(polisher.alive).toBe(false);
  });

  it('goes over a rug and past a wall, and squeezes nobody out of the room', () => {
    const w = startMode(practice, 5);
    const rug = w.bodies.find((b) => b.kind === 'rug')!;
    const at = rug.x;
    runawayPolisher(w, { x: -1.2, y: rug.y }, { x: 15.2, y: rug.y });
    for (let t = 0; t < 400; t++) {
      stepWorld(w, []);
      for (const b of w.bodies) if (b.alive && b.mass > 0) expect(b.x > -0.2 && b.x < 14.2 && b.y > -0.2 && b.y < 10.2).toBe(true);
    }
    expect(Math.abs(rug.x - at)).toBeLessThan(2.5);
  });
});

describe('grippy sock', () => {
  it('gives one proper stop and wears out', () => {
    const { w, p, b } = openFloor();
    giveGrippySock(w, 0);
    b.vx = 4;
    run(w, 40, press(Grab));
    expect(speed(b)).toBe(0);
    expect(b.x - 80).toBeLessThan(1.2);
    expect(p.grippy).toBe(0);
    b.vx = 4;
    run(w, 1);
    run(w, 40, press(Grab));
    expect(speed(b)).toBeGreaterThan(3);
  });
});

describe('fire extinguisher', () => {
  it('sprays you backwards until it is empty, and can then be thrown', () => {
    const { w, p, b } = openFloor();
    addBody(w, 'extinguisher', 80.6, 10);
    const friend = w.bodies[addPlayer(w, 82.2, 10, LEFT).body];
    run(w, 1, press(Grab));
    run(w, 1);
    run(w, 60, press(Shove));
    expect(b.vx).toBeLessThan(-2.5);
    expect(friend.vx).toBeGreaterThan(0.2);
    lineIsTrue(cloneWorld(w));
    run(w, 200, press(Shove));
    expect(p.carrying).toBeGreaterThanOrEqual(0);
    run(w, 1);
    shove(w);
    expect(p.carrying).toBe(-1);
  });
});

describe('rugs', () => {
  it('you can climb back on by the fringe', () => {
    const { w, p, b } = openFloor();
    const rug = addBody(w, 'rug', 82, 10);
    rug.vx = b.vx = 1;
    run(w, 80, press(Grab));
    expect(b.support).toBe(rug.id);
    expect(p.gripping).toBe(-1);
  });

  it('a steady pull is part of the slide line', () => {
    const { w, b } = openFloor();
    const rug = addBody(w, 'rug', 80, 10);
    rug.pullX = 0.8;
    run(w, 30);
    b.vy = 1;
    lineIsTrue(w);
    expect(rug.vx).toBeGreaterThan(0.1);
  });
});

it('nobody gets stuck under a desk', () => {
  const { w, p, b } = openFloor();
  b.x = 81;
  addBody(w, 'desk', 82, 10);
  run(w, 3, press(Flop, 127));
  run(w, 300);
  expect(p.pose).toBe(1);
  run(w, 240, press(0, 127));
  expect(p.pose).toBe(0);
});

it('chance is the same everywhere and rewinds', () => {
  const w = startMode(practice, 2);
  const copy = cloneWorld(w);
  const a = [random(w), random(w), random(w)];
  expect([random(copy), random(copy), random(copy)]).toEqual(a);
  expect(new Set(a).size).toBe(3);
  expect(hashWorld(w)).toBe(hashWorld(copy));
});
