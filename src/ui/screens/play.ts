import type { App } from '../../game/app';
import { COUNT_IN_TICKS, type Played, Scoreboard, placesOf, roundSeed } from '../../game/match';
import { type ModeEntry, type ModeShow, entryFor } from '../../game/registry';
import type { RoundRunner, Session } from '../../game/session';
import { change, settings } from '../../game/settings';
import { type Device, KEYBOARDS, type Press, isPad, isThere, spaceDown } from '../../input/devices';
import type { RoundSetup } from '../../modes/mode';
import type { MusicName } from '../../audio';
import { countIn, startMode } from '../../modes/run';
import { LOOKS } from '../../render/looks';
import { GameView } from '../../render/view';
import { TICK_RATE } from '../../sim/tuning';
import { type Input, type World, cloneWorld } from '../../sim/world';
import { esc, make, pick, setHtml } from '../dom';
import { focusFirst } from '../nav';
import type { Screen } from '../screen';
import { PausePanel } from './pause';

type Phase = 'intro' | 'waiting' | 'play' | 'time' | 'results';

/** How long the slides carry on under "Time!" before the results. */
const TIME_MS = 2300;
/** People are still mashing Shove when the results come up, and would skip them. */
const STILL_MASHING_MS = 1200;

export interface PlayOptions {
  app: App;
  session: Session;
  /** What each seat plays with, or null for a seat on another computer. */
  devices: readonly (Device | null)[];
  done(board: Scoreboard): void;
  quit(): void;
  /** After a lesson. */
  playMatch(): void;
}

const ordinal = (n: number) => `${n}${['th', 'st', 'nd', 'rd'][n % 10 > 3 || Math.floor(n / 10) === 1 ? 0 : n % 10]}`;

/** A match from its first round to its last: rules, 3-2-1, the round, and what it was worth. */
export class Play implements Screen {
  readonly el = make(
    'page play',
    `<div class="mode-layer"></div>
    <div class="names" aria-hidden="true"></div>
    <div class="hud">
      <div class="clock card big" hidden></div>
      <button class="card pause" aria-label="Pause">II</button>
      <div class="players"></div>
    </div>
    <div class="shout big" role="status"></div>
    <div class="notice card" hidden></div>
    <div class="sheet"></div>`,
  );
  private readonly board: Scoreboard;
  private round = 0;
  private step = 0;
  private phase: Phase = 'intro';
  private entry!: ModeEntry;
  private setup!: RoundSetup;
  private view: GameView | null = null;
  private show: ModeShow | null = null;
  private runner: RoundRunner | null = null;
  /** The room before the round has started, to look at behind the rules. */
  private world!: World;
  private since = 0;
  private lastSecond = -1;
  private paused = false;
  private gone = false;
  private timers: number[] = [];
  /** Until then, presses are left over from the round. */
  private readyAt = 0;

  private readonly sheet = pick(this.el, '.sheet');
  private readonly clock = pick(this.el, '.clock');
  private readonly cards = pick(this.el, '.players');
  private readonly shout = pick(this.el, '.shout');
  private readonly notice = pick(this.el, '.notice');
  private readonly names = pick(this.el, '.names');
  private readonly onHide = () => {
    if (document.hidden && this.phase === 'play' && !this.o.session.online) this.pause();
  };

  constructor(private readonly o: PlayOptions) {
    this.board = new Scoreboard(o.session.seats.length);
    this.board.rounds.push(...o.session.earlier);
    this.round = this.board.rounds.length;
    this.step = this.round * 2;
    pick(this.el, '.pause').onclick = () => this.pause();
    o.session.onEnd = (reason) => this.ended(reason);
    document.addEventListener('visibilitychange', this.onHide);
    this.prepare();
  }

  get menu(): boolean {
    return this.phase === 'intro' || this.phase === 'results';
  }
  private get looks(): number[] {
    return this.o.session.seats.map((s) => s.look);
  }

  // --- Between rounds ----------------------------------------------------------

