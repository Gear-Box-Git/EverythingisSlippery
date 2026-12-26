import { applyImpulse, closestPoint, closing, contains, girth, invMass, isLoose } from './collide';
import { CELL } from './floor';
import { KINDS } from './kinds';
import { TAU, atan2, clamp, cos, len, sin, wrapAngle } from './math';
import { BUTTER, DT, FLOP, GRAB, GRIPPY, HONEY_FLING_SPEED, JET, PUSH, RIDE, SHOVE, SHUFFLE, Surface, TRAY } from './tuning';
import { basketInReach, dismount, freeSpot, mount, moverOf, seatInReach, settleMass, stow, topItem } from './ride';
import { AIR, type Body, Button, FLOOR, type Input, type Player, Pose, type World } from './world';

/** The four moves: shuffle, shove or throw, grab and flop. */

const DEAD_ZONE = 0.18;

const bodyOf = (w: World, p: Player) => w.bodies[p.body];
const isDown = (p: Player) => p.pose !== Pose.Up;
const isFixed = (b: Body) => b.mass === 0;

/** What the feet or belly of a body are touching. Rugs hide the floor. */
export function surfaceUnder(w: World, b: Body): Surface | 'platform' | 'air' {
  if (b.support === AIR) return 'air';
  return b.support === FLOOR ? w.floor.at(b.x, b.y) : 'platform';
}

/** How hard you are pushing: 1, 2 or 3. Only three, so that people can repeat a push exactly. */
export function notchOf(p: Player): number {
  if (p.charge < 0) return 0;
  let n = 0;
  for (const t of SHOVE.notchTicks) if (p.charge >= t) n++;
  return n;
}

/** The exact direction a push goes: your aim, snapped to 64 steps. */
export function aimOf(p: Player): { x: number; y: number } {
  const step = TAU / SHOVE.aimSteps;
  const a = Math.floor(p.facing / step + 0.5) * step;
  return { x: cos(a), y: sin(a) };
}

/** Runs one player's controls. Returns the body that their feet are driving along, or -1. */
export function controlPlayer(w: World, index: number, input: Input): number {
  const p = w.players[index];
  const b = bodyOf(w, p);
  const held = input.buttons;
  const pressed = held & ~p.buttons;
  p.buttons = held;
  if (!b.alive) return -1;

  const mag = Math.min(1, len(input.x, input.y) / 127);
  const pushing = mag > DEAD_ZONE;
  const wish = pushing ? atan2(input.y, input.x) : p.facing;

  updatePose(w, index, held, pressed, wish);
  if (isDown(p)) return pushing && crawl(w, p, b, cos(wish), sin(wish)) ? b.id : -1;

  // Turn fast towards a new direction, and slowly when nearly there, for fine aim.
  const off = wrapAngle(wish - p.facing);
  const rate = clamp(Math.abs(off) * 9, 1.2, p.charge >= 0 ? 9 : 14) * DT;
  p.facing = wrapAngle(p.facing + clamp(off, -rate, rate));

  if (spray(w, index, held, pressed)) {
    updateGrab(w, index, held, pressed);
    return -1;
  }
  if (pressed & Button.Shove) p.charge = 0;
  else if (p.charge >= 0 && held & Button.Shove) p.charge++;
  if (p.charge >= 0 && !(held & Button.Shove)) {
    release(w, index);
    p.charge = -1;
  }

  updateGrab(w, index, held, pressed);

  // While you wind up a push, the stick aims it and your feet stay still.
  const mover = moverOf(w, p);
  return pushing && p.charge < 0 && shuffle(w, p, mover, cos(wish), sin(wish), mag) ? mover.id : -1;
}

// --- Shuffle ---------------------------------------------------------------

