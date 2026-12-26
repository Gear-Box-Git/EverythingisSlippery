import {
  applyImpulse,
  closing,
  type Contact,
  contains,
  findContacts,
  give,
  invInertia,
  invMass,
  isLoose,
  isMoving,
  girth,
} from './collide';
import { KINDS } from './kinds';
import { clamp, len } from './math';
import { controlPlayer, followHands, gripPoint, knockOver, updateSocks } from './moves';
import { catchInBasket, followRide, loseItem, moverOf, pushTrolley, riderOf, steerWheels } from './ride';
import { BOUNCE, CLIMB_SPEED, DT, FLOP, FRICTION, GRAB, GRAVITY, GRIPPY, RIDE, RUG_FRICTION, SOCK, SPILL_SPEED, Surface } from './tuning';
import { AIR, type Body, FLOOR, type Input, NO_INPUT, type Player, Pose, type World } from './world';

const SOLVER_PASSES = 8;

/**
 * Moves the world on by one tick. The same world and the same inputs always
 * give the same result, on every machine.
 */
export function stepWorld(w: World, inputs: readonly Input[]): void {
  w.events = [];
  w.tick++;

  const driving = new Set<number>();
  w.players.forEach((p, i) => {
    const mover = controlPlayer(w, i, inputs[i] ?? NO_INPUT);
    if (mover >= 0) driving.add(mover);
    brakeOnSock(w, p);
    pushTrolley(w, i);
  });

  const platforms = w.bodies.filter((b) => isLoose(b) && KINDS[b.kind].platformGrip);
  for (const b of w.bodies) if (isLoose(b) && b.mass > 0) {
      findSupport(platforms, b);
      steerWheels(b);
    }
  applyFriction(w, driving);
  solve(w);

  const before = w.players.map((p) => ({ x: w.bodies[p.body].x, y: w.bodies[p.body].y }));
  for (const b of w.bodies) {
    if (KINDS[b.kind].driven && b.alive) drive(w, b);
    if (!isLoose(b) || b.mass === 0) continue;
    if (b.ignoreTicks > 0 && --b.ignoreTicks === 0) b.ignore = -1;
    b.x += b.vx * DT;
    b.y += b.vy * DT;
    b.angle += b.spin * DT;
    fall(w, platforms, b);
    keepInRoom(w, b);
  }
  for (const p of w.players) if (w.bodies[p.body].alive) keepGrip(w, p);
  followRide(w);
  w.players.forEach((p, i) => {
    const b = w.bodies[p.body];
    if (!b.alive) return;
    followHands(w, p);
    updateSocks(w, i, len(b.x - before[i].x, b.y - before[i].y));
  });
}

/** Moves something that drives itself. */
function drive(w: World, b: Body): void {
  b.x += b.vx * DT;
  b.y += b.vy * DT;
  const mop = KINDS[b.kind].cleans;
  if (mop) w.floor.clean(b.x, b.y, mop);
  if (b.leaves > 0 && --b.leaves === 0) {
    b.alive = false;
    b.vx = b.vy = 0;
  }
}

/** The last word against being squeezed out through a wall. */
function keepInRoom(w: World, b: Body): void {
  const slack = 0.15;
  const r = Math.min(b.hx, b.hy) - slack;
  const x = clamp(b.x, r, w.floor.width - r);
  const y = clamp(b.y, r, w.floor.depth - r);
  if (x !== b.x) b.vx = 0;
  if (y !== b.y) b.vy = 0;
  b.x = x;
  b.y = y;
}

