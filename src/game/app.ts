import { type Device, KEYBOARDS, Presses, devices, isPad, startPressed } from '../input/devices';
import { pick } from '../ui/dom';
import { focusFirst, moveFocus } from '../ui/nav';
import type { Panel, Screen } from '../ui/screen';
import type * as Audio from '../audio';

/** Shows one screen at a time, with panels on top, and sends presses to whichever is in front. */
export class App {
  readonly canvas = pick<HTMLCanvasElement>(document.body, '#game');
  private readonly ui = pick(document.body, '#ui');
  private screen: Screen | null = null;
  private readonly panels: Panel[] = [];
  private presses = new Presses();
  private startHeld = false;
  private last = performance.now();
  /** Set while a player types or picks a key, so that nothing moves. */
  busy = false;
  /** What was pressed last, to know who is asking. */
  device: Device = KEYBOARDS[0];

  constructor(readonly audio: typeof Audio) {
    addEventListener('keydown', (e) => {
      if (e.repeat || this.busy) return;
      if (e.code === 'Escape') this.back();
      // Enter works on a button by itself, but only when one has the focus.
      if (e.code === 'Enter' && this.inMenu && document.activeElement === document.body) focusFirst(this.front);
    });
    // One place for the click sound of every button.
    this.ui.addEventListener('click', (e) => {
      const b = (e.target as Element).closest<HTMLElement>('button');
      if (b) this.audio.ui((b.dataset.sound as Audio.UiSound | undefined) ?? 'choose');
    });
  }

  show(make: () => Screen): void {
    while (this.panels.length) this.closePanel();
    this.screen?.dispose();
    this.screen?.el.remove();
    this.screen = make();
    this.ui.prepend(this.screen.el);
    this.presses = new Presses();
    if (this.screen.menu) focusFirst(this.screen.el);
  }

  openPanel(p: Panel): void {
    this.panels.push(p);
    this.ui.append(p.el);
    this.presses = new Presses();
    focusFirst(p.el);
  }

  /** Closes the panel in front. */
  closePanel(): void {
    const p = this.panels.pop();
    if (!p) return;
    p.el.remove();
    p.closed?.();
    this.presses = new Presses();
    if (this.inMenu) focusFirst(this.front);
    else (document.activeElement as HTMLElement | null)?.blur();
  }

  get panelOpen(): boolean {
    return this.panels.length > 0;
  }

  private get front(): HTMLElement {
    return this.panels.at(-1)?.el ?? this.screen!.el;
  }

  private get inMenu(): boolean {
    return this.panelOpen || !!this.screen?.menu;
  }

  private back(): void {
    this.audio.ui('back');
    const p = this.panels.at(-1);
    if (p) p.back();
    else this.screen?.back?.();
  }

  frame(now: number): void {
    const ms = Math.max(0, now - this.last);
    this.last = now;
    this.controls(now);
    this.screen?.frame(ms);
  }

  private controls(now: number): void {
    const start = startPressed();
    if (start && !this.startHeld) {
      if (this.panelOpen) this.back();
      else this.screen?.start?.();
    }
    this.startHeld = start;
    if (this.busy) return;
    for (const d of devices())
      for (const p of this.presses.read(d, now)) {
        this.device = d;
        if (!this.panelOpen && this.screen?.press?.(d, p)) continue;
        if (!this.inMenu) continue;
        if (p === 'left' || p === 'right' || p === 'up' || p === 'down') {
          if (moveFocus(this.front, p) && !(document.activeElement instanceof HTMLInputElement)) this.audio.ui('move');
        } else if (isPad(d) && p === 'shove') (document.activeElement as HTMLElement | null)?.click();
        else if (isPad(d) && p === 'grab') this.back();
      }
  }
}