function shuffle(w: World, p: Player, b: Body, dx: number, dy: number, mag: number): boolean {
  const under = surfaceUnder(w, b);
  if (under === 'air') return false;
  const rug = under === 'platform' ? w.bodies[b.support] : null;
  const floor = under === 'platform' ? Surface.Wax : under === Surface.Wax && p.butter > 0 ? Surface.Butter : under;
  const ride = p.riding >= 0;
  const cart = !ride && p.gripping >= 0 && KINDS[w.bodies[p.gripping].kind].steers ? w.bodies[p.gripping] : null;
  const accel = (rug ? SHUFFLE.rugAccel : SHUFFLE.accel[floor]) * mag * DT * (ride ? RIDE.scoot : cart ? PUSH.accel : 1);
  const top = (rug ? SHUFFLE.rugTopSpeed : SHUFFLE.topSpeed[floor]) * mag * (ride ? RIDE.scootSpeed : cart ? PUSH.topSpeed : 1);
  const bend = (rug ? SHUFFLE.rugBend : SHUFFLE.bend[floor]) * mag * DT * (ride ? RIDE.lean : cart ? PUSH.bend : 1);

  // Feet work against whatever they stand on.
  const baseX = rug ? rug.vx - rug.spin * (b.y - rug.y) : 0;
  const baseY = rug ? rug.vy + rug.spin * (b.x - rug.x) : 0;
  const vx = b.vx - baseX;
  const vy = b.vy - baseY;
  const speed = len(vx, vy);
  let nx = vx;
  let ny = vy;
  let driving = false;

  if (speed < SHUFFLE.commitSpeed) {
    const ex = dx * top - vx;
    const ey = dy * top - vy;
    const e = len(ex, ey);
    const k = e > accel ? accel / e : 1;
    nx += ex * k;
    ny += ey * k;
    driving = true;
  } else {
    const fx = vx / speed;
    const fy = vy / speed;
    const along = dx * fx + dy * fy;
    const side = dy * fx - dx * fy;
    let out = speed;
    if (along > 0 && speed < top) {
      out = Math.min(top, speed + accel * along);
      driving = true;
    }
    // Turning keeps the speed, so a bend never works as a brake.
    const turn = (side * bend) / speed;
    nx = (fx * cos(turn) - fy * sin(turn)) * out;
    ny = (fx * sin(turn) + fy * cos(turn)) * out;
  }

  const jx = (nx - vx) * b.mass;
  const jy = (ny - vy) * b.mass;
  applyImpulse(b, jx, jy, b.x, b.y);
  if (rug) applyImpulse(rug, -jx, -jy, b.x, b.y);
  if (cart) applyImpulse(cart, (nx - vx) * cart.mass, (ny - vy) * cart.mass, cart.x, cart.y);
  return driving;
}

// --- Shove and throw -------------------------------------------------------

export type Push =
  | { type: 'throw'; item: Body }
  | { type: 'shove'; target: Body; x: number; y: number }
  | { type: 'sock' }
  | { type: 'none' };

/** What would happen if this player let go of shove right now. */
export function planPush(w: World, index: number, notch: number): Push {
  const p = w.players[index];
  const hands = p.carrying >= 0 ? w.bodies[p.carrying] : null;
  const oneHand = hands !== null && !!KINDS[hands.kind].oneHand;
  if (hands && !oneHand) return { type: 'throw', item: hands };
  const b = moverOf(w, p);
  const mine = girth(b);
  const aim = aimOf(p);
  let best: Push = { type: 'none' };
  let bestScore = Infinity;
  for (const t of w.bodies) {
    if (!isLoose(t) || t === b || t.id === b.support || KINDS[t.kind].flat || t.z > 1.3) continue;
    if (t.support === b.id) continue;
    const q = closestPoint(t, b.x, b.y);
    const dx = q.x - b.x;
    const dy = q.y - b.y;
    const d = len(dx, dy);
    if (d - mine > SHOVE.reach) continue;
    const dot = d > 0 ? (dx * aim.x + dy * aim.y) / d : 1;
    if (dot < SHOVE.cone) continue;
    // Prefer the thing you aim at, then the thing that will send you furthest.
    const heft = isFixed(t) ? 1 : t.mass / (t.mass + b.mass);
    const score = d - mine + (1 - dot) * 0.8 - heft * 0.4;
    if (score < bestScore) {
      bestScore = score;
      best = { type: 'shove', target: t, x: q.x, y: q.y };
    }
  }
  // With a tray up and nothing to push, the top of the pile is what you have to throw.
  if (best.type === 'none' && hands) return { type: 'throw', item: topOfPile(w, index) ?? hands };
  // In a trolley, the groceries are the fuel.
  if (best.type === 'none' && p.riding >= 0) {
    const item = topItem(w, p.riding);
    if (item) return { type: 'throw', item };
  }
  if (best.type === 'none' && notch >= 3 && p.socks > 0) return { type: 'sock' };
  return best;
}

