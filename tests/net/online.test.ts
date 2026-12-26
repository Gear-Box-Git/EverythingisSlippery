import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { hashWorld } from '../../src/sim/world';
import { type Line, Network, PERFECT, Player, practiceRules } from './network';
import { packCheck } from '../../src/net/protocol';
import { Room, type Socket } from '../../src/net/room';
import { Room as ServerRoom } from '../../server/room';

const GOOD: Line = { delay: 20, jitter: 5, loss: 0 };
const FAR: Line = { delay: 90, jitter: 15, loss: 0 };
const BAD: Line = { delay: 60, jitter: 50, loss: 0.02 };

let net: Network;
beforeEach(() => {
  net = new Network();
});
afterEach(() => net.stop());

/** Ends the round and expects every computer to have exactly the same one. */
async function finish(players = net.players): Promise<number> {
  net.players.find((p) => p.room.isHost)!.room.endRound();
  await net.run(3000);
  const ends = players.map((p) => p.start!.play);
  for (const play of ends) {
    expect(play.ended).toBe(true);
    expect(play.stats.settled).toBe(ends[0].stats.settled);
    expect(hashWorld(play.confirmed)).toBe(hashWorld(ends[0].confirmed));
  }
  expect(net.log).toEqual([]);
  return ends[0].stats.settled;
}
const average = (list: number[]) => list.reduce((a, b) => a + b, 0) / list.length;

describe('playing online', () => {
  it.each([
    ['perfect', [PERFECT, PERFECT]],
    ['good', [GOOD, GOOD, GOOD, GOOD, GOOD]],
    ['mixed', [GOOD, FAR, BAD]],
    ['all bad', [BAD, BAD, BAD, BAD, BAD]],
  ] as [string, Line[]][])('keeps everyone in the same round on %s connections', async (_, lines) => {
    const host = await net.join('new', lines[0]);
    for (const line of lines.slice(1)) await net.join(host.room.state.code, line);
    host.room.startRound({ mode: 'practice' });
    await net.run(30_000);
    const ticks = await finish();
    expect(ticks).toBeGreaterThan(29 * 60);
    for (const p of net.players) {
      expect(p.starts).toBe(1);
      expect(p.events.length).toBeGreaterThan(20);
    }
  });

  it('hides the delay: your own controls act at once, and the guess stays just far enough ahead', async () => {
    const host = await net.join('new', GOOD);
    const far = await net.join(host.room.state.code, FAR);
    host.room.startRound(null);
    await net.run(20_000);
    // 40 ms there and back is 2.4 ticks, and 180 ms is 10.8. The rest is jitter and spare time.
    expect(average(host.aheads.slice(-300))).toBeLessThan(6);
    expect(average(far.aheads.slice(-300))).toBeLessThan(15);
    expect(host.stalled + far.stalled).toBe(0);
    await finish();
  });

  it('uses the controls that people really pressed', async () => {
    const host = await net.join('new', GOOD);
    const other = await net.join(host.room.state.code, FAR);
    host.input = () => ({ x: 0, y: 0, buttons: 0 });
    other.input = (_, player) => ({ x: player === 1 ? -100 : 50, y: -128 + 1, buttons: 0 });
    host.room.startRound(null);
    await net.run(1500);
    const w = host.start!.play.confirmed;
    const [a, b] = w.players.map((p) => w.bodies[p.body]);
    expect(b.vx).toBeLessThan(-0.2);
    expect(b.vy).toBeLessThan(-0.2);
    expect(a.vx).toBe(0);
  });

  it('lets several players share one computer', async () => {
    const host = await net.join('new', GOOD, 2);
    const far = await net.join(host.room.state.code, FAR, 3);
    host.room.startRound(null);
    await net.run(10_000);
    expect(host.start!.seats.map((s) => s.here)).toEqual([true, true, false, false, false]);
    expect(far.start!.play.here).toEqual([2, 3, 4]);
    await finish();
  });

  it('plays each sound once, even when ticks are replayed', async () => {
    const host = await net.join('new', FAR);
    const far = await net.join(host.room.state.code, FAR);
    host.room.startRound(null);
    await net.run(20_000);
    expect(far.start!.play.stats.replayed).toBeGreaterThan(100);
    // The same shove is never heard twice within a few ticks.
    const shoves = far.events.filter(({ e }) => e.type === 'shove' || e.type === 'whiff');
    expect(shoves.length).toBeGreaterThan(3);
    for (let i = 1; i < shoves.length; i++) {
      const twin = shoves.slice(0, i).find((s) => s.e.type === shoves[i].e.type && 'player' in s.e && 'player' in shoves[i].e && s.e.player === (shoves[i].e as { player: number }).player && shoves[i].tick - s.tick < 5);
      expect(twin).toBeUndefined();
    }
    await finish();
  });

  it('works at 30 and 144 frames a second', async () => {
    const host = await net.join('new', GOOD);
    const fast = await net.join(host.room.state.code, GOOD);
    host.fps = 30;
    fast.fps = 144;
    host.room.startRound(null);
    await net.run(10_000);
    expect(host.stalled + fast.stalled).toBe(0);
    await finish();
  });
});

