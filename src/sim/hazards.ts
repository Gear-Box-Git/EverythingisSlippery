import type { Kind } from './kinds';
import { atan2, len } from './math';
import { TICK_RATE } from './tuning';
import { type Body, type World, addBody } from './world';

/**
 * Sends something across the room in a straight line. Nothing can stop it, and
 * it leaves the game at the far end. Start and finish outside the walls: things
 * that drive themselves pass through them.
 */
export function launch(
  w: World,
  kind: Kind,
  from: { x: number; y: number },
  to: { x: number; y: number },
  speed: number,
): Body {
  const dx = to.x - from.x;
  const dy = to.y - from.y;
  const d = len(dx, dy);
  // Take the place of one that has left, so the list of bodies can't grow for ever.
  const old = w.bodies.find((b) => b.kind === kind && !b.alive);
  const b = old ?? addBody(w, kind, from.x, from.y);
  b.alive = true;
  b.x = from.x;
  b.y = from.y;
  b.z = 0;
  b.vx = (dx / d) * speed;
  b.vy = (dy / d) * speed;
  b.angle = atan2(dy, dx);
  b.leaves = Math.ceil((d / speed) * TICK_RATE);
  return b;
}

/** The runaway floor polisher. It mops a stripe across the room at depth `y` and bowls everyone over. */
export function runawayPolisher(w: World, y = w.floor.depth / 2, leftToRight = true, speed = 3.4): Body {
  const a = { x: -1.2, y };
  const b = { x: w.floor.width + 1.2, y };
  return launch(w, 'polisher', leftToRight ? a : b, leftToRight ? b : a, speed);
}

/** Puts the only grippy sock in the building on this player, and takes it off anyone else. */
export function giveGrippySock(w: World, player: number): void {
  w.players.forEach((p, i) => (p.grippy = i === player ? 1 : 0));
}
