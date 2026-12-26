import { KINDS } from '../../sim/kinds';
import { PI, atan2, clamp, cos, len, sin, wrapAngle } from '../../sim/math';
import { knockOver } from '../../sim/moves';
import { BUTTER, DT, FLOP, Surface } from '../../sim/tuning';
import { AIR, type Body, Pose, type World } from '../../sim/world';
import { Mood, type NightState, cue, guardOf, pick, raiseAlarm, state, ticks } from './state';
import { ALARM, GUARD } from './tuning';

/**
 * The night guard. He is an ordinary sliding body with feet as weak as a
 * player's, so he overshoots, bends and crashes like everyone else.
 */

const ROUNDS: readonly [number, number][] = [
  [6.2, 4.5],
  [9.8, 3.0],
  [13.6, 4.2],
  [13.9, 9.4],
  [9.6, 8.4],
  [6.4, 6.0],
];

function become(s: NightState, mood: Mood): void {
  s.mood = mood;
  s.moodTicks = 0;
}

export function floorGuard(w: World, seconds = GUARD.downSeconds): void {
  const s = state(w);
  if (s.mood === Mood.Down) return;
  become(s, Mood.Down);
  s.rest = ticks(GUARD.rest);
  // Going down for a shorter time means starting part of the way through.
  s.moodTicks = ticks(GUARD.downSeconds) - ticks(seconds);
  cue(w, 'guard-down', guardOf(w));
}

/** Can he see this player? Loot in someone's hands catches his eye from further off. */
function sees(w: World, s: NightState, g: Body, i: number): number {
  const p = w.players[i];
  const b = w.bodies[p.body];
  if (!b.alive) return Infinity;
  // Half asleep or freshly pleased with himself, he only minds people who have his things.
  if (p.carrying < 0 && (s.stage === 0 || s.satisfied > 0)) return Infinity;
  const dx = b.x - g.x;
  const dy = b.y - g.y;
  const d = len(dx, dy);
  const range = GUARD.sight[s.stage] * (p.carrying === s.duck ? 1.4 : 1);
  if (d > range) return Infinity;
  if (d > 1 && (dx * cos(s.guardFacing) + dy * sin(s.guardFacing)) / d < GUARD.cone[s.stage]) return Infinity;
  // Someone lying down is easy to miss, and someone with the duck is not.
  return d + (p.pose === Pose.Up ? 0 : 2) - (p.carrying === s.duck ? 3 : 0);
}

function look(w: World, s: NightState, g: Body): void {
  let best = -1;
  let score = Infinity;
  w.players.forEach((_, i) => {
    const d = sees(w, s, g, i);
    if (d < score) {
      score = d;
      best = i;
    }
  });
  if (best < 0) {
    if (s.prey >= 0 && ++s.lostFor > ticks(GUARD.forget)) s.prey = -1;
    return;
  }
  s.lostFor = 0;
  if (s.prey < 0) cue(w, 'spot', g, best);
  s.prey = best;
}

/** Pushes with his feet: strong enough to bend a slide, never to stop one. */
function walk(w: World, s: NightState, g: Body, angle: number): void {
  if (g.support === AIR) return;
  const slick = w.floor.at(g.x, g.y);
  const grip = slick === Surface.Wax && s.guardButter <= 0 ? 1 : slick === Surface.Honey ? 0.8 : 0.6;
  const accel = GUARD.accel[s.stage] * grip * DT;
  const top = GUARD.top[s.stage] * (slick === Surface.Honey ? 0.35 : 1);
  const dx = cos(angle);
  const dy = sin(angle);
  const speed = len(g.vx, g.vy);
  if (speed < 0.6) {
    const ex = dx * top - g.vx;
    const ey = dy * top - g.vy;
    const k = Math.min(1, accel / Math.max(1e-9, len(ex, ey)));
    g.vx += ex * k;
    g.vy += ey * k;
    return;
  }
  const fx = g.vx / speed;
  const fy = g.vy / speed;
  const along = dx * fx + dy * fy;
  const turn = ((dy * fx - dx * fy) * GUARD.bend * grip * DT) / speed;
  // The simulation has already taken its friction, so his feet only add what gets him to walking pace.
  const out = along > 0 && speed < top ? Math.min(top, speed + accel * along + 0.6 * DT) : speed;
  g.vx = (fx * cos(turn) - fy * sin(turn)) * out;
  g.vy = (fx * sin(turn) + fy * cos(turn)) * out;
}

function turnTo(s: NightState, angle: number, rate: number): void {
  s.guardFacing = wrapAngle(s.guardFacing + clamp(wrapAngle(angle - s.guardFacing), -rate * DT, rate * DT));
}

/** Aims off to the side of anything fixed that stands in the way. */
function roundThings(w: World, g: Body, angle: number): number {
  const dx = cos(angle);
  const dy = sin(angle);
  for (const o of w.bodies) {
    if (!o.alive || o.mass > 0 || o.kind === 'wall' || o.kind === 'laserPost') continue;
    const ox = o.x - g.x;
    const oy = o.y - g.y;
    const ahead = ox * dx + oy * dy;
    if (ahead < 0.1 || ahead > 1.9) continue;
    const side = oy * dx - ox * dy;
    const room = Math.max(o.hx, o.hy) + g.r + 0.15;
    if (Math.abs(side) < room) return angle + (side > 0 ? -0.9 : 0.9);
  }
  return angle;
}

