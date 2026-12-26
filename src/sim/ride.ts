import { closestPoint, contains, girth, isLoose } from './collide';
import { KINDS } from './kinds';
import { PI, atan2, cos, len, sin, wrapAngle } from './math';
import { DT, GRAB, RIDE } from './tuning';
import { AIR, type Body, type Player, type World } from './world';

/** Trolleys, carts and chairs: getting in, getting out, and what is in the basket. */

/** The body that a player's pushes move: what they ride, or themselves. */
export const moverOf = (w: World, p: Player): Body => w.bodies[p.riding >= 0 ? p.riding : p.body];

/** Works out how heavy a body is with everything it carries, and whatever carries it. */
export function settleMass(w: World, b: Body): void {
  if (KINDS[b.kind].mass === 0) return;
  let mass = KINDS[b.kind].mass;
  const hands = b.kind === 'player' ? w.players.findIndex((o) => o.body === b.id) : -1;
  for (const o of w.bodies) {
    if (!o.alive || (o.inside !== b.id && (hands < 0 || o.heldBy !== hands))) continue;
    if (o.kind === 'player') settleMass(w, o);
    mass += o.mass;
  }
  b.mass = mass;
}

export const itemsIn = (w: World, vehicle: number): Body[] =>
  w.bodies.filter((b) => b.alive && b.inside === vehicle && b.kind !== 'player');

export const topItem = (w: World, vehicle: number): Body | undefined => itemsIn(w, vehicle).at(-1);

export const riderOf = (w: World, vehicle: number): number => w.players.findIndex((p) => p.riding === vehicle);

const distance = (b: Body, x: number, y: number) => {
  if (contains(b, x, y)) return 0;
  const q = closestPoint(b, x, y);
  return len(q.x - x, q.y - y);
};

/** The nearest empty thing to ride, within a hop. What you hold on to comes first. */
export function seatInReach(w: World, p: Player): Body | null {
  const b = w.bodies[p.body];
  if (p.gripping >= 0) {
    const g = w.bodies[p.gripping];
    if (KINDS[g.kind].seat !== undefined && riderOf(w, g.id) < 0) return g;
  }
  let best: Body | null = null;
  let bestScore = Infinity;
  for (const t of w.bodies) {
    if (KINDS[t.kind].seat === undefined || !isLoose(t) || riderOf(w, t.id) >= 0) continue;
    const d = distance(t, b.x, b.y) - b.r;
    if (d > RIDE.reach) continue;
    const away = len(t.x - b.x, t.y - b.y);
    const ahead = away > 0 ? ((t.x - b.x) * cos(p.facing) + (t.y - b.y) * sin(p.facing)) / away : 1;
    // Only what is roughly ahead, so that a dive past a chair stays a dive.
    if (ahead < 0.4 || d - ahead * 0.3 >= bestScore) continue;
    bestScore = d - ahead * 0.3;
    best = t;
  }
  return best;
}

/** The basket you ride in or stand next to, if it has room. */
export function basketInReach(w: World, p: Player): Body | null {
  const b = w.bodies[p.body];
  for (const t of w.bodies) {
    const room = KINDS[t.kind].basket;
    if (!room || !isLoose(t) || itemsIn(w, t.id).length >= room) continue;
    if (p.riding === t.id || distance(t, b.x, b.y) - b.r < GRAB.reach) return t;
  }
  return null;
}

export function mount(w: World, index: number, vehicle: Body): void {
  const p = w.players[index];
  const b = w.bodies[p.body];
  // You bring your speed with you: a running jump sets it rolling.
  const total = vehicle.mass + b.mass;
  vehicle.vx = (vehicle.vx * vehicle.mass + b.vx * b.mass) / total;
  vehicle.vy = (vehicle.vy * vehicle.mass + b.vy * b.mass) / total;
  b.inside = vehicle.id;
  p.riding = vehicle.id;
  settleMass(w, vehicle);
  w.events.push({ type: 'mount', player: index });
}

/** Climbs out towards `way`, or wherever there is room. */
export function dismount(w: World, index: number, way: number): void {
  const p = w.players[index];
  const b = w.bodies[p.body];
  const v = w.bodies[p.riding];
  p.riding = -1;
  p.charge = -1;
  b.inside = -1;
  settleMass(w, v);
  b.vx = v.vx;
  b.vy = v.vy;
  b.vz = 0;
  b.z = v.z;
  b.support = v.support;
  const d = girth(v) + b.r + 0.03;
  b.x = v.x;
  b.y = v.y;
  for (const turn of [0, 0.7, -0.7, 1.5, -1.5, 2.3, -2.3, PI]) {
    const x = v.x + cos(way + turn) * d;
    const y = v.y + sin(way + turn) * d;
    if (!freeSpot(w, x, y, b.r, v.z, (o) => o !== v && !KINDS[o.kind].flat)) continue;
    b.x = x;
    b.y = y;
    break;
  }
  w.events.push({ type: 'dismount', player: index });
}

