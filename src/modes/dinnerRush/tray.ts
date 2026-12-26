import { HATCH } from '../../maps/dinnerRush';
import { clamp, len } from '../../sim/math';
import { pileOf, stackOn, unstack } from '../../sim/moves';
import { settleMass } from '../../sim/ride';
import { DT } from '../../sim/tuning';
import { AIR, type Body, Button, Pose, type World, addBody } from '../../sim/world';
import { Food, rush } from './state';
import { type Dish, HATCH_DISHES, LEAN, MENU, RUSH } from './tuning';

export function cue(w: World, name: string, player: number, x: number, y: number, value = 0): void {
  w.events.push({ type: 'cue', cue: name, player, x, y, value });
}

/** A fresh dish or tray. Ones that are finished with are used again, so the list of bodies can't grow for ever. */
function fresh(w: World, kind: Dish | 'tray', x: number, y: number): Body {
  const m = rush(w);
  let b = w.bodies.find((o) => !o.alive && o.kind === kind);
  if (!b) {
    b = addBody(w, kind, x, y);
    m.food.push(Food.None);
    m.owner.push(-1);
    m.timer.push(0);
  }
  Object.assign(b, { alive: true, x, y, z: 0, vx: 0, vy: 0, vz: 0, spin: 0, support: AIR, heldBy: -1, stack: 0, inside: -1, leaves: 0, ignore: -1, ignoreTicks: 0 });
  return b;
}

/**
 * Which dish someone holding grab at the hatch would get, as a place in MENU,
 * or -1. An arm's length away is near enough, so that a crowd can't lock it.
 */
export function dishAtHand(w: World, index: number): number {
  const p = w.players[index];
  const b = w.bodies[p.body];
  if (!(p.buttons & Button.Grab) || p.pose !== Pose.Up || p.riding >= 0 || b.y - b.r > RUSH.hatchReach) return -1;
  if (b.x < HATCH.from || b.x > HATCH.to) return -1;
  let slot = 0;
  HATCH.dishes.forEach((x, s) => {
    if (Math.abs(x - b.x) < Math.abs(HATCH.dishes[slot] - b.x)) slot = s;
  });
  return HATCH_DISHES[slot];
}

/** Holding on to the hatch piles up dishes, for as long as you dare. */
export function loadTray(w: World, i: number): void {
  const m = rush(w);
  const p = w.players[i];
  const dish = dishAtHand(w, i);
  const other = p.carrying >= 0 && w.bodies[p.carrying].kind !== 'tray';
  if (dish < 0 || other) {
    m.loading[i] = 0;
    return;
  }
  const count = p.carrying >= 0 ? pileOf(w, i).length : 0;
  if (count >= RUSH.mostDishes || ++m.loading[i] < (count ? RUSH.nextDish : RUSH.firstDish)) return;
  m.loading[i] = 0;
  const b = w.bodies[p.body];
  if (p.carrying < 0) {
    const tray = fresh(w, 'tray', b.x, b.y);
    tray.heldBy = i;
    p.carrying = tray.id;
    m.leanX[i] = m.leanY[i] = m.leanVx[i] = m.leanVy[i] = 0;
  }
  const item = fresh(w, MENU[dish], b.x, b.y);
  stackOn(w, i, item);
  m.food[item.id] = Food.OnTray;
  m.owner[item.id] = i;
  m.trip[i] = 0;
  cue(w, 'plate-up', i, b.x, b.y, count + 1);
}

/** Puts an empty tray away, so that both hands are free again. */
export function stowTray(w: World, i: number): void {
  const p = w.players[i];
  if (p.carrying < 0) return;
  const tray = w.bodies[p.carrying];
  if (tray.kind !== 'tray' || pileOf(w, i).length) return;
  tray.alive = false;
  tray.heldBy = -1;
  p.carrying = -1;
  settleMass(w, w.bodies[p.body]);
}

/** Sways the pile against every change of speed, and lets the top go when it leans too far. */
export function swayPile(w: World, i: number): void {
  const m = rush(w);
  const b = w.bodies[w.players[i].body];
  const dvx = b.vx - m.lastVx[i];
  const dvy = b.vy - m.lastVy[i];
  m.lastVx[i] = b.vx;
  m.lastVy[i] = b.vy;
  if (m.fallWait[i] > 0) m.fallWait[i]--;
  const pile = pileOf(w, i);
  if (!pile.length) {
    m.leanX[i] = m.leanY[i] = m.leanVx[i] = m.leanVy[i] = 0;
    return;
  }
  const k = LEAN.sway * LEAN.sway;
  m.leanVx[i] += -dvx * LEAN.kick * LEAN.sway - (k * m.leanX[i] + LEAN.damping * m.leanVx[i]) * DT;
  m.leanVy[i] += -dvy * LEAN.kick * LEAN.sway - (k * m.leanY[i] + LEAN.damping * m.leanVy[i]) * DT;
  m.leanX[i] += m.leanVx[i] * DT;
  m.leanY[i] += m.leanVy[i] * DT;

  const lean = len(m.leanX[i], m.leanY[i]);
  for (const o of pile) {
    o.x += m.leanX[i] * o.stack;
    o.y += m.leanY[i] * o.stack;
  }
  if (lean * pile.length <= LEAN.limit || m.fallWait[i] > 0) return;
  const top = pile[pile.length - 1];
  const level = top.stack;
  const { x, y } = top;
  unstack(w, i, top);
  // Keep the fallen dish inside the room when its tray is up against a wall.
  top.x = clamp(x, top.r, w.floor.width - top.r);
  top.y = clamp(y, top.r, w.floor.depth - top.r);
  top.vx += clamp(m.leanVx[i] * level, -2, 2) + (m.leanX[i] / lean) * 0.6;
  top.vy += clamp(m.leanVy[i] * level, -2, 2) + (m.leanY[i] / lean) * 0.6;
  top.vz = 0.6;
  top.ignore = b.id;
  top.ignoreTicks = 20;
  m.fallWait[i] = LEAN.gap;
  cue(w, 'plate-off', i, top.x, top.y, level - 1);
}
