/**
 * Plays the office tutorial with beginners who aim badly, react slowly and only
 * do what the card on screen says. Prints how long each lesson takes. Run it with
 * `npx tsx tools/playtest-office.ts <players> <games> <first game>`.
 */
import { startMode, stepMode } from '../src/modes/run';
import { tutorial, tutorialState } from '../src/modes/tutorial';
import { DROPS, LESSON_COUNT, LIFT_SPOT, Lesson, Miss, SHOVE_SPOT, SHUFFLE_SPOT, targets } from '../src/modes/tutorial/lessons';
import { closestPoint } from '../src/sim/collide';
import { notchOf, planPush } from '../src/sim/moves';
import { forecast } from '../src/sim/predict';
import { SHOVE } from '../src/sim/tuning';
import { type Body, Button, type Input, NO_INPUT, Pose, type World, cloneWorld } from '../src/sim/world';

let seed = 1;
const random = () => (seed = (seed * 48271) % 2147483647) / 2147483647;
const bell = () => random() + random() + random() - 1.5;
const AIM_ERROR = 0.16;
const REACTION = 16;

const stick = (a: number, buttons = 0): Input => ({ x: Math.round(Math.cos(a) * 127), y: Math.round(Math.sin(a) * 127), buttons });
const gapTo = (b: Body, t: Body) => {
  const q = closestPoint(t, b.x, b.y);
  return Math.hypot(q.x - b.x, q.y - b.y) - b.r;
};

interface Goal {
  x: number;
  y: number;
}

class Beginner {
  private wait = REACTION * 3;
  private plan: { aim: number; notch: number } | null = null;
  private lesson = -1;
  private think = 0;
  private here = { x: 0, y: 0, ticks: 0 };
  private wriggle = 0;
  private readonly bias = bell() * 0.08;

  act(w: World, i: number): Input {
    const s = tutorialState(w);
    const p = w.players[i];
    const b = w.bodies[p.body];
    if (this.lesson !== s.lesson) {
      this.lesson = s.lesson;
      this.plan = null;
      // Time to read the card.
      this.wait = 90 + random() * 90;
    }
    // Getting nowhere for four seconds: try any other direction, as people do.
    if (Math.hypot(b.x - this.here.x, b.y - this.here.y) > 0.3) this.here = { x: b.x, y: b.y, ticks: 0 };
    else if (++this.here.ticks > 240) {
      this.here.ticks = 60;
      this.wriggle = random() * Math.PI * 2;
      this.plan = null;
      if (p.pose === Pose.Up && !s.done[i] && s.lesson !== Lesson.Jet) return p.charge >= 0 || p.buttons & Button.Shove ? NO_INPUT : this.push(this.wriggle, 2);
    }
    if (this.wait > 0) {
      this.wait--;
      return NO_INPUT;
    }
    const speed = Math.hypot(b.vx, b.vy);
    if (p.pose !== Pose.Up) {
      this.plan = null;
      // Stuck under a desk: wriggle.
      return stick(this.wriggle || (b.y > 3.3 ? Math.PI / 2 : -Math.PI / 2));
    }
    if (s.done[i] || s.passed >= 0) return NO_INPUT;
    if (this.plan) {
      if (notchOf(p) < this.plan.notch || p.charge < 24) return stick(this.plan.aim, Button.Shove);
      this.plan = null;
      this.wait = REACTION;
      return NO_INPUT;
    }

    const goal = this.goal(w, i, b);
    const toward = Math.atan2(goal.y - b.y, goal.x - b.x);
    if (s.lesson !== Lesson.Jet && w.tick % 40 < 20) {
      if (p.riding >= 0) return stick(toward, Button.Flop);
      if (p.carrying >= 0 && s.lesson !== Lesson.Throw) return stick(toward, Button.Grab);
    }
    if (s.lesson === Lesson.Shuffle) return stick(toward);

    if (s.lesson === Lesson.Throw) {
      if (p.carrying < 0) return stick(toward, Math.hypot(goal.x - b.x, goal.y - b.y) < 1.1 && w.tick % 40 < 20 ? Button.Grab : 0);
      // Throw at the nearest wall, to slide back across the room.
      const aim = Math.atan2(b.y - 5, b.x - 7);
      return this.push(aim, 3);
    }
    if (s.lesson === Lesson.Grab && speed > 1.3) {
      const near = w.bodies.some((t) => (t.kind === 'wall' || t.kind === 'column') && gapTo(b, t) < 1.1);
      if (near || p.gripping >= 0) return { ...NO_INPUT, buttons: Button.Grab };
    }
    if (s.lesson === Lesson.Grab && p.gripping >= 0 && s.armed[i]) return { ...NO_INPUT, buttons: Button.Grab };
    if (s.lesson === Lesson.Lift) {
      const d = Math.hypot(b.x - LIFT_SPOT.x, b.y - LIFT_SPOT.y);
      if (d < LIFT_SPOT.r * 0.95 && (speed > 0.3 || p.gripping >= 0) && b.y < 1.3) return stick(-Math.PI / 2, Button.Grab);
    }
    if (s.lesson === Lesson.Flop && speed > 0.9) {
      const close = targets(w).some((t) => {
        const dx = t.x - b.x;
        const dy = t.y - b.y;
        const d = Math.hypot(dx, dy);
        return d < 1.7 && (dx * b.vx + dy * b.vy) / (d * speed) > 0.8;
      });
      if (close) return { ...NO_INPUT, buttons: Button.Flop };
    }
    const right = speed > 1.2 && (b.vx * Math.cos(toward) + b.vy * Math.sin(toward)) / speed > 0.85;
    if (right) return stick(toward);
    if (s.lesson === Lesson.Jet) {
      if (p.riding >= 0 && p.carrying >= 0 && w.bodies[p.carrying].kind === 'extinguisher') return stick(0, Button.Shove);
      const chair = p.carrying >= 0;
      if (chair && w.bodies[p.carrying].kind !== 'extinguisher') return stick(toward, w.tick % 40 < 20 ? Button.Grab : 0);
      const close = gapTo(b, w.bodies.find((t) => t.x === goal.x && t.y === goal.y) ?? b) < 0.4;
      if (this.here.ticks > 60 && this.here.ticks < 180 && this.wriggle) return stick(this.wriggle);
      return stick(toward, close && w.tick % 40 < 20 ? (chair ? Button.Flop : Button.Grab) : 0);
    }
    const near = Math.hypot(goal.x - b.x, goal.y - b.y) < 1.6;
    if (near && s.lesson !== Lesson.Flop && s.lesson !== Lesson.Grab) return stick(toward);
    const best = near || this.think-- > 0 ? null : this.choose(w, i, goal);
    if (this.think < 0) this.think = REACTION;
    if (best) return this.push(best.aim, best.notch);
    // Nothing to push from here. Walk to the nearest thing that will do.
    const from = this.nearest(w, b, goal);
    // Already there, with no clear line: push off anyway and see.
    if (!near && Math.hypot(from.x - b.x, from.y - b.y) < b.r + 0.15) return this.push(Math.atan2(from.y - b.y, from.x - b.x), 2);
    return stick(Math.atan2(from.y - b.y, from.x - b.x));
  }

