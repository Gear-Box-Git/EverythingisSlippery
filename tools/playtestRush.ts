/**
 * Plays whole rounds of Dinner Rush with imperfect test players, to tune
 * src/modes/dinnerRush/tuning.ts by. Run it with
 * `npx tsx tools/playtestRush.ts <players> <rounds> <first seed>`.
 * Each player piles up a different number of dishes, to see whether greed pays.
 */
import { HATCH } from '../src/maps/dinnerRush';
import { dinnerRush } from '../src/modes/dinnerRush';
import { rush } from '../src/modes/dinnerRush/state';
import { HATCH_DISHES } from '../src/modes/dinnerRush/tuning';
import { startMode, stepMode } from '../src/modes/run';
import { notchOf, pileOf, planPush } from '../src/sim/moves';
import { forecast } from '../src/sim/predict';
import { SHOVE, Surface } from '../src/sim/tuning';
import { Button, type Input, NO_INPUT, Pose, type World, cloneWorld } from '../src/sim/world';

let seed = 1;
const chance = () => (seed = (seed * 48271) % 2147483647) / 2147483647;
const bell = () => chance() + chance() + chance() - 1.5;
const AIM_ERROR = 0.16;
const REACTION = 14;

const stick = (a: number, buttons = 0): Input => ({ x: Math.round(Math.cos(a) * 127), y: Math.round(Math.sin(a) * 127), buttons });

interface Spot {
  x: number;
  y: number;
}

/** The best push from here: try some on a copy, as a player does by watching the line. */
function choosePush(w: World, i: number, to: Spot, notches: number[]) {
  let best: { aim: number; notch: number; miss: number } | null = null;
  for (let a = 0; a < 20; a++) {
    const aim = (a / 20) * Math.PI * 2;
    const c = cloneWorld(w);
    c.players[i].facing = aim;
    c.players[i].gripping = -1;
    const push = planPush(c, i, 1).type;
    if (push === 'none' || (push === 'throw' && pileOf(w, i).length)) continue;
    for (const notch of notches) {
      c.players[i].charge = SHOVE.notchTicks[notch - 1];
      const { points } = forecast(c, i, 150).me;
      let miss = Infinity;
      for (let k = 0; k < points.length; k += 2) miss = Math.min(miss, Math.hypot(points[k] - to.x, points[k + 1] - to.y) + k * 0.002);
      if (!best || miss < best.miss) best = { aim, notch, miss };
    }
  }
  return best;
}

export class Waiter {
  wait = 0;
  plan: { aim: number; notch: number } | null = null;
  want = 0;
  loadingFor = 0;
  stuck = 0;
  constructor(readonly greed: number) {}

  /** Where to go, and whether to hang on there. */
  goal(w: World, i: number): Spot & { hatch: boolean } {
    const m = rush(w);
    const b = w.bodies[w.players[i].body];
    const pile = pileOf(w, i);
    const wanted = m.table
      .map((id, t) => ({ t, b: w.bodies[id], dish: m.want[t] - 1, still: m.still[t], due: m.due[t] }))
      .filter((o) => o.dish >= 0 && o.due > 240);
    const has = (dish: number) => pile.filter((d) => d.kind === (['burger', 'jelly', 'cake'] as const)[dish]).length;
    const ready = wanted.filter((o) => has(o.dish) > 0);
    const far = (o: { b: Spot }) => Math.hypot(o.b.x - b.x, o.b.y - b.y);
    if (ready.length && this.loadingFor === 0) {
      const t = ready.sort((p, q) => far(p) - far(q))[0];
      return { x: t.b.x, y: t.b.y, hatch: false };
    }
    if (!wanted.length) return { x: HATCH.x, y: 0.4, hatch: true };
    // A free place at the hatch for something that is wanted, nearest first.
    const taken = (x: number) => w.players.some((o, k) => k !== i && w.bodies[o.body].y < 1.4 && Math.abs(w.bodies[o.body].x - x) < 0.5);
    const slots = HATCH_DISHES.map((d, s) => ({ x: HATCH.x + (s - 1.5) * HATCH.slot, order: wanted.find((o) => o.dish === d) }))
      .filter((s) => s.order)
      .sort((p, q) => Math.abs(p.x - b.x) + (taken(p.x) ? 3 : 0) - Math.abs(q.x - b.x) - (taken(q.x) ? 3 : 0));
    this.want = Math.min(9, pile.length + Math.max(this.greed, 1));
    return { x: slots[0].x, y: 0.4, hatch: true };
  }

