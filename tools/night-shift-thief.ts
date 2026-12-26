/** A pretend player for Night Shift, used by tools/playtest-night-shift.ts. */
import { BEAMS } from '../src/maps/museum';
import { beamLit } from '../src/modes/night-shift';
import { type NightState, state } from '../src/modes/night-shift/state';
import { type Body, Button, type Input, NO_INPUT, Pose, type World } from '../src/sim/world';

let seed = 1;
export const reseed = (n: number) => (seed = n);
const random = () => (seed = (seed * 48271) % 2147483647) / 2147483647;
const bell = () => random() + random() + random() - 1.5;

const dist = (a: { x: number; y: number }, b: { x: number; y: number }) => Math.hypot(a.x - b.x, a.y - b.y);

/** Shuffles, grabs and flops with shaky aim and slow reactions. `clumsy` runs from 0 to 1. */
export class Thief {
  constructor(private readonly clumsy: number) {}

  private now: Input = NO_INPUT;
  private wait = 0;
  private lapse = 0;

  act(w: World, i: number): Input {
    // People look, decide, then act, a few times a second.
    if (this.wait-- > 0) return this.now;
    this.wait = 5 + Math.floor(random() * 8 * (0.5 + this.clumsy));
    if (this.lapse > 0) this.lapse--;
    else if (random() < 0.006 * this.clumsy) this.lapse = 4;
    this.now = this.lapse ? NO_INPUT : this.decide(w, i, state(w));
    return this.now;
  }

  private go(w: World, me: Body, to: { x: number; y: number }, buttons = 0): Input {
    let dx = to.x - me.x - me.vx * 0.7;
    let dy = to.y - me.y - me.vy * 0.7;
    // Step round columns and plinths.
    const d = Math.hypot(dx, dy) || 1;
    for (const o of w.bodies) {
      if (!o.alive || o.kind === 'wall' || o === me || o.kind === 'player' || o.heldBy >= 0 || o.z > 0.3 || o.kind === 'rug') continue;
      if (dist(o, to) < 0.7) continue;
      const ox = o.x - me.x;
      const oy = o.y - me.y;
      const ahead = (ox * dx + oy * dy) / d;
      const side = (oy * dx - ox * dy) / d;
      const room = Math.max(o.hx, o.hy) + 0.5;
      if (ahead < 0 || ahead > 1.6 || ahead > d || Math.abs(side) > room) continue;
      const s = side > 0 ? 1 : -1;
      [dx, dy] = [dx + (dy / 1) * 0.9 * s, dy - dx * 0.9 * s];
      break;
    }
    const a = Math.atan2(dy, dx) + bell() * 0.35 * this.clumsy;
    const k = Math.min(1, Math.hypot(dx, dy) / 0.6) * 127;
    return { x: Math.round(Math.cos(a) * k), y: Math.round(Math.sin(a) * k), buttons };
  }

  /** Through the walls of light, by the bottom gates, or under the single beam with empty hands. */
  private travel(w: World, s: NightState, me: Body, to: { x: number; y: number }, laden: boolean): Input {
    for (const x of [4.4, 11.6]) {
      const here = me.x - x;
      const there = to.x - x;
      if (here * there > 0 || Math.abs(here) < 0.35) continue;
      const side = here > 0 ? 1 : -1;
      const gates = BEAMS.filter((b) => b.x === x && b.type === 'gate');
      const cost = (g: (typeof gates)[number]) => {
        const y = (g.from + g.to) / 2;
        return Math.abs(me.y - y) + Math.abs(to.y - y) + (s.t >= g.start * 60 ? 1.5 : 0);
      };
      const best = gates.sort((a, b) => cost(a) - cost(b))[0];
      const mid = { x, y: (best.from + best.to) / 2 };
      if (!laden && me.y > 3.9 && me.y < 7.1 && Math.abs(here) < 3) {
        const beam = Math.abs(here);
        const speed = -me.vx * side;
        if (beam < 1.5 && speed > 0.9 && Math.abs(me.vy) < 0.8) return { x: -127 * side, y: 0, buttons: Button.Flop };
        return this.go(w, me, { x: x - side * 2, y: me.y });
      }
      if (Math.abs(here) > 1.7 || Math.abs(me.y - mid.y) > 0.9) return this.go(w, me, { x: x + side * 1.3, y: mid.y });
      return beamLit(s, best) ? this.go(w, me, { x: x + side * 1.2, y: mid.y }) : this.go(w, me, { x: x - side * 1.6, y: mid.y });
    }
    return this.go(w, me, to);
  }

