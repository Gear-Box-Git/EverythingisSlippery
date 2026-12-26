import type { GameMode, RoundSetup } from '../modes/mode';
import type { Input, World } from '../sim/world';

/** One place in the match. Its position in the list is the player number in the World. */
export interface Seat {
  name: string;
  /** Which of LOOKS they chose. Nobody else in the match has the same one. */
  look: number;
  /** True when they play on this computer. */
  here: boolean;
}

/** What a match is made of. Fixed once it starts, and the same on every computer. */
export interface MatchPlan {
  /** One mode id per round. */
  rounds: string[];
  seed: number;
}

export interface RoundHooks {
  /** Just before the world moves on by a tick, for blending. */
  before(w: World): void;
  /**
   * Just after a tick, with `world.events` filled in. Call it once for each tick,
   * never again for a tick that was rewound and replayed, or its sounds play twice.
   */
  after(w: World): void;
}

/** A round being played. The local one runs the clock itself; the online one keeps every computer in step. */
export interface RoundRunner {
  /** The newest state. After a rewind this may be a different object. */
  readonly world: World;
  /** How far the picture is from the tick before (0) to this one (1). */
  readonly blend: number;
  /** Once per frame. `inputs` has one entry per seat, null where the seat isn't on this computer. */
  advance(ms: number, inputs: readonly (Input | null)[]): void;
  /** Local play can be paused. Online returns false and carries on. */
  pause(on: boolean): boolean;
  /** Something to tell people, such as "Waiting for Sam", or ''. */
  readonly notice: string;
  stop(): void;
}

/**
 * A match between the seats, on one computer or several. The screens are the same
 * for both. Scores, places and the grippy sock are worked out from the finished
 * world on every computer, so nothing about them has to be sent.
 */
export interface Session {
  readonly online: boolean;
  readonly seats: readonly Seat[];
  readonly plan: MatchPlan;
  /** Starts a round with `startMode(mode, seats.length, setup)`. */
  startRound(mode: GameMode, setup: RoundSetup, hooks: RoundHooks): RoundRunner;
  /**
   * Someone here wants to leave a screen between rounds. Resolves when everyone does,
   * or when the rest have waited long enough. `step` counts up through the match.
   */
  moveOn(step: number): Promise<void>;
  leave(): void;
  /** Called if the match can't go on, with a reason to show. */
  onEnd: ((reason: string) => void) | null;
}

// --- Before an online match ------------------------------------------------

export interface LobbySeat extends Seat {
  ready: boolean;
  /** False while someone has dropped out and may come back. */
  connected: boolean;
}

/** A room that people join with a short code. Every change shows up through `onChange`. */
export interface Lobby {
  readonly code: string;
  readonly host: boolean;
  readonly seats: readonly LobbySeat[];
  /** The rounds the host has picked. */
  readonly rounds: readonly string[];
  /** Up to five seats, and several can be on one computer. Resolves to the seat's number, or -1 if the room is full. */
  addSeat(name: string, look: number): Promise<number>;
  /** Your own seats only. A look that someone has already is ignored. */
  changeSeat(seat: number, change: { name?: string; look?: number; ready?: boolean }): void;
  removeSeat(seat: number): void;
  /** Host only. */
  setRounds(rounds: string[]): void;
  /** Host only, once everyone is ready. */
  start(): void;
  leave(): void;
  onChange: (() => void) | null;
  /** The match has started, for the host and everyone else. */
  onStart: ((session: Session) => void) | null;
  onEnd: ((reason: string) => void) | null;
}

/** What src/net provides. A promise that fails has a message fit to show to a player. */
export interface OnlineService {
  create(): Promise<Lobby>;
  join(code: string): Promise<Lobby>;
}