  act(w: World, i: number): Input {
    const p = w.players[i];
    const b = w.bodies[p.body];
    if (p.pose !== Pose.Up) {
      this.plan = null;
      this.loadingFor = 0;
      return NO_INPUT;
    }
    const pile = pileOf(w, i).length;
    if (this.loadingFor > 0 && b.y < 1.05 && pile < this.want && this.loadingFor++ < 300) return stick(-Math.PI / 2, Button.Grab);
    this.loadingFor = 0;
    const to = this.goal(w, i);
    const d = Math.hypot(to.x - b.x, to.y - b.y);
    const toward = Math.atan2(to.y - b.y, to.x - b.x);
    if (this.plan) {
      if (notchOf(p) < this.plan.notch || p.charge <= 12) return stick(this.plan.aim, Button.Shove);
      this.plan = null;
      this.wait = REACTION * 2;
      return NO_INPUT;
    }
    if (to.hatch && Math.abs(to.x - b.x) < 0.4 && b.y < 1.05 && pile < 9) {
      this.loadingFor = 1;
      return stick(-Math.PI / 2, Button.Grab);
    }
    if (this.wait-- > 0) return stick(toward);
    this.wait = REACTION;
    const speed = Math.hypot(b.vx, b.vy);
    // Nobody waits politely for long.
    this.stuck = speed < 0.4 ? this.stuck + 1 : 0;
    if (this.stuck > 6) {
      this.stuck = 0;
      this.plan = { aim: toward + Math.PI + bell(), notch: 3 };
      return stick(this.plan.aim, Button.Shove);
    }
    const right = d < 1.2 || (speed > 1.2 && (b.vx * Math.cos(toward) + b.vy * Math.sin(toward)) / speed > 0.85);
    const best = right ? null : choosePush(w, i, to, pile > 4 ? [1, 2] : [1, 2, 3]);
    if (best && best.miss < d * 0.6) {
      this.plan = { aim: best.aim + bell() * AIM_ERROR, notch: best.notch };
      return stick(this.plan.aim, Button.Shove);
    }
    return stick(toward);
  }
}

if (process.argv[1]?.endsWith('playtestRush.ts')) main();

function main(): void {
const [crowd = 4, rounds = 3, first = 1] = process.argv.slice(2).map(Number);
const sum: Record<string, number> = {};
const add = (k: string, n = 1) => (sum[k] = (sum[k] ?? 0) + n);
const byGreed: Record<number, number[]> = {};
const messy: number[] = [];
const scores: number[] = [];
let ms = 0;
for (let r = first; r < first + rounds; r++) {
  seed = 7 + r * 977;
  const w = startMode(dinnerRush, crowd, { round: 0, seed: r, grippy: -1, countIn: 0 });
  const bots = w.players.map((_, i) => new Waiter(1 + ((i + r) % 5) * 2));
  let firstDrop = 0;
  while (!dinnerRush.result(w)) {
    const inputs = bots.map((x, i) => x.act(w, i));
    const t0 = performance.now();
    stepMode(dinnerRush, w, inputs);
    ms += performance.now() - t0;
    for (const e of w.events) {
      if (e.type === 'cue') add(e.cue);
      else if (e.type === 'knock') add('knock');
      if (e.type === 'cue' && e.cue === 'smash' && !firstDrop) firstDrop = w.tick / 60;
    }
  }
  const result = dinnerRush.result(w)!.scores;
  result.forEach((s, i) => (byGreed[bots[i].greed] ??= []).push(s));
  scores.push(...result);
  messy.push(w.floor.cells.filter((c) => c === Surface.Butter).length / w.floor.cells.length);
  console.log(`seed ${r}: scores ${result.join(' ')}, first drop at ${firstDrop.toFixed(0)} s, butter on ${(messy[messy.length - 1] * 100).toFixed(0)}% of the floor, ${w.bodies.length} bodies`);
}
const mean = (a: number[]) => a.reduce((s, x) => s + x, 0) / a.length;
console.log(`\n${crowd} playing, per round:`);
for (const [k, n] of Object.entries(sum)) console.log(`  ${k.padEnd(12)} ${(n / rounds).toFixed(1)}`);
console.log(`  mean score ${mean(scores).toFixed(1)}; by pile size: ${Object.entries(byGreed).map(([g, s]) => `${g}: ${mean(s).toFixed(1)}`).join(', ')}`);
console.log(`  one tick takes ${(ms / rounds / 5400).toFixed(3)} ms`);
}
