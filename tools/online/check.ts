/**
 * Plays every mode online between real browsers and checks that they all end
 * with exactly the same round.
 *
 *   npx tsx tools/online/check.ts [seconds] [mode ...]
 *
 * Chrome comes from Playwright. Set FIREFOX and WEBKIT to the programs to add
 * those, for example Firefox and WebKitGTK's MiniBrowser. Use ONE_WAY_MS for lag.
 */
import { type ChildProcess, spawn } from 'node:child_process';
import { mkdtempSync } from 'node:fs';
import { createRequire } from 'node:module';
import { connect, createServer as listen } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createServer } from 'vite';
import type { OnlineSetup, Room } from '../../src/net';

const args = process.argv.slice(2);
const seconds = /^\d+$/.test(args[0] ?? '') ? Number(args.shift()) : 20;
const lag = Number(process.env.ONE_WAY_MS ?? 0);
const { chromium } = createRequire(import.meta.url)('playwright');

const vite = await createServer({ server: { port: 5199, host: '127.0.0.1', hmr: false }, logLevel: 'warn' });
await vite.listen();
const { MODES } = (await vite.ssrLoadModule('/src/game/registry.ts')) as typeof import('../../src/game/registry');
const modes = args.length ? args : MODES.map((m) => m.mode.id);

/** The same server, further away. */
const far = listen((a) => {
  const b = connect(5199, '127.0.0.1');
  for (const [from, to] of [[a, b], [b, a]]) {
    from.on('data', (d) => setTimeout(() => to.write(d), lag));
    from.on('end', () => setTimeout(() => to.end(), lag));
    from.on('error', () => to.destroy());
  }
}).listen(5198, '127.0.0.1');

const page = (code: string, seats = 1) => `http://127.0.0.1:${lag ? 5198 : 5199}/tools/online/bot.html?code=${code}&seats=${seats}`;
const others: ChildProcess[] = [];
const start = (program: string, ...a: string[]) => others.push(spawn(program, a, { stdio: 'ignore', detached: true }));

const browser = await chromium.launch();
type Page = { evaluate<A, R>(f: (a: A) => R, a?: A): Promise<R>; goto(url: string): Promise<void>; waitForFunction<A>(f: (a: A) => unknown, a: A, o: object): Promise<void> };
type Win = Window & { room: Room };
const host: Page = await browser.newPage();
let failed = false;
try {
  await host.goto('http://127.0.0.1:5199/tools/online/bot.html');
  await host.waitForFunction(() => !!(window as unknown as Win).room, null, { timeout: 30_000 });
  const code = await host.evaluate(() => (window as unknown as Win).room.state.code);
  await ((await browser.newPage()) as Page).goto(page(code));
  let players = 2;
  if (process.env.FIREFOX) {
    start(process.env.FIREFOX, '--headless', '--no-remote', '--profile', mkdtempSync(join(tmpdir(), 'ff-')), page(code));
    players++;
  }
  if (process.env.WEBKIT) {
    start(process.env.WEBKIT, page(code));
    players++;
  }
  await host.waitForFunction((n) => (window as unknown as Win).room.state.seats.length === n, players, { timeout: 60_000 });

  for (const [i, mode] of modes.entries()) {
    const setup: OnlineSetup = { mode, round: i, seed: 1000 + i, grippy: i ? 0 : -1, countIn: 0 };
    await host.evaluate((s) => (window as unknown as Win).room.startRound(s as never), setup);
    await new Promise((r) => setTimeout(r, seconds * 1000));
    await host.evaluate(() => (window as unknown as Win).room.endRound());
    await host.waitForFunction((n) => (window as unknown as Win).room.state.seats.every((s) => (s.profile as { round?: number }).round === n), i + 1, { timeout: 20_000 });
    const results = await host.evaluate(() => (window as unknown as Win).room.state.seats.map((s) => s.profile as Record<string, unknown>));
    const same = results.every((r) => r.hash === results[0].hash && r.settled === results[0].settled);
    if (!same) failed = true;
    console.log(`${same ? 'SAME' : 'DIFFERENT'}  ${mode}`);
    console.table(results);
  }
} catch (e) {
  failed = true;
  console.error(e);
} finally {
  for (const p of others) if (p.pid) try { process.kill(-p.pid); } catch { /* It has gone already. */ }
  await browser.close();
  far.close();
  await vite.close();
}
process.exit(failed ? 1 : 0);