/** What a player has stacked on their tray, from the bottom up. */
export function pileOf(w: World, index: number): Body[] {
  return w.bodies.filter((o) => o.alive && o.heldBy === index && o.stack > 0).sort((a, b) => a.stack - b.stack);
}

const topOfPile = (w: World, index: number): Body | undefined => pileOf(w, index).pop();

/** Puts something on top of the pile. The player must already carry a tray. */
export function stackOn(w: World, index: number, item: Body): void {
  item.stack = pileOf(w, index).length + 1;
  item.heldBy = index;
  settleMass(w, moverOf(w, w.players[index]));
  followHands(w, w.players[index]);
}

/** Takes something off the pile, and closes the gap it leaves. It keeps the player's speed. */
export function unstack(w: World, index: number, item: Body): void {
  for (const o of pileOf(w, index)) if (o.stack > item.stack) o.stack--;
  freeFromHands(w, w.players[index], item);
}

/**
 * How hard to push `target` away. Arms always do the same amount of work, so
 * a heavier target moves less and sends you further.
 */
function pushImpulse(w: World, p: Player, target: number, notch: number): number {
  const v = SHOVE.wallSpeed * SHOVE.notchPower[notch - 1];
  const me = moverOf(w, p).mass;
  // A trolley is extra weight, not extra strength.
  const arms = bodyOf(w, p).mass;
  const shared = target === 0 ? me : (me * target) / (me + target);
  return v * Math.sqrt(arms * shared);
}

function release(w: World, index: number): void {
  const p = w.players[index];
  const b = moverOf(w, p);
  const notch = notchOf(p);
  const push = planPush(w, index, notch);
  const aim = aimOf(p);

  if (push.type === 'none') {
    w.events.push({ type: 'whiff', player: index });
    return;
  }
  if (push.type === 'shove') {
    const t = push.target;
    letGo(p);
    const reduced = 1 / (invMass(b) + invMass(t));
    // Your arms first soak up the speed you arrived with, so the push itself is always the same.
    const arrival = Math.max(0, -closing(b, t, aim.x, aim.y, push.x, push.y));
    const j = pushImpulse(w, p, t.mass, notch) + arrival * reduced;
    applyImpulse(b, -aim.x * j, -aim.y * j, b.x, b.y);
    applyImpulse(t, aim.x * j, aim.y * j, push.x, push.y);
    w.events.push({ type: 'shove', player: index, target: t.id, notch, x: push.x, y: push.y });
    const other = w.players.findIndex((o) => o.body === t.id);
    if (other >= 0 && notch === 3) dropCarried(w, other);
    return;
  }

  let item: Body;
  if (push.type === 'sock') {
    item = spawnSock(w, bodyOf(w, p));
    p.socks--;
    w.events.push({ type: 'sock', player: index });
  } else {
    item = push.item;
    if (item.inside >= 0) {
      item.inside = -1;
      settleMass(w, b);
      item.vx = b.vx;
      item.vy = b.vy;
      item.spin = 0;
    } else if (item.stack > 0) unstack(w, index, item);
    else detach(w, p);
    w.events.push({ type: 'throw', player: index, item: item.id, notch });
  }
  // Holding on to something while you throw would swallow the kick.
  letGo(p);
  const j = pushImpulse(w, p, item.mass, notch);
  b.vx -= (aim.x * j) / b.mass;
  b.vy -= (aim.y * j) / b.mass;
  const speed = Math.min(SHOVE.maxThrowSpeed * SHOVE.notchPower[notch - 1], j / item.mass);
  placeInFront(w, b, item, aim.x, aim.y, SHOVE.throwHeight);
  item.vx += aim.x * speed;
  item.vy += aim.y * speed;
  item.vz = SHOVE.throwLift;
  item.ignore = b.id;
  item.ignoreTicks = 14;
}

