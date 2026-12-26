import * as THREE from 'three';
import type { ModeEntry, ModeShow, Seen, ShowContext } from '../../game/registry';
import { dinnerRush } from '../../modes/dinnerRush';
import { type RushState, rush } from '../../modes/dinnerRush/state';
import { RUSH } from '../../modes/dinnerRush/tuning';
import { LOOKS } from '../../render/looks';
import { plateModel } from '../../render/props/restaurant';
import type { Body, World } from '../../sim/world';
import { make, setHtml } from '../dom';
import './dinner-rush.css';

/** Little drawings of what the kitchen cooks, in the order of MENU. */
const ICONS = [
  `<svg viewBox="0 0 40 40"><path d="M5 18C5 9 12 5 20 5s15 4 15 13z" fill="#e8963a"/><path d="M4 21q4 5 8 1 4 5 8 0 4 5 8 0 4 4 8-1v-3H4z" fill="#5ec639"/><rect x="5" y="23.5" width="30" height="5" rx="2.5" fill="#6b2f18"/><path d="M6 30h28v1q0 4-5 4H11q-5 0-5-4z" fill="#e8963a"/><g fill="#fff0c9"><circle cx="14" cy="11" r="1.3"/><circle cx="20" cy="9" r="1.3"/><circle cx="26" cy="11" r="1.3"/></g></svg>`,
  `<svg viewBox="0 0 40 40"><path d="M13 9q7-4 14 0l6 20q1 4-3 4H10q-4 0-3-4z" fill="#e0123f"/><path d="M15 12l-4 17M20 10v20M25 12l4 17" stroke="#ff7a93" stroke-width="2.4" stroke-linecap="round" fill="none"/><rect x="3" y="33" width="34" height="3.5" rx="1.7" fill="#cfd6dc"/></svg>`,
  `<svg viewBox="0 0 40 40"><rect x="5" y="22" width="30" height="13" rx="3" fill="#fff3e2" stroke="#e7b98d"/><path d="M5 24q0-4 4-4h22q4 0 4 4 0 4-3.7 3-3.7 3-7.5 0-3.7 3-7.5 0-3.7 3-7.5 0Q5 28 5 24z" fill="#ff8fb8"/><rect x="12" y="12" width="16" height="9" rx="2.5" fill="#fff3e2" stroke="#e7b98d"/><path d="M12 14q0-3 3-3h10q3 0 3 3 0 3-4 2-4 2.5-8 0-4 1-4-2z" fill="#ff8fb8"/><circle cx="20" cy="7" r="3.6" fill="#e0123f"/></svg>`,
];
const NAMES: readonly [string, string][] = [
  ['burger', 'burgers'],
  ['jelly', 'jellies'],
  ['cake', 'cakes'],
];
/** From this many dishes up, everyone hears about it. */
const SHOW_OFF = 5;

class DinnerRushShow implements ModeShow {
  private readonly orders = make('rush-orders');
  private readonly tables = make('rush-tables');
  private readonly banner = make('rush-banner big');
  private readonly plates = new THREE.Group();
  private readonly model = plateModel();
  private readonly tags: HTMLElement[] = [];
  /** When each table's order came in, so that tickets keep their place. */
  private readonly came: number[] = [];

  constructor(private readonly c: ShowContext) {
    this.banner.setAttribute('role', 'status');
    c.root.append(this.tables, this.orders, this.banner);
    c.view.stage.scene.add(this.plates);
  }

  react(w: World): void {
    const { effects } = this.c.view;
    for (const e of w.events) {
      if (e.type !== 'cue') continue;
      if (e.cue === 'order-in') this.came[e.value - 1] = w.tick;
      else if (e.cue === 'plate-up' && e.value >= SHOW_OFF) this.pop(w, e.player, `${e.value} plates!`, 'pile');
      else if (e.cue === 'smash') effects.crumbs(e.x, 0.1, e.y, 9);
      else if (e.cue === 'serve') {
        effects.pickup(e.x, 1, e.y);
        this.pop(w, e.player, `+${e.value}`, 'points', { x: e.x, y: e.y });
      } else if (e.cue === 'order-done') effects.confetti(e.x, 1.1, e.y, 26);
      else if (e.cue === 'last-orders') this.announce('Last orders!');
      else if (e.cue === 'polisher') this.announce('Runaway polisher!');
    }
  }

