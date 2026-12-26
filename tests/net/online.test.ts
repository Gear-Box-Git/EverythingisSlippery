import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { hashWorld } from '../../src/sim/world';
import { type Line, Network, PERFECT, Player, practiceRules } from './network';
import { Room } from '../../src/net/room';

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
    expect(again.room.state.seats).toHaveLength(2);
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
