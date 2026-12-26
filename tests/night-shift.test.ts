import { describe, expect, it } from 'vitest';
import { BEAMS, COLUMNS, DUCK_PLACES } from '../src/maps/museum';
import { FIRST_ROUND } from '../src/modes/mode';
import { beamLit, inWindow, nightShift } from '../src/modes/night-shift';
import { MUSEUM, state, ticks } from '../src/modes/night-shift/state';
import { ALARM, EVENTS, POINTS, PULL, ROUND_SECONDS } from '../src/modes/night-shift/tuning';
import { startMode, stepMode } from '../src/modes/run';
import { GRAB } from '../src/sim/tuning';
import { type Input, NO_INPUT, type World, cloneWorld, hashWorld } from '../src/sim/world';
import { Thief, reseed } from '../tools/night-shift-thief';
import { Flop, Grab, press } from './helpers';

const start = (players = 3, seed = 1) => startMode(nightShift, players, { ...FIRST_ROUND, seed });
const step = (w: World, n: number, inputs: Input[] = []) => {
  for (let i = 0; i < n; i++) stepMode(nightShift, w, w.players.map((_, k) => inputs[k] ?? NO_INPUT));
};
const body = (w: World, player: number) => w.bodies[w.players[player].body];
const cues = (w: World) => w.events.flatMap((e) => (e.type === 'cue' ? [e.cue] : []));
/** Out of everyone's way. */
const benchGuard = (w: World) => {
  const g = w.bodies[state(w).guard];
  g.x = 15;
  g.y = 6;
  g.mass = 0;
};

/** Stands a chain between the nearest column and the duck, `spare` links short of the full one. */
function chain(w: World, short = 0): Input[] {
  benchGuard(w);
  const s = state(w);
  const duck = w.bodies[s.duck];
  const [cx, cy] = [...COLUMNS].filter(([x]) => s.need < 4 || x < 8).sort((a, b) => Math.hypot(a[0] - duck.x, a[1] - duck.y) - Math.hypot(b[0] - duck.x, b[1] - duck.y))[0];
  const d = Math.hypot(duck.x - cx, duck.y - cy);
  const ux = (duck.x - cx) / d;
  const uy = (duck.y - cy) / d;
  const gap = (d - 1.05) / s.need;
  for (let i = 0; i < s.need - short; i++) {
    const b = body(w, i);
    b.x = cx + ux * gap * (i + 1);
    b.y = cy + uy * gap * (i + 1);
    w.players[i].facing = Math.atan2(-uy, -ux);
  }
  return Array.from({ length: s.need - short }, () => press(Grab));
}

describe('the chain', () => {
  it.each([2, 3, 4, 5])('of %i thieves gets the duck loose', (players) => {
    const w = start(players);
    const hold = chain(w);
    step(w, 5, hold);
    expect(state(w).links).toBe(state(w).need);
    step(w, ticks(PULL.seconds) + 10, hold);
    expect(state(w).mounted).toBe(0);
    expect(w.players.some((p) => p.carrying === state(w).duck)).toBe(true);
  });

  it('is needed in full: every place is out of reach for one thief fewer', () => {
    const arm = 0.38 + 0.38 + GRAB.reach;
    for (const need of [2, 3, 4] as const)
      for (const [x, y] of DUCK_PLACES[need]) {
        const columns = need === 4 ? COLUMNS.slice(0, 2) : COLUMNS;
        const near = Math.min(...columns.map(([cx, cy]) => Math.hypot(cx - x, cy - y)));
        expect(near).toBeGreaterThan(arm * (need - 1) + PULL.reach);
        expect(near).toBeLessThan(arm * need + PULL.reach);
      }
  });

  it('stretches out when everyone joined hands too close together', () => {
    const w = start(2);
    const hold = chain(w);
    const duck = w.bodies[state(w).duck];
    const [cx, cy] = COLUMNS[0];
    const aim = Math.atan2(duck.y - cy, duck.x - cx);
    for (const i of [0, 1]) Object.assign(body(w, i), { x: cx + Math.cos(aim) * 0.88 * (i + 1), y: cy + Math.sin(aim) * 0.88 * (i + 1) });
    step(w, 5, hold);
    expect(state(w)).toMatchObject({ links: 2, pull: 0 });
    const out = press(Grab, Math.round(Math.cos(aim) * 127), Math.round(Math.sin(aim) * 127));
    step(w, 400, [out, out]);
    expect(state(w).mounted).toBe(0);
  });

  it('does not work without a column', () => {
    const w = start(3);
    chain(w);
    const [, second, third] = chain(w);
    step(w, 240, [NO_INPUT, second, third]);
    expect(state(w).mounted).toBe(1);
  });

  it('throws off everyone beyond the hand that lets go', () => {
    const w = start(3);
    const hold = chain(w);
    step(w, 40, hold);
    expect(state(w).pull).toBeGreaterThan(20);
    step(w, 1, [hold[0], NO_INPUT, hold[2]]);
    expect(cues(w)).toContain('ns-snap');
    const speed = (i: number) => Math.hypot(body(w, i).vx, body(w, i).vy);
    expect(speed(0)).toBeLessThan(1);
    expect(speed(1)).toBeGreaterThan(2);
    expect(speed(2)).toBeGreaterThan(2);
  });
});

