import type { App } from '../../game/app';
import { Crowd } from '../../game/crowd';
import { desktop } from '../../game/desktop';
import { practice } from '../../modes/practice';
import { startMode, stepMode } from '../../modes/run';
import { GameView } from '../../render/view';
import { LOOKS } from '../../render/looks';
import { TICK_RATE } from '../../sim/tuning';
import { make, pick } from '../dom';
import type { Screen } from '../screen';

export interface TitleChoices {
  play(): void;
  online(): void;
  learn(): void;
  practice(): void;
  settings(): void;
  quit(): void;
}

/** The first page: the name, four ways in, and people who can't stop sliding about. */
export class Title implements Screen {
  readonly menu = true;
  readonly el = make(
    'page title',
    `<h1 class="logo" aria-label="Everything Is Slippery"><span>Everything</span><span>Is</span><span>Slippery</span></h1>
    <p class="card pitch">Ordinary jobs, in socks, on floors with almost no grip.</p>
    <nav class="menu">
      <button class="card yellow" data-go="play" data-first>Play together here</button>
      <button class="card" data-go="online">Play on other computers</button>
      <button class="card" data-go="learn">Learn to slide</button>
      <button class="card" data-go="practice">Free practice</button>
      <button class="card" data-go="settings">Settings</button>
      ${desktop ? '<button class="card" data-go="quit">Quit</button>' : ''}
    </nav>`,
  );
  private world = startMode(practice, 5);
  private readonly crowd = new Crowd();
  private readonly view: GameView;
  private behind = 0;

  constructor(app: App, go: TitleChoices) {
    const looks = LOOKS.map((_, i) => i).sort(() => Math.random() - 0.5);
    this.view = new GameView(app.canvas, practice.map, this.world, looks);
    this.view.stage.frameWith((c) => {
      // Low and close, with the room to the right of the words. In a tall window it stays behind them.
      const { width, depth } = practice.map;
      const wide = c.aspect > 1.2;
      const away = wide ? 15.5 : 24;
      c.position.set(width / 2 + 1.5, away * 0.5, depth / 2 + away);
      c.lookAt(width / 2 + (wide ? -2.4 : 0), 0.6, depth / 2 + 0.2);
    });
    for (const b of this.el.querySelectorAll<HTMLElement>('[data-go]')) b.onclick = () => go[b.dataset.go as keyof TitleChoices]();
    pick(this.el, '.logo').querySelectorAll('span').forEach((s, i) => s.style.setProperty('--i', String(i)));
    app.audio.music('menu');
  }

  frame(ms: number): void {
    const step = 1000 / TICK_RATE;
    this.behind += Math.min(100, ms);
    while (this.behind >= step) {
      this.view.remember(this.world);
      stepMode(practice, this.world, this.crowd.inputs(this.world));
      this.view.react(this.world);
      this.behind -= step;
    }
    // Tidy the room now and then, before everything lies in a corner.
    if (this.world.tick > TICK_RATE * 75) {
      this.world = startMode(practice, 5);
      this.view.remember(this.world);
    }
    this.view.draw(this.world, this.behind / step, ms / 1000, () => false);
  }

  dispose(): void {
    this.view.dispose();
  }
}
