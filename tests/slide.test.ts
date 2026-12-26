import { describe, expect, it } from 'vitest';
import { restaurant } from '../src/maps/restaurant';
import { buildMap } from '../src/maps/map';
import { stepWorld } from '../src/sim/step';
import { BUTTER, FRICTION, SLIDE_METRES, Surface } from '../src/sim/tuning';
import { NO_INPUT, addBody, addPlayer } from '../src/sim/world';
import { Flop, Grab, LEFT, RIGHT, Shove, openFloor, press, run, settle, shove, speed } from './helpers';

describe('floors', () => {
  it.each([
    ['wax', Surface.Wax],
    ['butter', Surface.Butter],
    ['suds', Surface.Suds],
    ['honey', Surface.Honey],
  ])('%s gives the slide length on the concept page', (_, s) => {
    const { w, b } = openFloor(s);
    b.vx = 4;
    settle(w);
    expect(Math.abs(b.x - 80 - SLIDE_METRES[s])).toBeLessThan(0.05);
  });

  it('a rug carries its rider 16 m', () => {
    const { w, b } = openFloor();
    const rug = addBody(w, 'rug', 80, 10);
    b.vx = rug.vx = 4;
    settle(w);
    expect(Math.abs(b.x - 80 - 16.3)).toBeLessThan(0.2);
    expect(Math.abs(b.x - rug.x)).toBeLessThan(0.1);
  });

  it('you grip a rug, but it leaves with you', () => {
    const { w, b } = openFloor();
    const rug = addBody(w, 'rug', 80, 10);
    b.vx = 3;
    run(w, 60);
    expect(Math.abs(b.vx - rug.vx)).toBeLessThan(0.05);
    expect(rug.vx).toBeGreaterThan(1.5);
  });

  it('a butter trail runs dry, instead of topping itself up', () => {
    const { w, p, b } = openFloor();
    w.floor.paint(82, 10, 0.6, Surface.Butter);
    b.vx = 4;
    settle(w);
    expect(p.butter).toBe(0);
    expect(w.floor.at(82.6 + BUTTER.trailMetres - 0.5, 10)).toBe(Surface.Butter);
    expect(w.floor.at(82.6 + BUTTER.trailMetres + 1, 10)).toBe(Surface.Wax);
  });

  it('butter sticks to socks and leaves a trail that stays', () => {
    const { w, b } = openFloor();
    w.floor.paint(82, 10, 0.6, Surface.Butter);
    b.vx = 4;
    settle(w);
    expect(b.x - 80).toBeGreaterThan(15);
    expect(w.floor.at(84.5, 10)).toBe(Surface.Butter);
    run(w, 60 * 90);
    expect(w.floor.at(84.5, 10)).toBe(Surface.Butter);
  });

  it('honey stops you dead and what you carry keeps going', () => {
    const { w, p, b } = openFloor();
    w.floor.paint(84, 10, 1, Surface.Honey);
    const cake = addBody(w, 'cake', 80.6, 10);
    run(w, 1, press(Grab));
    expect(p.carrying).toBe(cake.id);
    b.vx = 4;
    settle(w);
    expect(b.x).toBeLessThan(84);
    expect(p.carrying).toBe(-1);
    expect(cake.x).toBeGreaterThan(b.x + 1.5);
  });

  it('dishes that spill leave a puddle when they are thrown', () => {
    const { w } = openFloor();
    const dish = addBody(w, 'butterDish', 80.6, 10);
    run(w, 1, press(Grab));
    run(w, 1);
    shove(w);
    settle(w);
    expect(dish.alive).toBe(false);
    expect(w.floor.cells.some((c) => c === Surface.Butter)).toBe(true);
  });
});

describe('shuffle', () => {
  it('gets you moving gently', () => {
    const { w, b } = openFloor();
    run(w, 90, press(0, 127));
    expect(b.vx).toBeGreaterThan(1.4);
    expect(b.vx).toBeLessThan(2);
  });

  it('bends a slide', () => {
    const { w, b } = openFloor();
    b.vx = 4;
    run(w, 60, press(0, 0, 127));
    expect(b.vy).toBeGreaterThan(0.8);
  });

  it('never stops a slide any sooner than doing nothing', () => {
    const a = openFloor();
    const c = openFloor();
    a.b.vx = c.b.vx = 4;
    run(a.w, 120, press(0, -127));
    run(c.w, 120);
    expect(speed(a.b)).toBeCloseTo(speed(c.b), 9);
  });

  it('gets you out of honey', () => {
    const { w, b } = openFloor(Surface.Honey);
    run(w, 120, press(0, 127));
    expect(b.x).toBeGreaterThan(80.6);
  });
});