  private prepare(): void {
    const { session, app } = this.o;
    this.clear();
    const id = session.plan.rounds[this.round];
    this.entry = entryFor(id);
    const { mode } = this.entry;
    const lesson = mode.kind === 'lesson';
    this.setup = {
      round: this.round,
      seed: roundSeed(session.plan, this.round),
      grippy: this.board.grippy,
      countIn: lesson ? 0 : COUNT_IN_TICKS,
    };
    this.world = startMode(mode, session.seats.length, this.setup);
    this.view = new GameView(app.canvas, mode.map, this.world, this.looks);
    const root = pick(this.el, '.mode-layer');
    root.hidden = true;
    this.show =
      this.entry.show?.({
        view: this.view,
        root,
        looks: this.looks,
        controls: this.o.devices.map((d) => d?.keys ?? KEYBOARDS[0].keys),
      }) ?? null;
    app.audio.music(id as MusicName);
    if (lesson) this.begin();
    else this.intro();
  }

  private intro(): void {
    const { mode } = this.entry;
    const { rounds } = this.o.session.plan;
    this.phase = 'intro';
    const first = !settings.seen.includes(mode.id);
    const g = this.setup.grippy;
    const seat = this.o.session.seats[g];
    setHtml(
      this.sheet,
      `<div class="card intro">
        <small>${rounds.length > 1 ? `Round ${this.round + 1} of ${rounds.length} · ` : ''}${mode.kind === 'team' ? 'Everyone together' : 'Everyone for themselves'}</small>
        <h2 class="big huge">${esc(mode.name)}</h2>
        <p>${esc(mode.tagline)}</p>
        <ol>${mode.rules.map((r) => `<li>${esc(r)}</li>`).join('')}</ol>
        ${seat ? `<p class="sock" style="--c:${LOOKS[seat.look].colour}"><i></i><span><b>${esc(seat.name)}</b> is last, so they get the only grippy sock in the building. It gives one proper stop, then wears out.</span></p>` : ''}
        <button class="card yellow big" data-next data-first>${first ? 'Got it' : 'Go'}</button>
      </div>`,
    );
    if (seat) this.o.app.audio.ui('sock');
    pick(this.sheet, '[data-next]').onclick = () => this.next(() => this.begin());
    focusFirst(this.sheet);
  }

  /** Leaves this screen once everyone online wants to. */
  private next(then: () => void): void {
    if (this.phase === 'waiting' || performance.now() < this.readyAt) return;
    this.phase = 'waiting';
    // The points may still be counting up on a page that is about to go.
    for (const t of this.timers.splice(0)) clearTimeout(t);
    const { session } = this.o;
    if (session.online) setHtml(this.sheet, '<div class="card yellow big waiting">Waiting for the others</div>');
    void session.moveOn(this.step++).then(() => {
      if (!this.gone) then();
    });
  }

  private begin(): void {
    const { session, app } = this.o;
    const { mode } = this.entry;
    if (mode.kind !== 'lesson' && !settings.seen.includes(mode.id)) change({ seen: [...settings.seen, mode.id] });
    setHtml(this.sheet, '');
    (document.activeElement as HTMLElement | null)?.blur();
    this.phase = 'play';
    this.since = 0;
    this.lastSecond = -1;
    pick(this.el, '.mode-layer').hidden = false;
    this.runner = session.startRound(mode, this.setup, {
      before: (w) => this.view?.remember(w),
      after: (w) => {
        this.view?.react(w);
        this.show?.react?.(w);
        app.audio.react(w, mode.id);
        this.rumble(w);
      },
    });
  }

  // --- The round -----------------------------------------------------------------

  private inputs(): (Input | null)[] {
    return this.o.devices.map((d) => (d ? (this.paused ? { x: 0, y: 0, buttons: 0 } : d.read()) : null));
  }

  frame(ms: number): void {
    const { app, devices } = this.o;
    const dt = ms / 1000;
    const r = this.runner;
    if (r) {
      if (this.phase === 'play' && !this.paused && devices.some((d) => d && !isThere(d))) this.pause();
      r.advance(ms, this.inputs());
      if (this.runner !== r) return;
    }
    const view = this.view;
    if (!view) return;
    const w = r?.world ?? this.world;
    const blend = r ? r.blend : 1;
    const still = this.paused && !this.o.session.online;
    const shown = still ? 0 : dt;
    view.blendTo(blend);
    this.show?.draw?.(w, shown, view.seen);
    const steering = this.phase === 'play' && countIn(w) === 0;
    view.draw(w, blend, shown, (i) => settings.line && steering && !!devices[i], this.entry.mode.focus?.(w));
    app.audio.update(w, shown);
    this.drawHud(w);
    if (r) this.watch(r, ms);
  }

