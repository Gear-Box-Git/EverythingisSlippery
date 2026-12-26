import './last-on-the-rug.css';
import type { ModeEntry, ModeShow, ShowContext } from '../../game/registry';
import { fountainIn, lastOnTheRug } from '../../modes/rug';
import { type Cue, rugCues } from '../../modes/rug/cues';
import { Phase, stateOf } from '../../modes/rug/state';
import { RUG } from '../../modes/rug/tuning';
import { LOOKS } from '../../render/looks';
import { RugScenery } from '../../render/modes/lastOnTheRug';
import type { World } from '../../sim/world';

interface News {
  text: string;
  /** A second, smaller line. */
  more?: string;
  /** Whose colour goes beside it. */
  player?: number;
  seconds: number;
}

/** The cards: how long until the fountain, who has the rug, and what the hotel is up to. */
class RugShow implements ModeShow {
  private readonly scenery: RugScenery;
  private readonly box = document.createElement('div');
  private readonly ride = document.createElement('div');
  private news: News | null = null;
  private left = 0;
  private shown = '';

  constructor(private readonly context: ShowContext) {
    this.scenery = new RugScenery(context.view, context.looks);
    this.box.className = 'rug-top';
    this.box.setAttribute('role', 'status');
    this.ride.className = 'card yellow rug-ride big';
    context.root.append(this.box, this.ride);
  }

  react(w: World): void {
    this.scenery.react(w);
    for (const c of rugCues(w)) {
      const news = this.newsOf(w, c);
      if (!news) continue;
      this.news = news;
      this.left = news.seconds;
    }
  }

  draw(w: World, dt: number, seen: Parameters<NonNullable<ModeShow['draw']>>[2]): void {
    const s = stateOf(w);
    this.scenery.draw(w, dt, seen(w.bodies[s.rug]));
    this.left -= dt;
    if (this.left <= 0) this.news = null;

    const parts: string[] = [];
    const seconds = Math.max(1, Math.ceil(fountainIn(w)));
    if (s.phase === Phase.Ride && seconds <= 5)
      parts.push(`<div class="card rug-banner near">Fountain in ${seconds} ${seconds === 1 ? 'second' : 'seconds'}</div>`);
    const hold = Math.ceil((RUG.aloneTicks - s.aloneTicks) / 60);
    if (s.phase === Phase.Ride && s.alone >= 0 && s.aloneTicks > 30)
      parts.push(this.card({ text: `${this.name(s.alone)} has the rug`, more: `Wins it in ${hold}`, player: s.alone, seconds: 0 }));
    else if (this.news) parts.push(this.card(this.news));
    const html = parts.join('');
    const ride = `Ride ${s.ride}`;
    if (html + ride === this.shown) return;
    this.shown = html + ride;
    this.box.innerHTML = html;
    this.ride.textContent = ride;
  }

  dispose(): void {
    this.scenery.dispose();
    this.box.remove();
    this.ride.remove();
  }

  private name(player: number): string {
    return LOOKS[this.context.looks[player] ?? player % LOOKS.length].name;
  }

  private card({ text, more, player }: News): string {
    const dot = player === undefined ? '' : `<i style="--c:${LOOKS[this.context.looks[player] ?? player % LOOKS.length].colour}"></i>`;
    return `<div class="card rug-news">${dot}<span>${text}${more ? `<br><small>${more}</small>` : ''}</span></div>`;
  }

  private newsOf(w: World, c: Cue): News | null {
    const s = stateOf(w);
    const points = (n: number) => `${n} ${n === 1 ? 'point' : 'points'}`;
    switch (c.name) {
      case 'rug-ride-won':
        return { text: `${this.name(c.player)} is the last one on the rug`, more: points(c.value), player: c.player, seconds: 2.6 };
      case 'rug-ride-shared':
        return { text: 'They share the rug', more: `${points(c.value)} each`, seconds: 2.6 };
      case 'rug-nobody':
        return { text: 'Nobody stayed on the rug', seconds: 2.6 };
      case 'rug-splash': {
        const by = s.shover[c.player];
        const paid = by >= 0 && s.credited[c.player] > 0;
        return paid
          ? { text: `${this.name(by)} dunked ${this.name(c.player)}`, more: points(1), player: by, seconds: 2 }
          : { text: `${this.name(c.player)} is in the fountain`, player: c.player, seconds: 1.8 };
      }
      case 'rug-lift':
        return c.value === 1 ? { text: 'Room service!', seconds: 2 } : { text: 'Mind the luggage!', seconds: 2 };
      case 'rug-foam':
        return { text: 'Someone put soap in the fountain', seconds: 2.4 };
      case 'polisher':
        return { text: 'Runaway floor polisher!', seconds: 2.4 };
      default:
        return null;
    }
  }
}

export default { mode: lastOnTheRug, show: (context) => new RugShow(context) } satisfies ModeEntry;
