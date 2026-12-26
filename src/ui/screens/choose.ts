import type { App } from '../../game/app';
import { MODES } from '../../game/registry';
import { type Party, type PartySeat, MAX_SEATS, freeLook } from '../../game/party';
import { type Device, type Press, devices, isPad, isThere } from '../../input/devices';
import { LOOKS } from '../../render/looks';
import { Showcase } from '../../render/showcase';
import { esc, make, pick, setHtml } from '../dom';
import type { Screen } from '../screen';

const gameName = ({ choice, rounds }: { choice: string; rounds: number }) =>
  `${choice === 'mix' ? 'The whole building' : (MODES.find((m) => m.mode.id === choice)?.mode.name ?? 'A new game')}, ${rounds === 1 ? '1 round' : `${rounds} rounds`}`;

const GAP = 2;
const placeX = (i: number) => (i - (MAX_SEATS - 1) / 2) * GAP;

/** Everyone presses a button to join, picks a character and says when they're ready. */
export class Choose implements Screen {
  readonly menu = true;
  readonly el = make(
    'page choose',
    `<header class="bar">
      <button class="card" data-sound="back" data-back>Back</button>
      <h2 class="card yellow big">Who’s playing?</h2>
      <div class="room"></div>
    </header>
    <div class="slots"></div>
    <footer class="bar foot"><p class="card hint" role="status"></p><div class="foot-buttons"></div></footer>`,
  );
  private readonly show: Showcase;
  private readonly slots: HTMLElement[] = [];
  private readonly shown: (Device | null | undefined)[] = [];
  private copied = 0;

  constructor(
    private readonly app: App,
    private readonly party: Party,
    private readonly go: { back(): void; next(): void; learn(): void; game(): void },
  ) {
    this.show = new Showcase(app.canvas, 0xffd21f, { width: GAP * MAX_SEATS + 0.8, tall: 3.6, look: 0, up: 0.16 });
    const row = pick(this.el, '.slots');
    for (let i = 0; i < MAX_SEATS; i++) row.append((this.slots[i] = make('slot')));
    pick(this.el, '[data-back]').onclick = () => go.back();
    party.onChange = () => this.refresh();
    this.el.addEventListener('click', (e) => this.clicked(e));
    this.refresh();
    app.audio.music('menu');
  }

  back(): void {
    this.go.back();
  }

  start(): void {
    if (this.canGo) this.go.next();
  }

  private get canGo(): boolean {
    const { seats, host, code } = this.party;
    return host && seats.length >= 2 && seats.every((s) => s.ready || !s.connected) && (code === null || this.party.game !== null);
  }

  press(d: Device, p: Press): boolean {
    const seat = this.party.seats.find((s) => s.device === d);
    if (!seat) {
      if (p === 'shove') {
        if (this.party.seats.length >= MAX_SEATS) this.app.audio.ui('deny');
        else {
          this.party.join(d);
          this.app.audio.ui('join');
          // Or Space would also press the button that has the focus.
          (document.activeElement as HTMLElement | null)?.blur();
        }
        return true;
      }
      return false;
    }
    if (p === 'left' || p === 'right') {
      if (seat.ready) return true;
      this.turn(seat, p === 'left' ? -1 : 1);
    } else if (p === 'shove') {
      if (!seat.ready) {
        this.party.setReady(d, true);
        this.app.audio.ui('ready');
        this.show.hop(this.party.seats.indexOf(seat));
      } else if (this.canGo) this.go.next();
    } else if (p === 'grab') {
      if (seat.ready) this.party.setReady(d, false);
      else this.party.leave(d);
      this.app.audio.ui('leave');
    }
    return true;
  }

  private turn(seat: PartySeat, step: number): void {
    const others = this.party.seats.filter((s) => s !== seat);
    this.party.setLook(seat.device!, freeLook(others, seat.look + step + LOOKS.length, step));
    this.app.audio.ui('move');
  }

  private clicked(e: Event): void {
    const b = (e.target as Element).closest<HTMLElement>('[data-do]');
    if (!b) return;
    const seat = this.party.seats[Number(b.dataset.seat)];
    const act = b.dataset.do;
    if (act === 'next') this.go.next();
    else if (act === 'learn') this.go.learn();
    else if (act === 'game') this.go.game();
    else if (act === 'copy') {
      navigator.clipboard?.writeText(this.party.code ?? '').then(
        () => ((this.copied = performance.now()), this.refresh()),
        () => {},
      );
    } else if (seat?.device) {
      if (act === 'ready') this.party.setReady(seat.device, !seat.ready);
      else this.turn(seat, act === 'left' ? -1 : 1);
    }
    // Let go, or Space would press it again.
    (document.activeElement as HTMLElement | null)?.blur();
  }

