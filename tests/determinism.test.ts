import { readFileSync, readdirSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { practice } from '../src/modes/practice';
import { startMode } from '../src/modes/run';
import * as M from '../src/sim/math';
import { LINE_STRIDE, forecast } from '../src/sim/predict';
import { stepWorld } from '../src/sim/step';
import { type Input, type World, cloneWorld, hashWorld } from '../src/sim/world';
import { Shove, press } from './helpers';

function script(seed: number, players: number, ticks: number): Input[][] {
  const next = () => (seed = (seed * 48271) % 2147483647) / 2147483647;
  const out: Input[][] = [];
  let now: Input[] = [];
  for (let t = 0; t < ticks; t++) {
    if (t % 25 === 0)
      now = Array.from({ length: players }, () => ({
        x: Math.round(next() * 254 - 127),
        y: Math.round(next() * 254 - 127),
        buttons: Math.floor(next() * 8),
      }));
    out.push(now);
  }
  return out;
}
const play = (w: World, inputs: Input[][]) => inputs.forEach((i) => stepWorld(w, i));

describe('the same push always gives the same slide', () => {
  it('two full games with the same controls end in exactly the same state', () => {
    const a = startMode(practice, 5);
    const b = startMode(practice, 5);
    const inputs = script(3, 5, 1800);
    play(a, inputs);
    play(b, inputs);
    expect(hashWorld(a)).toBe(hashWorld(b));
  });

  it('a game can be rewound and replayed, which online play relies on', () => {
    const w = startMode(practice, 5);
    const inputs = script(11, 5, 900);
    play(w, inputs.slice(0, 600));
    const saved = cloneWorld(w);
    play(w, inputs.slice(600));
    play(saved, inputs.slice(600));
    expect(hashWorld(saved)).toBe(hashWorld(w));
  });

  it('small differences in the controls do change the fingerprint', () => {
    const a = startMode(practice, 2);
    const b = startMode(practice, 2);
    play(a, script(3, 2, 60));
    play(b, script(4, 2, 60));
    expect(hashWorld(a)).not.toBe(hashWorld(b));
  });
});

describe('the slide line', () => {
  it.each([0, 0.4, 1.2, 2, 2.9, -0.7, -1.5, -2.4])('is exactly where you go, aiming at %f', (facing) => {
    const w = startMode(practice, 3);
    const me = w.bodies[w.players[0].body];
    me.x = 6.6;
    me.y = 8.4;
    w.players[0].facing = facing;
    for (let i = 0; i < 32; i++) stepWorld(w, [press(Shove)]);
    const line = forecast(w, 0);
    for (let i = 1; i < line.me.points.length / 2; i++) {
      for (let k = 0; k < LINE_STRIDE; k++) stepWorld(w, []);
      expect([me.x, me.y]).toEqual([line.me.points[i * 2], line.me.points[i * 2 + 1]]);
    }
  });

  it('does not disturb the real game', () => {
    const w = startMode(practice, 3);
    play(w, script(5, 3, 200));
    const before = hashWorld(w);
    forecast(w, 0);
    expect(hashWorld(w)).toBe(before);
  });

  it('is quick enough to redraw for five players', () => {
    const w = startMode(practice, 5);
    play(w, script(9, 5, 300));
    forecast(w, 0);
    const t = performance.now();
    for (let i = 0; i < 20; i++) forecast(w, i % 5);
    expect((performance.now() - t) / 20).toBeLessThan(25);
  });
});

describe('simulation maths', () => {
  it('matches the real functions', () => {
    for (let a = -20; a < 20; a += 0.0137) {
      expect(M.sin(a)).toBeCloseTo(Math.sin(a), 7);
      expect(M.cos(a)).toBeCloseTo(Math.cos(a), 7);
      expect(M.atan2(M.sin(a), M.cos(a))).toBeCloseTo(Math.atan2(Math.sin(a), Math.cos(a)), 6);
    }
  });

  it('never uses a function that browsers round differently', () => {
    const banned = /Math\.(sin|cos|tan|asin|acos|atan2?|hypot|pow|exp|log\w*|cbrt|random)\b|\*\*|Date\.|performance\./;
    for (const dir of ['src/sim', 'src/modes', 'src/maps']) {
      for (const file of readdirSync(dir, { recursive: true, encoding: 'utf8' })) {
        if (!file.endsWith('.ts')) continue;
        const code = readFileSync(`${dir}/${file}`, 'utf8').replace(/\/\*[\s\S]*?\*\/|\/\/.*/g, '');
        expect(code.match(banned)?.[0], `${dir}/${file}`).toBeUndefined();
      }
    }
  });
});
