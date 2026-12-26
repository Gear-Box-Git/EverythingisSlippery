import { type Device, KEYBOARDS, devices as allDevices } from '../input/devices';
import { Choose } from '../ui/screens/choose';
import { Final } from '../ui/screens/final';
import { PickMode } from '../ui/screens/pickMode';
import { Play } from '../ui/screens/play';
import { SettingsPanel } from '../ui/screens/settings';
import { LOOKS } from '../render/looks';
import { NotePanel, OnlinePanel } from '../ui/screens/online';
import { type Room, resumeRoom } from '../net';
import { Title } from '../ui/screens/title';
import type { App } from './app';
import { OnlineParty, type OnlineSession } from './onlineParty';
import { desktop } from './desktop';
import { LocalSession } from './localSession';
import { MIX, planRounds } from './match';
import { LocalParty, type Party, type PartySeat } from './party';
import { MODES } from './registry';
import type { Session } from './session';

const LESSON = 'office';
const newSeed = () => 1 + Math.floor(Math.random() * 2 ** 30);
const mixable = () => MIX.filter((id) => MODES.some((m) => m.mode.id === id));

/** Which screen leads to which. */
export class Game {
  constructor(private readonly app: App) {}

  /** `?mode=<id>` goes straight into one, `&players=<n>` sets how many. For trying things out. */
  open(q: URLSearchParams): void {
    const id = q.get('mode');
    if (id && MODES.some((m) => m.mode.id === id)) this.quick(id, Number(q.get('players')) || 3, Number(q.get('rounds')) || 1);
    else {
      this.title();
      // Someone who refreshed the page goes back to their seat. A link can carry a room's code.
      void resumeRoom().then((room) => {
        if (room) this.enter(room);
        else if (q.get('join')) this.app.openPanel(new OnlinePanel(this.app, (r) => this.enter(r), q.get('join')!));
      });
    }
  }

  private enter(room: Room, started = false): void {
    const first = this.app.device;
    const party = new OnlineParty(room, first, allDevices().filter((d) => d !== first), started);
    party.onEnd = (reason) => {
      this.title();
      this.app.openPanel(new NotePanel(this.app, reason));
    };
    this.choose(party);
  }

  private quick(id: string, players: number, rounds = 1): void {
    const seats = Array.from({ length: players }, (_, look) => ({ name: ['Yellow', 'Pink', 'Blue', 'Green', 'Purple'][look], look, here: true }));
    const session = new LocalSession(seats, { rounds: Array<string>(rounds).fill(id), seed: newSeed() });
    this.play(session, seats.map((_, i) => KEYBOARDS[i] ?? null), {
      again: () => this.quick(id, players, rounds),
      quit: () => this.title(),
    });
  }

  title(): void {
    this.app.show(
      () =>
        new Title(this.app, {
          play: () => this.choose(this.sofa()),
          online: () => this.app.openPanel(new OnlinePanel(this.app, (room, started) => this.enter(room, started))),
          learn: () => this.solo(LESSON),
          practice: () => this.solo('practice'),
          settings: () => this.app.openPanel(new SettingsPanel(this.app)),
          quit: () => desktop?.quit(),
        }),
    );
  }

  /** A lesson or free practice, for whoever has joined, or for one. */
  private solo(id: string, seats: readonly Pick<PartySeat, 'name' | 'look' | 'device'>[] = [{ name: LOOKS[0].name, look: 0, device: this.app.device }]): void {
    const session = new LocalSession(
      seats.map(({ name, look }) => ({ name, look, here: true })),
      { rounds: [id], seed: newSeed() },
    );
    this.play(session, seats.map((s) => s.device), { quit: () => this.title() });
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
          learn: () => this.solo(LESSON, party.seats),
          game: () => this.pickMode(party),
        }),
    );
    party.onStart = (session) =>
      this.play(session, session.online ? (session as OnlineSession).devices : party.seats.map((s) => s.device), {
        party,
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

  private play(session: Session, devices: readonly (Device | null)[], go: { party?: Party; again?: () => void; quit(): void }): void {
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
          done: (board) => {
            const { party } = go;
            const host = !party || party.host;
            party?.finish();
            this.app.show(
              () =>
                new Final(this.app, session, board, {
                  again: host ? (go.again ?? (() => party?.start())) : null,
                  change: !party ? null : host ? () => this.pickMode(party) : () => this.choose(party),
                  changeText: host ? 'Choose another game' : 'Back to the room',
                  menu: quit,
                  wait: host ? '' : 'The host can start another match.',
                }),
            );
          },
        }),
    );
  }
}
