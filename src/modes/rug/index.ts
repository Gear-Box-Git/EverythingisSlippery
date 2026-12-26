import { BIG_RUG, FOUNTAIN, LIFTS, lobby } from '../../maps/lobby';
import { closestPoint, contains } from '../../sim/collide';
import { KINDS } from '../../sim/kinds';
import { PI, TAU, atan2, cos, len, sin } from '../../sim/math';
import { dropCarried } from '../../sim/moves';
import { DT, Surface, TICK_RATE } from '../../sim/tuning';
import { type Body, FLOOR, Pose, type World, addBody } from '../../sim/world';
import type { GameMode, RoundSetup } from '../mode';
import { cue } from './cues';
import { Phase, stateOf } from './state';
import { DUNK, EVENTS, POINTS, RUG } from './tuning';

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

function setup(w: World, round: RoundSetup): void {
  const none = () => w.players.map(() => 0);
  const waiting = (['luggageCart', 'butterDish', 'suitcase', 'suitcaseSmall', 'suitcase'] as const).map((kind) => {
    const b = addBody(w, kind, LIFTS[0], 0.6);
    b.alive = false;
    return b.id;
  });
  const polisher = addBody(w, 'polisher', 15, 5.4);
  polisher.alive = false;
  Object.assign(w.mode, {
    seed: (Math.floor(Math.abs(round.seed)) % 2147483646) + 1,
    clock: 0,
    phase: Phase.Ride,
    since: 0,
    ride: 0,
    rug: w.bodies.find((b) => b.kind === 'rug')!.id,
    fountain: w.bodies.find((b) => b.kind === 'fountain')!.id,
    polisher: polisher.id,
    cargo: waiting[0],
    score: none(),
    gained: none(),
    out: none(),
    on: none(),
    shover: none(),
    shovedAt: none(),
    alone: -1,
    aloneTicks: 0,
    cues: [],
  });
  startRide(w);
}

function step(w: World): void {
  const s = stateOf(w);
  s.cues = [];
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
  pullRug(w);
  notePushes(w);
  dunk(w);
  watchRug(w);
}

/** A number from 0 to 1. The same seed always gives the same ones. */
function chance(w: World): number {
  const s = stateOf(w);
  s.seed = (s.seed * 48271) % 2147483647;
  return s.seed / 2147483647;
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
  Object.assign(rug, { x: BIG_RUG.x, y: BIG_RUG.y, angle: 0, vx: RUG.creepStart });

  // Everyone goes round the rug, turned on a little each ride so nobody keeps the best place.
  const n = w.players.length;
  const turn = ((s.ride - 1) * 2 * TAU) / 5 + chance(w) * 0.6;
  w.players.forEach((p, i) => {
    dropCarried(w, i, 0);
    const b = w.bodies[p.body];
    const a = turn + (i / n) * TAU;
    still(b);
    Object.assign(b, {
      alive: true,
      x: rug.x + cos(a) * 1.35,
      y: rug.y + sin(a) * 0.95,
      z: rug.h,
      h: KINDS.player.h,
      vx: RUG.creepStart,
      support: rug.id,
      ignore: -1,
      ignoreTicks: 0,
    });
    p.facing = atan2(-sin(a) * 0.95, -cos(a) * 1.35);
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
  cue(w, 'rideStart', rug.x);
}

/** How fast the rug makes for the fountain. It starts gently and gets worse. */
export function creepSpeed(w: World): number {
  const s = stateOf(w);
  return Math.min(RUG.creepMost, RUG.creepStart + RUG.creepGain * s.since * DT);
}

/** The rug never forgets the fountain, however people steer it. */
function pullRug(w: World): void {
  const rug = w.bodies[stateOf(w).rug];
  const dx = FOUNTAIN.x - rug.x;
  const dy = FOUNTAIN.y - rug.y;
  const d = len(dx, dy);
  if (d === 0) return;
  const along = (rug.vx * dx + rug.vy * dy) / d;
  const add = Math.max(0, Math.min(RUG.pull * DT, creepSpeed(w) - along));
  rug.vx += (dx / d) * add;
  rug.vy += (dy / d) * add;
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
  const rug = w.bodies[stateOf(w).rug];
  const now = Math.max(creepSpeed(w), len(rug.vx, rug.vy) * 0.6);
  // It speeds up steadily: gap = now * t + gain * t * t / 2.
  const g = RUG.creepGain;
  return (Math.sqrt(now * now + 2 * g * rugGap(w)) - now) / g;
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
    if (on && !s.on[i]) cue(w, 'climbedOn', x, i);
    if (!on && s.on[i] && !s.out[i]) cue(w, 'fellOff', x, i);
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
  if (left < 3.05 && left > 0 && s.since % 60 === 0) cue(w, 'tick', rug.x);

  const allOut = s.out.every((o) => o > 0);
  if (rugGap(w) < 0.06 || s.since >= RUG.rideMost || s.aloneTicks >= RUG.aloneTicks || allOut) endRide(w, riders);
}

function endRide(w: World, riders: number[]): void {
  const s = stateOf(w);
  const points = riders.length === 1 ? POINTS.alone : POINTS.shared;
  for (const i of riders) award(w, i, points);
  s.phase = Phase.Result;
  s.since = 0;
  const x = w.bodies[s.rug].x;
  if (riders.length === 1) cue(w, 'rideWon', x, riders[0]);
  else cue(w, riders.length ? 'rideShared' : 'nobody', x);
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
    cue(w, 'splash', b.x, i);
    if (s.shover[i] >= 0 && s.clock - s.shovedAt[i] < DUNK.creditTicks) award(w, s.shover[i], POINTS.dunk);
  }
}

// --- What the hotel throws at them ------------------------------------------

function lobbyEvents(w: World): void {
  const s = stateOf(w);
  const [cart, butter, ...cases] = [0, 1, 2, 3, 4].map((i) => w.bodies[s.cargo + i]);
  if (s.clock === EVENTS.roomService) {
    cue(w, 'lift', LIFTS[0]);
    roll(cart, LIFTS[0], 0.75, EVENTS.cartSpeed, PI / 2 + (chance(w) - 0.5) * 0.3);
    roll(butter, LIFTS[0], 1.6, EVENTS.cartSpeed * 1.1, PI / 2 + (chance(w) - 0.5) * 0.3);
  }
  if (s.clock === EVENTS.luggage) {
    cue(w, 'lift', LIFTS[1]);
    cases.forEach((b, i) =>
      roll(b, LIFTS[1] + (i - 1) * 0.7, 0.6, EVENTS.caseSpeed - i * 0.5, PI / 2 + 0.5 + (chance(w) - 0.5) * 0.4),
    );
  }
  if (s.clock === EVENTS.bubbles) {
    cue(w, 'foam', FOUNTAIN.x);
    for (const [dx, dy] of [[-2.2, -1.4], [-2.6, 0.2], [-2.0, 1.6]])
      w.floor.splat(FOUNTAIN.x + dx, FOUNTAIN.y + dy, EVENTS.foamRadius, Surface.Suds, s.seed % 7);
  }
}

function roll(b: Body, x: number, y: number, speed: number, a: number): void {
  Object.assign(b, { alive: true, x, y, z: 0, angle: a, vx: cos(a) * speed, vy: sin(a) * speed, support: FLOOR });
}
