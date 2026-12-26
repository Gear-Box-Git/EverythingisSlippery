import { entryFor } from '../game/registry';
import type { RoundSetup } from '../modes/mode';
import { startMode, stepMode } from '../modes/run';
import { type Json, cleanCode } from './protocol';
import { Room, RoomError, type RoomOptions } from './room';

export { MAX_SEATS } from './protocol';
export type { Json, RoomState, SeatState } from './protocol';
export { type ClosedReason, REASONS, Room, RoomError, type RoundStart } from './room';
export type { OnlineRound } from './round';

/** What the host passes to `startRound`: which mode, and how to set it up. */
export type OnlineSetup = RoundSetup & { mode: string };

const env = import.meta.env as Record<string, string | undefined>;

function store(which: 'localStorage' | 'sessionStorage'): Storage | null {
  try {
    return window[which];
  } catch {
    return null;
  }
}

function options(): RoomOptions {
  return {
    // The game server also hands out the page, so by default it is wherever this page came from.
    server: env.VITE_GAME_SERVER || location.origin.replace(/^http/, 'ws'),
    build: __SIM_BUILD__,
    tabStorage: store('sessionStorage'),
    storage: store('localStorage'),
    rules(setup, seats) {
      const round = setup as unknown as OnlineSetup;
      const { mode } = entryFor(round.mode);
      return { start: () => startMode(mode, seats, round), step: (w, inputs) => stepMode(mode, w, inputs) };
    },
  };
}

/** Starts a room and becomes its host. `seats` has one profile for each player on this computer. */
export const createRoom = (seats: Json[]): Promise<Room> => Room.open(options(), 'new', seats);

/** Joins with a code someone typed. Rejects with a RoomError whose message can be shown. */
export async function joinRoom(typed: string, seats: Json[]): Promise<Room> {
  const code = cleanCode(typed);
  if (!code) throw new RoomError('no-room');
  return Room.open(options(), code, seats);
}

/** After a refresh, goes back to the room this tab was in. Null when there is none. */
export const resumeRoom = (): Promise<Room | null> => Room.resume(options());

/** The address that others on the home network can open, or null when this page can't tell. */
export async function homeAddress(): Promise<string | null> {
  try {
    const list: unknown = await (await fetch('/where')).json();
    return Array.isArray(list) && typeof list[0] === 'string' ? list[0] : null;
  } catch {
    // The page came from somewhere else, such as `npm run dev`.
    return null;
  }
}
