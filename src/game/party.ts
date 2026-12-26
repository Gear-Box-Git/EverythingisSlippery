import type { Device } from '../input/devices';
import { LOOKS } from '../render/looks';
import type { Session } from './session';

export const MAX_SEATS = 5;

export interface PartySeat {
  name: string;
  look: number;
  ready: boolean;
  /** What they play with, or null for someone on another computer. */
  device: Device | null;
  /** False while someone online has dropped out and may come back. */
  connected: boolean;
}

/** Everyone who is about to play, on this computer or online. */
export interface Party {
  /** The code others join with, or null when everyone is on this computer. */
  readonly code: string | null;
  /** Where a friend with only a browser can join, or null. */
  readonly address: string | null;
  /** Whether this computer picks the game. */
  readonly host: boolean;
  readonly seats: readonly PartySeat[];
  /** What the host has picked: a mode id or 'mix', and how many rounds. */
  readonly game: { choice: string; rounds: number } | null;
  join(d: Device): void;
  leave(d: Device): void;
  setLook(d: Device, look: number): void;
  setReady(d: Device, ready: boolean): void;
  /** Something to say about the room, such as a match that is already going on, or ''. */
  readonly notice: string;
  /** Nobody is ready any more, for a change of plan. */
  unready(): void;
  setGame(choice: string, rounds: number): void;
  /** Starts the match. `onStart` then fires on every computer. */
  start(): void;
  /** Goes back to choosing after a match. */
  finish(): void;
  close(): void;
  onChange: (() => void) | null;
  onStart: ((s: Session) => void) | null;
  /** The room is gone, with a reason to show. */
  onEnd: ((reason: string) => void) | null;
}

export const freeLook = (seats: readonly { look: number }[], from = 0, step = 1): number => {
  const n = LOOKS.length;
  for (let i = 0; i < n; i++) {
    const look = (((from + i * step) % n) + n) % n;
    if (!seats.some((s) => s.look === look)) return look;
  }
  return from;
};

/** Everyone on one sofa. */
export class LocalParty implements Party {
  readonly code = null;
  readonly address = null;
  readonly host = true;
  readonly notice = '';
  readonly seats: PartySeat[] = [];
  game: Party['game'] = null;
  onChange: Party['onChange'] = null;
  onStart: Party['onStart'] = null;
  onEnd: Party['onEnd'] = null;

  constructor(private readonly begin: (p: LocalParty) => Session) {}

  private of = (d: Device) => this.seats.find((s) => s.device === d);

  join(d: Device): void {
    if (this.of(d) || this.seats.length >= MAX_SEATS) return;
    const look = freeLook(this.seats);
    this.seats.push({ name: LOOKS[look].name, look, ready: false, device: d, connected: true });
    this.onChange?.();
  }
  leave(d: Device): void {
    const i = this.seats.findIndex((s) => s.device === d);
    if (i >= 0) this.seats.splice(i, 1);
    this.onChange?.();
  }
  setLook(d: Device, look: number): void {
    const s = this.of(d);
    if (!s || this.seats.some((o) => o !== s && o.look === look)) return;
    s.look = look;
    s.name = LOOKS[look].name;
    this.onChange?.();
  }
  setReady(d: Device, ready: boolean): void {
    const s = this.of(d);
    if (s) s.ready = ready;
    this.onChange?.();
  }
  unready(): void {
    for (const s of this.seats) s.ready = false;
  }
  setGame(choice: string, rounds: number): void {
    this.game = { choice, rounds };
  }
  start(): void {
    this.onStart?.(this.begin(this));
  }
  finish(): void {
    this.unready();
  }
  close(): void {}
}
