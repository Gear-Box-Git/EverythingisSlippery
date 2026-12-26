import type { PlayOptions } from './mixer';
import type { SoundId } from './library';

export interface Layer extends PlayOptions {
  id: SoundId;
}
type Recipe = (value: number) => readonly Layer[];

/** Semitones as a playback rate. */
export const semitones = (n: number) => 2 ** (n / 12);
const SCALE = [0, 2, 4, 5, 7, 9, 11, 12, 14, 16];
/** Climbs a major scale, one step for each `n` from 1. */
export const climbScale = (n: number) => semitones(SCALE[Math.min(SCALE.length, Math.max(1, Math.round(n))) - 1]);

const QUIET: Recipe = () => [];
const just =
  (...ids: SoundId[]): Recipe =>
  () =>
    ids.map((id) => ({ id }));

/**
 * What each mode's `cue` events sound like. A new cue needs a row here.
 * The menus play the sounds for the end of a round, so those cues stay quiet.
 */
export const CUES: Readonly<Record<string, Recipe>> = {
  polisher: just('event-warning'),

  // Dinner Rush
  'order-in': just('order-new'),
  'order-low': just('order-hurry'),
  'order-lost': just('order-lost'),
  'plate-up': (n) => [{ id: 'plate-up', pitch: climbScale(n) }],
  'plate-off': (n) => [{ id: 'plate-off', pitch: 0.9 + 0.03 * n }],
  smash: just('break-plate', 'spill-food'),
  serve: (points) => [{ id: 'order-served', pitch: climbScale(points) }],
  'order-done': () => [{ id: 'voice-cheer', volume: 0.7, delay: 0.15 }],
  'last-orders': just('hurry'),
  'time-up': QUIET,

  // Night Shift
  'ns-laser': just('laser-trip'),
  'ns-link': (length) => [{ id: 'chain-link', pitch: climbScale(length - 1) }],
  'ns-snap': () => [{ id: 'chain-snap' }, { id: 'voice-whoa', volume: 0.8, delay: 0.1 }],
  'ns-pull': (loose) => [{ id: 'duck-creak', pitch: 0.85 + 0.45 * loose, volume: 0.55 + 0.45 * loose }],
  'ns-loose': () => [{ id: 'duck-loose' }, { id: 'duck-grab', delay: 0.35 }],
  'ns-loot': just('score-gain'),
  'ns-smash': just('vase-smash'),
  'ns-spot': just('guard-oi'),
  'ns-windup': just('guard-huh'),
  'ns-dive': just('guard-dive'),
  'ns-caught': () => [{ id: 'guard-whistle', volume: 0.7 }, { id: 'voice-oof', delay: 0.05 }],
  'ns-guard-down': just('guard-down'),
  'ns-stage': (stage) => (stage > 0 ? [{ id: 'event-warning', pitch: stage > 1 ? 1.12 : 1, volume: 0.8 }] : []),
  'ns-lockdown': just('event-warning'),
  'ns-polisher': just('event-warning'),
  'ns-duck': just('duck-squeak'),
  'ns-returned': () => [{ id: 'duck-squeak' }, { id: 'score-loss', delay: 0.2 }],
  'ns-clang': () => [{ id: 'hit-metal', pitch: 0.7 }, { id: 'hit-can', pitch: 0.8, delay: 0.07 }],
  'ns-sandwich': just('spill-food'),
  'ns-gates': () => [{ id: 'hit-metal', pitch: 0.55 }, { id: 'hurry', delay: 0.2 }],
  // Heard as a grippy sock, like `grippy` below.
  'ns-sock': QUIET,

  // Trolley Derby
  'td-short': just('checkout-short'),
  'td-item': just('checkout-beep'),
  'td-finish': () => [{ id: 'finish-line' }, { id: 'voice-cheer', volume: 0.8, delay: 0.2 }],
  'td-boost': (power) => [{ id: 'item-burn', pitch: 0.92 + 0.08 * power }],
  'td-lap': just('score-gain'),
  'td-crash': () => [{ id: 'hit-trolley' }, { id: 'hit-can', delay: 0.08 }, { id: 'hit-can', pitch: 0.85, delay: 0.19 }],
  'td-restock': just('item-pickup'),
  cleanup: just('event-warning'),
  restock: () => [{ id: 'event-warning' }, { id: 'hit-can', delay: 0.5 }, { id: 'hit-can', pitch: 0.85, delay: 0.64 }],
  freezers: () => [{ id: 'event-warning' }, { id: 'furniture-drift', delay: 0.4 }],
  // The grippy sock is heard whenever anyone gets one.
  grippy: QUIET,

  // Last One on the Rug
  'rug-ride-start': () => [{ id: 'rug-lurch' }, { id: 'countdown-go', volume: 0.5 }],
  'rug-fell': just('voice-whoa'),
  'rug-climbed': () => [{ id: 'fringe-climb' }, { id: 'voice-effort', volume: 0.6 }],
  'rug-splash': () => [{ id: 'splash' }, { id: 'knocked-out', volume: 0.6, delay: 0.25 }],
  'rug-ride-won': just('round-win'),
  'rug-ride-shared': just('score-gain'),
  'rug-nobody': just('draw'),
  'rug-tick': (left) => [{ id: 'ticker', pitch: semitones(2 * (3 - left)) }],
  'rug-lift': just('lift-arrive'),
  'rug-foam': just('foam-up'),

  // The office
  'office-did': just('tutorial-step'),
  'office-pass': just('tutorial-done'),
  'office-skip': just('ui-back'),
  'office-next': just('ui-toggle'),
  'office-floor': just('score-tick'),
  'office-finish': () => [{ id: 'lift-arrive' }, { id: 'round-win', delay: 0.7 }],
};