  private watch(r: RoundRunner, ms: number): void {
    const { app } = this.o;
    this.notice.hidden = !r.notice;
    if (r.notice) this.notice.textContent = r.notice;
    if (this.phase === 'play') {
      this.callOut(r.world);
      if (this.entry.mode.result(r.confirmed)) {
        this.phase = 'time';
        this.since = 0;
        if (this.entry.mode.kind !== 'lesson') {
          this.say('Time!');
          app.audio.ui('time');
        }
      }
    } else if (this.phase === 'time' && !this.paused) {
      this.since += ms;
      if (this.since > TIME_MS) this.results(r);
    }
  }

  /** The big words in the middle: 3, 2, 1, Go, and the last ten seconds on the clock. */
  private callOut(w: World): void {
    const { app } = this.o;
    const left = countIn(w);
    const second = left > 0 ? -Math.ceil(left / TICK_RATE) : Math.ceil(this.entry.mode.timeLeft(w) ?? 999);
    if (second === this.lastSecond) return;
    const was = this.lastSecond;
    this.lastSecond = second;
    if (left > 0) {
      this.say(String(-second));
      app.audio.ui('countdown');
    } else if (was < 0 && this.setup.countIn) {
      this.say('Go!');
      app.audio.ui('go');
    } else if (second > 0 && second <= 10) app.audio.ui('hurry');
    // These two bring in the busier music by themselves.
    if (second === 20 && !['night-shift', 'dinner-rush'].includes(this.entry.mode.id)) app.audio.lift(true);
  }

  private say(text: string): void {
    this.shout.textContent = text;
    this.shout.classList.remove('pop');
    void this.shout.offsetWidth;
    this.shout.classList.add('pop');
  }

  private drawHud(w: World): void {
    const { mode } = this.entry;
    const { seats } = this.o.session;
    const left = mode.timeLeft(w);
    this.clock.hidden = left === null || this.phase === 'results';
    if (left !== null) {
      const s = Math.max(0, Math.ceil(left));
      this.clock.textContent = s > 0 ? `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}` : 'Last moments';
      this.clock.classList.toggle('hurry', s <= 10);
    }
    this.el.classList.toggle('with-sheet', this.phase !== 'play' && this.phase !== 'time');
    const totals = this.board.totals;
    const match = this.o.session.plan.rounds.length > 1;
    setHtml(
      this.cards,
      w.players
        .map((p, i) => {
          const seat = seats[i];
          if (!seat) return '';
          const bits = [mode.status(w, i)];
          if (p.socks < 2) bits.push(p.socks ? 'one sock' : 'barefoot');
          if (p.grippy === 1) bits.push('grippy sock');
          const text = bits.filter(Boolean).join(', ');
          return `<div class="card player" style="--c:${LOOKS[seat.look].colour}"><i></i><b class="big">${esc(seat.name)}</b>${match ? `<em title="Match points">${totals[i]}</em>` : '<em></em>'}${text ? `<small>${esc(text)}</small>` : ''}</div>`;
        })
        .join(''),
    );
    this.names.hidden = !settings.names;
    if (settings.names) this.drawNames(w);
  }

  private drawNames(w: World): void {
    const { seats } = this.o.session;
    while (this.names.children.length < seats.length) this.names.append(make('name'));
    seats.forEach((seat, i) => {
      const el = this.names.children[i] as HTMLElement;
      const b = w.bodies[w.players[i].body];
      el.hidden = !b.alive;
      if (el.textContent !== seat.name) el.textContent = seat.name;
      el.style.setProperty('--c', LOOKS[seat.look].colour);
      const s = this.view!.seen(b);
      const at = this.view!.stage.onScreen(s.x, s.z + 1.5, s.y);
      el.style.transform = `translate(${at.x.toFixed(1)}px, ${at.y.toFixed(1)}px) translate(-50%, -100%)`;
    });
  }