  private push(aim: number, notch: number): Input {
    this.plan = { aim: aim + bell() * AIM_ERROR + this.bias, notch };
    return stick(this.plan.aim, Button.Shove);
  }

  private goal(w: World, i: number, b: Body): Goal {
    const s = tutorialState(w);
    const near = (list: Goal[]) => list.reduce((a, c) => (Math.hypot(c.x - b.x, c.y - b.y) < Math.hypot(a.x - b.x, a.y - b.y) ? c : a));
    const far = (list: Goal[]) => list.reduce((a, c) => (Math.hypot(c.x - b.x, c.y - b.y) > Math.hypot(a.x - b.x, a.y - b.y) ? c : a));
    switch (s.lesson) {
      case Lesson.Shuffle:
        return SHUFFLE_SPOT;
      case Lesson.Shove:
        return SHOVE_SPOT;
      case Lesson.Grab:
        return far(targets(w));
      case Lesson.Floors: {
        const left = targets(w).filter((_, k) => !(s.floors[i] & (1 << k)));
        return near(left.length ? left : [DROPS[0]]);
      }
      case Lesson.Jet:
{
          const want = w.players[i].carrying >= 0 ? 'officeChair' : 'extinguisher';
          const list = targets(w).filter((t) => w.bodies.some((k) => k.x === t.x && k.y === t.y && k.kind === want));
          return list.length ? near(list) : { x: 7, y: 5 };
      }
      case Lesson.Lift:
        return LIFT_SPOT;
      default: {
        const t = targets(w);
        return t.length ? near(t) : { x: 7, y: 5 };
      }
    }
  }

