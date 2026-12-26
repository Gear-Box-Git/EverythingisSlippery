import {
  CHECK_EVERY,
  type Controls,
  INPUT_BYTES,
  type Json,
  MAX_SEATS,
  MAX_TICKS,
  NO_MARGIN,
  PROTOCOL,
  type RefusalCode,
  type RoomState,
  type RoundSeat,
  type SeatIds,
  type ToClient,
  type ToServer,
  packFrames,
  unpack,
} from '../src/net/protocol';

/** One open connection. The Node server and the Cloudflare one each wrap their own sockets in this. */
export interface Conn {
  send(data: string | Uint8Array): void;
  close(): void;
}

const TICK_MS = 1000 / 60;
/** Someone who drops out can come back to their own seat for this long. */
const KEEP_SEAT_MS = 120_000;
/** Shown as dropped out after this long without a word, even if the connection looks open. */
const QUIET_MS = 5_000;
const HANG_UP_MS = 90_000;
/** A round starts without anyone who takes longer than this to load it. */
const LOAD_MS = 12_000;
/** A player whose controls stop arriving keeps doing the same thing for this long, then lets go. */
const REPEAT_TICKS = 15;
/** Controls further ahead than this are a mistake or a cheat. */
const MAX_EARLY = 180;
/** A long pause of the server itself is skipped rather than raced through. */
const MAX_TICKS_AT_ONCE = 30;
const HISTORY_CHUNK = 600;
/** A player sends about 31 messages a second, and a stalled connection can deliver many seconds of them at once. */
const MESSAGES_PER_SECOND = 80;
const MESSAGE_BURST = 1000;
/** Players, and a few who only watch. */
const MAX_MEMBERS = 12;
const MAX_PROFILE = 2_000;
const MAX_SHARED = 32_000;

interface Member {
  id: number;
  token: string;
  conn: Conn | null;
  seats: { id: number; profile: Json }[];
  /** When something last arrived. */
  heard: number;
  quiet: boolean;
  /** Messages they may still send, to stop floods. Grows back over time. */
  allowance: number;
}

/** One computer's part in a round. */
interface Part {
  member: number;
  /** Where its players are among all the players. */
  players: number[];
  waiting: Map<number, Uint8Array>;
  last: Uint8Array;
  /** Buttons that arrived too late for their own tick, so that a quick tap is never lost. */
  tapped: Uint8Array;
  newest: number;
  loaded: boolean;
}

interface Round {
  id: number;
  setup: Json;
  seats: RoundSeat[];
  parts: Part[];
  log: Uint8Array;
  ticks: number;
  /** When tick 0 was, or -1 while people are loading. */
  startedAt: number;
  createdAt: number;
  ended: boolean;
  checks: Map<number, Map<number, number>>;
  strikes: Map<number, number>;
}

/**
 * A room with a code. It keeps the list of players and, during a round, decides
 * which controls count for each tick. It never waits for a slow player: if their
 * controls are late, their character carries on with the last ones. That way one
 * bad connection never holds up the rest.
 *
 * It has no clock or sockets of its own, so it runs the same on any host and in tests.
 */
export class Room {
  private readonly members: Member[] = [];
  private readonly byConn = new Map<Conn, Member>();
  private host = -1;
  private shared: Json = null;
  private round: Round | null = null;
  private build = '';
  private nextMember = 1;
  private nextSeat = 1;
  private nextRound = 1;
  private emptySince: number;

  constructor(
    readonly code: string,
    now: number,
    private readonly log: (line: string) => void = () => {},
  ) {
    this.emptySince = now;
  }

  /** True while the round clock runs, when `tick` has to be called about 60 times a second. */
  get running(): boolean {
    return !!this.round && !this.round.ended;
  }

  /** Nobody is here and nobody is expected back. */
  finished(now: number): boolean {
    return this.byConn.size === 0 && now - this.emptySince > (this.members.length ? KEEP_SEAT_MS : 10_000);
  }

