import { describe, expect, it } from 'vitest';
import { FOUNTAIN } from '../src/maps/lobby';
import { FIRST_ROUND } from '../src/modes/mode';
import { fountainIn, isHangingOn, isOnRug, lastOnTheRug as mode } from '../src/modes/rug';
import { rugCues } from '../src/modes/rug/cues';
import { Phase, stateOf } from '../src/modes/rug/state';
import { EVENTS, POINTS, RUG } from '../src/modes/rug/tuning';
import { startMode, stepMode } from '../src/modes/run';
import { closestPoint } from '../src/sim/collide';
import { LINE_STRIDE, forecast } from '../src/sim/predict';
import { Surface } from '../src/sim/tuning';
import { type Input, NO_INPUT, type World, cloneWorld, hashWorld } from '../src/sim/world';
import { Grab, Shove, press } from './helpers';

const start = (players: number, seed = 1) => startMode(mode, players, { ...FIRST_ROUND, seed });
const go = (w: World, ticks: number, inputs: Input[] = []) => {
  for (let i = 0; i < ticks; i++) stepMode(mode, w, inputs);
};
const bodyOf = (w: World, i: number) => w.bodies[w.players[i].body];
/** Moves a player somewhere, at rest. */
function put(w: World, i: number, x: number, y: number) {
  Object.assign(bodyOf(w, i), { x, y, z: 0, vx: 0, vy: 0 });
}
function untilRideEnds(w: World, inputs: Input[] = []) {
  const s = stateOf(w);
  for (let i = 0; i < 60 * 30 && s.phase === Phase.Ride; i++) stepMode(mode, w, inputs);
  expect(s.phase).toBe(Phase.Result);
}
/** Out of the way, in the front right corner. */
const away = (w: World, i: number) => put(w, i, 13 + i * 0.9, 8.6);

describe('a ride', () => {
  it.each([2, 3, 4, 5])('starts with all %i players standing on the rug and not touching', (n) => {
    const w = start(n, n * 7);
    for (let i = 0; i < n; i++) {
      expect(isOnRug(w, i)).toBe(true);
      for (let k = 0; k < i; k++) {
        const a = bodyOf(w, i);
        const b = bodyOf(w, k);
        expect(Math.hypot(a.x - b.x, a.y - b.y)).toBeGreaterThan(a.r + b.r);
      }
    }
  });

  it('reaches the fountain by itself, and those who share the rug get a little', () => {
    const w = start(3);
    untilRideEnds(w);
    expect(stateOf(w).since).toBe(0);
    expect(stateOf(w).clock).toBeGreaterThan(8 * 60);
    expect(stateOf(w).clock).toBeLessThan(16 * 60);
    expect(rugCues(w).some((c) => c.name === 'rug-ride-shared')).toBe(true);
  });

  it('is won by whoever is left alone on the rug', () => {
    const w = start(3);
    go(w, 60);
    away(w, 1);
    away(w, 2);
    untilRideEnds(w);
    expect(stateOf(w).score).toEqual([POINTS.alone, 0, 0]);
    expect(rugCues(w)).toContainEqual(expect.objectContaining({ name: 'rug-ride-won', player: 0 }));
  });

  it('gives nobody anything when the rug arrives empty', () => {
    const w = start(2);
    away(w, 0);
    away(w, 1);
    untilRideEnds(w);
    expect(stateOf(w).score).toEqual([0, 0]);
  });

  it('is not over while someone hangs on to the fringe, and they climb back on', () => {
    const w = start(2);
    go(w, 30);
    const rug = w.bodies[stateOf(w).rug];
    put(w, 1, rug.x, rug.y + rug.hy + 0.6);
    w.players[1].facing = -Math.PI / 2;
    let hung = false;
    let climbed = false;
    for (let i = 0; i < 150; i++) {
      stepMode(mode, w, [NO_INPUT, press(Grab)]);
      hung ||= isHangingOn(w, 1);
      climbed ||= hung && isOnRug(w, 1);
    }
    expect(hung).toBe(true);
    expect(climbed).toBe(true);
  });

  it('counts down to the fountain honestly', () => {
    const w = start(2);
    go(w, 60 * 6);
    const said = fountainIn(w);
    const from = stateOf(w).clock;
    untilRideEnds(w);
    expect(Math.abs((stateOf(w).clock - from) / 60 - said)).toBeLessThan(0.8);
  });
});

