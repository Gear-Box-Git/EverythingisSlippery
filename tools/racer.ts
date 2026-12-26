/** An imperfect test player for Trolley Derby. It aims roughly, reacts slowly and gets stuck like a person does. */
import { SHOP } from '../src/maps/supermarket';
import { metresToGo } from '../src/modes/trolleyDerby/course';
import { basketOf, derby } from '../src/modes/trolleyDerby/rules';
import { closestPoint } from '../src/sim/collide';
import { notchOf, planPush } from '../src/sim/moves';
import { forecast } from '../src/sim/predict';
import { SHOVE } from '../src/sim/tuning';
import { Button, type Input, NO_INPUT, Pose, type World, cloneWorld } from '../src/sim/world';

let seed = 1;
export const reseed = (n: number) => (seed = n);
const random = () => (seed = (seed * 48271) % 2147483647) / 2147483647;
const bell = () => random() + random() + random() - 1.5;
/** How badly these players aim, in radians, and how slowly they react, in ticks. */
const AIM_ERROR = 0.12;
const REACTION = 14;

const FRONT = (SHOP.frontShelf + SHOP.depth) / 2;
const RIGHT = (SHOP.shelfRight + SHOP.width) / 2;
const MIDDLE = (SHOP.backShelf + SHOP.frontShelf) / 2;

const stick = (a: number, buttons = 0): Input => ({
  x: Math.round(Math.cos(a) * 127),
  y: Math.round(Math.sin(a) * 127),
  buttons,
});

/** The next corner to head for. */
function aimPoint(leg: number, x: number, y: number): [number, number] {
  const front = y > SHOP.frontShelf;
  if (leg % 3 === 0) {
    if (front) return [SHOP.gate + 2, FRONT];
    return x > 4 ? [2.2, y] : [2.2, FRONT];
  }
  if (leg % 3 === 1) return x < SHOP.shelfRight && front ? [RIGHT, FRONT] : [RIGHT, MIDDLE];
  return front ? [RIGHT, MIDDLE] : [2.2, y > SHOP.backShelf ? MIDDLE : 2.5];
}

function nearestShelf(w: World, x: number, y: number) {
  const points = w.bodies.filter((s) => s.kind === 'shelf').map((s) => closestPoint(s, x, y));
  return points.sort((a, c) => Math.hypot(a.x - x, a.y - y) - Math.hypot(c.x - x, c.y - y))[0];
}

export class Racer {
  wait = Math.floor(random() * 20);
  plan: { aim: number; notch: number } | null = null;
  throws = 0;
  pushes = 0;
  afoot = 0;
  filling = false;
  stuck = 0;

  /** How many groceries this one refuses to go below. */
  constructor(private readonly thrift: number) {}

  act(w: World, i: number): Input {
    const d = derby(w);
    const p = w.players[i];
    const b = w.bodies[p.body];
    if (d.done[i]) return NO_INPUT;
    if (p.riding < 0) this.afoot++;
    this.stuck = Math.hypot(b.vx, b.vy) < 0.3 ? this.stuck + 1 : 0;
    if (p.pose !== Pose.Up && p.riding < 0) {
      this.plan = null;
      return NO_INPUT;
    }
    if (this.plan) {
      if (!(notchOf(p) >= this.plan.notch && p.charge > 10)) return stick(this.plan.aim, Button.Shove);
      if (planPush(w, i, this.plan.notch).type === 'throw') this.throws++;
      else this.pushes++;
      this.plan = null;
      this.wait = REACTION * 2;
      return NO_INPUT;
    }
    let [tx, ty] = aimPoint(d.leg[i], b.x, b.y);
    if (p.riding < 0) {
      // Find a trolley and get in.
      const near = w.bodies
        .filter((t) => t.kind === 'trolley' && !w.players.some((o) => o.riding === t.id))
        .sort((a, c) => Math.hypot(a.x - b.x, a.y - b.y) - Math.hypot(c.x - b.x, c.y - b.y))[0];
      if (near) {
        [tx, ty] = [near.x, near.y];
        if (Math.hypot(tx - b.x, ty - b.y) < 1.15) return stick(Math.atan2(ty - b.y, tx - b.x), w.tick % 20 < 4 ? Button.Flop : 0);
      }
    } else if (this.filling || basketOf(w, i) < this.thrift) {
      // Fill up at the nearest shelf before going on.
      const goal = Math.min(8, this.thrift + 3);
      this.filling = basketOf(w, i) < goal;
      const shelf = nearestShelf(w, b.x, b.y);
      if (this.filling && this.stuck < 400 && Math.hypot(shelf.x - b.x, shelf.y - b.y) < 1.6) {
        const at = Math.atan2(shelf.y - b.y, shelf.x - b.x);
        const useful = p.gripping < 0 ? w.tick % 24 > 3 : w.bodies[p.gripping].mass === 0;
        return stick(at, useful ? Button.Grab : 0);
      }
      if (this.filling) [tx, ty] = [tx, shelf.y];
    }
    const toward = Math.atan2(ty - b.y, tx - b.x);
    if (this.wait-- > 0) return stick(toward);
    this.wait = REACTION;
    const speed = Math.hypot(b.vx, b.vy);
    const right = speed > 2.2 && (b.vx * Math.cos(toward) + b.vy * Math.sin(toward)) / speed > 0.8;
    const best = right ? null : this.choose(w, i, tx, ty, p.riding >= 0 ? basketOf(w, i) > this.thrift : false, p.riding < 0);
    if (!best && speed < 1 && p.riding >= 0) this.filling = true;
    if (best) {
      this.plan = { aim: best.aim + bell() * AIM_ERROR * 1.6, notch: best.notch };
      return stick(this.plan.aim, Button.Shove);
    }
    return stick(toward);
  }

  private choose(w: World, i: number, tx: number, ty: number, mayThrow: boolean, direct: boolean) {
    const leg = derby(w).leg[i];
    const value = (x: number, y: number) => (direct ? Math.hypot(tx - x, ty - y) : metresToGo(leg, x, y) + 0.4 * Math.abs(ty - y));
    const b = w.bodies[w.players[i].body];
    let best: { aim: number; notch: number } | null = null;
    let bestScore = value(b.x + b.vx * 1.2, b.y + b.vy * 1.2) - (this.stuck > 90 ? -3 : 0.8);
    for (let a = 0; a < 12; a++) {
      const aim = (a / 12) * Math.PI * 2;
      const c = cloneWorld(w);
      c.players[i].facing = aim;
      const kind = planPush(c, i, 1).type;
      if (kind === 'none' || kind === 'sock' || (kind === 'throw' && !mayThrow)) continue;
      for (const notch of [2, 3]) {
        c.players[i].charge = SHOVE.notchTicks[notch - 1];
        const { points } = forecast(c, i, 70).me;
        let score = value(points[points.length - 2], points[points.length - 1]);
        if (direct) for (let k = 0; k < points.length; k += 2) score = Math.min(score, value(points[k], points[k + 1]) + k * 0.01);
        if (kind === 'throw') score += 1.2;
        if (score < bestScore) {
          bestScore = score;
          best = { aim, notch };
        }
      }
    }
    return best;
  }
}
