/**
 * Plays whole rounds of Dinner Rush with imperfect test players, to tune
 * src/modes/dinnerRush/tuning.ts by. Run it with
 * `npx tsx tools/playtestRush.ts <players> <rounds> <first seed>`.
 * Each player piles up a different number of dishes, to see whether greed pays.
 */
import { dinnerRush } from '../src/modes/dinnerRush';
import { startMode, stepMode } from '../src/modes/run';
import { Surface } from '../src/sim/tuning';
import { Waiter, reseed } from './rushBot';

const [crowd = 4, rounds = 3, first = 1] = process.argv.slice(2).map(Number);
const sum: Record<string, number> = {};
const add = (k: string, n = 1) => (sum[k] = (sum[k] ?? 0) + n);
const byGreed: Record<number, number[]> = {};
const messy: number[] = [];
const scores: number[] = [];
let ms = 0;
for (let r = first; r < first + rounds; r++) {
  reseed(7 + r * 977);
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
