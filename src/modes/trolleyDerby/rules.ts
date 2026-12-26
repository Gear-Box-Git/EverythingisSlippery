import { SHOP } from '../../maps/supermarket';
import { itemsIn } from '../../sim/ride';
import { TICK_RATE } from '../../sim/tuning';
import type { Body, World } from '../../sim/world';
import { LEGS, metresToGo, reached } from './course';

/** Every number that decides how the race is run and scored. */
export const RULES = {
  seconds: 90,
  /** Groceries in the trolley at the start, and how many must be left at the end. */
  startItems: 6,
  needItems: 3,
  /** Each grocery beyond the three you need takes this many seconds off your time. */
  spareSeconds: 2,
  /** Once somebody is through, the others have this long. */
  secondsAfterFirst: 35,
  /** How long a card such as "Clean-up in aisle 3" stays up. */
  newsSeconds: 3.2,
};

export const News = {
  Go: 1,
  CleanUp: 2,
  Freezers: 3,
  Polisher: 4,
  Sock: 5,
  Finish: 6,
  TooFew: 7,
  LastCall: 8,
  Restock: 9,
} as const;

/** The mode's part of the world. All of it is plain numbers, so it can be copied and rewound. */
export interface Derby {
  /** Ticks since the start. */
  clock: number;
  over: number;
  /** Per player: which leg they are on, metres to go, place (1 is first), and the tick they crossed the line, or 0. */
  leg: number[];
  toGo: number[];
  place: number[];
  done: number[];
  /** Groceries each player had when they finished. */
  kept: number[];
  /** Finishing time in ticks, less the bonus for spare groceries. */
  time: number[];
  /** The tick each player was last turned back at the gate for having too few groceries. */
  refused: number[];
  /** The latest news, whom it is about (or -1), and when it broke. */
  news: number;
  newsWho: number;
  newsAt: number;
  /** How long each player has been taking things off a shelf, in ticks. */
  shopping: number[];
  /** When the sock may be handed out next. */
  sockAt: number;
  /** Where along the middle aisle the pallet goes over this round. */
  spillX: number;
  /** When a pile of cans last went over, and whether the last-orders music has started. */
  crashAt: number;
  hurried: number;
}

export const derby = (w: World) => w.mode as unknown as Derby;

export function startDerby(w: World, seed: number): void {
  const each = (v: number) => w.players.map(() => v);
  const d: Derby = {
    clock: 0,
    over: 0,
    leg: each(0),
    toGo: w.players.map((p) => metresToGo(0, w.bodies[p.body].x, w.bodies[p.body].y)),
    place: w.players.map((_, i) => i + 1),
    done: each(0),
    kept: each(0),
    time: each(0),
    refused: each(-9999),
    news: News.Go,
    newsWho: -1,
    newsAt: 0,
    shopping: each(0),
    sockAt: 0,
    spillX: 7 + (Math.abs(seed) % 7),
    crashAt: -9999,
    hurried: 0,
  };
  Object.assign(w.mode, d);
}

export function tell(w: World, news: number, who = -1): void {
  const d = derby(w);
  d.news = news;
  d.newsWho = who;
  d.newsAt = d.clock;
}

/** The trolley a player rides or pushes, if any. */
export function trolleyOf(w: World, player: number): Body | null {
  const p = w.players[player];
  if (p.riding >= 0) return w.bodies[p.riding];
  const held = p.gripping >= 0 ? w.bodies[p.gripping] : null;
  return held?.kind === 'trolley' ? held : null;
}

/** How many groceries a player has with them. */
export function basketOf(w: World, player: number): number {
  const t = trolleyOf(w, player);
  return t ? itemsIn(w, t.id).length : 0;
}

const seconds = (d: Derby) => d.clock / TICK_RATE;

/** Seconds left on the clock, which shortens once somebody has finished. */
export function secondsLeft(w: World): number {
  const d = derby(w);
  let end = RULES.seconds;
  for (const t of d.done) if (t > 0) end = Math.min(end, t / TICK_RATE + RULES.secondsAfterFirst);
  return Math.max(0, end - seconds(d));
}

export function runRace(w: World): void {
  const d = derby(w);
  w.players.forEach((p, i) => {
    if (d.done[i]) return;
    const b = w.bodies[p.body];
    if (reached(d.leg[i], b.x, b.y)) {
      if (d.leg[i] < LEGS - 1) {
        d.leg[i]++;
        w.events.push({ type: 'cue', cue: 'td-lap', player: i, x: b.x, y: b.y, value: d.leg[i] });
      } else tryToFinish(w, i);
    }
    if (!d.done[i]) d.toGo[i] = metresToGo(d.leg[i], b.x, b.y);
  });
  rank(d);
  if (d.done.every((t) => t > 0) || secondsLeft(w) <= 0) d.over = 1;
}

function tryToFinish(w: World, i: number): void {
  const d = derby(w);
  const items = basketOf(w, i);
  if (items >= RULES.needItems) {
    d.done[i] = d.clock;
    d.kept[i] = items;
    d.time[i] = d.clock - (items - RULES.needItems) * RULES.spareSeconds * TICK_RATE;
    d.toGo[i] = 0;
    w.events.push({ type: 'cue', cue: 'td-finish', player: i, x: SHOP.gate, y: w.bodies[w.players[i].body].y, value: items });
    tell(w, News.Finish, i);
    return;
  }
  // They may finish as soon as they have three, without going round again.
  if (d.clock - d.refused[i] > 4 * TICK_RATE) {
    const b = w.bodies[w.players[i].body];
    w.events.push({ type: 'cue', cue: 'td-short', player: i, x: b.x, y: b.y, value: items });
    tell(w, News.TooFew, i);
    d.refused[i] = d.clock;
  }
}

function rank(d: Derby): void {
  const ahead = (a: number, b: number) => {
    if (d.done[a] || d.done[b]) return d.done[a] > 0 && (!d.done[b] || d.time[a] < d.time[b]);
    return d.toGo[a] < d.toGo[b];
  };
  // People level with each other share a place.
  d.place = d.leg.map((_, i) => 1 + d.leg.filter((_, k) => k !== i && ahead(k, i)).length);
}

/** Finishers by their time, then everybody else by how near they got. */
export function scores(w: World): number[] {
  const d = derby(w);
  return d.done.map((t, i) => (t > 0 ? 100000 - d.time[i] : Math.floor((1000 - d.toGo[i]) * 10)));
}

/** The player furthest behind who is still racing, if they are properly behind. */
export function lastPlace(w: World, behindBy: number): number {
  const d = derby(w);
  let last = -1;
  let first = Infinity;
  d.toGo.forEach((m, i) => {
    first = Math.min(first, m);
    if (!d.done[i] && (last < 0 || m > d.toGo[last])) last = i;
  });
  return last >= 0 && d.toGo[last] - first >= behindBy ? last : -1;
}

