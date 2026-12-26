import type { App } from '../../game/app';
import type { Scoreboard } from '../../game/match';
import { entryFor } from '../../game/registry';
import type { Session } from '../../game/session';
import { LOOKS } from '../../render/looks';
import { Showcase } from '../../render/showcase';
import { esc, make, pick } from '../dom';
import { focusFirst } from '../nav';
import type { Screen } from '../screen';

/** Where each place stands, from the middle, and how high. */
const STEP = [
  { x: 0, height: 1.15 },
  { x: -1.75, height: 0.8 },
  { x: 1.75, height: 0.55 },
  { x: -3.4, height: 0.3 },
  { x: 3.4, height: 0.14 },
];
const list = (names: string[]) => (names.length < 2 ? names[0] : `${names.slice(0, -1).join(', ')} and ${names.at(-1)}`);

/** The podium. People drop on to it from last place to first. */
export class Final implements Screen {
  readonly menu = true;
  readonly el: HTMLElement;
  private readonly show: Showcase;
  private readonly order: number[];
  private readonly tags: HTMLElement[] = [];
  private readonly spots: { x: number; height: number }[];
  private landed = 0;
  private time = 0;

  constructor(
    private readonly app: App,
    private readonly session: Session,
    private readonly board: Scoreboard,
    go: { again: (() => void) | null; change: (() => void) | null; changeText: string; menu(): void; wait: string },
  ) {
    const { seats } = session;
    const { places, totals, team } = board;
    this.order = seats.map((_, i) => i).sort((a, b) => places[a] - places[b] || a - b);
    const winners = this.order.filter((i) => places[i] === 1);
    const won = board.rounds.filter((r) => r.result.won).length;
    const title = team
      ? won === 0
        ? 'The museum keeps its duck'
        : board.rounds.length === 1
          ? 'You got away with it'
          : `${won} of ${board.rounds.length} jobs pulled off`
      : winners.length === seats.length
        ? 'Nobody won. Nobody lost.'
        : `${list(winners.map((i) => seats[i].name))} ${winners.length > 1 ? 'win' : 'wins'}`;
    // Ties stand level. A crew stands on one long step.
    // With two or four players the steps would sit to one side.
    const middle = this.order.reduce((sum, _, k) => sum + STEP[k].x, 0) / this.order.length;
    this.spots = this.order.map((i, k) => ({ x: STEP[k].x - middle, height: team ? 0.5 : STEP[Math.min(places[i] - 1, STEP.length - 1)].height }));
    this.show = new Showcase(app.canvas, 0x2fb5aa, { width: seats.length > 3 ? 9.6 : 7, tall: 5.4, look: 1.3, up: 0.12 });

    this.el = make(
      'page final',
      `<header><h1 class="card yellow big huge">${esc(title)}</h1></header>
      <div class="tags"></div>
      <footer class="bar foot">
        <table class="card table"><thead><tr><th></th>${board.rounds.map((r) => `<th>${esc(entryFor(r.mode).mode.name)}</th>`).join('')}<th>Total</th></tr></thead>
        <tbody>${this.order.map((i) => `<tr style="--c:${LOOKS[seats[i].look].colour}"><th><i></i>${esc(seats[i].name)}</th>${board.rounds.map((r) => `<td>${r.points[i]}</td>`).join('')}<td><b>${totals[i]}</b></td></tr>`).join('')}</tbody></table>
        <div class="foot-buttons">
          ${go.again ? '<button class="card yellow" data-again data-first>Play again</button>' : ''}
          ${go.change ? `<button class="card" data-change>${esc(go.changeText)}</button>` : ''}
          ${go.wait ? `<p class="card">${esc(go.wait)}</p>` : ''}
          <button class="card" data-sound="back" data-menu>Menu</button>
        </div>
      </footer>`,
    );
    const on = (sel: string, fn: (() => void) | null) => {
      const b = this.el.querySelector<HTMLElement>(sel);
      if (b && fn) b.onclick = fn;
    };
    on('[data-again]', go.again);
    on('[data-change]', go.change);
    on('[data-menu]', go.menu);
    const tags = pick(this.el, '.tags');
    this.order.forEach((i) => {
      const t = make('card tag', `<b class="big">${esc(seats[i].name)}</b> ${totals[i]}`);
      t.style.setProperty('--c', LOOKS[seats[i].look].colour);
      t.hidden = true;
      tags.append(t);
      this.tags.push(t);
    });
    focusFirst(this.el);
    app.audio.music('final');
  }

  frame(ms: number): void {
    const dt = ms / 1000;
    this.time += dt;
    const n = this.order.length;
    // From last place to first, with a longer wait before the winner.
    while (this.landed < n) {
      const due = 0.5 + this.landed * 0.65 + (this.landed === n - 1 ? 0.5 : 0);
      if (this.time < due) break;
      const k = n - 1 - this.landed;
      this.show.set(k, { look: this.session.seats[this.order[k]].look, ...this.spots[k] });
      this.tags[k].hidden = false;
      this.landed++;
      this.app.audio.ui(k === 0 ? 'win' : 'place');
      if (this.landed === n) {
        const { places, team, rounds, totals } = this.board;
        // Nothing to cheer about when the whole crew failed, or nobody scored at all.
        const lost = team ? !rounds.some((r) => r.result.won) : totals.every((t) => t === 0);
        const last = Math.max(...places);
        this.order.forEach((i, at) => {
          const first = places[i] === 1 && !lost;
          this.show.pose(at, first ? (at % 2 ? 'dance' : 'cheer') : lost ? 'shrug' : places[i] === last ? 'sad' : 'wave');
          if (first) this.show.pop(at);
        });
        this.show.party = !lost;
      }
    }
    this.show.draw(dt);
    this.tags.forEach((t, k) => {
      const at = this.show.point(this.spots[k].x, this.spots[k].height + 1.8);
      t.style.left = `${at.x.toFixed(1)}px`;
      t.style.top = `${at.y.toFixed(1)}px`;
    });
  }

  dispose(): void {
    this.show.dispose();
  }
}