  // --- Messages ------------------------------------------------------------

  /** True once a connection has said a proper hello. */
  knows(conn: Conn): boolean {
    return this.byConn.has(conn);
  }

  message(conn: Conn, data: string | Uint8Array, now: number): void {
    try {
      this.read(conn, data, now);
    } catch (e) {
      // Whatever someone sends, it must never hurt anyone but them.
      this.log(`room ${this.code}: bad message, ${e}`);
      this.refuse(conn, 'bad-message', now);
    }
  }

  private read(conn: Conn, data: string | Uint8Array, now: number): void {
    const member = this.byConn.get(conn);
    if (member) {
      member.allowance = Math.min(MESSAGE_BURST, member.allowance + ((now - member.heard) * MESSAGES_PER_SECOND) / 1000) - 1;
      member.heard = now;
      if (member.allowance < 0) return this.refuse(conn, 'bad-message', now);
      if (member.quiet) {
        member.quiet = false;
        this.tellState();
      }
    }
    if (typeof data !== 'string') {
      const packet = member && unpack(data);
      if (packet && packet.type === 'controls') this.controls(member, packet);
      else if (packet && packet.type === 'check') this.check(member, packet.round, packet.tick, packet.hash, now);
      return;
    }
    const m = JSON.parse(data) as ToServer;
    if (!m || typeof m !== 'object') throw new Error('not an object');
    if (!member) {
      if (m.t === 'hello') this.hello(conn, m, now);
      return;
    }
    const isHost = member.id === this.host;
    switch (m.t) {
      case 'ping':
        this.tell(conn, { t: 'pong', at: Number(m.at) || 0 });
        break;
      case 'seats':
        if (this.setSeats(member, m.seats, m.ids)) this.tellState();
        else this.refuse(conn, 'full', now, false);
        break;
      case 'shared':
        if (!isHost || size(m.shared) > MAX_SHARED) break;
        this.shared = m.shared ?? null;
        this.tellState();
        break;
      case 'start':
        if (isHost && !this.running && size(m.setup) <= MAX_SHARED) this.start(m.setup ?? null, m.seats, now);
        break;
      case 'loaded': {
        const part = this.round?.id === m.round && this.round.parts.find((p) => p.member === member.id);
        if (part) part.loaded = true;
        break;
      }
      case 'end':
        if (isHost && this.round?.id === m.round) this.endRound();
        break;
      case 'leave':
        this.remove(member, now);
        conn.close();
        break;
    }
  }

  disconnect(conn: Conn, now: number): void {
    const member = this.byConn.get(conn);
    if (!member) return;
    this.byConn.delete(conn);
    member.conn = null;
    member.heard = now;
    // There is no seat to keep for someone who was only watching.
    if (!member.seats.length) return this.remove(member, now);
    if (this.byConn.size === 0) this.emptySince = now;
    this.pickHost();
    this.tellState();
  }