describe('dropping out and coming back', () => {
  it('goes on without someone who drops out, and puts them back where they were', async () => {
    const host = await net.join('new', GOOD);
    const lost = await net.join(host.room.state.code, FAR);
    const { play } = await begin(host);
    await net.run(5000);
    lost.reachable = false;
    lost.cut();
    await net.run(6000);
    expect(lost.room.connection).toBe('reconnecting');
    expect(lost.start!.play.waiting).toBe(true);
    expect(host.room.state.seats[1].connected).toBe(false);
    expect(host.stalled).toBe(0);
    expect(play.stats.settled).toBeGreaterThan(10 * 60);
    lost.reachable = true;
    await net.run(5000);
    expect(lost.room.connection).toBe('open');
    expect(host.room.state.seats[1].connected).toBe(true);
    expect(lost.start!.play.waiting).toBe(false);
    expect(lost.starts).toBe(1);
    await finish();
  });

  it('gives a refreshed page its own seat and the whole round so far', async () => {
    const host = await net.join('new', GOOD);
    const tab = fakeStore();
    const lost = await net.join(host.room.state.code, FAR, 1, { tabStorage: tab });
    const ids = host.room.state.seats.map((s) => s.id);
    await begin(host);
    await net.run(8000);
    // The page goes away without a word.
    lost.asleep = true;
    lost.cut();
    lost.reachable = false;
    const again = new Player(net, FAR);
    const back = Room.resume(again.options({ tabStorage: tab }));
    await net.run(1500);
    again.attach((await back)!);
    net.players.push(again);
    await net.run(3000);
    expect(again.start!.seats[1].here).toBe(true);
    // The scores of a match are kept by these.
    expect(again.room.state.seats.map((s) => s.id)).toEqual(ids);
    expect(again.start!.play.waiting).toBe(false);
    await finish([host, again]);
  });

  it('catches up after the tab was hidden', async () => {
    const host = await net.join('new', GOOD);
    const hidden = await net.join(host.room.state.code, GOOD);
    await begin(host);
    await net.run(3000);
    hidden.asleep = true;
    await net.run(20_000);
    hidden.asleep = false;
    await net.run(2000);
    expect(host.stalled).toBe(0);
    expect(hidden.start!.play.progress).toBe(1);
    expect(hidden.start!.play.stats.ahead).toBeLessThan(12);
    await finish();
  });

  it('makes someone else the host when the host leaves', async () => {
    const host = await net.join('new', GOOD);
    const next = await net.join(host.room.state.code, GOOD);
    host.room.setShared({ scores: [3, 1] });
    await begin(host);
    await net.run(2000);
    host.room.leave();
    await net.run(1000);
    expect(next.room.isHost).toBe(true);
    expect(next.room.state.shared).toEqual({ scores: [3, 1] });
    next.room.endRound();
    await net.run(500);
    expect(next.start!.play.ended).toBe(true);
    next.room.startRound(null);
    await net.run(1000);
    expect(next.starts).toBe(2);
    expect(next.start!.seats).toHaveLength(1);
  });

  it('lets someone who arrives late watch, and play in the next round', async () => {
    const host = await net.join('new', GOOD);
    const code = host.room.state.code;
    await begin(host);
    await net.run(5000);
    const late = await net.join(code, FAR);
    await net.run(3000);
    expect(late.start!.play.here).toEqual([]);
    expect(average(late.aheads.slice(-60))).toBeLessThan(5);
    await finish();
    await begin(host);
    await net.run(1000);
    expect(late.start!.play.here).toEqual([1]);
    await finish();
  });

  it('gives up on a player after two minutes', async () => {
    const host = await net.join('new', GOOD);
    const lost = await net.join(host.room.state.code, GOOD);
    lost.reachable = false;
    lost.cut();
    await net.run(130_000);
    expect(lost.closed).toBe('unreachable');
    expect(host.room.state.seats).toHaveLength(1);
  });
});

