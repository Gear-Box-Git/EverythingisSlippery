import type { App } from '../../game/app';
import { Crowd } from '../../game/crowd';
import { MIX, ROUND_CHOICES } from '../../game/match';
import { MODES, type ModeEntry, type ModeShow } from '../../game/registry';
import { change, settings } from '../../game/settings';
import { startMode, stepMode } from '../../modes/run';
import { GameView } from '../../render/view';
import { TICK_RATE } from '../../sim/tuning';
import type { World } from '../../sim/world';
import { esc, make, pick } from '../dom';
import type { Screen } from '../screen';

/** The rooms behind the cards are the real ones, with people already making a mess of them. */
export class PickMode implements Screen {
  readonly menu = true;
  readonly el: HTMLElement;
  private readonly games = MODES.filter((m) => MIX.includes(m.mode.id));
  private rounds = ROUND_CHOICES.includes(settings.lastRounds) ? settings.lastRounds : 4;
  private room: { entry: ModeEntry; view: GameView; world: World; show?: ModeShow; crowd: Crowd } | null = null;
  private wanted: ModeEntry | null = null;
  private since = 0;
  private behind = 0;

  constructor(
    private readonly app: App,
    private readonly looks: readonly number[],
    private readonly go: { back(): void; pick(choice: string, rounds: number): void },
  ) {
    const first = this.games.length > 1 && settings.lastMode === 'mix' ? 'mix' : (this.games.find((m) => m.mode.id === settings.lastMode) ?? this.games[0]).mode.id;
    const card = (id: string, name: string, kind: string, text: string) =>
      `<button class="card mode" data-mode="${id}" ${id === first ? 'data-first' : ''}><small>${kind}</small><b class="big">${esc(name)}</b><span>${esc(text)}</span></button>`;
    this.el = make(
      'page pick',
      `<header class="bar">
        <button class="card" data-sound="back" data-back>Back</button>
        <h2 class="card yellow big">Choose a game</h2>
        <div class="card rounds" role="group" aria-label="Rounds"><span>Rounds</span>${ROUND_CHOICES.map((n) => `<button data-rounds="${n}">${n}</button>`).join('')}</div>
      </header>
      <div class="modes">
        ${this.games.length > 1 ? card('mix', 'The whole building', 'Mix', 'A different job every round.') : ''}
        ${this.games.map(({ mode }) => card(mode.id, mode.name, mode.kind === 'team' ? 'Together' : 'Everyone for themselves', mode.tagline)).join('')}
      </div>
      <div class="mode-stage"></div>`,
    );
    pick(this.el, '[data-back]').onclick = () => go.back();
    for (const b of this.el.querySelectorAll<HTMLElement>('[data-rounds]'))
      b.onclick = () => {
        this.rounds = Number(b.dataset.rounds);
        this.mark();
      };
    for (const b of this.el.querySelectorAll<HTMLElement>('[data-mode]')) {
      const id = b.dataset.mode!;
      const entry = this.games.find((m) => m.mode.id === id) ?? null;
      b.onclick = () => {
        change({ lastMode: id, lastRounds: this.rounds });
        go.pick(id, this.rounds);
      };
      b.onfocus = b.onmouseenter = () => {
        this.wanted = entry ?? this.games[Math.floor(Math.random() * this.games.length)];
        this.since = 0;
      };
    }
    this.mark();
    this.enter(this.games.find((m) => m.mode.id === settings.lastMode) ?? this.games[0]);
  }

  private mark(): void {
    for (const b of this.el.querySelectorAll<HTMLElement>('[data-rounds]')) b.setAttribute('aria-pressed', String(Number(b.dataset.rounds) === this.rounds));
  }

  private enter(entry: ModeEntry): void {
    if (this.room?.entry === entry) return;
    this.leave();
    const players = Math.max(this.looks.length, entry.mode.minPlayers);
    const world = startMode(entry.mode, players, { round: 0, seed: 1 + Math.floor(Math.random() * 1e6), grippy: -1, countIn: 0 });
    const view = new GameView(this.app.canvas, entry.mode.map, world, this.looks);
    // The mode's own scenery belongs in the picture, but its cards don't.
    const root = pick(this.el, '.mode-stage');
    root.replaceChildren();
    const controls = this.looks.map(() => ({ move: '', shove: '', grab: '', flop: '' }));
    this.room = { entry, view, world, crowd: new Crowd(), show: entry.show?.({ view, root, looks: this.looks, controls }) };
  }

  private leave(): void {
    this.room?.show?.dispose();
    this.room?.view.dispose();
    this.room = null;
  }

  back(): void {
    this.go.back();
  }

  frame(ms: number): void {
    this.since += ms;
    // Wait a moment, so that running along the cards doesn't build every room.
    if (this.wanted && this.since > 220) {
      this.enter(this.wanted);
      this.wanted = null;
    }
    const r = this.room;
    if (!r) return;
    const step = 1000 / TICK_RATE;
    this.behind += Math.min(100, ms);
    while (this.behind >= step) {
      r.view.remember(r.world);
      stepMode(r.entry.mode, r.world, r.crowd.inputs(r.world));
      r.view.react(r.world);
      r.show?.react?.(r.world);
      this.behind -= step;
    }
    r.view.blendTo(this.behind / step);
    r.show?.draw?.(r.world, ms / 1000, r.view.seen);
    r.view.draw(r.world, this.behind / step, ms / 1000, () => false);
  }

  dispose(): void {
    this.leave();
  }
}