/** The grippy sock gives one proper stop, then it is worn out. */
function brakeOnSock(w: World, p: Player): void {
  if (p.grippy !== 2) return;
  const b = moverOf(w, p);
  if (b.support === AIR) return;
  // On a rug it grips the rug, not the floor.
  const rug = b.support >= 0 ? w.bodies[b.support] : null;
  const vx = b.vx - (rug ? rug.vx - rug.spin * (b.y - rug.y) : 0);
  const vy = b.vy - (rug ? rug.vy + rug.spin * (b.x - rug.x) : 0);
  const v = len(vx, vy);
  const slow = GRIPPY.brake * DT;
  const k = v <= slow ? 1 : slow / v;
  if (k === 1) p.grippy = 0;
  applyImpulse(b, -vx * k * b.mass, -vy * k * b.mass, b.x, b.y);
  if (rug) applyImpulse(rug, vx * k * b.mass, vy * k * b.mass, b.x, b.y);
}

// --- Standing on things ----------------------------------------------------

/** The highest thing under a body that can hold it up. */
function groundUnder(platforms: Body[], b: Body): Body | null {
  let best: Body | null = null;
  for (const p of platforms) {
    const t = p.z + p.h;
    if (p === b || b.z < t - 0.11 || (best && t <= best.z + best.h)) continue;
    if (KINDS[p.kind].flat && KINDS[b.kind].flat) continue;
    if (contains(p, b.x, b.y)) best = p;
  }
  return best;
}

function findSupport(platforms: Body[], b: Body): void {
  const ground = groundUnder(platforms, b);
  const top = ground ? ground.z + ground.h : 0;
  if (b.z > top + 0.001 || b.vz > 0) b.support = AIR;
  else {
    b.support = ground ? ground.id : FLOOR;
    b.z = top;
    b.vz = 0;
  }
}

function fall(w: World, platforms: Body[], b: Body): void {
  if (b.support !== AIR) return;
  b.vz -= GRAVITY * DT;
  b.z += b.vz * DT;
  if (catchInBasket(w, b)) return;
  const ground = groundUnder(platforms, b);
  const top = ground ? ground.z + ground.h : 0;
  if (b.z > top) return;
  const speed = -b.vz;
  b.z = top;
  b.vz = speed > 1.2 ? speed * BOUNCE.ground : 0;
  if (speed > 1.2) w.events.push({ type: 'land', body: b.id, speed });
  if (speed > SPILL_SPEED) burst(w, b);
}

/** Breaks a butter dish, a soap bottle or a honey jar. The spill stays for the round. */
function burst(w: World, b: Body): void {
  const spill = KINDS[b.kind].spill;
  if (!spill || !b.alive) return;
  b.alive = false;
  w.floor.splat(b.x, b.y, spill.radius, spill.surface, b.id);
  w.events.push({ type: 'spill', x: b.x, y: b.y, ...spill });
}

// --- Friction --------------------------------------------------------------

/** Friction between a body and the bare floor. */
function floorFriction(w: World, b: Body): number {
  let mu = 0;
  if (b.r > 0 && b.r < 0.4) mu = FRICTION[w.floor.at(b.x, b.y)];
  else {
    // Big things feel the average of what is under them.
    const dx = b.hx * 0.6;
    const dy = b.hy * 0.6;
    for (const [x, y] of [
      [0, 0],
      [dx, dy],
      [-dx, dy],
      [-dx, -dy],
      [dx, -dy],
    ]) {
      const f = FRICTION[w.floor.at(b.x + x, b.y + y)];
      mu += (b.kind === 'rug' && f === FRICTION[Surface.Wax] ? RUG_FRICTION : f) / 5;
    }
  }
  return mu;
}

