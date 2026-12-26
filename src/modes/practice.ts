import { restaurant } from '../maps/restaurant';
import type { GameMode } from './mode';

/** A room to slide about in. No score and no clock. */
export const practice: GameMode = {
  id: 'practice',
  name: 'Practice slide',
  map: restaurant,
  setup() {},
  step() {},
};