describe('the fountain', () => {
  function dunked() {
    const w = start(3);
    go(w, 30);
    put(w, 1, FOUNTAIN.x - 3, FOUNTAIN.y);
    put(w, 2, FOUNTAIN.x - 3.8, FOUNTAIN.y);
    w.players[2].facing = 0;
    go(w, 32, [NO_INPUT, NO_INPUT, press(Shove)]);
    go(w, 90);
    return w;
  }
  it('takes whoever is shoved into it out of the ride, and pays whoever shoved them', () => {
    const w = dunked();
    expect(stateOf(w).out).toEqual([0, 1, 0]);
    expect(bodyOf(w, 1).alive).toBe(false);
    expect(stateOf(w).score[2]).toBe(POINTS.dunk);
  });
  it('gives them back for the next ride', () => {
    const w = dunked();
    untilRideEnds(w);
    go(w, RUG.resultTicks + 1);
    expect(stateOf(w).ride).toBe(2);
    expect([0, 1, 2].every((i) => isOnRug(w, i))).toBe(true);
  });
});

describe('a round', () => {
  it('ends soon after 90 seconds with a score for everyone, and the slides stay repeatable', () => {
    const play = (w: World) => {
      let seed = 5;
      const next = () => (seed = (seed * 48271) % 2147483647) / 2147483647;
      let now: Input[] = [];
      for (let t = 0; t < 60 * 130 && !mode.result(w); t++) {
        if (t % 20 === 0)
          now = w.players.map(() => ({ x: Math.round(next() * 254 - 127), y: Math.round(next() * 254 - 127), buttons: Math.floor(next() * 8) }));
        stepMode(mode, w, now);
      }
      return w;
    };
    const a = play(start(5));
    expect(mode.result(a)?.scores).toHaveLength(5);
    expect(stateOf(a).clock).toBeGreaterThanOrEqual(RUG.roundTicks);
    expect(hashWorld(play(start(5)))).toBe(hashWorld(a));
  });

  it('can be rewound in the middle of a ride', () => {
    const w = start(4);
    go(w, 700);
    const saved = cloneWorld(w);
    go(w, 900, [press(Shove, 100, 0)]);
    go(saved, 900, [press(Shove, 100, 0)]);
    expect(hashWorld(saved)).toBe(hashWorld(w));
  });

  it('brings the lift, the foam and the polisher at their times', () => {
    const w = start(2);
    const seen: Record<string, number> = {};
    while (!mode.result(w)) {
      stepMode(mode, w, []);
      for (const c of rugCues(w)) seen[c.name + (c.name === 'rug-lift' ? c.value : '')] ??= stateOf(w).clock;
      if (stateOf(w).clock === EVENTS.roomService + 90) expect([...w.floor.cells]).toContain(Surface.Butter);
      if (stateOf(w).clock === EVENTS.bubbles + 5) expect([...w.floor.cells]).toContain(Surface.Suds);
      if (stateOf(w).clock === EVENTS.polisher + 60) expect(w.bodies.some((b) => b.kind === 'polisher' && b.alive)).toBe(true);
      // Nothing stops it, so its way has to be clear of everything fixed.
      const polisher = w.bodies.find((b) => b.kind === 'polisher' && b.alive);
      for (const b of w.bodies) {
        if (!polisher || !['fountain', 'column', 'receptionDesk'].includes(b.kind)) continue;
        const q = closestPoint(b, polisher.x, polisher.y);
        expect(q.inside ? 0 : Math.hypot(q.x - polisher.x, q.y - polisher.y)).toBeGreaterThan(polisher.r);
      }
    }
    expect(seen).toMatchObject({ 'rug-lift1': EVENTS.roomService, 'rug-lift2': EVENTS.luggage, 'rug-foam': EVENTS.bubbles, polisher: EVENTS.polisher });
  });

  it('gives the grippy sock to whoever is well behind, alone in last place', () => {
    const w = start(3);
    stateOf(w).score = [6, 4, 0];
    untilRideEnds(w);
    go(w, RUG.resultTicks + 1);
    expect(w.players.map((p) => p.grippy)).toEqual([0, 0, 1]);
  });

  it('shows a slide line that stays true for someone riding along', () => {
    const w = start(2);
    go(w, 200);
    const line = forecast(w, 0, 90).me.points;
    go(w, 60);
    const b = bodyOf(w, 0);
    const i = 60 / LINE_STRIDE;
    expect(Math.hypot(line[i * 2] - b.x, line[i * 2 + 1] - b.y)).toBeLessThan(0.12);
  });
});