export function stepGuard(w: World): void {
  const s = state(w);
  const g = guardOf(w);
  s.moodTicks++;
  if (s.rest > 0) s.rest--;
  if (s.satisfied > 0) s.satisfied--;

  for (const e of w.events) {
    if (e.type === 'shove' && e.target === g.id && e.notch >= 2) floorGuard(w, e.notch === 3 ? GUARD.downSeconds : 1.8);
    if (e.type !== 'bump' || (e.a !== g.id && e.b !== g.id)) continue;
    const other = w.bodies[e.a === g.id ? e.b : e.a];
    if (other.kind === 'player' && s.mood === Mood.Dive) continue;
    const share = other.mass === 0 ? 1 : Math.sqrt(other.mass / (other.mass + g.mass));
    if (e.speed * share > GUARD.knock) floorGuard(w);
  }

  const low = s.mood === Mood.Dive || s.mood === Mood.Down || s.mood === Mood.GetUp;
  g.h = low ? FLOP.height : KINDS.guard.h;

  switch (s.mood) {
    case Mood.Down:
      if (s.moodTicks >= ticks(GUARD.downSeconds)) become(s, Mood.GetUp);
      break;
    case Mood.Dive:
      if (s.moodTicks >= ticks(GUARD.diveSeconds)) become(s, Mood.GetUp);
      break;
    case Mood.GetUp:
      if (s.moodTicks >= ticks(GUARD.getUp)) become(s, Mood.Patrol);
      break;
    case Mood.Gloat:
      if (s.moodTicks >= ticks(GUARD.gloat)) become(s, Mood.Patrol);
      break;
    case Mood.Windup:
      if (s.moodTicks >= ticks(GUARD.windup)) {
        g.vx += cos(s.guardFacing) * GUARD.dive;
        g.vy += sin(s.guardFacing) * GUARD.dive;
        become(s, Mood.Dive);
        cue(w, 'dive', g);
      }
      break;
    default:
      hunt(w, s, g);
  }
  // Switching mood just now may have changed whether he can catch anyone.
  if (s.mood <= Mood.Dive) touch(w, s, g);
  if (s.guardButter > 0) smear(w, s, g);
}

function hunt(w: World, s: NightState, g: Body): void {
  look(w, s, g);
  let tx: number;
  let ty: number;
  if (s.prey >= 0) {
    const b = w.bodies[w.players[s.prey].body];
    // Aim where they will be, less where he is already sliding.
    tx = b.x + b.vx * 0.6 - g.vx * 0.4;
    ty = b.y + b.vy * 0.6 - g.vy * 0.4;
    s.mood = Mood.Chase;
    const d = len(b.x - g.x, b.y - g.y);
    const target = atan2(ty - g.y, tx - g.x);
    if (s.stage > 0 && !s.rest && d < GUARD.diveFrom && d > 0.9 && Math.abs(wrapAngle(target - s.guardFacing)) < 0.3) {
      become(s, Mood.Windup);
      s.guardFacing = target;
      s.rest = ticks(GUARD.rest);
      cue(w, 'windup', g, s.prey);
      return;
    }
  } else {
    s.mood = Mood.Patrol;
    if (len(s.goalX - g.x, s.goalY - g.y) < 1.1 || s.stuck > 90) {
      const [x, y] = ROUNDS[pick(s, ROUNDS.length)];
      s.goalX = x;
      s.goalY = y;
      s.stuck = 0;
    }
    tx = s.goalX - g.vx * 0.5;
    ty = s.goalY - g.vy * 0.5;
  }
  s.stuck = len(g.vx, g.vy) < 0.2 ? s.stuck + 1 : Math.max(0, s.stuck - 2);
  const angle = atan2(ty - g.y, tx - g.x);
  turnTo(s, angle, s.prey >= 0 ? 5 : 2.2);
  walk(w, s, g, s.stuck > 40 ? angle + PI / 2 : roundThings(w, g, angle));
}

/** Anyone he touches goes over, and drops what they carry. */
function touch(w: World, s: NightState, g: Body): void {
  if (s.over) return;
  for (let i = 0; i < w.players.length; i++) {
    const p = w.players[i];
    const b = w.bodies[p.body];
    if (!b.alive || p.pose !== Pose.Up || p.safeTicks > 0) continue;
    if (len(b.x - g.x, b.y - g.y) > b.r + g.r + 0.09) continue;
    if (s.prey !== i && s.mood !== Mood.Dive) continue;
    knockOver(w, i);
    const d = Math.max(0.01, len(b.x - g.x, b.y - g.y));
    b.vx += ((b.x - g.x) / d) * 1.5;
    b.vy += ((b.y - g.y) / d) * 1.5;
    s.caught[i]++;
    raiseAlarm(s, ALARM.caught);
    cue(w, 'caught', b, i);
    if (s.mood !== Mood.Dive) become(s, Mood.Gloat);
    s.prey = -1;
    s.rest = ticks(GUARD.rest);
    s.satisfied = ticks(GUARD.gloat + GUARD.satisfied);
    return;
  }
}

/** Butter on his shoes, from the sandwich. */
function smear(w: World, s: NightState, g: Body): void {
  s.guardButter = Math.max(0, s.guardButter - len(g.vx, g.vy) * DT);
  w.floor.paint(g.x, g.y, BUTTER.trailRadius, Surface.Butter, true);
}
