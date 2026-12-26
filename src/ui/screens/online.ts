import type { App } from '../../game/app';
import { profile } from '../../game/onlineParty';
import { change, settings } from '../../game/settings';
import { type Room, createRoom, joinRoom } from '../../net';
import { LOOKS } from '../../render/looks';
import { esc, make, pick } from '../dom';
import type { Panel } from '../screen';

/** Start a room, or type the code of a friend's. */
export class OnlinePanel implements Panel {
  readonly el: HTMLElement;
  private gone = false;

  constructor(
    private readonly app: App,
    private readonly entered: (room: Room, started: boolean) => void,
    code = '',
  ) {
    this.el = make(
      'panel',
      `<form class="card online-card" role="dialog" aria-label="Play on other computers">
        <h2 class="big huge">Play on other computers</h2>
        <p>Everyone opens the game on the same home network. One starts a room and the rest type its code.</p>
        <label>Your name<input type="text" name="name" maxlength="12" autocomplete="off" spellcheck="false" value="${esc(settings.name)}" placeholder="Yellow" /></label>
        <button type="button" class="card yellow" data-make data-first>Start a new room</button>
        <label>Or join a friend’s room<input type="text" name="code" class="code-input" maxlength="8" autocomplete="off" spellcheck="false" value="${esc(code)}" placeholder="CODE" /></label>
        <button class="card" data-join>Join</button>
        <p class="error" role="alert"></p>
        <button type="button" class="card" data-sound="back" data-back>Back</button>
      </form>`,
    );
    pick(this.el, '[data-make]').onclick = () => void this.go(createRoom);
    pick(this.el, '[data-back]').onclick = () => this.back();
    pick<HTMLFormElement>(this.el, 'form').onsubmit = (e) => {
      e.preventDefault();
      const typed = pick<HTMLInputElement>(this.el, '[name=code]').value;
      void this.go((seats) => joinRoom(typed, seats));
    };
  }

  private async go(open: (seats: Parameters<typeof createRoom>[0]) => Promise<Room>): Promise<void> {
    const name = pick<HTMLInputElement>(this.el, '[name=name]').value.trim();
    change({ name });
    const buttons = [...this.el.querySelectorAll<HTMLButtonElement>('button')];
    const error = pick(this.el, '.error');
    error.textContent = 'Connecting';
    for (const b of buttons) b.disabled = true;
    try {
      const room = await open([{ ...profile(name || LOOKS[0].name, 0) }]);
      if (this.gone) room.leave();
      else this.entered(room, open === createRoom);
    } catch (e) {
      error.textContent = e instanceof Error ? e.message : 'That didn’t work. Try again.';
      this.app.audio.ui('deny');
      for (const b of buttons) b.disabled = false;
    }
  }

  back(): void {
    this.app.closePanel();
  }
  closed(): void {
    this.gone = true;
  }
}

/** Something went wrong, in words. */
export class NotePanel implements Panel {
  readonly el: HTMLElement;
  constructor(
    private readonly app: App,
    text: string,
  ) {
    this.el = make('panel', `<div class="card pause-card" role="alertdialog"><p class="big">${esc(text)}</p><button class="card yellow" data-first>All right</button></div>`);
    pick(this.el, 'button').onclick = () => this.back();
  }
  back(): void {
    this.app.closePanel();
  }
}