  private hello(conn: Conn, m: Extract<ToServer, { t: 'hello' }>, now: number): void {
    if (m.protocol !== PROTOCOL) return this.refuse(conn, 'version', now);
    if (typeof m.build !== 'string') throw new Error('no build');
    if (this.members.length === 0) this.build = m.build;
    else if (this.build !== m.build) return this.refuse(conn, 'version', now);

    let member = typeof m.token === 'string' ? this.members.find((o) => o.token === m.token) : undefined;
    // Two tabs of one browser share a token. Only a computer that is really coming back gets the old seat.
    if (member?.conn && !m.takeover) member = undefined;
    const returning = !!member;
    if (member) {
      const old = member.conn;
      if (old) {
        this.byConn.delete(old);
        this.tell(old, { t: 'refused', why: 'replaced' });
        old.close();
      }
      // They may have changed who is playing while they were away. If that no longer fits, the old seats stay.
      this.setSeats(member, m.seats, m.ids);
    } else {
      if (this.members.length >= MAX_MEMBERS) return this.refuse(conn, 'full', now);
      member = { id: this.nextMember++, token: newToken(), conn: null, seats: [], heard: now, quiet: false, allowance: MESSAGE_BURST };
      if (!this.setSeats(member, m.seats)) return this.refuse(conn, 'full', now);
      this.members.push(member);
    }
    member.conn = conn;
    member.heard = now;
    member.quiet = false;
    this.byConn.set(conn, member);
    this.pickHost();
    this.tell(conn, { t: 'welcome', member: member.id, token: member.token, code: this.code });
    this.tellState();

    const round = this.round;
    // Someone who was away when the round ended still needs the end of it, or their scores would be wrong.
    if (!round || (round.ended && !(returning && m.round === round.id))) return;
    this.tell(conn, { t: 'round', round: round.id, setup: round.setup, seats: round.seats });
    // Someone who comes back in the middle gets every tick so far, and plays through them in a moment.
    const have = returning && m.round === round.id ? Math.max(0, Math.min(round.ticks, Math.floor(Number(m.have)) || 0)) : 0;
    const width = round.seats.length * INPUT_BYTES;
    for (let t = have; t < round.ticks; t += HISTORY_CHUNK) {
      const data = round.log.slice(t * width, Math.min(round.ticks, t + HISTORY_CHUNK) * width);
      conn.send(packFrames({ round: round.id, first: t, margin: NO_MARGIN, data }));
    }
    if (round.ended) this.tell(conn, { t: 'end', round: round.id, ticks: round.ticks });
  }

  /** Changes who is on one computer. */
  private setSeats(member: Member, profiles: unknown, ids?: SeatIds): boolean {
    if (!Array.isArray(profiles)) return false;
    const others = this.members.reduce((n, o) => n + (o === member ? 0 : o.seats.length), 0);
    if (others + profiles.length > MAX_SEATS) return false;
    if (profiles.some((p) => size(p) > MAX_PROFILE)) return false;
    const free = new Set(member.seats.map((s) => s.id));
    const kept = profiles.map((_, i) => {
      const id = Array.isArray(ids) ? ids[i] : member.seats[i]?.id;
      return typeof id === 'number' && free.delete(id) ? id : -1;
    });
    member.seats = profiles.map((profile: Json, i) => ({ id: kept[i] >= 0 ? kept[i] : this.nextSeat++, profile: profile ?? null }));
    return true;
  }

  private remove(member: Member, now: number): void {
    const i = this.members.indexOf(member);
    if (i >= 0) this.members.splice(i, 1);
    if (member.conn) this.byConn.delete(member.conn);
    member.conn = null;
    if (this.byConn.size === 0) this.emptySince = now;
    this.pickHost();
    this.tellState();
  }

  private pickHost(): void {
    const host = this.members.find((m) => m.id === this.host);
    if (host?.conn) return;
    const next = this.members.find((m) => m.conn && m.seats.length) ?? this.members.find((m) => m.conn);
    if (next) this.host = next.id;
  }

  // --- Rounds --------------------------------------------------------------

  private start(setup: Json, wanted: number[] | undefined, now: number): void {
    const all: RoundSeat[] = this.members.flatMap((m) => m.seats.map((s) => ({ id: s.id, member: m.id, profile: s.profile })));
    const seats = Array.isArray(wanted)
      ? // Someone who left in the middle of a match keeps their number, and their character just stands there.
        [...new Set(wanted)].slice(0, MAX_SEATS).map((id) => all.find((s) => s.id === id) ?? { id: Number(id), member: -1, profile: null })
      : all;
    if (!seats.some((s) => s.member >= 0)) return;
    const parts: Part[] = [...new Set(seats.map((s) => s.member))].map((member) => {
      const players = seats.flatMap((s, i) => (s.member === member ? [i] : []));
      return {
        member,
        players,
        waiting: new Map(),
        last: new Uint8Array(players.length * INPUT_BYTES),
        tapped: new Uint8Array(players.length),
        newest: -1,
        loaded: false,
      };
    });
    this.round = {
      id: this.nextRound++ & 0xffff,
      setup,
      seats,
      parts,
      log: new Uint8Array(seats.length * INPUT_BYTES * 60 * 120),
      ticks: 0,
      startedAt: -1,
      createdAt: now,
      ended: false,
      checks: new Map(),
      strikes: new Map(),
    };
    this.tellAll({ t: 'round', round: this.round.id, setup, seats });
    this.tellState();
  }

