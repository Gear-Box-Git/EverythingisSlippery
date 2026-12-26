import type { Device, Press } from '../input/devices';

/** One full page of the game, with its own picture behind it. */
export interface Screen {
  el: HTMLElement;
  /** Whether arrows and sticks move between buttons just now. */
  readonly menu: boolean;
  /** Draws the picture. Called on every frame, even under a panel. */
  frame(ms: number): void;
  /** Escape, or B on a gamepad. */
  back?(): void;
  /** Start on a gamepad. */
  start?(): void;
  /** A press on any device. Return true to keep it from moving between buttons. */
  press?(d: Device, p: Press): boolean;
  dispose(): void;
}

/** A card over the page, such as the settings. */
export interface Panel {
  el: HTMLElement;
  back(): void;
  closed?(): void;
}