  private refresh(): void {
    const { seats, code, host, game } = this.party;
    const spare = devices().filter((d) => isThere(d) && !seats.some((s) => s.device === d));
    const ways = spare.filter((d) => !isPad(d)).map((d) => `<li><kbd>${esc(d.keys.shove.split(' or ')[0])}</kbd> ${esc(d.name.toLowerCase())}</li>`);
    this.slots.forEach((el, i) => {
      const s = seats[i];
      if (!s) {
        const first = i === seats.length;
        el.className = `slot empty ${first ? 'next' : ''}`;
        setHtml(el, first ? `<div class="card"><b>Press to join</b><ul>${ways.join('')}<li><kbd>${'A'}</kbd> any gamepad</li></ul></div>` : '');
        this.show.set(i, null);
      } else {
        const look = LOOKS[s.look];
        const k = s.device?.keys;
        const mine = s.device
          ? `<dl><dt>Slide</dt><dd>${esc(k!.move)}</dd><dt>Shove</dt><dd>${esc(k!.shove)}</dd><dt>Grab</dt><dd>${esc(k!.grab)}</dd><dt>Flop</dt><dd>${esc(k!.flop)}</dd></dl>`
          : `<p class="away">${s.connected ? 'On another computer' : 'Lost the connection'}</p>`;
        const arrow = (way: 'left' | 'right') =>
          s.device && !s.ready ? `<button class="arrow" data-do="${way}" data-seat="${i}" aria-label="${way === 'left' ? 'Previous' : 'Next'} character">${way === 'left' ? '‹' : '›'}</button>` : '<span></span>';
        el.className = `slot ${s.ready ? 'ready' : ''}`;
        el.style.setProperty('--c', look.colour);
        setHtml(
          el,
          `<div class="card">
            <div class="who">${arrow('left')}<b class="big">${esc(s.name)}</b>${arrow('right')}</div>
            <p class="about">${esc(look.title)}</p>
            ${mine}
            ${s.device ? `<button class="tick" data-do="ready" data-seat="${i}">${s.ready ? 'Ready!' : `${esc(k!.shove.split(' or ')[0])} when ready`}</button>` : `<span class="tick">${s.ready ? 'Ready!' : 'Choosing'}</span>`}
          </div>`,
        );
        // Someone new in this place drops in. The same person in other clothes hops.
        if (this.shown[i] !== s.device) this.show.set(i, null);
        this.show.set(i, { look: s.look, x: placeX(i), height: 0 });
        this.show.pose(i, s.ready ? 'cheer' : 'idle');
      }
      this.shown[i] = s ? s.device : undefined;
    });

    const n = seats.length;
    const waiting = seats.filter((s) => !s.ready && s.connected).length;
    const go = seats.find((s) => s.device)?.device?.keys.shove.split(' or ')[0];
    setHtml(
      pick(this.el, '.hint'),
      this.party.notice
        ? esc(this.party.notice)
        : n === 0
        ? 'Two people can share this keyboard, or three if they’re friends. Gamepads work too.'
        : n === 1
          ? code
            ? 'Send the code to your friends. One more player and you can start.'
            : 'One more player needed. On your own? Learn to slide first.'
          : waiting
            ? `Waiting for ${waiting === 1 ? esc(seats.find((s) => !s.ready && s.connected)!.name) : `${waiting} players`}. Left and right change your character.`
            : !host
              ? 'All ready. The host starts the game.'
              : code && !game
                ? 'All ready. Now choose the game.'
                : `All ready. Press ${esc(go ?? 'Shove')} again to go.`,
    );
    setHtml(
      pick(this.el, '.foot-buttons'),
      `${!code && n ? '<button class="card" data-do="learn">Learn to slide</button>' : ''}
       ${code ? `<p class="card">${game ? `<b>${esc(gameName(game))}</b>` : host ? 'No game chosen yet' : 'The host is choosing a game'}</p>` : ''}
       ${code && host ? `<button class="card ${game ? '' : 'yellow'}" data-do="game">${game ? 'Change' : 'Choose a game'}</button>` : ''}
       ${this.canGo ? `<button class="card yellow" data-do="next">${code ? 'Start' : 'Choose a game'}</button>` : ''}`,
    );
    setHtml(
      pick(this.el, '.room'),
      code
        ? `<button class="card code" data-do="copy" aria-label="Copy the room code ${esc(code)}"><small>${performance.now() - this.copied < 2000 && this.copied ? 'Copied' : 'Room code'}</small><b class="big">${esc(code)}</b></button>${this.party.address ? `<p class="card address"><small>No game on their computer? In a browser:</small><b>${esc(this.party.address)}</b></p>` : ''}`
        : '',
    );
  }

  frame(ms: number): void {
    // A keyboard is always there, but a gamepad can be pulled out.
    for (const s of this.party.seats) if (s.device && !isThere(s.device) && !(this.party.code && this.party.seats.filter((o) => o.device).length === 1)) this.party.leave(s.device);
    if (this.copied && performance.now() - this.copied > 2000) {
      this.copied = 0;
      this.refresh();
    }
    this.show.draw(ms / 1000);
    this.slots.forEach((el, i) => {
      const at = this.show.point(placeX(i), 0);
      el.style.left = `${at.x.toFixed(1)}px`;
      el.style.top = `${(at.y + 14).toFixed(1)}px`;
    });
  }

  dispose(): void {
    this.party.onChange = null;
    this.show.dispose();
  }
}
