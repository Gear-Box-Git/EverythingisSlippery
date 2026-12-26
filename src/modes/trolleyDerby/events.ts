import { SHOP } from '../../maps/supermarket';
import type { Kind } from '../../sim/kinds';
import { giveGrippySock, runawayPolisher } from '../../sim/hazards';
import { Surface, TICK_RATE } from '../../sim/tuning';
import { AIR, type World, addBody } from '../../sim/world';
import { News, derby, lastPlace, secondsLeft, tell } from './rules';

/** What happens in every race and when, in seconds. */
export const TIMES = {
  /** A pallet of washing-up liquid goes over in the short cut. */
  cleanUp: 25,
  /** The brakes on the freezers let go, and they roll out of the back wall. */
  freezers: 45,
  polisher: 60,
  /** Fresh groceries drop near the gate for people who burnt too many. */
  restock: 38,
  /** The only grippy sock goes to whoever is last by at least this many metres. */
  sockFrom: 18,
  sockBehind: 5,
};
const FREEZER = { mass: 70, speed: 2.2 };

const cue = (w: World, name: string, x: number, y: number, player = -1, value = 0) =>
  w.events.push({ type: 'cue', cue: name, player, x, y, value });

export function stepEvents(w: World): void {
  const d = derby(w);
  const at = (seconds: number) => d.clock === seconds * TICK_RATE;
  if (at(TIMES.cleanUp)) cleanUp(w);
  if (at(TIMES.restock)) restock(w);
  if (at(TIMES.freezers)) freezers(w);
  if (at(TIMES.polisher)) polisher(w);
  if (d.clock >= d.sockAt) sock(w);
  soundOff(w);
}

/** Moments that only the sound and the effects care about. */
function soundOff(w: World): void {
  const d = derby(w);
  let cans = 0;
  for (const e of w.events) {
    if (e.type === 'throw' && w.players[e.player].riding >= 0) {
      const b = w.bodies[w.players[e.player].body];
      cue(w, 'td-boost', b.x, b.y, e.player, e.notch);
    } else if (e.type === 'bump' && e.speed > 0.8 && (w.bodies[e.a].kind === 'can' || w.bodies[e.b].kind === 'can')) {
      if (++cans === 3 && d.clock - d.crashAt > TICK_RATE) {
        d.crashAt = d.clock;
        cue(w, 'td-crash', e.x, e.y);
      }
    }
  }
  // The till counts up what they brought through.
  d.done.forEach((t, i) => {
    const since = d.clock - t - 20;
    if (t > 0 && since >= 0 && since % 9 === 0 && since / 9 < d.kept[i]) cue(w, 'td-item', SHOP.gate, SHOP.depth - 2, i, since / 9 + 1);
  });
  if (d.hurried === 0 && secondsLeft(w) <= 20) {
    d.hurried = 1;
    cue(w, 'last-orders', SHOP.gate, SHOP.depth - 2);
  }
}

function cleanUp(w: World): void {
  const x = derby(w).spillX;
  const y = (SHOP.backShelf + SHOP.frontShelf) / 2;
  w.floor.splat(x, y, 1.5, Surface.Suds, x);
  w.floor.splat(x + 2.4, y + 0.6, 0.8, Surface.Suds, x + 2);
  w.events.push({ type: 'spill', x, y, surface: Surface.Suds, radius: 1.5 });
  cue(w, 'cleanup', x, y);
  tell(w, News.CleanUp);
}

/** Groceries tumble off the shelf in front of the gate. */
function restock(w: World): void {
  const goods: Kind[] = ['melon', 'bread', 'can', 'cereal', 'can', 'looRoll'];
  goods.forEach((kind, i) => {
    const b = addBody(w, kind, 8.4 + i * 0.7, SHOP.frontShelf + 0.7, { z: 1.2 + (i % 3) * 0.25 });
    b.support = AIR;
    b.vy = 0.8 + (i % 2) * 0.5;
  });
  cue(w, 'restock', 10, SHOP.frontShelf + 0.7);
  tell(w, News.Restock);
}

function freezers(w: World): void {
  let k = 0;
  for (const b of w.bodies) {
    if (b.kind !== 'freezer') continue;
    b.mass = FREEZER.mass;
    b.vy = FREEZER.speed;
    b.spin = k++ % 2 ? 0.25 : -0.25;
  }
  cue(w, 'freezers', SHOP.width / 2, 0.5);
  tell(w, News.Freezers);
}

/** Comes in from the right-hand end and goes the wrong way round the front aisle, wiping up as it goes. */
function polisher(w: World): void {
  const y = (SHOP.frontShelf + SHOP.depth) / 2;
  runawayPolisher(w, { x: SHOP.width + 1.5, y }, { x: -1.5, y });
  cue(w, 'polisher', SHOP.width - 1, y);
  tell(w, News.Polisher);
}

/** There is only one sock, so nobody gets it while somebody still has it. */
function sock(w: World): void {
  const who = lastPlace(w, TIMES.sockBehind);
  if (who < 0 || w.players.some((p) => p.grippy)) return;
  giveGrippySock(w, who);
  derby(w).sockAt = Infinity;
  const b = w.bodies[w.players[who].body];
  cue(w, 'grippy', b.x, b.y, who);
  tell(w, News.Sock, who);
}