  private endRound(): void {
    const round = this.round;
    if (!round || round.ended) return;
    round.ended = true;
    this.tellAll({ t: 'end', round: round.id, ticks: round.ticks });
    this.tellState();
  }

  private controls(member: Member, c: Controls): void {
    const round = this.round;
    if (!round || round.ended || round.id !== c.round) return;
    const part = round.parts.find((p) => p.member === member.id);
    if (!part) return;
    const width = part.players.length * INPUT_BYTES;
    if (c.data.length % width || c.data.length > width * MAX_EARLY) return;
    for (let at = 0, t = c.first; at < c.data.length; at += width, t++) {
      if (t > round.ticks + MAX_EARLY) return;
      const bytes = c.data.slice(at, at + width);
      if (t > part.newest) part.newest = t;
      if (t >= round.ticks) part.waiting.set(t, bytes);
      else {
        // Too late for its own tick, but still the latest news.
        part.last = bytes;
        for (let i = 0; i < part.players.length; i++) part.tapped[i] |= bytes[i * INPUT_BYTES + 2];
      }
    }
  }

  /** Moves the round clock on, and looks after people who have gone quiet. Call it often. */
  tick(now: number): void {
    this.housekeeping(now);
    const round = this.round;
    if (!round || round.ended) return;
    if (round.startedAt < 0) {
      const here = (p: Part) => this.members.some((m) => m.id === p.member && m.conn);
      if (!round.parts.every((p) => p.loaded || !here(p)) && now - round.createdAt < LOAD_MS) return;
      round.startedAt = now;
    }
    let due = Math.floor((now - round.startedAt) / TICK_MS) - round.ticks;
    if (due <= 0) return;
    if (due > MAX_TICKS_AT_ONCE) {
      round.startedAt += (due - MAX_TICKS_AT_ONCE) * TICK_MS;
      due = MAX_TICKS_AT_ONCE;
    }
    const first = round.ticks;
    for (let i = 0; i < due; i++) this.settle(round);
    const data = round.log.slice(first * round.seats.length * INPUT_BYTES, round.ticks * round.seats.length * INPUT_BYTES);
    for (const m of this.members) {
      if (!m.conn) continue;
      const part = round.parts.find((p) => p.member === m.id);
      const margin = part && part.newest >= 0 ? part.newest - (round.ticks - 1) : NO_MARGIN;
      m.conn.send(packFrames({ round: round.id, first, data, margin: Math.max(-127, margin) }));
    }
    if (round.ticks >= MAX_TICKS) this.endRound();
  }

  /** Decides everyone's controls for one tick. After this they never change. */
  private settle(round: Round): void {
    const width = round.seats.length * INPUT_BYTES;
    const at = round.ticks * width;
    if (at + width > round.log.length) {
      const bigger = new Uint8Array(round.log.length * 2);
      bigger.set(round.log);
      round.log = bigger;
    }
    for (const part of round.parts) {
      const sent = part.waiting.get(round.ticks);
      if (sent) {
        part.waiting.delete(round.ticks);
        part.last = sent;
      } else if (round.ticks - part.newest > REPEAT_TICKS) part.last = new Uint8Array(part.last.length);
      part.players.forEach((player, i) => {
        for (let k = 0; k < INPUT_BYTES; k++) round.log[at + player * INPUT_BYTES + k] = part.last[i * INPUT_BYTES + k];
        round.log[at + player * INPUT_BYTES + 2] |= part.tapped[i];
        part.tapped[i] = 0;
      });
    }
    round.ticks++;
  }

