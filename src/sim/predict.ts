import { isMoving } from './collide';
import { len } from './math';
import { aimOf, notchOf, planPush } from './moves';
import { stepWorld } from './step';
import { AIR, Button, cloneWorld, type Input, type Player, type World } from './world';

/** One point of the line every this many ticks. */
export const LINE_STRIDE = 2;
export const LOOK_AHEAD_TICKS = 260;

export interface Path {
  body: number;
  /** x, y, x, y… starting where the body is now. */
  points: number[];
  /** True when it comes to rest within the look-ahead. */
  stops: boolean;
}

export interface Forecast {
  /** Where the player goes if they let go of the stick and do what they are winding up to do. */
  me: Path;
  /** Where the thing they push or throw goes. */
  other: Path | null;
  /** Where the hands will push, when there is something to push. */
  contact: { x: number; y: number; body: number } | null;
  /** 0 when not winding up, otherwise 1 to 3. */
  notch: number;
  /** The way the push points. */
  aim: { x: number; y: number };
}

/**
 * Works out the slide line by running the real simulation ahead on a copy.
 * So the line is not an estimate: it is what will happen, bounces, butter and
 * all, unless somebody changes something first.
 */
export function forecast(w: World, index: number, ticks = LOOK_AHEAD_TICKS): Forecast {
  const now = w.players[index];
  const notch = notchOf(now);
  const push = notch > 0 ? planPush(w, index, notch) : null;
  const inputs = w.players.map((p, i) => coast(p, i === index && notch > 0));
  const copy = cloneWorld(w);

  const start = w.bodies[now.body];
  const me: Path = { body: now.body, points: [start.x, start.y], stops: false };
  let other: Path | null = null;
  let contact: Forecast['contact'] = null;
  if (push?.type === 'shove') {
    contact = { x: push.x, y: push.y, body: push.target.id };
    if (push.target.mass > 0) other = { body: push.target.id, points: [push.target.x, push.target.y], stops: false };
  } else if (push?.type === 'throw') {
    other = { body: push.item.id, points: [push.item.x, push.item.y], stops: false };
  } else if (push?.type === 'sock') {
    other = { body: -1, points: [start.x, start.y], stops: false };
  }

  for (let t = 1; t <= ticks; t++) {
    stepWorld(copy, inputs);
    if (t === 1 && other?.body === -1) {
      other.body = copy.bodies.find((b) => b.ignore === now.body && b.kind === 'sock' && b.alive)?.id ?? now.body;
    }
    if (t % LINE_STRIDE !== 0) continue;
    for (const path of [me, other]) {
      if (!path || path.stops) continue;
      const b = copy.bodies[path.body];
      path.points.push(b.x, b.y);
      if (!b.alive || (!isMoving(b) && b.support !== AIR)) path.stops = true;
    }
    if (me.stops && (!other || other.stops)) break;
  }
  return { me, other, contact, notch, aim: aimOf(now) };
}

/** Everyone is taken to let go of the stick and to keep holding what they hold. */
function coast(p: Player, releasing: boolean): Input {
  let buttons = p.buttons & (Button.Flop | Button.Grab);
  if (p.charge >= 0 && !releasing) buttons |= Button.Shove;
  // Someone gliding round a post is shown where letting go would send them.
  if (p.gripping >= 0) buttons &= ~Button.Grab;
  return { x: 0, y: 0, buttons };
}

/** Distance along a path, in metres. */
export function pathLength(path: Path): number {
  let sum = 0;
  for (let i = 2; i < path.points.length; i += 2) {
    sum += len(path.points[i] - path.points[i - 2], path.points[i + 1] - path.points[i - 1]);
  }
  return sum;
}