  draw(w: World, _dt: number, seen: (b: Body) => Seen): void {
    const m = rush(w);
    this.drawTickets(m);
    this.drawTables(w, m, seen);
    this.drawPlates(w, m, seen);
  }

  private drawTickets(m: RushState): void {
    const open = m.table.map((_, t) => t).filter((t) => m.want[t]);
    open.sort((a, b) => (this.came[a] ?? 0) - (this.came[b] ?? 0));
    // The bars move by CSS variables, so that the cards themselves only change with the orders.
    setHtml(
      this.orders,
      open
        .map((t) => {
          const n = m.still[t];
          const dish = m.want[t] - 1;
          return `<div class="card ticket" data-table="${t}"><b class="big">Table ${t + 1}</b><span>${ICONS[dish]}${n} ${NAMES[dish][n === 1 ? 0 : 1]}</span><i class="left"></i></div>`;
        })
        .join(''),
    );
    for (const el of this.orders.children as HTMLCollectionOf<HTMLElement>) this.showTime(m, el, Number(el.dataset.table));
  }

  private showTime(m: RushState, el: HTMLElement, t: number): void {
    const k = m.want[t] ? m.due[t] / m.span[t] : 1;
    el.style.setProperty('--left', k.toFixed(3));
    el.classList.toggle('low', k <= RUSH.low);
  }

  private drawTables(w: World, m: RushState, seen: (b: Body) => Seen): void {
    m.table.forEach((id, t) => {
      const tag = (this.tags[t] ??= this.tables.appendChild(make('rush-tag')));
      const dish = m.want[t] - 1;
      setHtml(tag, dish < 0 ? `<b>${t + 1}</b>` : `<b>${t + 1}</b><span>${m.still[t]}</span>${ICONS[dish]}<i class="left"></i>`);
      tag.classList.toggle('open', dish >= 0);
      this.showTime(m, tag, t);
      const s = seen(w.bodies[id]);
      this.place(tag, s.x, s.z + 1.15, s.y);
    });
  }

  private place(el: HTMLElement, x: number, y: number, z: number): void {
    const at = this.c.view.stage.onScreen(x, y, z);
    el.style.transform = `translate(${at.x.toFixed(1)}px, ${at.y.toFixed(1)}px) translate(-50%, -100%)`;
  }

  /** A plate under every dish on a tray, tilted the way the pile leans. */
  private drawPlates(w: World, m: RushState, seen: (b: Body) => Seen): void {
    let n = 0;
    for (const b of w.bodies) {
      if (!b.alive || b.stack === 0 || b.heldBy < 0) continue;
      let plate = this.plates.children[n++];
      if (!plate) this.plates.add((plate = this.model.clone()));
      const s = seen(b);
      plate.visible = true;
      plate.position.set(s.x, s.z - 0.012, s.y);
      plate.rotation.set(m.leanY[b.heldBy] * 5, 0, -m.leanX[b.heldBy] * 5);
    }
    for (; n < this.plates.children.length; n++) this.plates.children[n].visible = false;
  }

  /** A short tag that rises over a player, or over a place in the room, and goes. */
  private pop(w: World, player: number, text: string, kind: string, spot?: { x: number; y: number }): void {
    const b = w.bodies[w.players[player].body];
    const holder = make('rush-pop');
    const el = holder.appendChild(make(`big ${kind}`));
    el.textContent = text;
    el.style.setProperty('--c', LOOKS[this.c.looks[player] % LOOKS.length].colour);
    this.place(holder, spot?.x ?? b.x, spot ? 1.7 : 2.1, spot?.y ?? b.y);
    if (kind === 'pile') this.c.root.querySelectorAll(`.rush-pop[data-pile="${player}"]`).forEach((o) => o.remove());
    if (kind === 'pile') holder.dataset.pile = String(player);
    el.addEventListener('animationend', () => holder.remove());
    this.c.root.append(holder);
  }

  private announce(text: string): void {
    this.banner.textContent = text;
    this.banner.classList.remove('go');
    void this.banner.offsetWidth;
    this.banner.classList.add('go');
  }

  dispose(): void {
    this.c.view.stage.scene.remove(this.plates);
    this.c.root.replaceChildren();
  }
}

export default { mode: dinnerRush, show: (c) => new DinnerRushShow(c) } satisfies ModeEntry;
