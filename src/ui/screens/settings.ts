import type { App } from '../../game/app';
import { bindKey, change, settings, standardKeys } from '../../game/settings';
import { type Action, KEYBOARD_SETS, bindingsOf, catchKey, keyName } from '../../input/devices';
import type { Quality } from '../../render/renderer';
import { esc, make, pick, setHtml } from '../dom';
import type { Panel } from '../screen';

const ACTION_NAMES: Record<Action, string> = { up: 'Up', left: 'Left', down: 'Down', right: 'Right', shove: 'Shove', grab: 'Grab', flop: 'Flop' };

export class SettingsPanel implements Panel {
  readonly el: HTMLElement;
  private waiting = false;

  constructor(private readonly app: App) {
    const slider = (key: 'master' | 'sound' | 'music', name: string) =>
      `<label class="line"><span>${name}</span><input type="range" min="0" max="10" step="1" value="${Math.round(settings[key] * 10)}" data-volume="${key}" /><output>${Math.round(settings[key] * 10)}</output></label>`;
    const toggle = (key: 'line' | 'names' | 'rumble', name: string, text: string) =>
      `<div class="line"><span>${name}<small>${text}</small></span><button class="card switch" data-sound="toggle" data-toggle="${key}" aria-pressed="${settings[key]}">${settings[key] ? 'On' : 'Off'}</button></div>`;
    this.el = make(
      'panel',
      `<div class="card settings" role="dialog" aria-label="Settings">
        <header><h2 class="big huge">Settings</h2><button class="card" data-sound="back" data-close>Done</button></header>
        <div class="columns">
          <section>
            <h3 class="big">Sound</h3>
            ${slider('master', 'Everything')}${slider('music', 'Music')}${slider('sound', 'Bumps and squeaks')}
            <h3 class="big">Picture</h3>
            ${toggle('line', 'Slide line', 'Shows where your push will take you')}
            ${toggle('names', 'Names over heads', 'Tells players apart without colour')}
            <div class="line"><span>Sharpness</span><div class="group" role="group">${(['auto', 'sharp', 'fast'] as Quality[]).map((q) => `<button data-quality="${q}" aria-pressed="${q === settings.quality}">${q[0].toUpperCase()}${q.slice(1)}</button>`).join('')}</div></div>
            <div class="line"><span>Full screen</span><button class="card switch" data-full>${document.fullscreenElement ? 'On' : 'Off'}</button></div>
            <h3 class="big">Gamepads</h3>
            ${toggle('rumble', 'Rumble', 'A shake for every crash')}
            <p class="small">Stick to slide. A shoves, B grabs and X flops. The triggers and right bumper work too.</p>
          </section>
          <section class="keys"><h3 class="big">Keys</h3><div class="key-table"></div><button class="card" data-standard>Put the keys back</button></section>
        </div>
      </div>`,
    );
    pick(this.el, '[data-close]').onclick = () => this.back();
    pick(this.el, '[data-standard]').onclick = () => {
      standardKeys();
      this.drawKeys();
    };
    this.el.addEventListener('input', (e) => {
      const i = e.target as HTMLInputElement;
      const key = i.dataset.volume as 'master' | 'sound' | 'music' | undefined;
      if (!key) return;
      change({ [key]: Number(i.value) / 10 });
      i.nextElementSibling!.textContent = i.value;
      if (key !== 'music') app.audio.ui('slider');
    });
    this.el.addEventListener('click', (e) => {
      const b = (e.target as Element).closest<HTMLElement>('button');
      if (!b) return;
      const { toggle: key, quality, bind } = b.dataset;
      if (key) {
        const on = !settings[key as 'line'];
        change({ [key]: on });
        b.setAttribute('aria-pressed', String(on));
        b.textContent = on ? 'On' : 'Off';
      } else if (quality) {
        change({ quality: quality as Quality });
        dispatchEvent(new Event('resize'));
        for (const o of this.el.querySelectorAll<HTMLElement>('[data-quality]')) o.setAttribute('aria-pressed', String(o === b));
      } else if (b.hasAttribute('data-full')) void this.fullScreen(b);
      else if (bind) this.listen(b, bind);
    });
    this.drawKeys();
  }

  private async fullScreen(b: HTMLElement): Promise<void> {
    try {
      if (document.fullscreenElement) await document.exitFullscreen();
      else await document.documentElement.requestFullscreen();
    } catch {
      b.textContent = 'Not allowed here';
      return;
    }
    b.textContent = document.fullscreenElement ? 'On' : 'Off';
  }

  private drawKeys(): void {
    const actions = Object.keys(ACTION_NAMES) as Action[];
    setHtml(
      pick(this.el, '.key-table'),
      `<table><thead><tr><th></th>${KEYBOARD_SETS.map((s) => `<th>${esc(s.name)}</th>`).join('')}</tr></thead><tbody>${actions
        .map(
          (a) =>
            `<tr><th>${ACTION_NAMES[a]}</th>${KEYBOARD_SETS.map((s) => {
              const keys = bindingsOf(s.id)[a].map(keyName).join(' or ');
              return `<td><button data-bind="${s.id}:${a}" aria-label="${esc(`${s.name}, ${ACTION_NAMES[a]}: ${keys}`)}">${esc(keys || 'None')}</button></td>`;
            }).join('')}</tr>`,
        )
        .join('')}</tbody></table>`,
    );
  }

  private listen(b: HTMLElement, bind: string): void {
    const [id, action] = bind.split(':') as [string, Action];
    b.textContent = 'Press a key';
    b.classList.add('listening');
    this.waiting = this.app.busy = true;
    catchKey((code) => {
      // Escape always opens the menu, so it can't be given away.
      if (code !== 'Escape') bindKey(id, action, code);
      b.textContent = '';
      this.drawKeys();
      this.el.querySelector<HTMLElement>(`[data-bind="${bind}"]`)?.focus();
      // The key that was just chosen is still down.
      setTimeout(() => (this.waiting = this.app.busy = false), 200);
    });
  }

  back(): void {
    if (!this.waiting) this.app.closePanel();
  }

  closed(): void {
    catchKey(null);
    this.app.busy = false;
  }
}
