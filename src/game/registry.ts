import type { GameMode } from '../modes/mode';
import type { GameView } from '../render/view';
import type { Body, World } from '../sim/world';

/** What a mode adds to the screen: extra cards, and extra things in the room such as lasers or order bubbles. */
export interface ModeShow {
  /** After every tick, once `world.events` is filled in. */
  react?(w: World): void;
  /** Once per picture, just before it is drawn. `seen` gives where a body is drawn, blended between ticks. */
  draw?(w: World, dt: number, seen: (b: Body) => Seen): void;
  /** Take away everything you added. The menu shows straight after. */
  dispose(): void;
}

export interface ShowContext {
  view: GameView;
  /** An empty layer over the picture for the mode's own cards. The clock and player cards are drawn for you. */
  root: HTMLElement;
  /** Which of LOOKS each player chose. */
  looks: readonly number[];
  /** What each player presses, in words. */
  controls: readonly Controls[];
}

/** The names of someone's controls, such as "WASD" or "Space or F". */
export interface Controls {
  move: string;
  shove: string;
  grab: string;
  flop: string;
}

/** Where something is drawn. */
export interface Seen {
  x: number;
  y: number;
  z: number;
  angle: number;
}

/** Every `src/ui/modes/<name>.ts` exports one of these as its default. */
export interface ModeEntry {
  mode: GameMode;
  show?(context: ShowContext): ModeShow;
}

const ORDER = ['dinner-rush', 'trolley-derby', 'night-shift', 'last-on-the-rug', 'office', 'practice'];

const found = import.meta.glob<ModeEntry>('../ui/modes/*.ts', { eager: true, import: 'default' });

/** Every mode in the game. Adding a file to src/ui/modes is all it takes. */
export const MODES: readonly ModeEntry[] = Object.values(found).sort(
  (a, b) => ORDER.indexOf(a.mode.id) - ORDER.indexOf(b.mode.id),
);

export function entryFor(id: string): ModeEntry {
  const e = MODES.find((m) => m.mode.id === id);
  if (!e) throw new Error(`No mode called ${id}`);
  return e;
}
