import { restaurant } from '../maps/restaurant';
import type { GameMode } from './mode';

/** A room to slide about in. No score and no clock. */
export const practice: GameMode = {
  id: 'practice',
  name: 'Practice slide',
  kind: 'lesson',
  tagline: 'An empty restaurant, no score and no clock.',
  rules: ['To go one way, push something the other way.'],
  map: restaurant,
  minPlayers: 1,
  setup() {},
  step() {},
  result: () => null,
  timeLeft: () => null,
  status: () => '',
};