describe('joining', () => {
  it('says why when someone can’t join', async () => {
    await expect(net.join('BCDF')).rejects.toThrow(/No game has that code/);
    const host = await net.join('new', GOOD, 3);
    const code = host.room.state.code;
    await expect(net.join(code, GOOD, 3)).rejects.toThrow(/full/);
    await expect(net.join(code, GOOD, 1, { build: 'other' })).rejects.toThrow(/version/);
    await net.join(code, GOOD, 2);
    expect(host.room.state.seats).toHaveLength(5);
    expect(new Set(host.room.state.seats.map((s) => s.id)).size).toBe(5);
  });

  it('shares profiles and only takes the host’s word for the rest', async () => {
    const host = await net.join('new', GOOD);
    const guest = await net.join(host.room.state.code, GOOD);
    guest.room.setSeats([{ name: 'Sam', ready: true }]);
    guest.room.setShared({ cheat: true });
    guest.room.startRound(null);
    await net.run(500);
    expect(host.room.state.seats[1].profile).toEqual({ name: 'Sam', ready: true });
    expect(host.room.state.shared).toBeNull();
    expect(host.starts).toBe(0);
  });

  it('forgets a room once everyone has left', async () => {
    const host = await net.join('new', GOOD);
    host.room.leave();
    await net.run(20_000);
    expect(net.rooms.size).toBe(0);
  });
});

describe('a computer that disagrees', () => {
  it('plays the round again and is right from then on', async () => {
    const host = await net.join('new', GOOD);
    const odd = await net.join(host.room.state.code, GOOD);
    await begin(host);
    await net.run(3000);
    odd.start!.play.confirmed.bodies[5].x += 0.001;
    await net.run(4000);
    expect(net.log).toHaveLength(1);
    net.log.length = 0;
    await finish();
  });

  it('is let go if it never agrees', async () => {
    const host = await net.join('new', GOOD);
    const odd = await net.join(host.room.state.code, GOOD, 1, {
      rules: (setup, seats) => {
        const rules = practiceRules(setup, seats);
        return { ...rules, start: () => Object.assign(rules.start(), { tick: 5 }) };
      },
    });
    await begin(host);
    await net.run(15_000);
    expect(odd.closed).toBe('out-of-step');
    expect(host.closed).toBe('');
    expect(host.room.connection).toBe('open');
  });
});

async function begin(host: Player) {
  host.room.startRound(null);
  await net.run(300);
  return host.start!;
}

function fakeStore() {
  const data = new Map<string, string>();
  return {
    getItem: (k: string) => data.get(k) ?? null,
    setItem: (k: string, v: string) => void data.set(k, v),
    removeItem: (k: string) => void data.delete(k),
  };
}

describe('things that once went wrong', () => {
  const still = (host: Player, player: number, ticks: number) => {
    const { log, width, settled } = (host.start!.play as unknown as { rollback: { log: Uint8Array; width: number; settled: number } }).rollback;
    let n = 0;
    for (let t = settled - ticks; t < settled; t++) if (!log[t * width + player * 3] && !log[t * width + player * 3 + 1]) n++;
    return n;
  };

  it.each([150, 250, 400])('recovers when the delay jumps to %i ms each way, and again when it drops', async (delay) => {
    const host = await net.join('new', PERFECT);
    const far = await net.join(host.room.state.code, GOOD);
    await begin(host);
    await net.run(4000);
    far.line = { delay, jitter: 10, loss: 0 };
    await net.run(8000);
    expect(still(host, 1, 180)).toBeLessThan(5);
    far.line = GOOD;
    await net.run(12_000);
    expect(average(far.aheads.slice(-60))).toBeLessThan(8);
    expect(still(host, 1, 180)).toBeLessThan(5);
    await finish();
  });

  it('lets everyone hear what the others do', async () => {
    const host = await net.join('new', PERFECT);
    await net.join(host.room.state.code, BAD);
    await begin(host);
    await net.join(host.room.state.code, GOOD, 0);
    const from = 200;
    await net.run(20_000);
    await finish();
    const rules = practiceRules(null, 2);
    const w = rules.start();
    const r = (host.start!.play as unknown as { rollback: { log: Uint8Array; inputs(l: Uint8Array, at: number): never[]; settled: number } }).rollback;
    const missed: Record<string, number> = {};
    for (let t = 0; t < r.settled - 60; t++) {
      rules.step(w, r.inputs(r.log, t * 6));
      if (t < from) continue;
      for (const e of w.events)
        net.players.forEach((p, i) => {
          const heard = p.events.some((h) => h.e.type === e.type && (h.e as { player?: number }).player === (e as { player?: number }).player && Math.abs(h.tick - t) < 45);
          if (!heard) missed[`${i} ${e.type}`] = (missed[`${i} ${e.type}`] ?? 0) + 1;
        });
    }
    // A long stall is allowed to swallow a sound or two.
    expect(Object.values(missed).reduce((a, b) => a + b, 0), JSON.stringify(missed)).toBeLessThan(3);
  });

  it('shows the end of the round to someone who was away for it', async () => {
    const host = await net.join('new', GOOD);
    const away = await net.join(host.room.state.code, GOOD);
    await begin(host);
    await net.run(3000);
    away.reachable = false;
    away.cut();
    await net.run(2000);
    host.room.endRound();
    await net.run(1000);
    away.reachable = true;
    await finish();
  });

  it('keeps what you asked for while the connection was down', async () => {
    const host = await net.join('new', GOOD);
    const guest = await net.join(host.room.state.code, GOOD);
    await begin(host);
    guest.cut();
    guest.room.setSeats([{ name: 'a' }, { name: 'b' }]);
    await net.run(2000);
    expect(host.room.state.seats).toHaveLength(3);
    guest.cut();
    await net.run(50);
    guest.room.leave();
    await net.run(1000);
    expect(host.room.state.seats).toHaveLength(1);
    host.cut();
    host.room.endRound();
    await net.run(2000);
    expect(host.room.state.phase).toBe('lobby');
  });

  it('keeps the ids of the players who stay when one on the same computer goes', async () => {
    const host = await net.join('new', GOOD, 3);
    const [a, b, c] = host.room.mySeats;
    host.room.removeSeat(a.id);
    await net.run(200);
    expect(host.room.mySeats.map((s) => [s.id, s.profile])).toEqual([[b.id, b.profile], [c.id, c.profile]]);
  });

  it('keeps player numbers the same after someone has left a match', async () => {
    const host = await net.join('new', GOOD);
    const gone = await net.join(host.room.state.code, GOOD);
    const last = await net.join(host.room.state.code, GOOD);
    const ids = host.room.state.seats.map((s) => s.id);
    gone.room.leave();
    await net.run(500);
    host.room.startRound(null, ids);
    await net.run(3000);
    expect(last.start!.seats.map((s) => s.id)).toEqual(ids);
    expect(last.start!.play.here).toEqual([2]);
    expect(last.start!.play.confirmed.players).toHaveLength(3);
    await finish([host, last]);
  });

  it('puts up with a connection that stalls and then sends everything at once', async () => {
    const host = await net.join('new', PERFECT);
    const guest = await net.join(host.room.state.code, PERFECT);
    await begin(host);
    const socket = (guest.room as unknown as { socket: Socket }).socket;
    const { send } = socket;
    const stuck: (string | Uint8Array<ArrayBuffer>)[] = [];
    socket.send = (d) => void stuck.push(typeof d === 'string' ? d : d.slice());
    await net.run(4500);
    socket.send = send;
    for (const d of stuck) send(d);
    await net.run(2000);
    expect(guest.closed).toBe('');
    await finish();
  });
});