function spawnSock(w: World, from: Body): Body {
  // Reuse a sock that has been put back on, so the list of bodies can't grow for ever.
  let s = w.bodies.find((o) => o.kind === 'sock' && !o.alive);
  if (!s) {
    s = { ...from, id: w.bodies.length, kind: 'sock' };
    w.bodies.push(s);
  }
  const def = KINDS.sock;
  s.alive = true;
  s.r = s.hx = s.hy = def.r!;
  s.h = def.h;
  s.mass = def.mass;
  s.angle = 0;
  s.spin = 0;
  s.heldBy = -1;
  s.inside = -1;
  s.vx = from.vx;
  s.vy = from.vy;
  s.support = AIR;
  return s;
}

/** Puts an item at arm's length, or on the spot when a wall is in the way. */
function placeInFront(w: World, b: Body, item: Body, ax: number, ay: number, z: number): void {
  const d = girth(b) + girth(item) * 0.6;
  const x = b.x + ax * d;
  const y = b.y + ay * d;
  const blocked = !freeSpot(w, x, y, girth(item), z, isFixed);
  item.x = blocked ? b.x : x;
  item.y = blocked ? b.y : y;
  item.z = z;
  item.support = AIR;
}

/** Holding shove with a fire extinguisher sprays it: a jet one way, and you the other. */
function spray(w: World, index: number, held: number, pressed: number): boolean {
  const p = w.players[index];
  if (p.carrying < 0 || !(held & Button.Shove)) return false;
  const item = w.bodies[p.carrying];
  const jet = KINDS[item.kind].jet;
  if (!jet) return false;
  if (item.fuel <= 0) {
    // Empty: the press that emptied it does nothing more, and the next one winds up a throw.
    if (pressed & Button.Shove) item.fuel = 0;
    return item.fuel < 0;
  }
  p.charge = -1;
  item.fuel--;
  if (item.fuel === 0) item.fuel = -1;
  const b = moverOf(w, p);
  const aim = aimOf(p);
  applyImpulse(b, -aim.x * jet.push * DT, -aim.y * jet.push * DT, b.x, b.y);
  for (const t of w.bodies) {
    if (!isLoose(t) || t === b || t.mass === 0 || KINDS[t.kind].flat) continue;
    const dx = t.x - b.x;
    const dy = t.y - b.y;
    const d = len(dx, dy);
    if (d === 0 || d > JET.reach || (dx * aim.x + dy * aim.y) / d < JET.cone) continue;
    const j = JET.blow * (1 - (d / JET.reach) * 0.6) * DT;
    applyImpulse(t, aim.x * j, aim.y * j, t.x, t.y);
  }
  w.events.push({ type: 'spray', player: index });
  return true;
}

// --- Grab ------------------------------------------------------------------

export function gripPoint(w: World, p: Player): { x: number; y: number } {
  const t = w.bodies[p.gripping];
  const c = cos(t.angle);
  const s = sin(t.angle);
  return { x: t.x + p.gripX * c - p.gripY * s, y: t.y + p.gripX * s + p.gripY * c };
}

function letGo(p: Player): void {
  if (p.gripping >= 0) p.grabLocked = true;
  p.gripping = -1;
}

