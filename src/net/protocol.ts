/**
 * What the game and the server say to each other. Lobby messages are JSON and
 * controls are bytes. The server only passes on controls and never runs the
 * simulation, so a new mode or a new rule needs no change here.
 */
import type { Input } from '../sim/world';

/** Goes up when the messages change, so that an old page can't join a new server. */
export const PROTOCOL = 1;
export const MAX_SEATS = 5;
export const INPUT_BYTES = 3;
/** Each player reports a fingerprint of the round every this many ticks. */
export const CHECK_EVERY = 120;
/** A round is stopped after this many ticks, in case nobody ends it. */
export const MAX_TICKS = 60 * 60 * 15;

/** Any plain JSON. */
export type Json = null | boolean | number | string | Json[] | { [key: string]: Json };

export interface SeatState {
  /** Never reused in a room, so scores can be kept by it. */
  id: number;
  /** The computer this player is on. */
  member: number;
  profile: Json;
  /** False while their computer has dropped out and may come back. */
  connected: boolean;
}

export interface RoomState {
  code: string;
  phase: 'lobby' | 'round';
  host: number;
  seats: SeatState[];
  /** Whatever the host wants everyone to know, such as the rounds picked and the scores so far. */
  shared: Json;
}

/** A player in a round. The position in the list is the player number in the World. */
export interface RoundSeat {
  id: number;
  member: number;
  profile: Json;
}

/** For each seat, the id it already has, or null for a new one. By position when left out. */
export type SeatIds = (number | null)[];

export type ToServer =
  | {
      t: 'hello';
      protocol: number;
      /** Every computer must run the same simulation, so this has to match too. */
      build: string;
      seats: Json[];
      ids?: SeatIds;
      token?: string;
      /** Take over from the old connection of the same token even if it still looks alive. */
      takeover?: boolean;
      /** The round this computer already has, and how many ticks of it. */
      round?: number;
      have?: number;
    }
  | { t: 'seats'; seats: Json[]; ids?: SeatIds }
  | { t: 'shared'; shared: Json }
  | { t: 'start'; setup: Json; seats?: number[] }
  | { t: 'loaded'; round: number }
  | { t: 'end'; round: number }
  | { t: 'leave' }
  | { t: 'ping'; at: number };

export type RefusalCode = 'no-room' | 'full' | 'version' | 'busy' | 'replaced' | 'out-of-step' | 'bad-message';

export type ToClient =
  | { t: 'welcome'; member: number; token: string; code: string }
  | { t: 'state'; state: RoomState }
  | { t: 'round'; round: number; setup: Json; seats: RoundSeat[] }
  | { t: 'end'; round: number; ticks: number }
  | { t: 'resync'; round: number }
  | { t: 'refused'; why: RefusalCode }
  | { t: 'pong'; at: number };

// --- Bytes -----------------------------------------------------------------

const CONTROLS = 1;
const FRAMES = 2;
const CHECK = 3;
/** Sent as `margin` when the server has had no controls from you yet. */
export const NO_MARGIN = -128;

export interface Controls {
  round: number;
  first: number;
  /** For each tick, for each of this computer's players: x, y and buttons. */
  data: Uint8Array;
}
export interface Frames extends Controls {
  /** How many ticks early your latest controls were. Below 0 means late. */
  margin: number;
}
export interface Check {
  round: number;
  tick: number;
  hash: number;
}
export type Packet = ({ type: 'controls' } & Controls) | ({ type: 'frames' } & Frames) | ({ type: 'check' } & Check);

const HEAD = 8;

function head(kind: number, margin: number, round: number, tick: number, extra: number): { bytes: Uint8Array; view: DataView } {
  const bytes = new Uint8Array(HEAD + extra);
  const view = new DataView(bytes.buffer);
  view.setUint8(0, kind);
  view.setInt8(1, margin);
  view.setUint16(2, round);
  view.setUint32(4, tick);
  return { bytes, view };
}

export function packControls(c: Controls): Uint8Array {
  const { bytes } = head(CONTROLS, 0, c.round, c.first, c.data.length);
  bytes.set(c.data, HEAD);
  return bytes;
}

export function packFrames(f: Frames): Uint8Array {
  const { bytes } = head(FRAMES, Math.max(-127, Math.min(127, f.margin)), f.round, f.first, f.data.length);
  if (f.margin === NO_MARGIN) new DataView(bytes.buffer).setInt8(1, NO_MARGIN);
  bytes.set(f.data, HEAD);
  return bytes;
}

export function packCheck(c: Check): Uint8Array {
  const { bytes, view } = head(CHECK, 0, c.round, c.tick, 4);
  view.setUint32(HEAD, c.hash);
  return bytes;
}

/** Null when it isn't one of ours. */
export function unpack(bytes: Uint8Array): Packet | null {
  if (bytes.length < HEAD) return null;
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.length);
  const round = view.getUint16(2);
  const tick = view.getUint32(4);
  const data = bytes.subarray(HEAD);
  switch (view.getUint8(0)) {
    case CONTROLS:
      return { type: 'controls', round, first: tick, data };
    case FRAMES:
      return { type: 'frames', round, first: tick, data, margin: view.getInt8(1) };
    case CHECK:
      return bytes.length === HEAD + 4 ? { type: 'check', round, tick, hash: view.getUint32(HEAD) } : null;
    default:
      return null;
  }
}

export function writeInput(to: Uint8Array, at: number, i: Input): void {
  // Uint8Array wraps negative numbers, and readInput turns them back.
  to[at] = i.x;
  to[at + 1] = i.y;
  to[at + 2] = i.buttons;
}

export function readInput(from: Uint8Array, at: number): Input {
  return { x: (from[at] << 24) >> 24, y: (from[at + 1] << 24) >> 24, buttons: from[at + 2] };
}

// --- Codes -----------------------------------------------------------------

/** No vowels, so a code never spells anything, and nothing that looks like something else. */
const LETTERS = 'BCDFGHJKLMNPQRSTVWXZ';
export const CODE_LENGTH = 4;

export function randomCode(): string {
  let code = '';
  for (const n of crypto.getRandomValues(new Uint32Array(CODE_LENGTH))) code += LETTERS[n % LETTERS.length];
  return code;
}

/** Tidies what someone typed. Null when it can't be a code. */
export function cleanCode(typed: string): string | null {
  const code = typed.toUpperCase().replace(/[^A-Z0-9]/g, '');
  return code.length === CODE_LENGTH && [...code].every((c) => LETTERS.includes(c)) ? code : null;
}