/** Whether a round thing fits here without touching anything that `counts`. */
export function freeSpot(w: World, x: number, y: number, r: number, z: number, counts: (b: Body) => boolean): boolean {
  if (x < r || y < r || x > w.floor.width - r || y > w.floor.depth - r) return false;
  return !w.bodies.some((o) => isLoose(o) && counts(o) && z <= o.z + o.h && distance(o, x, y) < r);
}

/** Puts a loose thing in a basket. `by` is the player who did it, or -1 if it fell in. Modes may call it. */
export function stow(w: World, item: Body, vehicle: Body, by = -1): void {
  const total = vehicle.mass + item.mass;
  vehicle.vx = (vehicle.vx * vehicle.mass + item.vx * item.mass) / total;
  vehicle.vy = (vehicle.vy * vehicle.mass + item.vy * item.mass) / total;
  item.inside = vehicle.id;
  item.ignore = -1;
  item.ignoreTicks = 0;
  settleMass(w, vehicle);
  w.events.push({ type: 'stow', player: by });
}

/** Something small that drops into a basket stays there. */
export function catchInBasket(w: World, item: Body): boolean {
  if (item.kind === 'player' || item.mass > GRAB.carryMass || item.vz > 0) return false;
  for (const v of w.bodies) {
    const room = KINDS[v.kind].basket;
    if (!room || !isLoose(v) || v === item) continue;
    const drop = v.z + v.h - item.z;
    if (drop < -0.08 || drop > 0.35 || !contains(v, item.x, item.y) || itemsIn(w, v.id).length >= room) continue;
    stow(w, item, v, -1);
    return true;
  }
  return false;
}

/** Bounces the top thing out of a basket, the way it was going before the bump. */
export function loseItem(w: World, vehicle: Body): void {
  const item = topItem(w, vehicle.id);
  if (!item) return;
  item.inside = -1;
  settleMass(w, vehicle);
  item.z = vehicle.z + vehicle.h;
  item.vx = -vehicle.vx * 0.9;
  item.vy = -vehicle.vy * 0.9;
  item.vz = 2.2;
  item.support = AIR;
  item.ignore = vehicle.id;
  item.ignoreTicks = 25;
  w.events.push({ type: 'lose', player: riderOf(w, vehicle.id) });
}

/** Someone on foot holding a trolley has it by the handle. */
export const pushedBy = (w: World, vehicle: number): number =>
  KINDS[w.bodies[vehicle].kind].steers ? w.players.findIndex((p) => p.gripping === vehicle && p.riding < 0) : -1;

/** Keeps a pushed trolley straight in front of whoever has the handle. */
export function pushTrolley(w: World, index: number): void {
  const p = w.players[index];
  if (p.gripping < 0 || pushedBy(w, p.gripping) !== index) return;
  const b = w.bodies[p.body];
  const v = w.bodies[p.gripping];
  if (riderOf(w, v.id) >= 0) return;
  const d = b.r + v.hx + 0.06;
  let vx = (b.x + cos(p.facing) * d - v.x) * 7;
  let vy = (b.y + sin(p.facing) * d - v.y) * 7;
  const fast = len(vx, vy);
  if (fast > 4) {
    vx *= 4 / fast;
    vy *= 4 / fast;
  }
  // Each pulls on the other, so swinging it round costs you some of your own line.
  const shared = (b.mass * v.mass) / (b.mass + v.mass);
  const jx = (b.vx + vx - v.vx) * shared * 0.5;
  const jy = (b.vy + vy - v.vy) * shared * 0.5;
  v.vx += jx / v.mass;
  v.vy += jy / v.mass;
  b.vx -= jx / b.mass;
  b.vy -= jy / b.mass;
  v.spin = wrapAngle(p.facing - v.angle) * 9;
}

/** Swings wheels round to face the way they roll. */
export function steerWheels(b: Body): void {
  const speed = len(b.vx, b.vy);
  if (!KINDS[b.kind].steers || speed < 0.35) return;
  const off = wrapAngle(atan2(b.vy, b.vx) - b.angle);
  b.spin += (off * RIDE.swing * Math.min(1, speed) - b.spin * 4) * DT;
}

/** Keeps riders and groceries where they belong. */
export function followRide(w: World): void {
  const count = new Map<number, number>();
  for (const b of w.bodies) {
    if (!b.alive || b.inside < 0) continue;
    const v = w.bodies[b.inside];
    b.vx = v.vx;
    b.vy = v.vy;
    b.vz = 0;
    b.support = v.support;
    if (b.kind === 'player') {
      b.x = v.x;
      b.y = v.y;
      b.z = v.z + (KINDS[v.kind].seat ?? 0);
      continue;
    }
    const n = count.get(v.id) ?? 0;
    count.set(v.id, n + 1);
    // Four corners of the basket, then a second layer.
    const x = (n % 4 < 2 ? 0.3 : -0.3) * v.hx * 2 * 0.95;
    const y = (n % 2 ? 0.22 : -0.22) * v.hy * 2;
    const c = cos(v.angle);
    const s = sin(v.angle);
    b.x = v.x + x * c - y * s;
    b.y = v.y + x * s + y * c;
    b.z = v.z + v.h * 0.45 + (n >= 4 ? 0.22 : 0);
    b.angle = v.angle + n * 1.3;
    b.spin = 0;
  }
}