function freeFromHands(w: World, p: Player, item: Body): void {
  const b = bodyOf(w, p);
  item.heldBy = -1;
  item.stack = 0;
  item.support = AIR;
  item.vx = b.vx;
  item.vy = b.vy;
  item.vz = 0;
  item.spin = 0;
  settleMass(w, moverOf(w, p));
}

function detach(w: World, p: Player): void {
  freeFromHands(w, p, w.bodies[p.carrying]);
  p.carrying = -1;
  p.grabLocked = true;
}

/** Lets go of whatever they carry. It keeps their speed and flies on. */
export function dropCarried(w: World, index: number, lift = 0.8): void {
  const p = w.players[index];
  if (p.carrying < 0) return;
  const item = w.bodies[p.carrying];
  const b = moverOf(w, p);
  pileOf(w, index).forEach((o, i) => {
    freeFromHands(w, p, o);
    o.vx += cos(p.facing) * TRAY.scatter * (i + 1);
    o.vy += sin(p.facing) * TRAY.scatter * (i + 1);
    o.vz = lift;
    o.ignore = b.id;
    o.ignoreTicks = 14;
  });
  detach(w, p);
  placeInFront(w, b, item, cos(p.facing), sin(p.facing), SHOVE.throwHeight * 0.8);
  item.vz = lift;
  item.ignore = b.id;
  item.ignoreTicks = 14;
  w.events.push({ type: 'drop', player: index });
}

function updateGrab(w: World, index: number, held: number, pressed: number): void {
  const p = w.players[index];
  const oneHand = p.carrying >= 0 && !!KINDS[w.bodies[p.carrying].kind].oneHand;
  if (pressed & Button.Grab && p.carrying >= 0 && !oneHand) {
    const basket = basketInReach(w, p);
    if (basket) {
      const item = w.bodies[p.carrying];
      detach(w, p);
      stow(w, item, basket, index);
      return;
    }
    dropCarried(w, index, 0);
    return;
  }
  if (!(held & Button.Grab)) {
    p.gripping = -1;
    p.grabLocked = false;
    p.reaching = 0;
    return;
  }
  if (p.gripping >= 0 && !w.bodies[p.gripping].alive) p.gripping = -1;
  // Keep reaching while the button is held, so you can catch things as you fly past.
  if ((p.carrying >= 0 && !oneHand) || p.gripping >= 0 || p.grabLocked) return;

  const b = moverOf(w, p);
  const mine = girth(b);
  const fx = cos(p.facing);
  const fy = sin(p.facing);
  let best: Body | null = null;
  let bestScore = Infinity;
  let at = { x: 0, y: 0 };
  for (const t of w.bodies) {
    if (!isLoose(t) || t === b || t.id === b.support || t.z > 1.6) continue;
    // The hand that is left can hang on to things, but not pick them up.
    if (oneHand && t.kind !== 'player' && t.mass > 0 && t.mass <= GRAB.carryMass) continue;
    // Hands meet hands, and they slide round a post, so both are held by the middle.
    const byMiddle = t.kind === 'player' || KINDS[t.kind].post;
    const q = closestPoint(t, b.x, b.y);
    if (q.inside && KINDS[t.kind].flat) continue;
    const dx = q.x - b.x;
    const dy = q.y - b.y;
    const d = len(dx, dy);
    if (d - mine > GRAB.reach) continue;
    const dot = d > 0 ? (dx * fx + dy * fy) / d : 1;
    const score = d - mine + (1 - dot) * 0.35;
    if (score < bestScore) {
      bestScore = score;
      best = t;
      at = byMiddle ? { x: t.x, y: t.y } : q;
    }
  }
  if (!best) {
    p.reaching++;
    if (p.grippy === 1 && p.reaching > GRIPPY.delay && len(b.vx, b.vy) > 0.8) {
      p.grippy = 2;
      w.events.push({ type: 'brake', player: index });
    }
    return;
  }
  if (best.kind === 'sock' && p.socks < 2) {
    best.alive = false;
    p.socks++;
    p.grabLocked = true;
    w.events.push({ type: 'pickup', player: index });
  } else if (best.kind === 'grippySock') {
    best.alive = false;
    p.grippy = 1;
    p.grabLocked = true;
    w.events.push({ type: 'pickup', player: index });
  } else if (best.kind !== 'player' && !KINDS[best.kind].flat && best.mass > 0 && best.mass <= GRAB.carryMass) {
    const basket = p.riding >= 0 ? basketInReach(w, p) : null;
    if (basket) {
      stow(w, best, basket, index);
      p.grabLocked = true;
    } else pickUp(w, index, best);
  } else {
    const c = cos(best.angle);
    const s = sin(best.angle);
    const dx = at.x - best.x;
    const dy = at.y - best.y;
    p.gripping = best.id;
    p.gripX = dx * c + dy * s;
    p.gripY = dy * c - dx * s;
    p.gripLength = Math.max(KINDS[best.kind].flat ? 0 : mine + 0.1, len(at.x - b.x, at.y - b.y));
    w.events.push({ type: 'grip', player: index });
  }
}