function applyFriction(w: World, driving: Set<number>): void {
  // What each platform carries presses it on to the floor.
  const load = w.bodies.map((b) => b.mass);
  for (const b of w.bodies) if (isLoose(b) && b.support >= 0) load[b.support] += b.mass;

  // A pull moves a rug and everyone on it alike, however many there are.
  for (const b of w.bodies) {
    if ((b.pullX === 0 && b.pullY === 0) || !isLoose(b) || b.mass === 0 || b.support === AIR) continue;
    b.vx += (b.pullX * DT * load[b.id]) / b.mass;
    b.vy += (b.pullY * DT * load[b.id]) / b.mass;
  }

  const byBody = new Map<number, Player>();
  for (const p of w.players) byBody.set(p.body, p);

  // First the floor slows things down, then platforms and their riders settle together.
  for (const b of w.bodies) {
    if (!isLoose(b) || b.mass === 0 || b.support !== FLOOR || !isMoving(b) || driving.has(b.id)) continue;
    let mu: number;
    const p = byBody.get(b.id);
    if (p) {
      const under = w.floor.at(b.x, b.y);
      mu = FRICTION[under === Surface.Wax && p.butter > 0 ? Surface.Butter : under];
      mu += (2 - p.socks) * SOCK.bareFriction;
      if (p.pose === Pose.Flop || p.pose === Pose.Tumble) mu *= FLOP.frictionScale;
    } else mu = floorFriction(w, b) * (KINDS[b.kind].rolls ?? 1);
    const slow = (mu * GRAVITY * DT * load[b.id]) / b.mass;
    const v = len(b.vx, b.vy);
    if (v <= slow) b.vx = b.vy = 0;
    else {
      b.vx -= (b.vx / v) * slow;
      b.vy -= (b.vy / v) * slow;
    }
    // Twisting friction of a flat round patch of the same size.
    const twist = slow * b.mass * 0.67 * Math.max(b.hx, b.hy) * invInertia(b);
    b.spin = Math.abs(b.spin) <= twist ? 0 : b.spin - (b.spin > 0 ? twist : -twist);
  }

  for (const b of w.bodies) {
    if (!isLoose(b) || b.mass === 0 || b.support < 0 || driving.has(b.id)) continue;
    const base = w.bodies[b.support];
    const slip = byBody.get(b.id)?.pose === Pose.Flop ? FLOP.frictionScale : 1;
    const vx = b.vx - (base.vx - base.spin * (b.y - base.y));
    const vy = b.vy - (base.vy + base.spin * (b.x - base.x));
    const v = len(vx, vy);
    const most = (KINDS[base.kind].platformGrip ?? 0) * slip * GRAVITY * DT;
    if (v > 0) {
      const nx = -vx / v;
      const ny = -vy / v;
      const j = Math.min(most * b.mass, v / (invMass(b) + give(base, nx, ny, b.x, b.y)));
      applyImpulse(b, nx * j, ny * j, b.x, b.y);
      applyImpulse(base, -nx * j, -ny * j, b.x, b.y);
    }
    if (b.kind !== 'player') b.spin += clamp(base.spin - b.spin, -most * 4, most * 4);
  }
}

// --- Bumps and grips -------------------------------------------------------

