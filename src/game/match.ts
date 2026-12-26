import type { GameMode, RoundResult } from '../modes/mode';
import type { MatchPlan } from './session';

/**
 * The rules of a match: which rounds it has, what each is worth and who gets the
 * grippy sock. Only plain maths, so every computer online works out the same.
 */

/** The four that a mix is made of, in the order of the menu. */
export const MIX = ['dinner-rush', 'trolley-derby', 'night-shift', 'last-on-the-rug'];
export const ROUND_CHOICES = [1, 3, 4, 6];
export const COUNT_IN_TICKS = 180;

function shuffled<T>(list: readonly T[], next: () => number): T[] {
  const out = [...list];
  for (let i = out.length - 1; i > 0; i--) {
    const j = next() % (i + 1);
    [out[i], out[j]] = [out[j], out[i]];
  }
  return out;
}

/** `choice` is a mode id, or 'mix' for a shuffle in which nothing comes twice in a row. */
export function planRounds(choice: string, count: number, seed: number, available: readonly string[] = MIX): string[] {
  if (choice !== 'mix') return Array<string>(count).fill(choice);
  let s = (seed >>> 0) % 2147483647 || 1;
  const next = () => (s = (s * 48271) % 2147483647);
  const out: string[] = [];
  while (out.length < count) {
    const deal = shuffled(available, next);
    if (deal.length > 1 && deal[0] === out.at(-1)) deal.push(deal.shift()!);
    out.push(...deal);
  }
  return out.slice(0, count);
}

export const roundSeed = (plan: MatchPlan, round: number): number => (Math.imul(plan.seed ^ (round + 1), 0x9e3779b1) >>> 1) || 1;

/** Place of each player from 1. A tie shares the better place: 1, 1, 3. */
export const placesOf = (scores: readonly number[]): number[] => scores.map((s) => 1 + scores.filter((o) => o > s).length);

/**
 * What a round is worth: one point for everyone you beat, and one more for coming first.
 * A team that wins gets what a winner gets, each. Nobody scores for a room in which all came last.
 */
export function matchPoints(kind: GameMode['kind'], r: RoundResult): number[] {
  const n = r.scores.length;
  if (kind === 'lesson') return r.scores.map(() => 0);
  if (kind === 'team') return r.scores.map(() => (r.won ? n : 0));
  const best = Math.max(...r.scores);
  return r.scores.map((s) => {
    const beaten = r.scores.filter((o) => o < s).length;
    return beaten + (s === best && beaten > 0 ? 1 : 0);
  });
}

export interface Played {
  mode: string;
  kind: GameMode['kind'];
  result: RoundResult;
  points: number[];
}

export class Scoreboard {
  readonly rounds: Played[] = [];
  constructor(readonly players: number) {}

  add(mode: Pick<GameMode, 'id' | 'kind'>, result: RoundResult): Played {
    const played = { mode: mode.id, kind: mode.kind, result, points: matchPoints(mode.kind, result) };
    this.rounds.push(played);
    return played;
  }

  get totals(): number[] {
    return Array.from({ length: this.players }, (_, i) => this.rounds.reduce((n, r) => n + r.points[i], 0));
  }

  get places(): number[] {
    return placesOf(this.totals);
  }

  /**
   * Who starts the next round with the grippy sock: the one in last place. If two share
   * it, whoever did worse in the latest round where they differ. Nobody while all are level.
   */
  get grippy(): number {
    const totals = this.totals;
    const low = Math.min(...totals);
    if (!this.rounds.length || totals.every((t) => t === low)) return -1;
    let last = totals.flatMap((t, i) => (t === low ? [i] : []));
    for (const r of [...this.rounds].reverse()) {
      const worst = Math.min(...last.map((i) => r.result.scores[i]));
      last = last.filter((i) => r.result.scores[i] === worst);
    }
    return last.length === 1 ? last[0] : last[this.rounds.length % last.length];
  }

  /** True when every round was a team one, so the crew wins or loses together. */
  get team(): boolean {
    return this.rounds.length > 0 && this.rounds.every((r) => r.kind === 'team');
  }
}