  private rumble(w: World): void {
    if (!settings.rumble) return;
    const { devices } = this.o;
    for (const e of w.events) {
      if (e.type === 'knock') devices[e.player]?.rumble(0.9, 260);
      else if (e.type === 'shove' && e.notch === 3) devices[e.player]?.rumble(0.35, 90);
      else if (e.type === 'bump' && e.speed > 2)
        w.players.forEach((p, i) => {
          if (p.body === e.a || p.body === e.b) devices[i]?.rumble(Math.min(0.8, e.speed * 0.13), 110);
        });
    }
  }

  // --- After the round -------------------------------------------------------------

  private results(r: RoundRunner): void {
    const { app } = this.o;
    const { mode } = this.entry;
    // A copy, because the world slides on behind the sheet.
    const w = cloneWorld(r.confirmed);
    const result = mode.result(w);
    if (!result) return;
    this.phase = 'results';
    this.shout.textContent = '';
    if (mode.kind === 'lesson') {
      setHtml(
        this.sheet,
        `<div class="card intro"><h2 class="big huge">${esc(result.headline)}</h2>
        <div class="row"><button class="card yellow" data-match data-first>Play a match</button><button class="card" data-again>Again</button><button class="card" data-sound="back" data-quit>Menu</button></div></div>`,
      );
      pick(this.sheet, '[data-match]').onclick = () => this.o.playMatch();
      pick(this.sheet, '[data-again]').onclick = () => this.prepare();
      pick(this.sheet, '[data-quit]').onclick = () => this.o.quit();
      focusFirst(this.sheet);
      app.audio.music('results');
      return;
    }
    const before = this.board.totals;
    const played = this.board.add(mode, result);
    this.o.session.record(played);
    const status = w.players.map((_, i) => mode.status(w, i));
    this.sheetFor(played, before, status);
    app.audio.music('results');
    if (mode.kind === 'team' ? result.won : new Set(result.scores).size > 1) app.audio.ui('round');
    else app.audio.ui('draw');
  }

  private sheetFor(played: Played, before: number[], status: string[]): void {
    const { session, app } = this.o;
    const { result, points, kind } = played;
    const last = this.round + 1 >= session.plan.rounds.length;
    const places = placesOf(result.scores);
    const order = session.seats.map((_, i) => i).sort((a, b) => places[a] - places[b] || a - b);
    const stars = typeof this.runner?.confirmed.mode.stars === 'number' ? (this.runner.confirmed.mode.stars as number) : -1;
    setHtml(
      this.sheet,
      `<div class="card results">
        <small class="about-rows">${esc(this.entry.mode.name)}</small>
        <h2 class="big huge">${esc(result.headline)}</h2>
        ${stars >= 0 ? `<p class="stars" aria-label="${stars} of 3 stars">${[0, 1, 2].map((i) => `<span class="${i < stars ? 'on' : ''}">★</span>`).join('')}</p>` : ''}
        <ol class="rows">${order
          .map((i) => {
            const seat = session.seats[i];
            return `<li data-player="${i}" style="--c:${LOOKS[seat.look].colour}">
              <span class="place">${kind === 'team' ? '' : ordinal(places[i])}</span><i></i><b class="big">${esc(seat.name)}</b><small>${esc(status[i])}</small>
              <span class="gain">+${points[i]}</span><span class="total big">${before[i]}</span></li>`;
          })
          .join('')}</ol>
        <button class="card yellow big" data-next data-first>${last ? 'Final scores' : 'Next round'}</button>
      </div>`,
    );
    pick(this.sheet, '[data-next]').onclick = () =>
      this.next(() => {
        this.round++;
        if (!last) this.prepare();
        else {
          this.clear();
          this.o.done(this.board);
        }
      });
    focusFirst(this.sheet);
    this.readyAt = performance.now() + STILL_MASHING_MS;

    // Count the points up, one at a time, then put everyone in the order of the match.
    const rows = pick(this.sheet, '.rows');
    const totals = [...before];
    const most = Math.max(...points);
    for (let k = 1; k <= most; k++)
      this.later(650 + k * 170, () => {
        points.forEach((p, i) => {
          if (p < k) return;
          totals[i]++;
          pick(rows, `[data-player="${i}"] .total`).textContent = String(totals[i]);
        });
        app.audio.ui('point');
      });
    if (session.plan.rounds.length > 1)
      this.later(1400 + most * 170, () => {
        const place = this.board.places;
        pick(this.sheet, '.about-rows').textContent = `${this.entry.mode.name} · ${last ? 'The whole match' : `The match after ${this.round + 1} of ${session.plan.rounds.length} rounds`}`;
        const all = [...rows.children] as HTMLElement[];
        const slots = all.map((e) => e.offsetTop);
        const from = new Map(all.map((e) => [e, e.offsetTop]));
        const who = (e: HTMLElement) => Number(e.dataset.player);
        all.sort((a, b) => place[who(a)] - place[who(b)]);
        for (const e of all) {
          rows.append(e);
          pick(e, '.place').textContent = ordinal(place[who(e)]);
          pick(e, '.gain').textContent = '';
        }
        if (all.some((e, i) => from.get(e) !== slots[i])) app.audio.ui('up');
        for (const e of all) e.animate([{ transform: `translateY(${from.get(e)! - e.offsetTop}px)` }, { transform: 'none' }], { duration: 420, easing: 'cubic-bezier(.3,1.3,.5,1)' });
      });
  }

