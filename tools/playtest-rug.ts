/**
 * Plays Last One on the Rug with imperfect test players and prints how it went,
 * to judge src/modes/rug/tuning.ts by. Run it with
 * `npx tsx tools/playtest-rug.ts <players> <rounds>`.
 */
import { fountainIn, isOnRug, lastOnTheRug } from '../src/modes/rug';
import { rugCues } from '../src/modes/rug/cues';
import { stateOf } from '../src/modes/rug/state';
import { FIRST_ROUND } from '../src/modes/mode';
import { startMode, stepMode } from '../src/modes/run';
import { closestPoint } from '../src/sim/collide';
import { notchOf, planPush } from '../src/sim/moves';
import { Button, type Input, NO_INPUT, Pose, type World } from '../src/sim/world';

let seed = 1;
const random = () => (seed = (seed * 48271) % 2147483647) / 2147483647;
const bell = () => random() + random() + random() - 1.5;
const AIM_ERROR = 0.18;

const stick = (a: number, buttons = 0, mag = 1): Input => ({
  x: Math.round(Math.cos(a) * 127 * mag),
  y: Math.round(Math.sin(a) * 127 * mag),
  buttons,
});

/**
 * Someone who has got the hang of it: get between a rival and the middle, shove
 * them out, and hurry back when off. `skill` runs from 0 to 1.
 */
class Tester {
  wait = 0;
  /** Ticks since the plan began. A fall or a new ride can undo the wind-up. */
  held = 0;
  plan: { aim: number; notch: number } | null = null;
  constructor(readonly skill: number) {}

  act(w: World, i: number): Input {
    const p = w.players[i];
    const b = w.bodies[p.body];
    const s = stateOf(w);
    if (!b.alive || p.pose !== Pose.Up) return (this.plan = null), NO_INPUT;
    const rug = w.bodies[s.rug];
    if (this.plan && this.held > 2 && p.charge < 0) return (this.plan = null), NO_INPUT;
    if (this.plan) {
      this.held++;
      if (notchOf(p) < this.plan.notch || p.charge < 6) return stick(this.plan.aim, Button.Shove);
      this.plan = null;
      this.wait = 12 + Math.floor(random() * 20 * (1.5 - this.skill));
      return NO_INPUT;
    }
    const home = Math.atan2(rug.y - b.y, rug.x - b.x);
    this.held = 0;
    if (this.wait-- > 0) return stick(home);

    if (!isOnRug(w, i)) {
      const q = closestPoint(rug, b.x, b.y);
      const d = Math.hypot(q.x - b.x, q.y - b.y);
      if (d < 1.4) return stick(home, Button.Grab);
      // Push off anything that sends them back.
      const back = home + Math.PI + bell() * AIM_ERROR;
      const probe = { ...p, facing: back };
      const saved = w.players[i];
      w.players[i] = probe;
      const push = planPush(w, i, 1);
      w.players[i] = saved;
      if (d > 1.5 && push.type === 'shove' && Math.hypot(b.vx, b.vy) < 1.5) this.plan = { aim: back, notch: d > 4 ? 3 : 2 };
      return stick(home);
    }

    // Shove whoever is in reach, if that sends them out and leaves room behind.
    let best: { aim: number; score: number; near: boolean } | null = null;
    w.players.forEach((_, k) => {
      const t = w.bodies[w.players[k].body];
      if (k === i || !t.alive) return;
      // Someone at the edge is worth keeping off, and pushing them sends you to the middle.
      const edge = closestPoint(rug, t.x, t.y);
      if (!isOnRug(w, k) && Math.hypot(edge.x - t.x, edge.y - t.y) > 0.6) return;
      const aim = Math.atan2(t.y - b.y, t.x - b.x);
      const d = Math.hypot(t.x - b.x, t.y - b.y);
      const out = (t.x - rug.x) * Math.cos(aim) + (t.y - rug.y) * Math.sin(aim);
      const mine = (b.x - rug.x) * -Math.cos(aim) + (b.y - rug.y) * -Math.sin(aim);
      const score = out - mine * 0.7 - d * 0.6;
      if (!best || score > best.score) best = { aim, score, near: d < 0.76 + 0.55 };
    });
    const t = best as { aim: number; score: number; near: boolean } | null;
    if (t?.near && (t.score > -0.6 || random() < 0.02)) {
      this.plan = { aim: t.aim + bell() * AIM_ERROR * (1.6 - this.skill), notch: random() < 0.6 ? 3 : 2 };
      return stick(this.plan.aim, Button.Shove);
    }
    const out = Math.hypot((b.x - rug.x) / rug.hx, (b.y - rug.y) / rug.hy);
    if (out > 0.55 || !t) return stick(home, 0, out > 0.2 ? 1 : 0);
    return stick(t.aim, 0, 0.8);
  }
}