describe('the heist', () => {
  it('scores for the whole team when the duck goes out of the window', () => {
    const w = start(3);
    const s = state(w);
    const duck = w.bodies[s.duck];
    s.mounted = 0;
    Object.assign(duck, { heldBy: -1, support: -1, x: 1, y: 9, z: 0 });
    expect(inWindow(duck)).toBe(true);
    step(w, 1);
    expect(s.loot).toBe(POINTS.duck);
    step(w, ticks(PULL.nextDuck) + 1);
    expect(duck).toMatchObject({ alive: true, heldBy: MUSEUM });
    step(w, ticks(ROUND_SECONDS));
    expect(nightShift.result(w)).toMatchObject({ won: true, scores: [500, 500, 500] });
  });

  it('is lost, for everyone, without a duck', () => {
    const w = start(2);
    step(w, ticks(ROUND_SECONDS) - 1);
    expect(nightShift.result(w)).toBeNull();
    step(w, 1);
    expect(nightShift.result(w)).toMatchObject({ won: false, scores: [0, 0] });
  });

  it('lets you take a vase from its plinth by reaching for it', () => {
    const w = start(2);
    const vase = w.bodies.find((b) => b.kind === 'vase' && b.x < 8)!;
    Object.assign(body(w, 0), { x: vase.x, y: vase.y + 0.95 });
    w.players[0].facing = -Math.PI / 2;
    step(w, 3, [press(Grab)]);
    expect(w.players[0].carrying).toBe(vase.id);
  });
});

describe('the lasers', () => {
  const beam = BEAMS[0];
  const cross = (buttons: number) => {
    const w = start(2);
    Object.assign(body(w, 0), { x: beam.x - 1.2, y: 5.5, vx: 3 });
    step(w, 50, [press(buttons)]);
    expect(body(w, 0).x).toBeGreaterThan(beam.x + 0.3);
    return state(w).alarm;
  };
  it('catch people standing up, and miss people lying down', () => {
    expect(cross(0)).toBeGreaterThan(ALARM.laser - 2);
    expect(cross(Flop)).toBe(0);
  });

  it('blink, except the single beams', () => {
    const w = start(2);
    const seen = BEAMS.map(() => new Set<boolean>());
    for (let i = 0; i < 400; i++) {
      step(w, 1);
      BEAMS.forEach((b, k) => seen[k].add(beamLit(state(w), b)));
    }
    expect(seen.map((s) => s.size)).toEqual([1, 2, 1, 2, 1, 1]);
  });

  it('bring a lockdown at full alarm, which puts the duck back', () => {
    const w = start(3);
    const hold = chain(w);
    step(w, 5, hold);
    step(w, ticks(PULL.seconds) + 10, hold);
    expect(state(w).mounted).toBe(0);
    state(w).alarm = 100;
    step(w, 1);
    expect(state(w)).toMatchObject({ mounted: 1, stage: 2 });
    expect(w.players.every((p) => p.carrying < 0)).toBe(true);
    step(w, ticks(ALARM.lockdownSeconds) + 1);
    expect(state(w).lockdown).toBe(0);
  });
});

describe('the round', () => {
  it('sends the floor polisher across clear floor', () => {
    for (let seed = 1; seed < 12; seed++) {
      const w = start(3 + (seed % 3), seed);
      step(w, ticks(EVENTS.polisher));
      const p = w.bodies.find((b) => b.kind === 'polisher' && b.alive)!;
      const fixed = w.bodies.filter((b) => b.alive && b.mass === 0 && b.kind !== 'wall' && b !== p);
      expect(Math.min(...fixed.map((b) => Math.abs(b.y - p.y) - b.hy))).toBeGreaterThan(p.r);
    }
  });

  it.each([2, 3, 4, 5])('is the same every time with the same controls, for %i', (players) => {
    reseed(5);
    const w = start(players, 7);
    const team = w.players.map(() => new Thief(0.8));
    const log: Input[][] = [];
    let saved: World | null = null;
    for (let t = 0; t < ticks(ROUND_SECONDS); t++) {
      if (t === 2500) saved = cloneWorld(w);
      const inputs = team.map((x, i) => x.act(w, i));
      log.push(inputs);
      stepMode(nightShift, w, inputs);
    }
    const again = start(players, 7);
    log.forEach((i) => stepMode(nightShift, again, i));
    log.slice(2500).forEach((i) => stepMode(nightShift, saved!, i));
    expect(hashWorld(again)).toBe(hashWorld(w));
    expect(hashWorld(saved!)).toBe(hashWorld(w));
  });
});
