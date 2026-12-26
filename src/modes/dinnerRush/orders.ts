import { closestPoint } from '../../sim/collide';
import { cos, len, sin } from '../../sim/math';
import { pileOf, unstack } from '../../sim/moves';
import { Surface } from '../../sim/tuning';
import { type Body, FLOOR, Pose, type World } from '../../sim/world';
import { Food, rush } from './state';
import { cue } from './tray';
import { MENU, RUSH } from './tuning';

/** A whole number from 0 up to `n`. It comes from the round's seed, so everyone online gets the same. */
function chance(w: World, n: number): number {
  const m = rush(w);
  m.random = (m.random * 48271) % 2147483647;
  return m.random % n;
}

const isLast = (w: World) => rush(w).left <= RUSH.lastOrders;

/** Tables ask for food, wait, and give up. */
export function runOrders(w: World): void {
  const m = rush(w);
  let open = 0;
  m.table.forEach((id, t) => {
    if (!m.want[t]) return;
    open++;
    const b = w.bodies[id];
    const low = Math.floor(m.span[t] * RUSH.low);
    if (--m.due[t] === low) cue(w, 'order-low', -1, b.x, b.y, t + 1);
    if (m.due[t] > 0) return;
    m.want[t] = 0;
    cue(w, 'order-lost', -1, b.x, b.y, t + 1);
  });

  if (m.nextOrder > 0) m.nextOrder--;
  const most = Math.min(m.table.length, w.players.length + RUSH.openOrders + (isLast(w) ? 1 : 0));
  if (m.nextOrder > 0 || open >= most) return;
  const free = m.table.map((_, t) => t).filter((t) => !m.want[t] && t !== m.lastTable);
  if (!free.length) return;
  const t = free[chance(w, free.length)];
  // Burgers are asked for twice as often, because the hatch has two of them.
  const dish = [0, 0, 1, 2][chance(w, 4)];
  // Orders grow through the round, from ones and twos to twos, threes and fours.
  const late = m.left < RUSH.round * 0.6 ? 1 : 0;
  const size = 1 + late + chance(w, 2 + late);
  m.lastTable = t;
  m.want[t] = dish + 1;
  m.asked[t] = m.still[t] = size;
  m.span[t] = m.due[t] = RUSH.orderTime + size * RUSH.orderTimePerDish;
  m.nextOrder = RUSH.orderGap;
  const b = w.bodies[m.table[t]];
  cue(w, 'order-in', -1, b.x, b.y, t + 1);
}

/** Pays for a dish and puts it on the table. */
function serve(w: World, i: number, t: number, item: Body): void {
  const m = rush(w);
  const b = w.bodies[m.table[t]];
  const n = m.asked[t] - m.still[t];
  // Round the edge, so that a whole order can be seen.
  const a = b.angle + n * 1.57 + 0.7;
  Object.assign(item, { x: b.x + cos(a) * 0.34, y: b.y + sin(a) * 0.34, z: b.z + b.h, vx: b.vx, vy: b.vy, vz: 0, support: b.id });
  m.food[item.id] = Food.Served;
  m.timer[item.id] = RUSH.served;
  m.trip[i]++;
  const points = Math.min(RUSH.mostPoints, m.trip[i]);
  m.score[i] += points;
  m.servedTotal++;
  m.still[t]--;
  cue(w, 'serve', i, b.x, b.y, points);
  if (m.still[t] > 0) return;
  m.want[t] = 0;
  cue(w, 'order-done', i, b.x, b.y, t + 1);
}

/** Anyone near a table hands over what it asked for, without having to stop. */
export function serveTables(w: World, i: number): void {
  const m = rush(w);
  if (m.serveWait[i] > 0) m.serveWait[i]--;
  const p = w.players[i];
  if (m.serveWait[i] > 0 || p.carrying < 0 || p.pose !== Pose.Up) return;
  const b = w.bodies[p.body];
  const pile = pileOf(w, i);
  for (let t = 0; t < m.table.length; t++) {
    if (!m.want[t]) continue;
    const q = closestPoint(w.bodies[m.table[t]], b.x, b.y);
    if (len(q.x - b.x, q.y - b.y) - b.r > RUSH.serveReach) continue;
    const kind = MENU[m.want[t] - 1];
    for (let k = pile.length - 1; k >= 0; k--) {
      if (pile[k].kind !== kind) continue;
      unstack(w, i, pile[k]);
      serve(w, i, t, pile[k]);
      m.serveWait[i] = RUSH.serveEvery;
      return;
    }
  }
}

/** Looks after food that has left its tray: thrown on to a table, dropped on the floor, or eaten. */
export function tidyFood(w: World): void {
  const m = rush(w);
  for (const b of w.bodies) {
    if (!b.alive || b.heldBy >= 0) continue;
    if (b.kind === 'tray') {
      if (m.food[b.id] !== Food.Litter) {
        m.food[b.id] = Food.Litter;
        m.timer[b.id] = RUSH.litter;
      }
    } else if (m.food[b.id] === Food.None) continue;

    if (m.food[b.id] === Food.OnTray) {
      m.food[b.id] = Food.Loose;
      m.timer[b.id] = RUSH.waiting;
    }
    if (m.food[b.id] === Food.Loose) {
      const t = m.table.indexOf(b.support);
      if (t >= 0 && m.want[t] && b.kind === MENU[m.want[t] - 1]) {
        serve(w, m.owner[b.id], t, b);
        continue;
      }
      if (b.support === FLOOR) {
        m.food[b.id] = Food.Litter;
        m.timer[b.id] = RUSH.litter;
        w.floor.splat(b.x, b.y, RUSH.smear, Surface.Butter, b.id);
        w.events.push({ type: 'spill', x: b.x, y: b.y, surface: Surface.Butter, radius: RUSH.smear });
        cue(w, 'smash', m.owner[b.id], b.x, b.y);
      }
    }
    if (--m.timer[b.id] <= 0) {
      b.alive = false;
      m.food[b.id] = Food.None;
    }
  }
}