export function pickUp(w: World, index: number, item: Body): void {
  const p = w.players[index];
  const b = moverOf(w, p);
  // Catching something heavy that is moving takes you with it.
  const total = b.mass + item.mass;
  b.vx = (b.vx * b.mass + item.vx * item.mass) / total;
  b.vy = (b.vy * b.mass + item.vy * item.mass) / total;
  item.heldBy = index;
  p.carrying = item.id;
  settleMass(w, b);
  w.events.push({ type: 'pickup', player: index });
}

function hold(item: Body, b: Body, x: number, y: number, z: number, angle: number): void {
  item.x = x;
  item.y = y;
  item.z = z;
  item.angle = angle;
  item.vx = b.vx;
  item.vy = b.vy;
}

/** Keeps a carried item in its player's hands. */
export function followHands(w: World, p: Player): void {
  if (p.carrying < 0) return;
  const b = bodyOf(w, p);
  const item = w.bodies[p.carrying];
  const oneHand = !!KINDS[item.kind].oneHand;
  const d = oneHand ? TRAY.reach : b.r + girth(item) * 0.6;
  // Facing a wall, hold it in close and not through the wall.
  const x = clamp(b.x + cos(p.facing) * d, 0.05, w.floor.width - 0.05);
  const y = clamp(b.y + sin(p.facing) * d, 0.05, w.floor.depth - 0.05);
  hold(item, b, x, y, b.z + (oneHand ? TRAY.height : 0.62), p.facing);
  if (!oneHand) return;
  for (const o of w.bodies)
    if (o.stack > 0 && o.heldBy === item.heldBy) hold(o, b, item.x, item.y, item.z + item.h + (o.stack - 1) * TRAY.step, p.facing);
}

// --- Flop ------------------------------------------------------------------

function updatePose(w: World, index: number, held: number, pressed: number, wish: number): void {
  const p = w.players[index];
  const b = bodyOf(w, p);
  p.poseTicks++;
  if (p.safeTicks > 0) p.safeTicks--;
  switch (p.pose) {
    case Pose.Up:
      if (pressed & Button.Flop && p.riding >= 0) {
        dismount(w, index, wish);
      } else if (pressed & Button.Flop) {
        // Look before letting go: a trolley held by its handle can be further than a hop.
        const seat = seatInReach(w, p);
        if (seat) {
          letGo(p);
          p.charge = -1;
          mount(w, index, seat);
          break;
        }
        fallOver(w, index, Pose.Flop);
        const speed = len(b.vx, b.vy);
        const moving = speed > 0.5;
        const dx = moving ? b.vx / speed : cos(wish);
        const dy = moving ? b.vy / speed : sin(wish);
        p.facing = moving ? atan2(dy, dx) : wish;
        b.vx += dx * FLOP.lunge;
        b.vy += dy * FLOP.lunge;
        w.events.push({ type: 'flop', player: index });
      }
      break;
    case Pose.Flop:
      if (p.poseTicks >= FLOP.minTicks && !(held & Button.Flop) && hasHeadroom(w, b)) startGettingUp(w, index);
      break;
    case Pose.Tumble:
      if (p.poseTicks >= FLOP.tumbleTicks && hasHeadroom(w, b)) startGettingUp(w, index);
      break;
    case Pose.GettingUp:
      if (p.poseTicks >= FLOP.getUpTicks) {
        p.pose = Pose.Up;
        p.poseTicks = 0;
        p.safeTicks = FLOP.safeTicks;
        b.h = KINDS.player.h;
      }
      break;
  }
}

