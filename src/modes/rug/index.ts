import { BIG_RUG, FOUNTAIN, LIFTS, lobby } from '../../maps/lobby';
import { closestPoint, contains } from '../../sim/collide';
import { KINDS } from '../../sim/kinds';
import { PI, TAU, atan2, clamp, cos, len, sin } from '../../sim/math';
import { dropCarried } from '../../sim/moves';
import { giveGrippySock, runawayPolisher } from '../../sim/hazards';
import { random } from '../../sim/random';
import { DT, GRAVITY, RUG_FRICTION, Surface, TICK_RATE } from '../../sim/tuning';
import { AIR, type Body, FLOOR, Pose, type World, addBody } from '../../sim/world';
import type { GameMode } from '../mode';
import { cue } from './cues';
import { Phase, stateOf } from './state';
import { DUNK, EVENTS, POINTS, RUCK, RUG, SIZE_FOR, SOCK_BEHIND, START } from './tuning';

/**
 * Last One on the Rug. The rug slides to the fountain in one short ride after
 * another. Being the only one on it is worth the most. A fall is not the end:
 * grab the fringe and climb back. Going into the fountain is, until the next ride.
 */
export const lastOnTheRug: GameMode = {
  id: 'last-on-the-rug',
  name: 'Last One on the Rug',
  kind: 'contest',
  tagline: 'One big rug, already moving. Shove everyone else off before it reaches the fountain.',
  rules: [
    `Last one on the rug: ${POINTS.alone} points. Share it at the fountain: ${POINTS.shared} each.`,
    `Fell off? Grab the fringe and climb back on.`,
    `Knock someone into the fountain: ${POINTS.dunk} point, and they miss the rest of the ride.`,
  ],
  map: lobby,
  minPlayers: 2,
  setup,
  step,
  result(w) {
    const s = stateOf(w);
    if (s.phase !== Phase.Over) return null;
    const best = Math.max(...s.score);
    const headline = best === 0 ? 'The fountain won' : `${s.ride} rides, and the best of you scored ${best}`;
    return { scores: s.score.slice(), headline };
  },
  timeLeft: (w) => Math.max(0, RUG.roundTicks - stateOf(w).clock) / TICK_RATE,
  status(w, player) {
    const s = stateOf(w);
    const where = s.out[player] ? 'out' : isOnRug(w, player) ? 'on the rug' : isHangingOn(w, player) ? 'hanging on' : 'off the rug';
    return `${s.score[player]} · ${where}`;
  },
};

function setup(w: World): void {
  const none = () => w.players.map(() => 0);
  const waiting = (['luggageCart', 'butterDish', 'suitcase', 'suitcaseSmall', 'suitcase'] as const).map((kind) => {
    const b = addBody(w, kind, LIFTS[0], 0.6);
    b.alive = false;
    return b.id;
  });
  // The more people, the more rug.
  const rug = w.bodies.find((b) => b.kind === 'rug')!;
  const size = SIZE_FOR[Math.min(w.players.length, SIZE_FOR.length - 1)];
  rug.hx = BIG_RUG.hx * size;
  rug.hy = BIG_RUG.hy * size;
  Object.assign(w.mode, {
    clock: 0,
    phase: Phase.Ride,
    since: 0,
    ride: 0,
    rug: rug.id,
    fullHx: rug.hx,
    fullHy: rug.hy,
    fountain: w.bodies.find((b) => b.kind === 'fountain')!.id,
    cargo: waiting[0],
    score: none(),
    gained: none(),
    out: none(),
    on: none(),
    shover: none(),
    shovedAt: none(),
    credited: none(),
    alone: -1,
    aloneTicks: 0,
  });
  startRide(w);
}

function step(w: World): void {
  const s = stateOf(w);
  if (s.phase === Phase.Over) return;
  s.clock++;
  s.since++;
  lobbyEvents(w);
  if (s.phase === Phase.Result) {
    if (s.since < RUG.resultTicks) return;
    if (s.clock >= RUG.roundTicks) s.phase = Phase.Over;
    else startRide(w);
    return;
  }
  ruckUp(w);
  pullRug(w);
  notePushes(w);
  dunk(w);
  watchRug(w);
}

