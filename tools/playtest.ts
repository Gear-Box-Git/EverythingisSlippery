/**
 * Plays the practice room with imperfect test players who try to reach a
 * chosen table, over and over. Prints how that goes, to judge changes in
 * src/sim/tuning.ts by. Run it with
 * `npm run playtest -- <players> <games> <first game>`. Give each run different first
 * games to share the work between terminals.
 */
import { practice } from '../src/modes/practice';
import { startMode } from '../src/modes/run';
import { closestPoint } from '../src/sim/collide';
import { notchOf, planPush } from '../src/sim/moves';
import { forecast } from '../src/sim/predict';
import { stepWorld } from '../src/sim/step';
import { SHOVE } from '../src/sim/tuning';
import { Button, type Input, NO_INPUT, Pose, type World, cloneWorld } from '../src/sim/world';

let seed = 1;
const random = () => (seed = (seed * 48271) % 2147483647) / 2147483647;
const bell = () => random() + random() + random() - 1.5;

/** How badly these players aim, in radians, and how slowly they react, in ticks. */
const AIM_ERROR = 0.1;
const REACTION = 14;

const gap = (w: World, i: number, body: number) => {
  const b = w.bodies[w.players[i].body];
  const q = closestPoint(w.bodies[body], b.x, b.y);
  return Math.hypot(q.x - b.x, q.y - b.y) - b.r;
};
const stick = (a: number, buttons = 0): Input => ({
  x: Math.round(Math.cos(a) * 127),
  y: Math.round(Math.sin(a) * 127),
  buttons,
});

/** The best push from here: try some on a copy, as a player does by watching the line. */
function choosePush(w: World, i: number, target: number): { aim: number; notch: number; miss: number } | null {
  let best: { aim: number; notch: number; miss: number } | null = null;
  const t = w.bodies[target];
  for (let a = 0; a < 20; a++) {
    const aim = (a / 20) * Math.PI * 2;
    const c = cloneWorld(w);
    c.players[i].facing = aim;
    if (planPush(c, i, 1).type === 'none') continue;
    for (const notch of [1, 2, 3]) {
      c.players[i].charge = SHOVE.notchTicks[notch - 1];
      const { points } = forecast(c, i, 170).me;
      let miss = Infinity;
      for (let k = 0; k < points.length; k += 2)
        miss = Math.min(miss, Math.hypot(points[k] - t.x, points[k + 1] - t.y) + k * 0.002);
      if (!best || miss < best.miss) best = { aim, notch, miss };
    }
  }
  return best;
}

class Tester {
  target = -1;
  since = 0;
  wait = 0;
  plan: { aim: number; notch: number } | null = null;
  times: number[] = [];
  gaveUp = 0;
  pushes = 0;

  act(w: World, i: number): Input {
    const p = w.players[i];
    const b = w.bodies[p.body];
    if (this.target < 0) this.pick(w, i);
    if (gap(w, i, this.target) < 0.45) {
      this.times.push(this.since / 60);
      this.pick(w, i);
    } else if (this.since > 60 * 25) {
      this.gaveUp++;
      this.pick(w, i);
    }
    this.since++;
    if (p.pose !== Pose.Up) {
      this.plan = null;
      return NO_INPUT;
    }
    const t = w.bodies[this.target];
    const toward = Math.atan2(t.y - b.y, t.x - b.x);
    if (this.plan) {
      const ready = notchOf(p) >= this.plan.notch && p.charge > 12;
      if (!ready) return stick(this.plan.aim, Button.Shove);
      this.plan = null;
      this.pushes++;
      this.wait = REACTION * 2;
      return NO_INPUT;
    }
    if (this.wait-- > 0) return stick(toward);
    this.wait = REACTION;
    // Leave a slide alone when it is already going the right way.
    const speed = Math.hypot(b.vx, b.vy);
    const right = speed > 1.3 && (b.vx * Math.cos(toward) + b.vy * Math.sin(toward)) / speed > 0.85;
    const best = right ? null : choosePush(w, i, this.target);
    if (best && best.miss < Math.hypot(t.x - b.x, t.y - b.y) * 0.6) {
      this.plan = { aim: best.aim + bell() * AIM_ERROR * 1.6, notch: best.notch };
      return stick(this.plan.aim, Button.Shove);
    }
    return stick(toward);
  }

  private pick(w: World, i: number): void {
    const far = w.bodies.filter((b) => b.kind === 'table' && gap(w, i, b.id) > 2.5);
    this.target = far[Math.floor(random() * far.length)].id;
    this.since = 0;
    this.plan = null;
  }
}

const [crowd = 1, games = 3, first = 0] = process.argv.slice(2).map(Number);
{
  const times: number[] = [];
  let gaveUp = 0;
  let pushes = 0;
  let knocks = 0;
  let still = 0;
  let speedSum = 0;
  let ticks = 0;
  let stranded = 0;
  for (let g = first; g < first + games; g++) {
    seed = 101 + g * 977;
    const w = startMode(practice, crowd);
    const testers = w.players.map(() => new Tester());
    for (let t = 0; t < 60 * 90; t++) {
      stepWorld(w, testers.map((x, i) => x.act(w, i)));
      knocks += w.events.filter((e) => e.type === 'knock').length;
      w.players.forEach((p, i) => {
        const b = w.bodies[p.body];
        const speed = Math.hypot(b.vx, b.vy);
        ticks++;
        speedSum += speed;
        if (speed < 0.1) still++;
        const near = w.bodies.some((o) => o.alive && o !== b && gap(w, i, o.id) < SHOVE.reach);
        if (!near && speed < 0.8) stranded++;
      });
    }
    for (const x of testers) {
      times.push(...x.times);
      gaveUp += x.gaveUp;
      pushes += x.pushes;
    }
  }
  times.sort((a, b) => a - b);
  const at = (k: number) => times[Math.floor(times.length * k)]?.toFixed(1);
  const minutes = ticks / 3600;
  console.log(
    `${crowd} playing: reached ${times.length} of ${times.length + gaveUp} tables, typically in ${at(0.5)} s (slowest tenth ${at(0.9)} s)\n` +
      `  per player per minute: ${(pushes / minutes).toFixed(1)} pushes, ${(knocks / minutes).toFixed(1)} knock-downs\n` +
      `  average speed ${(speedSum / ticks).toFixed(2)} m/s, still ${((still / ticks) * 100).toFixed(0)}%, stranded and slow ${((stranded / ticks) * 100).toFixed(0)}% of the time`,
  );
}
