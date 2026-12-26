import { office } from '../../maps/office';
import { contains } from '../../sim/collide';
import { KINDS, type Kind } from '../../sim/kinds';
import { len } from '../../sim/math';
import { surfaceUnder } from '../../sim/moves';
import { Surface, TICK_RATE } from '../../sim/tuning';
import { AIR, type Body, Button, Pose, type World, addBody } from '../../sim/world';
import type { GameMode } from '../mode';
import { ALL_FLOORS, DROPS, FloorBit, HEAVY_ENOUGH, JETS, LESSON_COUNT, LIFT_SPOT, Lesson, Miss, SHOVE_SPOT, SHUFFLE_SPOT, type Spot } from './lessons';

/** A breath between lessons, to read "Nice" and see where the slide ends. */
export const PAUSE_TICKS = 1.6 * TICK_RATE;
/** Once somebody has done it, the others get this long before everyone moves on. */
export const GRACE_TICKS = 20 * TICK_RATE;
/** Hold all three buttons this long to skip a lesson. */
export const SKIP_TICKS = 1 * TICK_RATE;

const ALL_BUTTONS = Button.Shove | Button.Grab | Button.Flop;
/** Catching something at less than this isn't braking. */
const CATCH_SPEED = 1.2;
const HOLD_TICKS = 0.4 * TICK_RATE;
/** How far a throw must send you, in metres. */
const THROW_SLIDE = 2;
/** Loose extinguishers fall from the ceiling again this often, in case one is stuck behind a desk. */
const JET_AGAIN = 20 * TICK_RATE;
/** How long to spray from a chair. */
const JET_TICKS = 0.8 * TICK_RATE;
const STOPPED = 0.35;
/** How long to stand still by the lift. */
export const STOP_TICKS = 0.5 * TICK_RATE;

/** What the tutorial keeps in `world.mode`. Lists have one entry per player. */
export interface TutorialState {
  lesson: number;
  /** Ticks since this lesson began. */
  ticks: number;
  /** Ticks since it was passed, or -1 while it is still going. */
  passed: number;
  /** Ticks since the first player did it, or -1. */
  first: number;
  /** 1 once every lesson is over. */
  finished: number;
  /** 1 for people who have touched a control. Empty seats never hold up a lesson. */
  playing: number[];
  done: number[];
  /** Set by the first half of a lesson: a push made, a wall caught, a thing thrown. */
  armed: number[];
  hold: number[];
  fromX: number[];
  fromY: number[];
  floors: number[];
  miss: number[];
  skip: number[];
  /** How far down the room each spill landed. One per spill, not per player. */
  dropY: number[];
}

export const tutorialState = (w: World) => w.mode as unknown as TutorialState;

const LISTS = ['playing', 'done', 'armed', 'hold', 'fromX', 'fromY', 'floors', 'miss', 'skip'] as const;

export const tutorial: GameMode = {
  id: 'office',
  name: 'First day at the office',
  kind: 'lesson',
  tagline: 'Eight quick lessons in getting about without grip.',
  rules: [],
  minPlayers: 1,
  map: office,
  setup(w) {
    Object.assign(w.mode, { lesson: 0, ticks: 0, passed: -1, first: -1, finished: 0, dropY: [] });
    for (const key of LISTS) w.mode[key] = w.players.map(() => 0);
  },
  step(w, inputs) {
    const s = tutorialState(w);
    // People can join half way through.
    for (const key of LISTS) while (s[key].length < w.players.length) s[key].push(0);
    if (s.finished) return;
    s.ticks++;

    w.players.forEach((_, i) => {
      const input = inputs[i];
      if (input && (input.x || input.y || input.buttons)) s.playing[i] = 1;
      s.skip[i] = input && (input.buttons & ALL_BUTTONS) === ALL_BUTTONS ? s.skip[i] + 1 : 0;
    });

    if (s.passed >= 0) {
      if (++s.passed >= PAUSE_TICKS) nextLesson(w, s);
      return;
    }
    if (s.lesson === Lesson.Jet && s.ticks % JET_AGAIN === 0) dropLooseJets(w);
    w.players.forEach((_, i) => {
      if (!s.done[i] && attempt(w, s, i)) {
        s.done[i] = 1;
        cue(w, 'office-did', i);
        s.miss[i] = Miss.None;
        if (s.first < 0) s.first = 0;
      }
    });
    if (s.first >= 0) s.first++;
    const everyone = s.playing.includes(1) && s.playing.every((p, i) => !p || s.done[i]);
    if (everyone || s.first > GRACE_TICKS || s.skip.some((t) => t >= SKIP_TICKS)) {
      s.passed = 0;
      cue(w, s.first >= 0 ? 'office-pass' : 'office-skip');
    }
  },
  result(w) {
    if (!tutorialState(w).finished) return null;
    return { scores: w.players.map(() => 0), headline: 'You are now qualified to walk to work' };
  },
  timeLeft: () => null,
  status(w, i) {
    const s = tutorialState(w);
    if (!s.playing[i]) return 'Not started';
    if (s.finished || s.done[i]) return 'Done it';
    if (s.lesson !== Lesson.Floors) return 'Having a go';
    let n = 0;
    for (let bits = s.floors[i]; bits; bits >>= 1) n += bits & 1;
    return `${n} of 4 floors`;
  },
};

