import { describe, expect, it } from 'vitest';
import { SHOP } from '../src/maps/supermarket';
import { FIRST_ROUND } from '../src/modes/mode';
import { startMode, stepMode } from '../src/modes/run';
import { trolleyDerby as mode } from '../src/modes/trolleyDerby';
import { LEGS, metresToGo } from '../src/modes/trolleyDerby/course';
import { TIMES } from '../src/modes/trolleyDerby/events';
import { RULES, basketOf, derby, trolleyOf } from '../src/modes/trolleyDerby/rules';
import { itemsIn } from '../src/sim/ride';
import { type Input, NO_INPUT, type World, cloneWorld, hashWorld } from '../src/sim/world';
import { Grab, Shove, press } from './helpers';

const start = (players = 3) => startMode(mode, players, { ...FIRST_ROUND, seed: 5 });
const run = (w: World, ticks: number, input: Input = NO_INPUT) => {
  const cues: string[] = [];
  for (let i = 0; i < ticks; i++) {
    stepMode(mode, w, w.players.map((_, k) => (k === 0 ? input : NO_INPUT)));
    for (const e of w.events) if (e.type === 'cue') cues.push(e.cue);
  }
  return cues;
};
/** Puts player 0 and their trolley somewhere, at rest. */
function put(w: World, x: number, y: number): void {
  const t = trolleyOf(w, 0)!;
  Object.assign(t, { x, y, vx: 0, vy: 0, spin: 0 });
  run(w, 1);
}
function empty(w: World, left: number): void {
  for (const b of itemsIn(w, trolleyOf(w, 0)!.id).slice(left)) Object.assign(b, { alive: false, inside: -1 });
}
const FRONT = 11.4;
const MIDDLE = 6.7;

/** Takes player 0 round to the last leg. */
function lap(w: World): void {
  while (derby(w).leg[0] < LEGS - 1) {
    const leg = derby(w).leg[0] % 3;
    if (leg === 0) put(w, SHOP.gate + 0.5, FRONT);
    else if (leg === 1) put(w, SHOP.width - 2, MIDDLE);
    else put(w, 2, MIDDLE);
  }
  put(w, 6, FRONT);
}

describe('Trolley Derby', () => {
  it('starts everyone level, in a trolley with the same shopping', () => {
    const w = start(5);
    expect(new Set(derby(w).toGo).size).toBe(1);
    w.players.forEach((p, i) => {
      expect(p.riding).toBeGreaterThanOrEqual(0);
      expect(basketOf(w, i)).toBe(RULES.startItems);
    });
  });

  it('throwing a grocery backwards moves you forwards', () => {
    const w = start(1);
    put(w, 8, FRONT);
    const before = trolleyOf(w, 0)!.x;
    run(w, 34, press(Shove, -127));
    const cues = run(w, 40);
    expect(cues).toContain('td-boost');
    expect(basketOf(w, 0)).toBe(RULES.startItems - 1);
    expect(trolleyOf(w, 0)!.x).toBeGreaterThan(before + 0.4);
  });

  it('counts down the metres all the way round', () => {
    let last = Infinity;
    const way: [number, number, number][] = [];
    for (let leg = 0; leg < LEGS; leg++) {
      if (leg % 3 === 0) way.push([leg, 2.2, FRONT], [leg, 8, FRONT], [leg, SHOP.gate - 0.1, FRONT]);
      else if (leg % 3 === 1) way.push([leg, SHOP.gate + 1, FRONT], [leg, SHOP.width - 3, FRONT]);
      else way.push([leg, SHOP.width - 3, MIDDLE], [leg, 10, MIDDLE], [leg, 5, MIDDLE]);
    }
    for (const [leg, x, y] of way) {
      const m = metresToGo(leg, x, y);
      expect(m).toBeLessThan(last);
      last = m;
    }
  });

  it('turns back anyone with fewer than three items, and lets them through once they have three', () => {
    const w = start(2);
    lap(w);
    empty(w, 2);
    put(w, SHOP.gate + 1, SHOP.frontShelf + 0.8);
    expect(derby(w).done[0]).toBe(0);
    expect(derby(w).refused[0]).toBeGreaterThan(0);
    const cues = run(w, 60, press(Grab, 0, -127));
    expect(cues).toContain('td-restock');
    expect(derby(w).done[0]).toBeGreaterThan(0);
    expect(derby(w).kept[0]).toBe(3);
  });

  it('puts finishers ahead of everyone else, and takes time off for spare items', () => {
    const w = start(2);
    lap(w);
    put(w, SHOP.gate + 1, FRONT);
    const d = derby(w);
    expect(d.time[0]).toBe(d.done[0] - (RULES.startItems - RULES.needItems) * RULES.spareSeconds * 60);
    run(w, (RULES.secondsAfterFirst + 1) * 60);
    const r = mode.result(w)!;
    expect(r.scores[0]).toBeGreaterThan(r.scores[1]);
    expect(d.place).toEqual([1, 2]);
  });

  it('ends after 90 seconds even if nobody gets there', () => {
    const w = start(2);
    const cues = run(w, RULES.seconds * 60 - 1);
    expect(mode.result(w)).toBeNull();
    for (const c of ['cleanup', 'restock', 'freezers', 'polisher', 'last-orders']) expect(cues.filter((x) => x === c)).toHaveLength(1);
    run(w, 1);
    expect(mode.result(w)!.headline).toBe('Nobody reached the checkout');
  });

  it('gives the one grippy sock to someone who has fallen behind', () => {
    const w = start(3);
    put(w, 12, FRONT);
    run(w, TIMES.sockFrom * 60 + 2);
    expect(w.players.filter((p) => p.grippy)).toHaveLength(1);
    expect(w.players[0].grippy).toBe(0);
  });

  it('can be rewound and replayed exactly', () => {
    const w = start(4);
    let seed = 9;
    const next = () => (seed = (seed * 48271) % 2147483647) / 2147483647;
    const script = Array.from({ length: 60 }, () =>
      w.players.map(() => ({ x: Math.round(next() * 254 - 127), y: Math.round(next() * 254 - 127), buttons: Math.floor(next() * 8) })),
    );
    const play = (v: World, from: number, to: number) => {
      for (let k = from; k < to; k++) for (let t = 0; t < 30; t++) stepMode(mode, v, script[k]);
    };
    play(w, 0, 30);
    const saved = cloneWorld(w);
    play(w, 30, 60);
    play(saved, 30, 60);
    expect(hashWorld(saved)).toBe(hashWorld(w));
  });
});