// --- A ride ----------------------------------------------------------------

function still(b: Body): void {
  b.vx = b.vy = b.vz = b.spin = 0;
}

function startRide(w: World): void {
  const s = stateOf(w);
  s.ride++;
  s.phase = Phase.Ride;
  s.since = 0;
  s.alone = -1;
  s.aloneTicks = 0;
  const rug = w.bodies[s.rug];
  still(rug);
  Object.assign(rug, { hx: s.fullHx, hy: s.fullHy, x: BIG_RUG.x, y: BIG_RUG.y, angle: 0, vx: RUG.creepStart });

  // Everyone goes round the rug, turned on a little each ride so nobody keeps the best place.
  const n = w.players.length;
  const turn = ((s.ride - 1) * 2 * TAU) / 5 + random(w) * 0.6;
  w.players.forEach((p, i) => {
    dropCarried(w, i, 0);
    const b = w.bodies[p.body];
    const a = turn + (i / n) * TAU;
    still(b);
    Object.assign(b, {
      alive: true,
      x: rug.x + cos(a) * rug.hx * START,
      y: rug.y + sin(a) * rug.hy * START,
      z: rug.h,
      h: KINDS.player.h,
      vx: RUG.creepStart,
      support: rug.id,
      ignore: -1,
      ignoreTicks: 0,
    });
    p.facing = atan2(-sin(a) * rug.hy * START, -cos(a) * rug.hx * START);
    p.charge = -1;
    p.pose = Pose.Up;
    p.poseTicks = 0;
    p.safeTicks = 0;
    p.gripping = -1;
    p.socks = 2;
    p.butter = 0;
    s.gained[i] = 0;
    s.out[i] = 0;
    s.on[i] = 1;
    s.shover[i] = -1;
  });
  if (s.ride > 1) helpLast(w);
  cue(w, 'rug-ride-start', rug.x, -1, rug.y, s.ride);
}

/** Whoever is alone in last place, and well behind, gets the grippy sock. */
function helpLast(w: World): void {
  const score = stateOf(w).score;
  const least = Math.min(...score);
  if (Math.max(...score) - least < SOCK_BEHIND || score.filter((x) => x === least).length > 1) return;
  giveGrippySock(w, score.indexOf(least));
}

/** How fast the rug makes for the fountain, so many ticks into a ride. It starts gently and gets worse. */
const creepSpeed = (since: number) => Math.min(RUG.creepMost, RUG.creepStart + RUG.creepGain * since * DT);
/** How rucked up it is by then, from 0 to 1. */
const ruckedUp = (since: number) => clamp((since * DT - RUCK.from) / RUCK.takes, 0, 1);


/** The rug rucks up as it goes, so there is less and less of it to stand on. */
function ruckUp(w: World): void {
  const s = stateOf(w);
  const rug = w.bodies[s.rug];
  const k = ruckedUp(s.since);
  rug.hx = s.fullHx * (1 - RUCK.along * k);
  rug.hy = s.fullHy * (1 - RUCK.across * k);
}

/** The rug never forgets the fountain, however people steer it. */
function pullRug(w: World): void {
  const rug = w.bodies[stateOf(w).rug];
  const dx = FOUNTAIN.x - rug.x;
  const dy = FOUNTAIN.y - rug.y;
  const d = len(dx, dy);
  if (d === 0) return;
  const along = (rug.vx * dx + rug.vy * dy) / d;
  // Balance friction, then close the gap in speed. Faster than that, it slides freely.
  const pull = clamp(RUG_FRICTION * GRAVITY + (creepSpeed(stateOf(w).since) - along) / RUG.settle, 0, RUG.pull);
  rug.pullX = (dx / d) * pull;
  rug.pullY = (dy / d) * pull;
}