/** Tells the sound and the screen about something, at the place it happened. */
function cue(w: World, name: string, player = -1, value = 0): void {
  const b = player >= 0 ? w.bodies[w.players[player].body] : { x: w.floor.width / 2, y: w.floor.depth / 2 };
  w.events.push({ type: 'cue', cue: name, player, x: b.x, y: b.y, value });
}

function nextLesson(w: World, s: TutorialState): void {
  s.lesson++;
  s.ticks = 0;
  s.passed = s.first = -1;
  for (const key of ['done', 'armed', 'hold', 'floors', 'miss', 'skip'] as const) s[key].fill(0);
  if (s.lesson >= LESSON_COUNT) {
    s.finished = 1;
    cue(w, 'office-finish');
    return;
  }
  cue(w, 'office-next', -1, s.lesson);
  // Fresh socks, so that a thrown one never makes the next lesson harder.
  for (const p of w.players) p.socks = 2;
  for (const b of w.bodies) if (b.kind === 'sock' && b.heldBy < 0) b.alive = false;
  const drop = (kind: Kind, x: number, y: number) => {
    addBody(w, kind, x, y, { z: 3 }).support = AIR;
  };
  if (s.lesson === Lesson.Floors) {
    s.dropY = DROPS.map((d) => clearOf(w, d.x, d.y));
    DROPS.forEach((d, i) => drop(d.kind, d.x, s.dropY[i]));
  }
  if (s.lesson === Lesson.Jet) w.players.forEach((_, i) => drop('extinguisher', ...JETS[i % JETS.length]));
}

function dropLooseJets(w: World): void {
  let k = 0;
  for (const b of w.bodies) {
    if (b.kind !== 'extinguisher') continue;
    const [x, y] = JETS[k++ % JETS.length];
    if (b.alive && b.heldBy < 0) Object.assign(b, { x, y, z: 3, vx: 0, vy: 0, vz: 0, spin: 0, support: AIR });
  }
}

/** The nearest place to `y` that no rug or desk covers, so that every spill can be stepped in. */
function clearOf(w: World, x: number, y: number): number {
  for (const step of [0, -1.2, 1.2, -2.4, 2.4]) {
    const covered = w.bodies.some((b) => (b.kind === 'rug' || b.kind === 'desk') && len(b.x - x, b.y - y - step) < b.hx + 0.5);
    if (!covered) return y + step;
  }
  return y;
}

const inside = (b: Body, s: Spot) => len(b.x - s.x, b.y - s.y) < s.r;

