import { type Device, KEYBOARDS } from '../input/devices';
import { Choose } from '../ui/screens/choose';
import { Final } from '../ui/screens/final';
import { PickMode } from '../ui/screens/pickMode';
import { Play } from '../ui/screens/play';
import { SettingsPanel } from '../ui/screens/settings';
import { Title } from '../ui/screens/title';
import type { App } from './app';
import { LocalSession } from './localSession';
import { MIX, planRounds } from './match';
import { LocalParty, type Party } from './party';
import { MODES } from './registry';
import type { Session } from './session';

const newSeed = () => 1 + Math.floor(Math.random() * 2 ** 30);
const mixable = () => MIX.filter((id) => MODES.some((m) => m.mode.id === id));

/** Which screen leads to which. */
export class Game {
  constructor(private readonly app: App) {}

  /** `?mode=<id>` goes straight into one, `&players=<n>` sets how many. For trying things out. */
  open(q: URLSearchParams): void {
    const id = q.get('mode');
    if (id && MODES.some((m) => m.mode.id === id)) this.quick(id, Number(q.get('players')) || 3, Number(q.get('rounds')) || 1);
    else this.title();
  }

  private quick(id: string, players: number, rounds = 1): void {
    const seats = Array.from({ length: players }, (_, look) => ({ name: ['Yellow', 'Pink', 'Blue', 'Green', 'Purple'][look], look, here: true }));
    const session = new LocalSession(seats, { rounds: Array<string>(rounds).fill(id), seed: newSeed() });
    this.play(session, seats.map((_, i) => KEYBOARDS[i] ?? null), {
      again: () => this.quick(id, players, rounds),
      change: null,
      quit: () => this.title(),
    });
  }

  title(): void {
    this.app.show(
      () =>
        new Title(this.app, {
          play: () => this.choose(this.sofa()),
          online: () => {},
          learn: () => this.learn(KEYBOARDS[0]),
          practice: () => this.solo('practice', KEYBOARDS[0]),
          settings: () => this.app.openPanel(new SettingsPanel(this.app)),
        }),
    );
  }

  private learn(d: Device): void {
    this.solo(MODES.some((m) => m.mode.id === 'office') ? 'office' : 'practice', d);
  }

  /** A lesson or free practice, for one. */
  private solo(id: string, d: Device): void {
    const session = new LocalSession([{ name: 'Yellow', look: 0, here: true }], { rounds: [id], seed: newSeed() });
    this.play(session, [d], { again: null, change: null, quit: () => this.title() });
  }

  private sofa(): LocalParty {
    return new LocalParty(
      (p) =>
        new LocalSession(
          p.seats.map(({ name, look }) => ({ name, look, here: true })),
          { rounds: planRounds(p.game!.choice, p.game!.rounds, newSeed(), mixable()), seed: newSeed() },
        ),
    );
  }

  private choose(party: Party): void {
    this.app.show(
      () =>
        new Choose(this.app, party, {
          back: () => {
            party.close();
            this.title();
          },
          next: () => (party.code ? party.start() : this.pickMode(party)),
          learn: (d) => this.learn(d),
        }),
    );
    party.onStart = (session) =>
      this.play(session, party.seats.map((s) => s.device), {
        again: party.host ? () => party.start() : null,
        change: party.host ? () => this.pickMode(party) : null,
        quit: () => {
          party.close();
          this.title();
        },
      });
  }

  private pickMode(party: Party): void {
    this.app.show(
      () =>
        new PickMode(this.app, party.seats.map((s) => s.look), {
          back: () => {
            party.unready();
            this.choose(party);
          },
          pick: (choice, rounds) => {
            party.setGame(choice, rounds);
            if (party.code) this.choose(party);
            else party.start();
          },
        }),
    );
  }

  private play(session: Session, devices: (Device | null)[], go: { again: (() => void) | null; change: (() => void) | null; quit(): void }): void {
    const quit = () => {
      session.leave();
      go.quit();
    };
    this.app.show(
      () =>
        new Play({
          app: this.app,
          session,
          devices,
          quit,
          playMatch: () => this.choose(this.sofa()),
          done: (board) =>
            this.app.show(
              () =>
                new Final(this.app, session, board, {
                  again: go.again,
                  change: go.change,
                  menu: quit,
                  wait: go.again ? '' : 'The host can start another match.',
                }),
            ),
        }),
    );
  }
}