/** Metres between the rug and the fountain's rim. */
export function rugGap(w: World): number {
  const s = stateOf(w);
  const f = w.bodies[s.fountain];
  const q = closestPoint(w.bodies[s.rug], f.x, f.y);
  return q.inside ? 0 : Math.max(0, len(q.x - f.x, q.y - f.y) - f.r);
}

/** Seconds until the rug gets there, if nobody pushes it. */
export function fountainIn(w: World): number {
  const s = stateOf(w);
  const rug = w.bodies[s.rug];
  // Someone who has just steered the rug will soon see it settle back to its own speed.
  let gap = rugGap(w);
  let extra = len(rug.vx, rug.vy) - creepSpeed(s.since);
  let t = 0;
  for (; gap > 0 && t < 60 * 30; t += 6) {
    // The front edge draws back a little as the rug rucks up.
    const lost = s.fullHx * RUCK.along * (ruckedUp(s.since + t + 6) - ruckedUp(s.since + t));
    gap += lost - (creepSpeed(s.since + t) + Math.max(0, extra)) * 6 * DT;
    extra -= RUG_FRICTION * GRAVITY * 6 * DT;
  }
  return t * DT;
}

export function isOnRug(w: World, player: number): boolean {
  const s = stateOf(w);
  const b = w.bodies[w.players[player].body];
  return b.alive && !s.out[player] && contains(w.bodies[s.rug], b.x, b.y);
}
export const isHangingOn = (w: World, player: number) => w.players[player].gripping === stateOf(w).rug;

function watchRug(w: World): void {
  const s = stateOf(w);
  const rug = w.bodies[s.rug];
  const riders: number[] = [];
  let chasing = 0;
  w.players.forEach((p, i) => {
    const on = isOnRug(w, i);
    const x = w.bodies[p.body].x;
    if (on && !s.on[i]) cue(w, 'rug-climbed', x, i, w.bodies[p.body].y);
    if (!on && s.on[i] && !s.out[i]) cue(w, 'rug-fell', x, i, w.bodies[p.body].y);
    s.on[i] = on ? 1 : 0;
    if (on) riders.push(i);
    else if (isHangingOn(w, i)) chasing++;
  });

  const alone = riders.length === 1 && w.players.length > 1 ? riders[0] : -1;
  if (alone !== s.alone) {
    s.alone = alone;
    s.aloneTicks = 0;
  } else if (alone >= 0 && chasing === 0) s.aloneTicks++;
  else s.aloneTicks = 0;

  const left = fountainIn(w);
  if (left < 3.05 && left > 0 && s.since % 60 === 0) cue(w, 'rug-tick', rug.x, -1, rug.y, Math.ceil(left));

  const allOut = s.out.every((o) => o > 0);
  if (rugGap(w) < 0.06 || s.since >= RUG.rideMost || s.aloneTicks >= RUG.aloneTicks || allOut) endRide(w, riders);
}

function endRide(w: World, riders: number[]): void {
  const s = stateOf(w);
  const points = riders.length === 1 ? POINTS.alone : POINTS.shared;
  for (const i of riders) award(w, i, points);
  s.phase = Phase.Result;
  s.since = 0;
  const rug = w.bodies[s.rug];
  rug.pullX = rug.pullY = 0;
  const x = rug.x;
  if (riders.length === 1) cue(w, 'rug-ride-won', x, riders[0], rug.y, points);
  else cue(w, riders.length ? 'rug-ride-shared' : 'rug-nobody', x, -1, rug.y, riders.length ? points : 0);
}

function award(w: World, player: number, points: number): void {
  const s = stateOf(w);
  s.score[player] += points;
  s.gained[player] += points;
}

// --- The fountain ----------------------------------------------------------

