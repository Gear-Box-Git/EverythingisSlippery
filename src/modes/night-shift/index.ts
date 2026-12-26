import { BEAMS, type Beam, COLUMNS, DUCK_PLACES, HIGH_BEAM, WINDOW, museum } from '../../maps/museum';
import { KINDS } from '../../sim/kinds';
import { giveGrippySock, runawayPolisher } from '../../sim/hazards';
import { len } from '../../sim/math';
import { dropCarried, pickUp } from '../../sim/moves';
import { BUTTER, DT, GRAB, Surface, TICK_RATE } from '../../sim/tuning';
import { AIR, type Body, Pose, type World, addBody } from '../../sim/world';
import type { GameMode, RoundResult } from '../mode';
import { stepGuard } from './guard';
import { MUSEUM, Mood, type NightState, cue, guardOf, pick, raiseAlarm, state, ticks } from './state';
import { ALARM, CLANG_SPEED, EVENTS, LASER, POINTS, PULL, ROUND_SECONDS, SMASH, starsFor } from './tuning';

/** With four or five, someone is left over to keep the guard busy. */
const linksFor = (players: number): 2 | 3 | 4 => (players <= 2 ? 2 : players <= 4 ? 3 : 4);

/** Is this beam lit? Gates blink, and everything is lit during a lockdown. */
export function beamLit(s: NightState, b: Beam): boolean {
  if (s.t < ticks(b.start)) return false;
  if (b.type === 'high' || s.lockdown > 0) return true;
  return (s.t + ticks(b.phase)) % ticks(LASER.period) < ticks(LASER.shut[s.stage]);
}

/** Seconds until a gate changes, for the warning flicker. */
export function gateChange(s: NightState, b: Beam): number {
  const at = (s.t + ticks(b.phase)) % ticks(LASER.period);
  const shut = ticks(LASER.shut[s.stage]);
  return ((at < shut ? shut : ticks(LASER.period)) - at) / TICK_RATE;
}

function setup(w: World, seed: number): void {
  const need = linksFor(w.players.length);
  const plinths = w.bodies.filter((b) => b.kind === 'plinth').slice(0, 3);
  DUCK_PLACES[need].forEach(([x, y], i) => {
    plinths[i].x = x;
    plinths[i].y = y;
  });
  if (need === 4) {
    // The right-hand columns are away being cleaned, so the chain has to start on the left.
    // Thin posts hold up the lasers there instead.
    for (const c of w.bodies.filter((b) => b.kind === 'pillar' && b.x > COLUMNS[0][0] + 1)) {
      c.alive = false;
      addBody(w, 'laserPost', c.x, c.y);
    }
  }
  // Keep the ropes and signs clear of wherever the duck stands.
  for (const b of w.bodies) {
    if (b.mass === 0 || b.z > 0 || KINDS[b.kind].flat) continue;
    for (const p of plinths) {
      const dx = b.x - p.x;
      const dy = b.y - p.y;
      const d = len(dx, dy);
      const clear = 0.95 + Math.max(b.hx, b.hy);
      if (d < clear && b.kind !== 'player') {
        b.x = p.x + (d > 0 ? dx / d : 1) * clear;
        b.y = p.y + (d > 0 ? dy / d : 0) * clear;
      }
    }
  }

  const duck = addBody(w, 'goldenDuck', 0, 0);
  const guard = addBody(w, 'guard', 13.4, 6.6);
  const each = () => w.players.map(() => 0);
  const s: NightState = {
    t: 0,
    over: 0,
    random: 1 + (Math.abs(Math.floor(seed)) % 2147483646),
    alarm: 0,
    stage: 0,
    quietFor: 0,
    lockdown: 0,
    duck: duck.id,
    place: 0,
    places: plinths.map((p) => p.id),
    mounted: 0,
    duckWait: 0,
    pull: 0,
    puller: -1,
    need,
    links: 0,
    chain: each(),
    zap: each(),
    caught: each(),
    ducks: 0,
    busts: 0,
    vases: 0,
    loot: 0,
    stars: 0,
    guard: guard.id,
    mood: Mood.Patrol,
    moodTicks: 0,
    guardFacing: Math.PI,
    prey: -1,
    lostFor: 0,
    rest: 0,
    satisfied: 0,
    goalX: 9.8,
    goalY: 3.0,
    stuck: 0,
    guardButter: 0,
  };
  Object.assign(w.mode, s);
  mountDuck(w);
}