  private decide(w: World, i: number, s: NightState): Input {
    const p = w.players[i];
    const me = w.bodies[p.body];
    const duck = w.bodies[s.duck];
    if (p.pose === Pose.Flop) {
      const under = BEAMS.some((b) => Math.abs(me.x - b.x) < 0.8);
      return { ...NO_INPUT, buttons: under && Math.hypot(me.vx, me.vy) > 0.2 ? Button.Flop : 0 };
    }
    if (p.pose !== Pose.Up) return NO_INPUT;
    const has = p.carrying >= 0 ? w.bodies[p.carrying].kind : null;
    // Put down anything picked up by mistake.
    if (has && !['goldenDuck', 'vase', 'bust'].includes(has)) return { ...NO_INPUT, buttons: p.buttons & Button.Grab ? 0 : Button.Grab };
    if (has) return this.travel(w, s, me, { x: 0.9, y: 9.1 }, true);

    if (p.gripping >= 0 && !['pillar', 'player'].includes(w.bodies[p.gripping].kind)) return NO_INPUT;
    if (i >= s.need) {
      const loot = w.bodies.filter((b) => b.alive && b.heldBy < 0 && (b.kind === 'vase' || b.kind === 'bust')).sort((a, b) => dist(a, me) - dist(b, me));
      if (loot[0]) {
        if (dist(loot[0], me) < 1.15) return this.go(w, me, loot[0], Button.Grab);
        return this.travel(w, s, me, loot[0], false);
      }
    }
    if (!s.mounted && duck.alive) {
      if (duck.heldBy >= 0) {
        // Clear off, towards where the next one will be.
        const next = w.bodies[s.places[(s.place + 1) % 3]];
        return this.go(w, me, { x: next.x - 1.5, y: next.y + (i - 1) });
      }
      if (dist(duck, me) < 1.1) return this.go(w, me, duck, Button.Grab);
      return this.travel(w, s, me, duck, false);
    }
    const place = w.bodies[s.places[s.duckWait ? (s.place + 1) % 3 : s.place]];
    const column = w.bodies.filter((b) => b.alive && b.kind === 'pillar').sort((a, b) => dist(a, place) - dist(b, place))[0];
    const total = dist(column, place);
    const ux = (place.x - column.x) / total;
    const uy = (place.y - column.y) / total;
    const rank = Math.min(i, s.need - 1);
    const gap = (total - 1.0) / s.need;
    let at = { x: column.x + ux * gap * (rank + 1), y: column.y + uy * gap * (rank + 1) };
    const ahead = rank > 0 ? w.bodies[w.players[rank - 1].body] : column;
    if (rank > 0 && s.chain[rank - 1]) at = { x: ahead.x + ux * 1.12, y: ahead.y + uy * 1.12 };
    if (s.chain[i]) {
      if (rank === s.need - 1) return this.go(w, me, place, Button.Grab);
      return this.go(w, me, at, Button.Grab);
    }
    const hold = rank === 0 ? column : w.bodies[w.players[rank - 1].body];
    const ready = rank === 0 || s.chain[rank - 1] > 0;
    if (p.gripping >= 0) return NO_INPUT;
    if (ready && dist(me, hold) < 1.42 && (rank === 0 || dist(me, place) < dist(hold, place)) && dist(me, at) < 0.6) {
      const a = Math.atan2(hold.y - me.y, hold.x - me.x);
      return { x: Math.round(Math.cos(a) * 60), y: Math.round(Math.sin(a) * 60), buttons: Button.Grab };
    }
    return this.travel(w, s, me, at, false);
  }
}
