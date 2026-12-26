import { writeFileSync } from 'node:fs';
import { afterEach, beforeEach, expect, it } from 'vitest';
import { dinnerRush } from '../../src/modes/dinnerRush';
import { lastOnTheRug } from '../../src/modes/rug';
import type { GameMode, RoundSetup } from '../../src/modes/mode';
import { nightShift } from '../../src/modes/night-shift';
import { startMode, stepMode } from '../../src/modes/run';
import { trolleyDerby } from '../../src/modes/trolleyDerby';
import { type Input, type World, hashWorld } from '../../src/sim/world';
import { Thief } from '../../tools/night-shift-thief';
import { Racer } from '../../tools/racer';
import { Waiter } from '../../tools/rushBot';
import { type Line, Network, PERFECT } from './network';

const LINES: Line[] = [
  PERFECT,
  { delay: 20, jitter: 5, loss: 0 },
  { delay: 90, jitter: 15, loss: 0 },
  { delay: 60, jitter: 50, loss: 0.02 },
  { delay: 40, jitter: 20, loss: 0.01 },
];
type Bot = { act(w: World, i: number): Input };

let net: Network;
beforeEach(() => {
  net = new Network();
});
afterEach(() => net.stop());

/**
 * A whole round of every mode on bad connections, from the 3-2-1 to the scores.
 * Everyone mashes the buttons, and with SLOW=1 one of them knows what they are doing.
 */
it.each([
  [dinnerRush, process.env.SLOW ? () => new Waiter(2) : null],
  [trolleyDerby, process.env.SLOW ? () => new Racer(0.5) : null],
  [nightShift, () => new Thief(0.5)],
  [lastOnTheRug, null],
] as [GameMode, (() => Bot) | null][])(
  'every computer agrees on a whole round: $id',
  async (mode, bot) => {
    const more = {
      rules: (setup: unknown, seats: number) => ({
        start: () => startMode(mode, seats, setup as RoundSetup),
        step: (w: World, inputs: readonly Input[]) => stepMode(mode, w, inputs),
      }),
    };
    const host = await net.join('new', LINES[0], 1, more);
    for (const line of LINES.slice(1)) await net.join(host.room.state.code, line, 1, more);
    net.players.forEach((p, i) => {
      if (!bot || i !== 2) return;
      const mind = bot();
      p.input = (_, player) => mind.act(p.start!.play.world, player);
    });
    const setup = { round: 1, seed: Number(process.env.SEED ?? 7), grippy: 2, countIn: 180 };
    host.room.startRound(setup);
    let seconds = 0;
    await net.run(1000);
    while (!mode.result(host.start!.play.confirmed) && seconds < 240) {
      await net.run(1000);
      seconds++;
      // Someone drops out in the middle and comes back.
      if (seconds === 20) net.players[3].cut();
    }
    await net.run(3000);
    host.room.endRound();
    await net.run(3000);
    const result = mode.result(host.start!.play.confirmed);
    expect(result, `no result after ${seconds} s`).not.toBeNull();
    for (const p of net.players) {
      expect(p.start!.play.ended).toBe(true);
      expect(hashWorld(p.start!.play.confirmed)).toBe(hashWorld(host.start!.play.confirmed));
      expect(mode.result(p.start!.play.confirmed)).toEqual(result);
    }
    // Nobody ever drifted, not even for a moment.
    expect(net.log).toEqual([]);

    if (process.env.RECORD) {
      const r = (host.start!.play as unknown as { rollback: { log: Uint8Array; settled: number; width: number } }).rollback;
      const data = Buffer.from(r.log.slice(0, r.settled * r.width)).toString('base64');
      writeFileSync(`${process.env.RECORD}/${mode.id}.json`, JSON.stringify({ mode: mode.id, setup, seats: 5, data, hash: hashWorld(host.start!.play.confirmed), seconds }));
    }
  },
  120_000,
);