function notePushes(w: World): void {
  const s = stateOf(w);
  const note = (body: number, by: number) => {
    const i = w.players.findIndex((p) => p.body === body);
    if (i < 0 || i === by) return;
    s.shover[i] = by;
    s.shovedAt[i] = s.clock;
  };
  for (const e of w.events) {
    if (e.type === 'shove') note(e.target, e.player);
    else if (e.type === 'bump' && e.speed > 1) {
      // Barging counts, and the faster of the two did the barging.
      const a = w.players.findIndex((p) => p.body === e.a);
      const b = w.players.findIndex((p) => p.body === e.b);
      if (a < 0 || b < 0 || s.shovedAt[a] === s.clock || s.shovedAt[b] === s.clock) continue;
      if (!s.on[b]) note(e.b, a);
      if (!s.on[a]) note(e.a, b);
    }
  }
}

function dunk(w: World): void {
  const s = stateOf(w);
  for (const e of w.events) {
    if (e.type !== 'bump' || e.speed < DUNK.speed || (e.a !== s.fountain && e.b !== s.fountain)) continue;
    const i = w.players.findIndex((p) => p.body === e.a || p.body === e.b);
    if (i < 0 || s.out[i]) continue;
    dropCarried(w, i, 1);
    const p = w.players[i];
    const b = w.bodies[p.body];
    const f = w.bodies[s.fountain];
    const a = atan2(b.y - f.y, b.x - f.x);
    p.gripping = -1;
    p.charge = -1;
    still(b);
    b.alive = false;
    b.support = FLOOR;
    b.x = f.x + cos(a) * f.r * 0.62;
    b.y = f.y + sin(a) * f.r * 0.62;
    s.out[i] = 1;
    s.on[i] = 0;
    const paid = s.shover[i] >= 0 && s.clock - s.shovedAt[i] < DUNK.creditTicks;
    s.credited[i] = paid ? 1 : 0;
    if (paid) award(w, s.shover[i], POINTS.dunk);
    cue(w, 'rug-splash', b.x, i, b.y);
  }
}

// --- What the hotel throws at them ------------------------------------------

function lobbyEvents(w: World): void {
  const s = stateOf(w);
  const [cart, butter, ...cases] = [0, 1, 2, 3, 4].map((i) => w.bodies[s.cargo + i]);
  if (s.clock === EVENTS.roomService) {
    cue(w, 'rug-lift', LIFTS[0], -1, 0, 1);
    roll(cart, LIFTS[0], 0.75, EVENTS.cartSpeed, PI / 2 + (random(w) - 0.5) * 0.3);
    // The butter flies ahead of the cart and bursts in the way of the rug.
    roll(butter, LIFTS[0], 1.6, EVENTS.cartSpeed * 1.1, PI / 2 + (random(w) - 0.5) * 0.3);
    Object.assign(butter, { z: 0.9, vz: 2.6, support: AIR });
  }
  if (s.clock === EVENTS.luggage) {
    cue(w, 'rug-lift', LIFTS[1], -1, 0, 2);
    cases.forEach((b, i) =>
      roll(b, LIFTS[1] + (i - 1) * 0.7, 0.6, EVENTS.caseSpeed - i * 0.5, PI / 2 + 0.5 + (random(w) - 0.5) * 0.4),
    );
  }
  if (s.clock === EVENTS.polisher) {
    // In from the front, across the middle of the rug's way, and home by lift.
    const x = 3.7 + random(w) * 0.8;
    cue(w, 'polisher', x, -1, w.floor.depth);
    runawayPolisher(w, { x, y: w.floor.depth + 0.8 }, { x: LIFTS[1], y: -0.8 });
  }
  if (s.clock === EVENTS.bubbles) {
    cue(w, 'rug-foam', FOUNTAIN.x);
    for (const [dx, dy] of [[-2.2, -1.4], [-2.6, 0.2], [-2.0, 1.6]])
      w.floor.splat(FOUNTAIN.x + dx, FOUNTAIN.y + dy, EVENTS.foamRadius, Surface.Suds, random(w) * 6);
  }
}

function roll(b: Body, x: number, y: number, speed: number, a: number): void {
  Object.assign(b, { alive: true, x, y, z: 0, angle: a, vx: cos(a) * speed, vy: sin(a) * speed, support: FLOOR });
}
