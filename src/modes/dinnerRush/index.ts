import { dinnerRushMap } from '../../maps/dinnerRush';
import { pileOf } from '../../sim/moves';
import { runawayPolisher } from '../../sim/hazards';
import { random, randomInt } from '../../sim/random';
import { TICK_RATE } from '../../sim/tuning';
import type { World } from '../../sim/world';
import type { GameMode } from '../mode';
import { runOrders, serveTables, tidyFood } from './orders';
import { type RushState, rush } from './state';
import { cue, loadTray, stowTray, swayPile } from './tray';
import { RUSH } from './tuning';

export const dinnerRush: GameMode = {
  id: 'dinner-rush',
  name: 'Dinner Rush',
  kind: 'contest',
  tagline: 'Carry orders from the hatch to the right table, in socks.',
  rules: [
    'Hold Grab at the hatch to pile up dishes. Let go when you dare.',
    'Slide past a table that wants them. Each extra dish in one trip earns more.',
    'Only what is still on the tray counts.',
  ],
  map: dinnerRushMap,
  minPlayers: 2,

  setup(w) {
    const players = () => w.players.map(() => 0);
    const table = w.bodies.filter((b) => b.kind === 'table').map((b) => b.id);
    const tables = () => table.map(() => 0);
    const m: RushState = {
      left: RUSH.round,
      nextOrder: RUSH.firstOrders,
      lastTable: -1,
      servedTotal: 0,
      score: players(),
      trip: players(),
      loading: players(),
      serveWait: players(),
      fallWait: players(),
      leanX: players(),
      leanY: players(),
      leanVx: players(),
      leanVy: players(),
      lastVx: players(),
      lastVy: players(),
      table,
      want: tables(),
      asked: tables(),
      still: tables(),
      due: tables(),
      span: tables(),
      food: w.bodies.map(() => 0),
      owner: w.bodies.map(() => -1),
      timer: w.bodies.map(() => 0),
    };
    Object.assign(w.mode, m);
  },

  step(w) {
    const m = rush(w);
    // Socks thrown since the last tick are bodies too.
    while (m.food.length < w.bodies.length) {
      m.food.push(0);
      m.owner.push(-1);
      m.timer.push(0);
    }
    const playing = m.left > 0;
    if (playing) {
      m.left--;
      runOrders(w);
    }
    w.players.forEach((_, i) => {
      if (playing) {
        loadTray(w, i);
        serveTables(w, i);
      }
      swayPile(w, i);
      stowTray(w, i);
    });
    tidyFood(w);
    if (!playing) return;
    if (m.left === RUSH.polisher) polish(w);
    if (m.left === RUSH.lastOrders) cue(w, 'last-orders', -1, HALF.x, HALF.y);
    if (m.left > 0) return;
    m.want.fill(0);
    cue(w, 'time-up', -1, HALF.x, HALF.y);
  },

  result(w) {
    const m = rush(w);
    if (m.left > 0) return null;
    const n = m.servedTotal;
    return { scores: m.score.slice(), headline: n === 1 ? '1 dish made it to a table' : `${n} dishes made it to a table` };
  },
  timeLeft: (w) => rush(w).left / TICK_RATE,
  status(w, i) {
    const { score, left } = rush(w);
    const n = left > 0 ? pileOf(w, i).length : 0;
    return `${score[i]} ${score[i] === 1 ? 'point' : 'points'}${n ? `, ${n} on the tray` : ''}`;
  },
};

/** It comes through whichever side door, across the middle where most of the mess is. */
function polish(w: World): void {
  const { width } = dinnerRushMap;
  const fromLeft = randomInt(w, 2) === 0;
  const from = { x: fromLeft ? -1 : width + 1, y: 3 + random(w) * 2.5 };
  const to = { x: fromLeft ? width + 1 : -1, y: 4.5 + random(w) * 3 };
  runawayPolisher(w, from, to);
  cue(w, 'polisher', -1, from.x, from.y);
}

const HALF = { x: dinnerRushMap.width / 2, y: dinnerRushMap.depth / 2 };
