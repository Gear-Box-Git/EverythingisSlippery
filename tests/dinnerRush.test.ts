import { describe, expect, it } from 'vitest';
import { HATCH } from '../src/maps/dinnerRush';
import { dinnerRush } from '../src/modes/dinnerRush';
import { rush } from '../src/modes/dinnerRush/state';
import { RUSH } from '../src/modes/dinnerRush/tuning';
import { startMode, stepMode } from '../src/modes/run';
import { pileOf } from '../src/sim/moves';
import { type Input, NO_INPUT, type World, cloneWorld, hashWorld } from '../src/sim/world';
import { Flop, Grab, Shove, press } from './helpers';

const UP: Input = press(Grab, 0, -127);

function go(w: World, ticks: number, input: Input = NO_INPUT): string[] {
  const cues: string[] = [];
  for (let i = 0; i < ticks; i++) {
    stepMode(dinnerRush, w, [input]);
    for (const e of w.events) if (e.type === 'cue') cues.push(e.cue);
  }
  return cues;
}

/** Two players, the first of them at the hatch with `dishes` burgers on the tray, and no orders. */
function loaded(dishes: number) {
  const w = startMode(dinnerRush, 2);
  const b = w.bodies[w.players[0].body];
  Object.assign(b, { x: HATCH.dishes[0], y: 0.42 });
  for (let i = 0; i < 400 && pileOf(w, 0).length < dishes; i++) go(w, 1, UP);
  go(w, 90);
  const m = rush(w);
  m.want.fill(0);
  m.nextOrder = 99999;
  return { w, b, m };
}

function order(w: World, table: number, size: number): void {
  const m = rush(w);
  m.want[table] = 1;
  m.asked[table] = m.still[table] = size;
  m.due[table] = m.span[table] = 1200;
}

describe('Dinner Rush', () => {
  it('piles up what is in front of you for as long as you hold grab', () => {
    const { w, b } = loaded(4);
    expect(pileOf(w, 0).map((o) => o.kind)).toEqual(['burger', 'burger', 'burger', 'burger']);
    b.x = HATCH.dishes[1];
    for (let i = 0; i < 30; i++) go(w, 1, UP);
    expect(pileOf(w, 0)[4].kind).toBe('jelly');
  });

  it('never piles up more than the tray holds', () => {
    const { w } = loaded(9);
    go(w, 200, UP);
    expect(pileOf(w, 0)).toHaveLength(RUSH.mostDishes);
  });

  it('serves a table you slide past, and each dish of a trip earns more', () => {
    const { w, b, m } = loaded(3);
    order(w, 0, 3);
    const t = w.bodies[m.table[0]];
    Object.assign(b, { x: t.x, y: t.y - 1.3 });
    const cues = go(w, 40);
    expect(cues.filter((c) => c === 'serve')).toHaveLength(3);
    expect(cues).toContain('order-done');
    expect(m.score[0]).toBe(1 + 2 + 3);
    // The tray is put away, and weighs nothing any more.
    expect(w.players[0].carrying).toBe(-1);
    expect(b.mass).toBe(40);
  });

  it('gives nothing for food that a table did not ask for', () => {
    const { w, b, m } = loaded(2);
    order(w, 0, 2);
    m.want[0] = 3;
    const t = w.bodies[m.table[0]];
    Object.assign(b, { x: t.x, y: t.y - 1.3 });
    go(w, 60);
    expect(m.score[0]).toBe(0);
    expect(pileOf(w, 0)).toHaveLength(2);
  });

  it('a small pile survives your hardest push, and a tall one does not', () => {
    const left = (dishes: number) => {
      const { w } = loaded(dishes);
      go(w, 32, press(Shove, 0, -127));
      go(w, 45);
      return pileOf(w, 0).length;
    };
    expect(left(2)).toBe(2);
    expect(left(9)).toBeLessThan(6);
    expect(left(9)).toBeGreaterThan(1);
  });

  it('a dish thrown on to the right table counts', () => {
    const { w, b, m } = loaded(1);
    order(w, 3, 1);
    const t = w.bodies[m.table[3]];
    const dish = pileOf(w, 0)[0];
    go(w, 1, press(Flop));
    Object.assign(b, { x: 1, y: 9 });
    Object.assign(dish, { x: t.x, y: t.y + 0.2, z: 1.2, vx: 0, vy: 0, vz: 0 });
    go(w, 40);
    expect(m.score[0]).toBe(1);
  });

  it('dropped burgers leave butter, and are no good any more', () => {
    const { w, m } = loaded(4);
    order(w, 0, 4);
    expect(go(w, 60, press(Flop))).toContain('smash');
    expect(pileOf(w, 0)).toHaveLength(0);
    expect(m.score[0]).toBe(0);
    go(w, RUSH.litter + 200);
    expect(w.bodies.filter((o) => o.alive && o.kind === 'burger')).toHaveLength(0);
  });

  it('orders arrive, run low and run out', () => {
    const w = startMode(dinnerRush, 2);
    const cues = go(w, RUSH.orderTime + 5 * RUSH.orderTimePerDish + 200);
    for (const c of ['order-in', 'order-low', 'order-lost']) expect(cues).toContain(c);
  });

  it('lasts 90 seconds, with last orders and then the polisher near the end', () => {
    const w = startMode(dinnerRush, 3);
    go(w, 75 * 60);
    expect(w.bodies.some((o) => o.kind === 'polisher' && o.alive)).toBe(true);
    expect(dinnerRush.result(w)).toBeNull();
    go(w, 15 * 60);
    expect(dinnerRush.timeLeft(w)).toBe(0);
    expect(dinnerRush.result(w)!.scores).toEqual([0, 0, 0]);
  });

  it('can be rewound and replayed, and differs from seed to seed', () => {
    let n = 7;
    const next = () => (n = (n * 48271) % 2147483647) / 2147483647;
    const script = Array.from({ length: 2400 }, () => 0).map((_, i) => i);
    let now: Input[] = [];
    const inputs = script.map((i) => {
      if (i % 20 === 0) now = [0, 1, 2, 3].map(() => press(Math.floor(next() * 8), Math.round(next() * 254 - 127), Math.round(next() * 254 - 127)));
      return now;
    });
    const play = (w: World, from: number, to: number) => inputs.slice(from, to).forEach((i) => stepMode(dinnerRush, w, i));
    const w = startMode(dinnerRush, 4);
    play(w, 0, 1200);
    const copy = cloneWorld(w);
    play(w, 1200, 2400);
    play(copy, 1200, 2400);
    expect(hashWorld(copy)).toBe(hashWorld(w));
    const other = startMode(dinnerRush, 4, { round: 0, seed: 2, grippy: -1, countIn: 0 });
    play(other, 0, 1200);
    expect(rush(other).want).not.toEqual(rush(startAndPlay(inputs)).want);
  });
});

function startAndPlay(inputs: Input[][]): World {
  const w = startMode(dinnerRush, 4);
  inputs.slice(0, 1200).forEach((i) => stepMode(dinnerRush, w, i));
  return w;
}