  private nearest(w: World, b: Body, goal: Goal): Goal {
    let best: Goal = { x: 7, y: 5 };
    let score = Infinity;
    for (const t of w.bodies) {
      if (!t.alive || t.id === b.id || t.kind === 'rug' || (t.mass > 0 && t.mass < 14)) continue;
      const q = closestPoint(t, b.x, b.y);
      const d = Math.hypot(q.x - b.x, q.y - b.y);
      // It has to be on the far side from the goal to be any use.
      const away = ((q.x - b.x) * (goal.x - b.x) + (q.y - b.y) * (goal.y - b.y)) / (d * Math.hypot(goal.x - b.x, goal.y - b.y) + 0.01);
      if (d + away * 2 < score) {
        score = d + away * 2;
        best = q;
      }
    }
    return best;
  }

  private choose(w: World, i: number, goal: Goal): { aim: number; notch: number } | null {
    const b = w.bodies[w.players[i].body];
    let best: { aim: number; notch: number } | null = null;
    let least = Math.hypot(goal.x - b.x, goal.y - b.y) * 0.5;
    for (let a = 0; a < 16; a++) {
      const aim = (a / 16) * Math.PI * 2;
      const c = cloneWorld(w);
      c.players[i].facing = aim;
      if (planPush(c, i, 1).type !== 'shove') continue;
      for (const notch of [2, 3]) {
        c.players[i].charge = SHOVE.notchTicks[notch - 1];
        const { points } = forecast(c, i, 150).me;
        for (let k = 0; k < points.length; k += 2) {
          const miss = Math.hypot(points[k] - goal.x, points[k + 1] - goal.y) + k * 0.002;
          if (miss < least) {
            least = miss;
            best = { aim, notch };
          }
        }
      }
    }
    return best;
  }
}

const [crowd = 1, games = 5, first = 0] = process.argv.slice(2).map(Number);
const LIMIT = 60 * 60 * 4;
const lengths: number[][] = Array.from({ length: LESSON_COUNT }, () => []);
const totals: number[] = [];
const misses = new Map<number, number>();
let unfinished = 0;
for (let g = first; g < first + games; g++) {
  seed = 77 + g * 1013;
  const w = startMode(tutorial, crowd);
  const people = w.players.map(() => new Beginner());
  const s = tutorialState(w);
  let began = 0;
  let was = 0;
  let t = 0;
  const last = w.players.map(() => 0);
  for (; t < LIMIT && !s.finished; t++) {
    const passing = s.passed < 0;
    stepMode(tutorial, w, people.map((x, i) => x.act(w, i)));
    s.miss.forEach((m, i) => {
      if (m && m !== last[i]) misses.set(m, (misses.get(m) ?? 0) + 1);
      last[i] = m;
    });
    if (passing && s.passed >= 0) lengths[was].push((t - began) / 60);
    if (s.lesson !== was) {
      was = s.lesson;
      began = t;
    }
  }
  if (!s.finished) {
    unfinished++;
    const b = w.bodies[w.players[0].body];
    if (process.env.TRACE)
      for (let k = 0; k < 160; k++) {
        const input = people[0].act(w, 0);
        stepMode(tutorial, w, [input]);
        const { carrying, riding, gripping, charge } = w.players[0];
        if (k % 8 === 0) console.log(k, JSON.stringify({ x: b.x.toFixed(2), y: b.y.toFixed(2), vx: b.vx.toFixed(2), vy: b.vy.toFixed(2), input, carrying, riding, gripping, charge, floors: s.floors[0] }));
      }
    if (process.env.TRACE) console.log(w.bodies.filter((o) => o.alive && Math.hypot(o.x - b.x, o.y - b.y) < 1.6).map((o) => `${o.kind} ${o.x.toFixed(2)},${o.y.toFixed(2)},${o.z.toFixed(2)} on ${o.support} in ${o.inside}`).join(' | '));
    console.log(`game ${g} stuck in lesson ${was}: player 1 at ${b.x.toFixed(2)}, ${b.y.toFixed(2)}, pose ${w.players[0].pose}`);
  } else totals.push(t / 60);
}
const names = Object.keys(Lesson);
const at = (list: number[], k: number) => list.sort((a, b) => a - b)[Math.min(list.length - 1, Math.floor(list.length * k))]?.toFixed(0) ?? '-';
console.log(`${crowd} playing, ${games} games, ${unfinished} unfinished. Whole tutorial: typically ${at(totals, 0.5)} s, slowest tenth ${at(totals, 0.9)} s`);
lengths.forEach((l, i) => console.log(`  ${names[i].padEnd(8)} typically ${at(l, 0.5)} s, slowest tenth ${at(l, 0.9)} s`));
console.log(`  mistakes: ${[...misses].map(([m, n]) => `${Object.keys(Miss)[m]} ${n}`).join(', ')}`);