function fallOver(w: World, index: number, pose: Pose): void {
  const p = w.players[index];
  dropCarried(w, index);
  if (p.riding >= 0) dismount(w, index, p.facing);
  letGo(p);
  p.charge = -1;
  p.pose = pose;
  p.poseTicks = 0;
  bodyOf(w, p).h = FLOP.height;
}

export function knockOver(w: World, index: number): void {
  const p = w.players[index];
  if (isDown(p) || p.safeTicks > 0) return;
  fallOver(w, index, Pose.Tumble);
  w.events.push({ type: 'knock', player: index });
}

function startGettingUp(w: World, index: number): void {
  const p = w.players[index];
  p.pose = Pose.GettingUp;
  p.poseTicks = 0;
  // Full height straight away, so nothing can slide over someone who is half up.
  bodyOf(w, p).h = KINDS.player.h;
  w.events.push({ type: 'getup', player: index });
}

/** Wriggles out from under something, so that nobody can get stuck there. */
function crawl(w: World, p: Player, b: Body, dx: number, dy: number): boolean {
  if (p.pose === Pose.GettingUp || p.poseTicks < FLOP.minTicks || b.support === AIR) return false;
  if (len(b.vx, b.vy) > FLOP.crawlSpeed + 0.05 || hasHeadroom(w, b)) return false;
  b.vx = dx * FLOP.crawlSpeed;
  b.vy = dy * FLOP.crawlSpeed;
  return true;
}

/** You can't stand up while part of you is still under a table. */
function hasHeadroom(w: World, b: Body): boolean {
  return !w.bodies.some((o) => {
    if (!o.alive || o === b || !KINDS[o.kind].gap || !isLoose(o)) return false;
    const q = closestPoint(o, b.x, b.y);
    return contains(o, b.x, b.y) || len(q.x - b.x, q.y - b.y) < b.r;
  });
}

// --- Socks -----------------------------------------------------------------

/** Butter sticks to socks and honey stops whatever is in them. */
export function updateSocks(w: World, index: number, moved: number): void {
  const p = w.players[index];
  const b = bodyOf(w, p);
  if (p.riding >= 0) return;
  const under = surfaceUnder(w, b);
  if (under === Surface.Honey) {
    p.butter = 0;
    if (p.carrying >= 0 && len(b.vx, b.vy) > HONEY_FLING_SPEED) dropCarried(w, index);
    return;
  }
  if (under === Surface.Butter && moved > 0) {
    // Look just ahead, or the trail under their own feet would top them up for ever.
    const v = len(b.vx, b.vy);
    const ahead = BUTTER.trailRadius + CELL;
    if (v > 0 && w.floor.at(b.x + (b.vx / v) * ahead, b.y + (b.vy / v) * ahead) === Surface.Butter) {
      p.butter = BUTTER.trailMetres;
      return;
    }
  }
  if ((under === Surface.Wax || under === Surface.Butter) && p.butter > 0 && moved > 0) {
    // The trail thins out as it runs dry.
    const left = p.butter / BUTTER.trailMetres;
    w.floor.paint(b.x, b.y, BUTTER.trailRadius * (0.55 + 0.45 * left), Surface.Butter, true);
    p.butter = Math.max(0, p.butter - moved);
  }
}