/** Reaching for a plinth means wanting what stands on it. */
function takeFromPlinth(w: World): void {
  w.players.forEach((p, i) => {
    if (p.gripping < 0 || p.carrying >= 0 || w.bodies[p.gripping].kind !== 'plinth') return;
    const item = w.bodies.find((b) => b.alive && b.heldBy < 0 && b.support === p.gripping && lootName(b));
    if (!item) return;
    p.gripping = -1;
    pickUp(w, i, item);
  });
}

/** Fixes the duck to its plinth. Only a chain gets it off. */
function mountDuck(w: World): void {
  const s = state(w);
  const d = w.bodies[s.duck];
  const p = w.bodies[s.places[s.place]];
  Object.assign(d, { alive: true, heldBy: MUSEUM, x: p.x, y: p.y, z: p.h, angle: 0.5, vx: 0, vy: 0, vz: 0, spin: 0, support: p.id });
  d.ignore = -1;
  d.ignoreTicks = 0;
  s.mounted = 1;
  s.pull = 0;
  s.puller = -1;
  cue(w, 'duck', d);
}

// --- The chain -------------------------------------------------------------

/** Works out who hangs on to whom, starting from the columns. */
function findChain(w: World, s: NightState): void {
  const before = s.chain;
  const now = before.map(() => 0);
  for (let pass = 0; pass < now.length; pass++) {
    w.players.forEach((p, i) => {
      if (now[i] || p.gripping < 0 || p.pose !== Pose.Up) return;
      const held = w.bodies[p.gripping];
      if (held.kind === 'pillar') now[i] = 1;
      else if (held.kind === 'player') {
        const k = w.players.findIndex((o) => o.body === held.id);
        if (now[k]) now[i] = now[k] + 1;
      }
    });
  }
  const links = Math.max(0, ...now);
  if (links > s.links) cue(w, 'link', w.bodies[w.players[now.indexOf(links)].body], now.indexOf(links), links);

  // If anyone lets go under strain, everyone beyond them flies off.
  if (s.pull > 0 && s.puller >= 0 && before[s.puller] > 0 && !now[s.puller]) {
    const root = w.bodies[s.places[s.place]];
    now.forEach((n, i) => {
      if (n || !before[i]) return;
      const b = w.bodies[w.players[i].body];
      const dx = b.x - root.x;
      const dy = b.y - root.y;
      const d = Math.max(0.01, len(dx, dy));
      b.vx += (dx / d) * PULL.snap;
      b.vy += (dy / d) * PULL.snap;
    });
    cue(w, 'snap', w.bodies[w.players[s.puller].body], s.puller);
    s.pull = 0;
  }
  s.chain = now;
  s.links = links;
}

/**
 * Arms under strain slowly give, up to a full arm's length. Otherwise a chain
 * that joined hands too close together could never reach.
 */
function stretchArms(w: World, s: NightState): void {
  w.players.forEach((p, i) => {
    if (!s.chain[i]) return;
    const b = w.bodies[p.body];
    const held = w.bodies[p.gripping];
    const longest = b.r + held.r + GRAB.reach;
    if (len(b.x - held.x, b.y - held.y) > p.gripLength - 0.02) p.gripLength = Math.min(longest, p.gripLength + PULL.stretch * DT);
  });
}

/** The thief at the end stretches out their free hand, and the duck gives way bit by bit. */
function pullDuck(w: World, s: NightState): void {
  const d = w.bodies[s.duck];
  let best = -1;
  let near: number = PULL.reach;
  w.players.forEach((p, i) => {
    if (!s.chain[i] || p.carrying >= 0) return;
    const b = w.bodies[p.body];
    const gap = len(b.x - d.x, b.y - d.y);
    if (gap <= near) {
      near = gap;
      best = i;
    }
  });
  if (best < 0) {
    s.pull = Math.max(0, s.pull - PULL.slipBack);
    if (!s.pull) s.puller = -1;
    return;
  }
  s.puller = best;
  s.pull++;
  const b = w.bodies[w.players[best].body];
  const k = 1 - PULL.steady * DT;
  b.vx *= k;
  b.vy *= k;
  if (s.pull % 30 === 1) cue(w, 'pull', d, best, s.pull / ticks(PULL.seconds));
  if (s.pull < ticks(PULL.seconds)) return;

  d.heldBy = -1;
  d.support = AIR;
  s.mounted = 0;
  s.pull = 0;
  s.puller = -1;
  pickUp(w, best, d);
  const dx = b.x - d.x;
  const dy = b.y - d.y;
  const away = Math.max(0.01, len(dx, dy));
  b.vx += (dx / away) * PULL.kick;
  b.vy += (dy / away) * PULL.kick;
  raiseAlarm(s, ALARM.duckGone);
  cue(w, 'loose', d, best);
}

// --- The window ------------------------------------------------------------

