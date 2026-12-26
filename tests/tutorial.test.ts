import { describe, expect, it } from 'vitest';
import { startMode, stepMode } from '../src/modes/run';
import { GRACE_TICKS, PAUSE_TICKS, SKIP_TICKS, tutorial, tutorialState } from '../src/modes/tutorial';
import { DROPS, JETS, LESSON_COUNT, Lesson, Miss, SHOVE_SPOT, SHUFFLE_SPOT } from '../src/modes/tutorial/lessons';
import { Surface } from '../src/sim/tuning';
import { type Body, type Input, NO_INPUT, type World, cloneWorld, hashWorld } from '../src/sim/world';
import { Flop, Grab, Shove, press } from './helpers';

const start = (players = 1, lesson: number = Lesson.Shuffle) => {
  const w = startMode(tutorial, players);
  const s = tutorialState(w);
  // Through the real change of lesson, so that whatever it drops is dropped.
  if (lesson > 0) {
    s.lesson = lesson - 1;
    s.passed = PAUSE_TICKS;
    step(w, 1);
  }
  s.playing.fill(1);
  return { w, s, b: w.bodies[w.players[0].body] };
};
function step(w: World, ticks: number, ...inputs: Input[]): void {
  for (let i = 0; i < ticks; i++) stepMode(tutorial, w, w.players.map((_, k) => inputs[k] ?? NO_INPUT));
}
const put = (b: Body, x: number, y: number, vx = 0, vy = 0) => Object.assign(b, { x, y, vx, vy });

describe('the office tutorial', () => {
  it('passes the shuffle by walking to the ring', () => {
    const { w, s } = start();
    step(w, 60 * 6, press(0, -127, 0));
    expect(s.lesson).toBe(Lesson.Shove);
    expect(SHUFFLE_SPOT.x).toBeLessThan(2);
  });

  it('only counts the far ring after a shove', () => {
    const { w, s, b } = start(1, Lesson.Shove);
    put(b, SHOVE_SPOT.x, SHOVE_SPOT.y);
    step(w, 2);
    expect(s.done[0]).toBe(0);
    expect(s.miss[0]).toBe(Miss.NoPush);
    put(b, 0.5, SHOVE_SPOT.y);
    step(w, 35, press(Shove, -127, 0));
    step(w, 60 * 4);
    expect(s.lesson).toBe(Lesson.Grab);
  });

  it('wants a wall caught at speed', () => {
    const { w, s, b } = start(1, Lesson.Grab);
    put(b, 0.6, 6.3);
    step(w, 60, press(Grab, -127, 0));
    expect(s.miss[0]).toBe(Miss.SlowGrab);
    step(w, 2);
    put(b, 3, 6.3, -3, 0);
    step(w, 120, press(Grab, -127, 0));
    expect(s.done[0]).toBe(1);
  });

  it('passes a throw once it has carried you away', () => {
    const { w, s, b } = start(1, Lesson.Throw);
    put(b, 7, 6.2);
    put(w.bodies.find((o) => o.kind === 'plant')!, 6.2, 6.2);
    step(w, 5, press(Grab, -127, 0));
    step(w, 40, press(Shove, -127, 0));
    step(w, 3);
    expect(s.armed[0]).toBe(1);
    step(w, 90);
    expect(s.done[0]).toBe(1);
    expect(b.x).toBeGreaterThan(8.5);
  });

  it('passes a flop that comes out from under a desk', () => {
    const { w, s, b } = start(1, Lesson.Flop);
    put(b, 8.7, 4.9, 0, -3);
    step(w, 3, press(Flop, 0, -127));
    step(w, 100);
    expect(s.done[0]).toBe(1);
  });

  it('lays all three spills, even when the rug is in the way', () => {
    const w = startMode(tutorial, 1);
    const s = tutorialState(w);
    const honey = DROPS[2];
    put(w.bodies.find((o) => o.kind === 'rug')!, honey.x, honey.y);
    Object.assign(s, { lesson: Lesson.Flop, passed: PAUSE_TICKS });
    step(w, 120);
    DROPS.forEach((d, i) => expect(w.floor.at(d.x, s.dropY[i])).toBe([Surface.Butter, Surface.Suds, Surface.Honey][i]));
  });

  it('gives everyone an extinguisher and wants it used from a chair', () => {
    const { w, s, b } = start(5, Lesson.Jet);
    expect(w.bodies.filter((o) => o.kind === 'extinguisher')).toHaveLength(JETS.length);
    put(b, 3, 6.3);
    const chair = w.bodies.find((o) => o.kind === 'officeChair')!;
    put(chair, 4, 6.3);
    step(w, 120);
    put(w.bodies.find((o) => o.kind === 'extinguisher')!, 2.2, 6.3);
    step(w, 5, press(Grab, -127, 0));
    step(w, 5);
    step(w, 30, press(0, 127, 0));
    step(w, 3, press(Flop, 127, 0));
    expect(w.players[0].riding).toBe(chair.id);
    expect(w.players[0].carrying).toBeGreaterThanOrEqual(0);
    step(w, 70, press(Shove, 127, 0));
    expect(s.done[0]).toBe(1);
  });

  it('brings back an extinguisher that is stuck out of reach', () => {
    const { w } = start(1, Lesson.Jet);
    const jet = w.bodies.find((o) => o.kind === 'extinguisher')!;
    step(w, 120);
    put(jet, 0.15, 0.4);
    step(w, 60 * 20);
    expect(jet.x).toBeCloseTo(JETS[0][0], 0);
  });

  it('never waits for an empty seat, and not for ever for a slow player', () => {
    const { w, s } = start(3);
    s.playing = [1, 0, 1];
    s.done[0] = 1;
    s.first = 0;
    step(w, GRACE_TICKS - 5);
    expect(s.passed).toBe(-1);
    step(w, 10);
    expect(s.passed).toBeGreaterThanOrEqual(0);
  });

  it('skips a lesson when all three buttons are held, right through to the end', () => {
    const { w, s } = start();
    for (let k = 0; k < LESSON_COUNT; k++) {
      expect(tutorial.result(w)).toBeNull();
      step(w, SKIP_TICKS + 1, press(Shove | Grab | Flop));
      step(w, PAUSE_TICKS + 1);
    }
    expect(s.finished).toBe(1);
    expect(tutorial.result(w)?.scores).toEqual([0]);
  });

  it('gives the same result after a rewind', () => {
    const { w } = start(2, Lesson.Floors);
    step(w, 50);
    const copy = cloneWorld(w);
    for (const c of [w, copy]) step(c, 300, press(Shove, -127, 20), press(0, 90, 90));
    expect(hashWorld(copy)).toBe(hashWorld(w));
  });
});