  /** Every computer should have the same round. If one doesn't, it plays the round again from the start. */
  private check(member: Member, id: number, tick: number, hash: number, now: number): void {
    const round = this.round;
    if (!round || round.id !== id || tick % CHECK_EVERY || tick > round.ticks) return;
    // Someone who only watches has no say, and doesn't change the round.
    const voters = round.parts.map((p) => p.member).filter((v) => this.members.some((m) => m.id === v && m.conn));
    if (!voters.includes(member.id) || tick < round.ticks - CHECK_EVERY * 20) return;
    let hashes = round.checks.get(tick);
    if (!hashes) round.checks.set(tick, (hashes = new Map()));
    hashes.set(member.id, hash);
    for (const old of round.checks.keys()) if (old < tick - CHECK_EVERY * 20) round.checks.delete(old);

    const votes = new Map<number, number>();
    for (const h of hashes.values()) votes.set(h, (votes.get(h) ?? 0) + 1);
    if (votes.size < 2) return;
    // More than half of the players are right. Failing that, the host is, once everyone has answered.
    let right = [...votes].find(([, n]) => n * 2 > voters.length)?.[0];
    if (right === undefined && voters.every((v) => hashes.has(v))) right = hashes.get(this.host) ?? hashes.get(voters[0]);
    if (right === undefined) return;
    for (const [who, h] of [...hashes]) {
      if (h === right) continue;
      hashes.delete(who);
      const m = this.members.find((o) => o.id === who);
      if (!m?.conn) continue;
      const strikes = (round.strikes.get(who) ?? 0) + 1;
      round.strikes.set(who, strikes);
      this.log(`room ${this.code}: member ${who} differs at tick ${tick}, strike ${strikes}, setup ${JSON.stringify(round.setup)}`);
      if (strikes > 3) this.refuse(m.conn, 'out-of-step', now);
      else this.tell(m.conn, { t: 'resync', round: round.id });
    }
  }

  private housekeeping(now: number): void {
    for (const m of [...this.members]) {
      const silence = now - m.heard;
      if (m.conn) {
        if (silence > HANG_UP_MS) {
          const { conn } = m;
          this.disconnect(conn, now);
          conn.close();
        } else if (silence > QUIET_MS && !m.quiet) {
          m.quiet = true;
          this.tellState();
        }
      } else if (silence > KEEP_SEAT_MS && !this.running) this.remove(m, now);
    }
  }

  // --- Sending -------------------------------------------------------------

  private state(): RoomState {
    return {
      code: this.code,
      phase: this.running ? 'round' : 'lobby',
      host: this.host,
      seats: this.members.flatMap((m) =>
        m.seats.map((s) => ({ id: s.id, member: m.id, profile: s.profile, connected: !!m.conn && !m.quiet })),
      ),
      shared: this.shared,
    };
  }

  private tell(conn: Conn, m: ToClient): void {
    conn.send(JSON.stringify(m));
  }

  private tellAll(m: ToClient): void {
    const text = JSON.stringify(m);
    for (const conn of this.byConn.keys()) conn.send(text);
  }

  private tellState(): void {
    this.tellAll({ t: 'state', state: this.state() });
  }

  private refuse(conn: Conn, why: RefusalCode, now: number, hangUp = true): void {
    this.tell(conn, { t: 'refused', why });
    if (!hangUp) return;
    const member = this.byConn.get(conn);
    if (member && why === 'out-of-step') this.remove(member, now);
    else this.disconnect(conn, now);
    conn.close();
  }
}

const size = (json: unknown): number => JSON.stringify(json ?? null).length;

function newToken(): string {
  return [...crypto.getRandomValues(new Uint8Array(16))].map((b) => b.toString(16).padStart(2, '0')).join('');
}