export const inWindow = (b: { x: number; y: number }) => b.x < WINDOW.depth && b.y > WINDOW.from && b.y < WINDOW.to;

const LOOT = { goldenDuck: 'duck', bust: 'bust', vase: 'vase' } as const;
const lootName = (b: Body) => (b.kind in LOOT ? LOOT[b.kind as keyof typeof LOOT] : null);

function passOut(w: World, s: NightState): void {
  for (const b of w.bodies) {
    const name = lootName(b);
    if (!name || !b.alive || b.heldBy === MUSEUM || !inWindow(b)) continue;
    const by = b.heldBy;
    if (by >= 0) dropCarried(w, by);
    b.alive = false;
    s.loot += POINTS[name];
    if (name === 'duck') {
      s.ducks++;
      s.duckWait = ticks(PULL.nextDuck);
    } else if (name === 'bust') s.busts++;
    else s.vases++;
    s.stars = starsFor(w.players.length).filter((n) => s.loot >= n && s.ducks > 0).length;
    cue(w, 'loot', b, by, POINTS[name]);
  }
}

// --- Noise and light -------------------------------------------------------

function smash(w: World, s: NightState, b: Body): void {
  if (!b.alive) return;
  b.alive = false;
  raiseAlarm(s, ALARM.smash);
  cue(w, 'smash', b, -1, b.kind === 'bust' ? 1 : 0);
}

function listen(w: World, s: NightState): void {
  // `smash` adds cues to the list, so read a copy.
  for (const e of w.events.slice()) {
    if (e.type === 'land' && e.speed > SMASH.land && w.bodies[e.body].kind === 'vase') smash(w, s, w.bodies[e.body]);
    if (e.type !== 'bump') continue;
    for (const id of [e.a, e.b]) {
      const b = w.bodies[id];
      if (b.kind === 'vase' && e.speed > SMASH.bump) smash(w, s, b);
      else if (b.kind === 'bust' && e.speed > SMASH.bustBump) smash(w, s, b);
      else if ((b.kind === 'armour' || b.kind === 'glassCase') && e.speed > CLANG_SPEED) {
        raiseAlarm(s, ALARM.clang);
        cue(w, 'clang', b);
      }
    }
  }
}

function lasers(w: World, s: NightState): void {
  for (const b of BEAMS) {
    if (!beamLit(s, b)) continue;
    w.players.forEach((p, i) => {
      const body = w.bodies[p.body];
      if (s.zap[i] > 0 || !body.alive || body.y < b.from || body.y > b.to) return;
      // Somebody getting up is still lower than the beam.
      const tall = p.pose === Pose.Up;
      if (b.type === 'high' && !tall && body.z < HIGH_BEAM - 0.4) return;
      if (Math.abs(body.x - b.x) > body.r * 0.8) return;
      s.zap[i] = ticks(LASER.again);
      raiseAlarm(s, ALARM.laser);
      cue(w, 'laser', { x: b.x, y: body.y }, i);
    });
  }
}

function calm(w: World, s: NightState): void {
  if (s.lockdown > 0) {
    if (--s.lockdown === 0) s.alarm = ALARM.afterLockdown;
  } else if (s.alarm >= ALARM.full) {
    s.lockdown = ticks(ALARM.lockdownSeconds);
    cue(w, 'lockdown', guardOf(w));
    // The museum takes its duck back, even out of somebody's hands.
    if (!s.duckWait) {
      const holder = w.players.findIndex((p) => p.carrying === s.duck);
      if (holder >= 0) dropCarried(w, holder);
      mountDuck(w);
    }
  } else if (++s.quietFor > ticks(ALARM.calmAfter)) {
    const floor = Math.min(ALARM.stages[1] - 5, s.ducks * ALARM.perDuck);
    if (s.alarm > floor) s.alarm = Math.max(floor, s.alarm - ALARM.calm * DT);
  }
  const stage = s.lockdown > 0 ? 2 : ALARM.stages.filter((n) => s.alarm >= n).length;
  if (stage !== s.stage) cue(w, 'stage', guardOf(w), -1, stage);
  s.stage = stage;
}

/** The guard puts a duck that lies about back on its plinth. */
function tidyDuck(w: World, s: NightState): void {
  if (s.mounted) return;
  const d = w.bodies[s.duck];
  if (!d.alive) {
    if (s.duckWait > 0 && --s.duckWait === 0) {
      s.place = (s.place + 1) % s.places.length;
      mountDuck(w);
    }
    return;
  }
  const g = guardOf(w);
  const up = s.mood === Mood.Patrol || s.mood === Mood.Chase;
  if (up && d.heldBy < 0 && d.support !== AIR && len(d.x - g.x, d.y - g.y) < d.r + g.r + 0.12) {
    cue(w, 'returned', d);
    mountDuck(w);
  }
}