describe('shove and throw', () => {
  it('sends you the other way, further from heavier things', () => {
    const kick = (kind: Parameters<typeof addBody>[1]) => {
      const { w, b } = openFloor();
      const t = addBody(w, kind, 80.9 + (kind === 'wall' ? 1 : 0), 10);
      shove(w);
      expect(b.vx).toBeLessThan(0);
      if (t.mass > 0) {
        expect(t.vx).toBeGreaterThan(0);
        expect(t.vx * t.mass + b.vx * b.mass).toBeCloseTo(0, 0);
      }
      return -b.vx;
    };
    const speeds = (['cake', 'chair', 'plant', 'table', 'wall'] as const).map(kick);
    expect(speeds).toEqual([...speeds].sort((x, y) => x - y));
    expect(speeds[4]).toBeCloseTo(5, 1);
  });

  it('throwing sends you the other way', () => {
    const { w, b } = openFloor();
    const plant = addBody(w, 'plant', 80.7, 10);
    run(w, 1, press(Grab));
    run(w, 1);
    shove(w);
    expect(b.vx).toBeLessThan(-2);
    expect(plant.vx).toBeGreaterThan(4);
  });

  it('gives the same push whatever speed you arrive at', () => {
    const leave = (arrive: number) => {
      const { w, b } = openFloor();
      addBody(w, 'wall', 84, 10);
      b.x = 82.4 - arrive * (32 / 60) * 0.9;
      run(w, 31, press(Shove));
      b.x = 82.4;
      b.vx = arrive;
      run(w, 1);
      return b.vx;
    };
    expect(leave(3)).toBeCloseTo(leave(0), 9);
  });

  it('pushes two players apart equally', () => {
    const { w, b } = openFloor();
    const other = w.bodies[addPlayer(w, 81, 10, LEFT).body];
    shove(w);
    expect(b.vx).toBeCloseTo(-other.vx, 6);
  });

  it('a stranded player can throw their socks, and then slides less', () => {
    const { w, p, b } = openFloor();
    shove(w);
    expect(p.socks).toBe(1);
    expect(b.vx).toBeLessThan(-1);
    settle(w);
    shove(w);
    shove(w);
    expect(p.socks).toBe(0);
    settle(w);
    const from = b.x;
    b.vx = -4;
    settle(w);
    expect(from - b.x).toBeLessThan((16 / 2 / 9.81 / FRICTION[0]) * 0.5);
  });

  it('a hard shove makes a rival drop what they carry', () => {
    const { w } = openFloor();
    const rival = addPlayer(w, 81, 10, RIGHT);
    addBody(w, 'plate', 81.6, 10);
    run(w, 1, press(Grab), 1);
    expect(rival.carrying).toBeGreaterThanOrEqual(0);
    shove(w);
    expect(rival.carrying).toBe(-1);
  });
});

describe('grab', () => {
  it('stops you against a wall', () => {
    const { w, b } = openFloor();
    addBody(w, 'wall', 82, 9, { hx: 6, hy: 0.4 });
    b.vx = 4;
    run(w, 70, press(Grab));
    expect(speed(b)).toBeLessThan(0.05);
    expect(b.x).toBeLessThan(81.5);
  });

  it('swings you round a post', () => {
    const { w, b } = openFloor();
    addBody(w, 'column', 81, 10.9);
    b.vx = 4;
    let turned = false;
    for (let i = 0; i < 90; i++) {
      run(w, 1, press(Grab));
      if (b.vx < -2.5) turned = true;
    }
    expect(turned).toBe(true);
    expect(speed(b)).toBeGreaterThan(2.7);
  });

  it('brings loose furniture along', () => {
    const { w, b } = openFloor();
    const table = addBody(w, 'table', 81.2, 10);
    b.vx = -3;
    run(w, 60, press(Grab));
    expect(table.vx).toBeLessThan(-0.8);
    expect(Math.abs(table.vx - b.vx)).toBeLessThan(0.3);
  });

  it('holds a chain of players from a column', () => {
    const { w, b } = openFloor();
    addBody(w, 'column', 79.2, 10);
    const second = addPlayer(w, 81, 10, LEFT);
    const hold = [press(Grab), press(Grab)];
    b.x = 79.9;
    const s = w.bodies[second.body];
    s.x = 80.9;
    w.players[0].facing = LEFT;
    for (let i = 0; i < 5; i++) stepWorld(w, hold);
    s.vx = 2;
    for (let i = 0; i < 60; i++) stepWorld(w, hold);
    expect(s.x).toBeLessThan(81.4);
    stepWorld(w, hold);
    s.vx = 2;
    for (let i = 0; i < 60; i++) stepWorld(w, [NO_INPUT, press(Grab)]);
    expect(s.x).toBeGreaterThan(81.3);
  });
});

describe('flop', () => {
  it('slides further than standing', () => {
    const { w, b } = openFloor();
    b.vx = 4;
    run(w, 1, press(Flop));
    for (let i = 0; i < 1200 && speed(b) > 0; i++) run(w, 1, press(Flop));
    expect(b.x - 80).toBeGreaterThan(25);
  });

  it('goes under a table that stops someone standing', () => {
    for (const down of [true, false]) {
      const { w, b } = openFloor();
      addBody(w, 'table', 83, 10);
      b.vx = 4;
      run(w, 120, press(down ? Flop : 0));
      if (down) expect(b.x).toBeGreaterThan(84);
      else expect(b.x).toBeLessThan(83);
    }
  });

  it('takes a second to get up', () => {
    const { w, p } = openFloor();
    run(w, 1, press(Flop));
    run(w, 24);
    expect(p.pose).toBe(2);
    run(w, 58);
    expect(p.pose).toBe(2);
    run(w, 4);
    expect(p.pose).toBe(0);
  });
});

it('nobody leaves the room, whatever they press', () => {
  const w = buildMap(restaurant);
  restaurant.spawns.forEach((s) => addPlayer(w, s.x, s.y, s.facing));
  let seed = 7;
  const next = () => (seed = (seed * 48271) % 2147483647) / 2147483647;
  let inputs = w.players.map(() => NO_INPUT);
  for (let t = 0; t < 60 * 90; t++) {
    if (t % 20 === 0)
      inputs = w.players.map(() => ({
        x: Math.round(next() * 254 - 127),
        y: Math.round(next() * 254 - 127),
        buttons: Math.floor(next() * 8),
      }));
    stepWorld(w, inputs);
    for (const b of w.bodies) {
      if (!b.alive || b.mass === 0) continue;
      if (!(b.x > -0.2 && b.x < 14.2 && b.y > -0.2 && b.y < 10.2 && b.z >= 0 && b.z < 4))
        throw new Error(`${b.kind} got out at tick ${t}: ${b.x}, ${b.y}, ${b.z}`);
    }
  }
});