/** Watches one player. Returns true on the tick they have done what the lesson asks. */
function attempt(w: World, s: TutorialState, i: number): boolean {
  const p = w.players[i];
  const b = w.bodies[p.body];
  const speed = len(b.vx, b.vy);

  switch (s.lesson) {
    case Lesson.Shuffle:
      return inside(b, SHUFFLE_SPOT);

    case Lesson.Shove:
      if (w.events.some((e) => e.type === 'shove' && e.player === i)) s.armed[i] = 1;
      if (!inside(b, SHOVE_SPOT)) return false;
      if (!s.armed[i]) s.miss[i] = Miss.NoPush;
      return s.armed[i] === 1;

    case Lesson.Grab: {
      const grip = p.gripping >= 0 ? w.bodies[p.gripping] : null;
      if (grip && w.events.some((e) => e.type === 'grip' && e.player === i)) {
        const fixed = grip.mass === 0;
        s.armed[i] = fixed && speed >= CATCH_SPEED ? 1 : 0;
        if (!fixed) s.miss[i] = Miss.LooseGrab;
        else if (!s.armed[i]) s.miss[i] = Miss.SlowGrab;
      }
      s.hold[i] = grip && s.armed[i] ? s.hold[i] + 1 : 0;
      return s.hold[i] >= HOLD_TICKS;
    }

    case Lesson.Throw:
      for (const e of w.events) {
        if (e.type !== 'throw' || e.player !== i) continue;
        const heavy = w.bodies[e.item].mass >= HEAVY_ENOUGH;
        s.armed[i] = heavy ? 1 : 0;
        s.miss[i] = heavy ? Miss.None : Miss.LightThrow;
        s.fromX[i] = b.x;
        s.fromY[i] = b.y;
      }
      return s.armed[i] === 1 && len(b.x - s.fromX[i], b.y - s.fromY[i]) > THROW_SLIDE;

    case Lesson.Flop: {
      if (p.riding >= 0) s.miss[i] = Miss.SatDown;
      const under = w.bodies.some((d) => d.kind === 'desk' && contains(d, b.x, b.y));
      if (under && p.pose === Pose.Flop) s.armed[i] = 1;
      if (p.pose === Pose.Up && hitDesk(w, b)) s.miss[i] = Miss.StoodAtDesk;
      // Coming out of the far side is the good part.
      return s.armed[i] === 1 && !under;
    }

    case Lesson.Floors: {
      const under = surfaceUnder(w, b);
      const before = s.floors[i];
      if (under === Surface.Butter) s.floors[i] |= FloorBit.Butter;
      else if (under === Surface.Suds) s.floors[i] |= FloorBit.Suds;
      else if (under === Surface.Honey) s.floors[i] |= FloorBit.Honey;
      else if (under === 'platform' && w.bodies[b.support].kind === 'rug') {
        s.floors[i] |= FloorBit.Rug;
        // A rug can slide on top of a spill and hide it for good, so that counts as well.
        const hidden = w.floor.at(b.x, b.y);
        if (hidden !== Surface.Wax) s.floors[i] |= 1 << (hidden - 1);
      }
      for (let k = 0; k < 4; k++) if ((s.floors[i] & ~before) >> k & 1) cue(w, 'office-floor', i, k + 1);
      return s.floors[i] === ALL_FLOORS;
    }

    case Lesson.Jet: {
      // It never runs dry in here, so nobody has to go looking for another.
      const held = p.carrying >= 0 ? w.bodies[p.carrying] : null;
      if (held?.kind === 'extinguisher' && held.fuel < 60) held.fuel = KINDS.extinguisher.jet?.ticks ?? 0;
      if (!w.events.some((e) => e.type === 'spray' && e.player === i)) return false;
      if (p.riding >= 0) s.hold[i]++;
      else s.miss[i] = Miss.OnFoot;
      return s.hold[i] >= JET_TICKS;
    }

    case Lesson.Lift:
      if (p.riding >= 0) s.miss[i] = Miss.SatDown;
      else if (s.miss[i] === Miss.SatDown) s.miss[i] = Miss.None;
      if (!inside(b, LIFT_SPOT)) {
        s.hold[i] = 0;
        return false;
      }
      if (speed > STOPPED) {
        s.miss[i] = Miss.TooFast;
        s.hold[i] = 0;
      } else s.hold[i]++;
      return s.hold[i] >= STOP_TICKS;
  }
  return false;
}

const hitDesk = (w: World, b: Body) =>
  w.events.some((e) => {
    if (e.type !== 'bump' || (e.a !== b.id && e.b !== b.id)) return false;
    return w.bodies[e.a === b.id ? e.b : e.a].kind === 'desk';
  });