function happen(w: World, s: NightState): void {
  if (s.t === ticks(EVENTS.sandwich)) {
    const g = guardOf(w);
    w.floor.splat(g.x, g.y, 0.8, Surface.Butter, 3);
    s.guardButter = BUTTER.trailMetres;
    cue(w, 'sandwich', g);
  }
  if (s.t === ticks(EVENTS.sock) && s.ducks === 0 && !w.players.some((p) => p.grippy)) {
    // A team that is behind finds the grippy sock. It goes to whoever has had the worst night.
    const unlucky = s.caught.indexOf(Math.max(...s.caught));
    giveGrippySock(w, unlucky);
    cue(w, 'sock', w.bodies[w.players[unlucky].body], unlucky);
  }
  if (s.t === ticks(EVENTS.polisher)) {
    // Straight across the hall, from either side, on a line that misses everything fixed.
    const lines: number[] = [];
    for (let y = 1.2; y < museum.depth - 1; y += 0.15) {
      const clear = w.bodies.every((b) => !b.alive || b.mass > 0 || b.kind === 'wall' || Math.abs(b.y - y) > Math.max(b.hx, b.hy) + 0.5);
      if (clear) lines.push(y);
    }
    const y = lines.length ? lines[pick(s, lines.length)] : museum.depth / 2;
    const left = pick(s, 2) === 0;
    const ends = [-1.2, museum.width + 1.2];
    runawayPolisher(w, { x: ends[left ? 0 : 1], y }, { x: ends[left ? 1 : 0], y });
    cue(w, 'polisher', { x: museum.width / 2, y });
  }
  if (s.t === ticks(EVENTS.gates)) cue(w, 'gates', { x: museum.width / 2, y: museum.depth / 2 });
}

// --- The mode --------------------------------------------------------------

const count = (n: number, one: string) => (n === 0 ? '' : n === 1 ? `a ${one}` : `${n} ${one}s`);

function headline(s: NightState): string {
  const parts = [count(s.ducks, 'golden duck'), count(s.busts, 'bust'), count(s.vases, 'vase')].filter(Boolean);
  if (!parts.length) return 'Nothing left the building, except your dignity';
  const list = parts.length === 1 ? parts[0] : `${parts.slice(0, -1).join(', ')} and ${parts[parts.length - 1]}`;
  return s.ducks ? `Out of the window: ${list}` : `The duck stayed put. You got ${list}`;
}

export const nightShift: GameMode = {
  id: 'night-shift',
  name: 'Night Shift',
  kind: 'team',
  tagline: 'Hold hands and steal the golden duck.',
  rules: [
    'One thief holds a column with Grab. The rest grab each other, and the last one stretches for the duck.',
    'If anyone lets go, everyone beyond them flies off.',
    'Get it out of the open window. Lie down for single beams, wait for gates, and mind the guard.',
  ],
  map: museum,
  minPlayers: 2,
  setup: (w, round) => setup(w, round.seed),
  step(w) {
    const s = state(w);
    if (s.over) return;
    s.t++;
    for (let i = 0; i < s.zap.length; i++) if (s.zap[i] > 0) s.zap[i]--;
    listen(w, s);
    takeFromPlinth(w);
    findChain(w, s);
    stretchArms(w, s);
    if (s.mounted) pullDuck(w, s);
    stepGuard(w);
    lasers(w, s);
    passOut(w, s);
    tidyDuck(w, s);
    happen(w, s);
    calm(w, s);
    if (s.t >= ticks(ROUND_SECONDS)) s.over = 1;
  },
  result(w): RoundResult | null {
    const s = state(w);
    if (!s.over) return null;
    return { scores: w.players.map(() => s.loot), won: s.ducks > 0, headline: headline(s) };
  },
  // The guard, the duck and the gates matter wherever the thieves are.
  focus: () => ({ x0: 0, y0: 0, x1: museum.width, y1: museum.depth }),
  timeLeft: (w) => Math.max(0, ROUND_SECONDS - state(w).t / TICK_RATE),
  status(w, i) {
    const s = state(w);
    const p = w.players[i];
    if (p.carrying >= 0) {
      const name = lootName(w.bodies[p.carrying]);
      if (name) return name === 'duck' ? 'Has the duck!' : `Has a ${name}`;
    }
    if (s.chain[i] === 1) return 'Holds the column';
    if (s.chain[i] > 1) return `Link ${s.chain[i]}`;
    return p.pose === Pose.Up ? 'Loose' : 'On the floor';
  },
};