const [crowd = 4, rounds = 8] = process.argv.slice(2).map(Number);
const count: Record<string, number> = {};
const lengths: number[] = [];
const byRank = Array.from({ length: crowd }, () => 0);
const totals: number[][] = [];
let lead = 0;
let decided = 0;
let rideStart = 0;
let shoves = 0;
let guess = 0;
let guesses = 0;
const longest: number[] = [];
for (let g = 0; g < rounds; g++) {
  seed = 77 + g * 991;
  const w = startMode(lastOnTheRug, crowd, { ...FIRST_ROUND, seed: g + 1 });
  // The last seat is always the weakest player, to see whether they get anything.
  const testers = w.players.map((_, i) => new Tester(1 - i / Math.max(1, crowd - 1)));
  let t = 0;
  rideStart = 0;
  const calls: [number, number][] = [];
  while (!lastOnTheRug.result(w) && t < 60 * 150) {
    t++;
    stepMode(lastOnTheRug, w, testers.map((x, i) => x.act(w, i)));
    shoves += w.events.filter((e) => e.type === 'shove').length;
    const s = stateOf(w);
    if (s.phase === 0 && s.since % 60 === 30) calls.push([s.clock, fountainIn(w)]);
    for (const c of rugCues(w)) {
      count[c.name] = (count[c.name] ?? 0) + 1;
      if (c.name === 'rug-ride-start') rideStart = s.clock;
      if (c.name === 'rug-ride-won' || c.name === 'rug-ride-shared' || c.name === 'rug-nobody') {
        lengths.push((s.clock - rideStart) / 60);
        if (s.aloneTicks < 180) for (const [at, said] of calls) if (at > s.clock - 240) (guesses++, (guess += Math.abs(said - (s.clock - at) / 60)));
        calls.length = 0;
      }
    }
  }
  longest.push(t / 60);
  const r = lastOnTheRug.result(w)!;
  totals.push(r.scores);
  r.scores.forEach((x, i) => (byRank[i] += x));
  const sorted = r.scores.slice().sort((a, b) => b - a);
  lead += sorted[0] - (sorted[1] ?? 0);
  if (sorted[0] > sorted[1]) decided++;
}
lengths.sort((a, b) => a - b);
const per = (n = 0) => (n / rounds).toFixed(1);
console.log(
  `${crowd} playing, ${rounds} rounds of ${per(lengths.length)} rides (${lengths[0].toFixed(1)} to ${lengths.at(-1)!.toFixed(1)} s, typically ${lengths[lengths.length >> 1].toFixed(1)}), longest round ${Math.max(...longest).toFixed(0)} s\n` +
    `  rides a round: won alone ${per(count['rug-ride-won'])}, shared ${per(count['rug-ride-shared'])}, nobody ${per(count['rug-nobody'])}\n` +
    `  per round: ${per(shoves)} shoves, ${per(count['rug-fell'])} falls, ${per(count['rug-climbed'])} climbs back, ${per(count['rug-splash'])} splashes\n` +
    `  points by seat, best player first: ${byRank.map((x) => per(x)).join('  ')}; winner leads by ${per(lead)}, clear winner in ${decided} of ${rounds}\n` +
    `  countdown is out by ${(guess / Math.max(1, guesses)).toFixed(2)} s in the last 4 s\n  ${totals.map((x) => x.join('-')).join('  ')}`,
);