function solve(w: World): void {
  const contacts: Contact[] = [];
  const all = w.bodies.filter(isLoose);
  // Two still things can't bump, and most of a room is still. The order of pairs
  // must stay by id, because it decides the result.
  const moving = all.filter(isMoving);
  let nextMoving = 0;
  for (let i = 0; i < all.length; i++) {
    const a = all[i];
    if (moving[nextMoving] === a) nextMoving++;
    const still = moving[nextMoving - 1] !== a;
    const others = still ? moving : all;
    for (let k = still ? nextMoving : i + 1; k < others.length; k++) {
      const b = others[k];
      if (a.mass === 0 && b.mass === 0) continue;
      if (a.ignore === b.id || b.ignore === a.id || a.support === b.id || b.support === a.id) continue;
      if (a.kind === 'player' && b.kind === 'player' && slidesThroughLegs(w, a, b)) continue;
      findContacts(a, b, contacts);
    }
  }

  const goals = contacts.map((c) => {
    const v = closing(c.a, c.b, c.nx, c.ny, c.px, c.py);
    const e = c.a.mass === 0 || c.b.mass === 0 ? BOUNCE.wall : BOUNCE.body;
    return { arrival: -v, goal: v < -0.25 ? -v * e : 0, total: 0 };
  });

  const grips = w.players.filter((p) => p.gripping >= 0 && w.bodies[p.body].alive);
  for (const p of grips) steadyGrip(w, p);

  for (let pass = 0; pass < SOLVER_PASSES; pass++) {
    contacts.forEach((c, i) => {
      const g = goals[i];
      const v = closing(c.a, c.b, c.nx, c.ny, c.px, c.py);
      const k = give(c.a, c.nx, c.ny, c.px, c.py) + give(c.b, c.nx, c.ny, c.px, c.py);
      const next = Math.max(0, g.total + (g.goal - v) / k);
      const j = next - g.total;
      g.total = next;
      applyImpulse(c.a, -c.nx * j, -c.ny * j, c.px, c.py);
      applyImpulse(c.b, c.nx * j, c.ny * j, c.px, c.py);
    });
    for (const p of grips) pullGrip(w, p);
  }

  contacts.forEach((c, i) => {
    rub(c, goals[i].total);
    // Push overlapping things apart, the lighter one furthest.
    const total = invMass(c.a) + invMass(c.b);
    const fix = (Math.max(0, c.depth - 0.004) * 0.6) / total;
    c.a.x -= c.nx * fix * invMass(c.a);
    c.a.y -= c.ny * fix * invMass(c.a);
    c.b.x += c.nx * fix * invMass(c.b);
    c.b.y += c.ny * fix * invMass(c.b);
  });
  contacts.forEach((c, i) => {
    const speed = goals[i].arrival;
    if (speed < 0.4) return;
    w.events.push({ type: 'bump', x: c.px, y: c.py, z: Math.max(c.a.z, c.b.z), speed, a: c.a.id, b: c.b.id });
    hit(w, c.a, c.b, speed);
    hit(w, c.b, c.a, speed);
  });
}

/** What a bump does to `b`: knocks a player over, or breaks something that spills. */
function hit(w: World, b: Body, by: Body, speed: number): void {
  if (!b.alive) return;
  if (KINDS[b.kind].spill && speed > SPILL_SPEED) burst(w, b);
  const felt = speed * Math.sqrt(by.mass === 0 ? 1 : by.mass / (b.mass + by.mass));
  if (KINDS[b.kind].seat !== undefined) {
    if (felt > RIDE.loseItemSpeed) loseItem(w, b);
    const rider = riderOf(w, b.id);
    if (rider >= 0 && (felt > RIDE.throwOutSpeed || KINDS[by.kind].bowls)) knockOver(w, rider);
  }
  if (b.kind !== 'player') return;
  if (felt > FLOP.knockSpeed || KINDS[by.kind].bowls)
    knockOver(
      w,
      w.players.findIndex((p) => p.body === b.id),
    );
}

function slidesThroughLegs(w: World, a: Body, b: Body): boolean {
  const down = (body: Body) => w.players.some((p) => p.body === body.id && p.pose === Pose.Flop);
  return down(a) !== down(b);
}

/** Scraping past something sets it spinning. */
function rub(c: Contact, pressed: number): void {
  const player = c.a.kind === 'player' || c.b.kind === 'player';
  const tx = -c.ny;
  const ty = c.nx;
  const v = closing(c.a, c.b, tx, ty, c.px, c.py);
  const k = give(c.a, tx, ty, c.px, c.py) + give(c.b, tx, ty, c.px, c.py);
  const most = pressed * (player ? 0.05 : 0.15);
  const j = clamp(-v / k, -most, most);
  applyImpulse(c.a, -tx * j, -ty * j, c.px, c.py);
  applyImpulse(c.b, tx * j, ty * j, c.px, c.py);
}

function gripDamping(t: Body): number {
  if (t.kind === 'player') return GRAB.playerDamping;
  if (t.mass > 0) return GRAB.looseDamping;
  return KINDS[t.kind].post ? GRAB.postDamping : GRAB.wallDamping;
}

