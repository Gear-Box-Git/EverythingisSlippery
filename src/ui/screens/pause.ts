import type { App } from '../../game/app';
import { esc, make, pick } from '../dom';
import type { Panel } from '../screen';
import { SettingsPanel } from './settings';

export class PausePanel implements Panel {
  readonly el: HTMLElement;
  readonly closed: () => void;

  constructor(
    private readonly app: App,
    o: { online: boolean; note: string; again: (() => void) | null; quit(): void; closed(): void },
  ) {
    this.closed = o.closed;
    this.el = make(
      'panel',
      `<div class="card pause-card" role="dialog" aria-label="Paused">
        <h2 class="big huge">${o.online ? 'Still sliding' : 'Paused'}</h2>
        ${o.note || o.online ? `<p>${esc(o.note || 'The others are still playing. An online round can’t be paused.')}</p>` : ''}
        <button class="card yellow" data-first data-resume>Carry on</button>
        ${o.again ? '<button class="card" data-again>Start this round again</button>' : ''}
        <button class="card" data-settings>Settings and controls</button>
        <button class="card" data-sound="back" data-quit>Leave the match</button>
      </div>`,
    );
    pick(this.el, '[data-resume]').onclick = () => app.closePanel();
    pick(this.el, '[data-settings]').onclick = () => app.openPanel(new SettingsPanel(app));
    pick(this.el, '[data-quit]').onclick = () => o.quit();
    const again = this.el.querySelector<HTMLElement>('[data-again]');
    if (again)
      again.onclick = () => {
        app.closePanel();
        o.again!();
      };
  }

  back(): void {
    this.app.closePanel();
  }
}