  private later(ms: number, fn: () => void): void {
    this.timers.push(window.setTimeout(fn, ms));
  }

  // --- Stopping ----------------------------------------------------------------------

  back(): void {
    this.pause();
  }
  start(): void {
    this.pause();
  }
  press(d: Device, p: Press): boolean {
    if (!this.menu) return true;
    // Space and Enter press a button that has the focus by themselves.
    const spaceAlready = !isPad(d) && document.activeElement instanceof HTMLButtonElement && spaceDown();
    // On the sheets between rounds, anyone's shove moves on.
    if (p === 'shove' && !spaceAlready) {
      const b = this.sheet.querySelector<HTMLElement>('button:focus') ?? this.sheet.querySelector<HTMLElement>('[data-first]');
      b?.click();
      return true;
    }
    return p === 'grab' || p === 'flop';
  }

  private pause(): void {
    if (this.paused || this.gone) return;
    const { app, session, devices } = this.o;
    this.paused = true;
    app.audio.ui('pause');
    this.runner?.pause(true);
    if (!session.online) app.audio.pause(true);
    const lost = devices.find((d) => d && !isThere(d));
    app.openPanel(
      new PausePanel(app, {
        online: session.online,
        note: lost ? `${lost.name} has gone. Plug it back in to carry on.` : '',
        again: session.online || this.phase !== 'play' ? null : () => this.prepare(),
        quit: () => this.o.quit(),
        closed: () => {
          this.paused = false;
          this.runner?.pause(false);
          app.audio.pause(false);
          app.audio.ui('resume');
          if (this.menu) focusFirst(this.sheet);
        },
      }),
    );
  }

  private ended(reason: string): void {
    if (this.gone) return;
    this.clear();
    this.phase = 'results';
    setHtml(this.sheet, `<div class="card intro"><h2 class="big huge">The match has stopped</h2><p>${esc(reason)}</p><button class="card yellow" data-quit data-first>Menu</button></div>`);
    pick(this.sheet, '[data-quit]').onclick = () => this.o.quit();
    focusFirst(this.sheet);
  }

  private clear(): void {
    for (const t of this.timers) clearTimeout(t);
    this.timers = [];
    this.runner?.stop();
    this.runner = null;
    this.show?.dispose();
    this.show = null;
    this.view?.dispose();
    this.view = null;
    pick(this.el, '.mode-layer').replaceChildren();
    this.notice.hidden = true;
    this.shout.textContent = '';
    this.o.app.audio.stopWorld();
  }

  dispose(): void {
    this.gone = true;
    document.removeEventListener('visibilitychange', this.onHide);
    this.o.session.onEnd = null;
    this.clear();
  }
}
