import type { Device } from '../input/devices';
import { LOOKS } from '../render/looks';
import type { World } from '../sim/world';

/** The cards round the edge of the practice room. */
export class PracticeHud {
  private readonly players: HTMLElement;
  private readonly help: HTMLElement;
  private shown = '';
  /** How far each player's present slide has gone, and their last whole one. */
  private readonly slides: { from: number; now: number; last: number; still: number }[] = [];
  private lastAt: { x: number; y: number }[] = [];

  constructor(root: HTMLElement, onReset: () => void) {
    root.innerHTML = `
      <div class="card title yellow"><div class="big">Practice slide</div>To go one way, push something the other way.</div>
      <div class="buttons">
        <button class="card" id="reset">Tidy up (R)</button>
        <button class="card" id="toggle" aria-expanded="true">Controls (Tab)</button>
      </div>
      <div class="players"></div>
      <div class="card help">
        <div class="big">Controls</div>
        <table>
          <tr><th>Shuffle</th><td><kbd>WASD</kbd> bends a slide. It won’t stop one.</td></tr>
          <tr><th>Shove</th><td><kbd>Space</kbd> Hold, aim at a wall, a table or a friend, let go. Three strengths.</td></tr>
          <tr><th>Grab</th><td><kbd>Shift</kbd> Hold walls, posts, tables and people. Picks up small things.</td></tr>
          <tr><th>Flop</th><td><kbd>C</kbd> Slide further, and under tables.</td></tr>
        </table>
        Second player: <kbd>arrows</kbd> and <kbd>,</kbd> <kbd>.</kbd> <kbd>/</kbd><br />Gamepads: press any button to join.
      </div>`;
    this.players = root.querySelector('.players')!;
    this.help = root.querySelector('.help')!;
    const toggle = root.querySelector<HTMLButtonElement>('#toggle')!;
    const reset = root.querySelector<HTMLButtonElement>('#reset')!;
    const flip = () => {
      this.help.hidden = !this.help.hidden;
      toggle.setAttribute('aria-expanded', String(!this.help.hidden));
    };
    // Let go of the button after a click, or Space would press it again during play.
    toggle.onclick = () => (flip(), toggle.blur());
    reset.onclick = () => (onReset(), reset.blur());
    addEventListener('keydown', (e) => {
      if (e.code === 'Tab') {
        e.preventDefault();
        if (!e.repeat) flip();
      }
      if (e.code === 'KeyR' && !e.repeat && !e.ctrlKey && !e.metaKey) onReset();
    });
  }

  /** Measures slides. Call once per tick. */
  track(w: World): void {
    w.players.forEach((p, i) => {
      const b = w.bodies[p.body];
      const s = (this.slides[i] ??= { from: 0, now: 0, last: 0, still: 0 });
      const was = this.lastAt[i] ?? b;
      s.now += Math.hypot(b.x - was.x, b.y - was.y);
      this.lastAt[i] = { x: b.x, y: b.y };
      const pushed = w.events.some((e) => (e.type === 'shove' || e.type === 'throw' || e.type === 'sock') && e.player === i);
      if (pushed || Math.hypot(b.vx, b.vy) < 0.05) {
        if (s.now > 0.5) s.last = s.now;
        s.now = 0;
      }
    });
  }

  draw(w: World, seats: (Device | null)[]): void {
    const cards = w.players.map((p, i) => {
      const look = LOOKS[i % LOOKS.length];
      const s = this.slides[i];
      const metres = s ? (s.now > 0.5 ? s.now : s.last) : 0;
      const socks = p.socks === 2 ? '' : p.socks === 1 ? ' · one sock' : ' · barefoot';
      const seat = seats[i];
      return `<div class="card player ${seat ? '' : 'idle'}" style="--c:${look.colour}"><i></i><span class="big">${
        seat || metres > 0.5 ? `${metres.toFixed(1)} m` : 'Shove me'
      }</span><small>${seat ? seat.name : 'Nobody playing'}${socks}</small></div>`;
    });
    const html = cards.join('');
    if (html === this.shown) return;
    this.shown = html;
    this.players.innerHTML = html;
  }
}