/** Hanging on to a wall stops you, and loose furniture settles into moving with you. */
function steadyGrip(w: World, p: Player): void {
  const b = moverOf(w, p);
  const t = w.bodies[p.gripping];
  const g = gripPoint(w, p);
  const vx = closing(t, b, 1, 0, g.x, g.y);
  const vy = closing(t, b, 0, 1, g.x, g.y);
  const v = len(vx, vy);
  if (v === 0) return;
  const nx = vx / v;
  const ny = vy / v;
  const j = (v * Math.min(1, gripDamping(t) * DT)) / (invMass(b) + give(t, nx, ny, g.x, g.y));
  applyImpulse(b, -nx * j, -ny * j, b.x, b.y);
  applyImpulse(t, nx * j, ny * j, g.x, g.y);
}

/** Arms work like a rope: they can't get longer. */
function pullGrip(w: World, p: Player): void {
  const b = moverOf(w, p);
  const t = w.bodies[p.gripping];
  const g = gripPoint(w, p);
  const dx = b.x - g.x;
  const dy = b.y - g.y;
  const d = len(dx, dy);
  if (d === 0 || d < p.gripLength - 0.001) return;
  const nx = dx / d;
  const ny = dy / d;
  // The player never spins, so their speed is the same at the hand.
  const v = closing(t, b, nx, ny, g.x, g.y);
  if (v <= 0) return;
  const j = v / (invMass(b) + give(t, nx, ny, g.x, g.y));
  applyImpulse(b, -nx * j, -ny * j, b.x, b.y);
  applyImpulse(t, nx * j, ny * j, g.x, g.y);
}

function keepGrip(w: World, p: Player): void {
  if (p.gripping < 0) return;
  const b = moverOf(w, p);
  const t = w.bodies[p.gripping];
  // Pull in close, except round a post or hand in hand, where the length makes the swing.
  if (KINDS[t.kind].flat) {
    // Haul yourself back on to a rug by its fringe.
    p.gripLength -= CLIMB_SPEED * DT;
    if (p.gripLength <= 0) {
      climbOn(w, p, b, t);
      return;
    }
  } else if (t.kind !== 'player' && !KINDS[t.kind].post) {
    p.gripLength = Math.max(girth(b) + 0.12, p.gripLength - GRAB.pullIn * DT);
  }
  const g = gripPoint(w, p);
  const dx = b.x - g.x;
  const dy = b.y - g.y;
  const d = len(dx, dy);
  // Take up the slack on the way in, so a swing starts at your closest and keeps all your speed.
  if (KINDS[t.kind].post) p.gripLength = Math.max(girth(b) + t.r + 0.1, Math.min(p.gripLength, d));
  if (d <= p.gripLength) return;
  if (KINDS[t.kind].post) {
    // Follow the curve exactly, or a long swing would lose speed for no visible reason.
    const side = (b.vy * dx - b.vx * dy) / d;
    const speed = side < 0 ? -len(b.vx, b.vy) : len(b.vx, b.vy);
    b.vx = (-dy / d) * speed;
    b.vy = (dx / d) * speed;
  }
  const fix = (d - p.gripLength) / d / (invMass(b) + invMass(t));
  b.x -= dx * fix * invMass(b);
  b.y -= dy * fix * invMass(b);
  t.x += dx * fix * invMass(t);
  t.y += dy * fix * invMass(t);
}

function climbOn(w: World, p: Player, b: Body, rug: Body): void {
  const g = gripPoint(w, p);
  const d = len(rug.x - g.x, rug.y - g.y);
  if (d > 0) {
    b.x = g.x + ((rug.x - g.x) / d) * 0.12;
    b.y = g.y + ((rug.y - g.y) / d) * 0.12;
  }
  b.vx = rug.vx;
  b.vy = rug.vy;
  p.gripping = -1;
  p.grabLocked = true;
  w.events.push({ type: 'climb', player: w.players.indexOf(p) });
}
