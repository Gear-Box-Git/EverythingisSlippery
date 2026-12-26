import type { World } from '../sim/world';

/** Sounds for menus and scores. */
export type UiSound =
  | 'move' | 'choose' | 'back' | 'join' | 'leave' | 'ready' | 'deny'
  | 'countdown' | 'go' | 'hurry' | 'time' | 'point' | 'place' | 'win' | 'sock';

/** What the game asks of its sound. src/audio provides it. */
export interface Audio {
  ui(name: UiSound): void;
  music(name: string): void;
  react(w: World, mode: string): void;
  update(w: World, dt: number): void;
  pause(on: boolean): void;
  stopWorld(): void;
}
export const SILENT: Audio = { ui() {}, music() {}, react() {}, update() {}, pause() {}, stopWorld() {} };