describe('hostile messages', () => {
  const conn = () => {
    const got: string[] = [];
    let open = true;
    return { got, get open() { return open; }, send: (d: string | Uint8Array) => void (typeof d === 'string' && got.push(d)), close: () => void (open = false) };
  };
  const hello = (seats: unknown) => JSON.stringify({ t: 'hello', protocol: 1, build: 'x', seats });
  const deep = '['.repeat(30_000) + ']'.repeat(30_000);

  it.each([
    ['{"t":"hello","protocol":1,"build":{"toString":1,"valueOf":1},"seats":[]}'],
    [`{"t":"hello","protocol":1,"build":"x","seats":[${deep}]}`],
    ['{"t":"hello"}', hello([1]), 'null'],
    [hello([1]), '{"t":"ping","at":{"toString":1,"valueOf":1}}'],
    [hello([1]), `{"t":"shared","shared":${deep}}`],
    [hello([1]), `{"t":"start","setup":${deep}}`],
    [hello([1]), '{"t":"seats","seats":{"length":3}}'],
  ])('only hurt the sender (%#)', (...messages) => {
    const room = new ServerRoom('BCDF', 0);
    const bad = conn();
    for (const m of messages) room.message(bad, m, 0);
    room.tick(100);
    const good = conn();
    room.message(good, hello([1]), 100);
    expect(good.open).toBe(true);
  });

  it('a watcher can’t get a player thrown out, and watchers don’t pile up', () => {
    const room = new ServerRoom('BCDF', 0);
    const [host, good, evil] = [conn(), conn(), conn()];
    room.message(host, hello([1]), 0);
    room.message(good, hello([1]), 0);
    room.message(evil, hello([]), 0);
    room.message(host, '{"t":"start","setup":null}', 0);
    for (const c of [host, good]) room.message(c, '{"t":"loaded","round":1}', 0);
    let t = 0;
    for (let k = 1; k <= 6; k++) {
      for (let i = 0; i < 125; i++) room.tick((t += 1000 / 60));
      for (const [c, hash] of [[evil, 5], [good, 1], [host, 1]] as const) room.message(c, packCheck({ round: 1, tick: 120 * k, hash }), t);
    }
    expect([...host.got, ...good.got].filter((m) => /resync|refused/.test(m))).toEqual([]);
    const crowd = Array.from({ length: 50 }, conn);
    for (const c of crowd) room.message(c, hello([]), t);
    expect(crowd.filter((c) => c.open)).toHaveLength(9);
  });
});
