import { supermarket } from '../../maps/supermarket';
import type { Kind } from '../../sim/kinds';
import { TICK_RATE } from '../../sim/tuning';
import { mount, stow } from '../../sim/ride';
import { addBody, type World } from '../../sim/world';
import type { GameMode } from '../mode';
import { TIMES, stepEvents } from './events';
import { RULES, basketOf, derby, runRace, scores, secondsLeft, startDerby } from './rules';

/** What is in every trolley at the start: the same for everybody, so the first throws are fair. */
const SHOPPING: readonly Kind[] = ['can', 'cereal', 'milk', 'can', 'bread', 'can'];

const PLACES = ['1st', '2nd', '3rd', '4th', '5th'];

/** Race round the supermarket. Groceries are fuel, but three must still be in the trolley at the end. */
export const trolleyDerby: GameMode = {
  id: 'trolley-derby',
  name: 'Trolley Derby',
  kind: 'contest',
  tagline: 'Race to the checkout. Your shopping is your fuel.',
  rules: [
    'Throw groceries backwards to go faster.',
    'Do a lap of the shop and finish with three items still in the trolley.',
    `Each spare item takes ${RULES.spareSeconds} seconds off your time.`,
  ],
  map: supermarket,
  minPlayers: 2,
  setup(w, round) {
    w.players.forEach((p, i) => {
      const b = w.bodies[p.body];
      const trolley = addBody(w, 'trolley', b.x, b.y);
      for (let k = 0; k < RULES.startItems; k++) stow(w, addBody(w, SHOPPING[k % SHOPPING.length], b.x, b.y), trolley);
      mount(w, i, trolley);
    });
    // A spare, for whoever loses theirs.
    addBody(w, 'trolley', 26.9, 4.3, { angle: 1.4 });
    startDerby(w, round.seed);
    derby(w).sockAt = TIMES.sockFrom * TICK_RATE;
  },
  step(w: World) {
    const d = derby(w);
    if (d.over) return;
    d.clock++;
    stepEvents(w);
    runRace(w);
  },
  result(w) {
    const d = derby(w);
    if (!d.over) return null;
    const home = d.done.filter((t) => t > 0).length;
    const headline = home === 0 ? 'Nobody reached the checkout' : home === d.done.length ? 'Everybody paid and left' : 'The checkout has closed';
    return { scores: scores(w), headline };
  },
  timeLeft: secondsLeft,
  status(w, i) {
    const d = derby(w);
    if (d.done[i]) return `${PLACES[d.place[i] - 1]}, done`;
    const items = basketOf(w, i);
    return `${PLACES[d.place[i] - 1]}, ${items} ${items === 1 ? 'item' : 'items'}`;
  },
};
