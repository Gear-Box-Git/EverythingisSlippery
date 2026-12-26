import { describe, expect, it } from 'vitest';
import { MIX, Scoreboard, matchPoints, placesOf, planRounds, roundSeed } from '../src/game/match';
import type { GameMode, RoundResult } from '../src/modes/mode';
import { practice } from '../src/modes/practice';
import { startMode, stepMode } from '../src/modes/run';
import { Button, NO_INPUT, hashWorld } from '../src/sim/world';

const contest = { id: 'c', kind: 'contest' as const };
const team = { id: 't', kind: 'team' as const };
const r = (scores: number[], won?: boolean): RoundResult => ({ scores, won, headline: '' });

describe('the rounds of a match', () => {
  it('plays one mode as often as asked', () => expect(planRounds('dinner-rush', 3, 9)).toEqual(Array(3).fill('dinner-rush')));

  it('mixes all four once each, and never repeats one straight away', () => {
    for (let seed = 0; seed < 300; seed++) {
      const rounds = planRounds('mix', 6, seed);
      expect(new Set(rounds.slice(0, 4)).size).toBe(MIX.length);
      for (let i = 1; i < rounds.length; i++) expect(rounds[i]).not.toBe(rounds[i - 1]);
    }
    expect(planRounds('mix', 6, 5)).toEqual(planRounds('mix', 6, 5));
    expect(new Set(Array.from({ length: 50 }, (_, s) => planRounds('mix', 4, s).join())).size).toBeGreaterThan(10);
  });

  it('gives each round its own seed', () => {
    const plan = { rounds: [], seed: 1234 };
    expect(new Set(Array.from({ length: 20 }, (_, i) => roundSeed(plan, i))).size).toBe(20);
  });
});

describe('points', () => {
  it('shares places in a tie', () => expect(placesOf([4, 9, 9, 1])).toEqual([3, 1, 1, 4]));
  it('counts who you beat, and one more for the win', () => {
    expect(matchPoints('contest', r([5, 4, 3, 2, 1]))).toEqual([5, 3, 2, 1, 0]);
    expect(matchPoints('contest', r([1, 2]))).toEqual([0, 2]);
    expect(matchPoints('contest', r([7, 7, 2]))).toEqual([2, 2, 0]);
  });
  it('gives nothing when nobody beat anybody', () => expect(matchPoints('contest', r([0, 0, 0]))).toEqual([0, 0, 0]));
  it('pays a team together', () => {
    expect(matchPoints('team', r([3, 3, 3], true))).toEqual([3, 3, 3]);
    expect(matchPoints('team', r([3, 3, 3], false))).toEqual([0, 0, 0]);
  });
});

describe('the grippy sock', () => {
  it('goes to nobody before the first round, or while all are level', () => {
    const b = new Scoreboard(3);
    expect(b.grippy).toBe(-1);
    b.add(team, r([1, 1, 1], true));
    expect(b.grippy).toBe(-1);
  });
  it('goes to last place', () => {
    const b = new Scoreboard(3);
    b.add(contest, r([5, 1, 3]));
    expect(b.grippy).toBe(1);
    b.add(contest, r([1, 9, 3]));
    expect(b.totals).toEqual([3, 3, 2]);
    expect(b.grippy).toBe(2);
  });
  it('settles a shared last place by the latest round', () => {
    const b = new Scoreboard(3);
    b.add(contest, r([9, 1, 2]));
    b.add(contest, r([9, 2, 1]));
    expect(b.totals).toEqual([6, 1, 1]);
    expect(b.grippy).toBe(2);
  });
});

describe('the start and end of a round', () => {
  const mode: GameMode = {
    ...practice,
    setup: (w) => void (w.mode.t = 0),
    step: (w) => void (w.mode.t = (w.mode.t as number) + 1),
    result: (w) => ((w.mode.t as number) >= 30 ? { scores: [1], headline: 'Done' } : null),
  };
  const push = [{ x: 127, y: 0, buttons: Button.Shove }];

  it('holds everything still for the count-in', () => {
    const w = startMode(mode, 1, { round: 0, seed: 1, grippy: -1, countIn: 10 });
    const bodies = JSON.stringify(w.bodies);
    for (let i = 0; i < 10; i++) stepMode(mode, w, push);
    expect(JSON.stringify(w.bodies)).toBe(bodies);
    expect(w.mode.t).toBe(0);
    stepMode(mode, w, push);
    expect(w.mode.t).toBe(1);
  });

  it('ignores controls and the rules once it is over', () => {
    const end = () => {
      const w = startMode(mode, 1);
      for (let i = 0; i < 30; i++) stepMode(mode, w, push);
      return w;
    };
    const a = end();
    const b = end();
    for (let i = 0; i < 60; i++) {
      stepMode(mode, a, push);
      stepMode(mode, b, [NO_INPUT]);
    }
    expect(hashWorld(a)).toBe(hashWorld(b));
    expect(a.mode.t).toBe(30);
  });
});
