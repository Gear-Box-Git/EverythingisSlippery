import { closestPoint } from '../../sim/collide';
import { KINDS, type Kind } from '../../sim/kinds';
import { len } from '../../sim/math';
import { randomInt } from '../../sim/random';
import { itemsIn, stow } from '../../sim/ride';
import { type Body, type World, addBody } from '../../sim/world';
import { derby, trolleyOf } from './rules';

export const SHOPPING = {
  /** Ticks of holding on to a shelf for the first grocery, and for each one after it. */
  firstTicks: 26,
  nextTicks: 24,
  /** A pushed trolley fills up by itself this close to a shelf. */
  pushReach: 0.45,
  rideReach: 0.85,
  /** With this many groceries about, the one that has lain still longest goes back on the shelf. */
  most: 80,
};
const GOODS: readonly Kind[] = ['can', 'cereal', 'milk', 'can', 'bread', 'looRoll', 'melon'];
const isGrocery = (b: Body) => GOODS.includes(b.kind);

/**
 * The shelves are full. A rider who holds on to one stops, and takes things
 * off it for as long as they stay. Someone pushing a trolley only has to keep
 * it close, which is what pushing is good for.
 */
export function shop(w: World): void {
  const d = derby(w);
  w.players.forEach((p, i) => {
    const trolley = d.done[i] ? null : trolleyOf(w, i);
    if (!trolley || !atShelf(w, trolley, p.riding >= 0 ? p.gripping : -1)) {
      d.shopping[i] = 0;
      return;
    }
    d.shopping[i]++;
    const since = d.shopping[i] - SHOPPING.firstTicks;
    if (since < 0 || since % SHOPPING.nextTicks !== 0) return;
    if (itemsIn(w, trolley.id).length >= (KINDS.trolley.basket ?? 0)) return;
    const item = takeFromShelf(w, trolley);
    stow(w, item, trolley, i);
    w.events.push({ type: 'cue', cue: 'td-restock', player: i, x: trolley.x, y: trolley.y, value: d.shopping[i] });
  });
}

/** Riders must hold on to something fixed, and a corner post by a shelf will do. */
function atShelf(w: World, trolley: Body, holding: number): boolean {
  const riding = w.players.some((p) => p.riding === trolley.id);
  if (riding && (holding < 0 || w.bodies[holding].mass > 0)) return false;
  const reach = riding ? SHOPPING.rideReach : SHOPPING.pushReach;
  return w.bodies.some((s) => {
    if (s.kind !== 'shelf') return false;
    const q = closestPoint(s, trolley.x, trolley.y);
    return len(q.x - trolley.x, q.y - trolley.y) - trolley.hy < reach;
  });
}

function takeFromShelf(w: World, trolley: Body): Body {
  const kind = GOODS[randomInt(w, GOODS.length)];
  let item = w.bodies.find((b) => !b.alive && b.kind === kind);
  if (!item && w.bodies.filter((b) => b.alive && isGrocery(b)).length >= SHOPPING.most)
    item = w.bodies.find((b) => b.kind === kind && b.inside < 0 && b.heldBy < 0 && b.vx === 0 && b.vy === 0);
  if (!item) return addBody(w, kind, trolley.x, trolley.y);
  Object.assign(item, { alive: true, x: trolley.x, y: trolley.y, z: 0, vx: trolley.vx, vy: trolley.vy, vz: 0, spin: 0 });
  return item;
}
