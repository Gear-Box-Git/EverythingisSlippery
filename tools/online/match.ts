/**
 * A whole online match through the real pages, from the title to the final scores.
 * One browser hosts, and the other opens the home network address and types the code.
 * Takes about eight minutes, because every mode is played in full.
 *
 *   npm run build && npx tsx tools/online/match.ts [folder for pictures] [mode] [rounds]
 */
import { mkdirSync } from 'node:fs';
import { createRequire } from 'node:module';
import { serveGame } from '../../server/serve';

const { chromium } = createRequire(import.meta.url)('playwright');
const [folder = '/tmp/online-match', choice = 'mix', rounds = '4'] = process.argv.slice(2);
mkdirSync(folder, { recursive: true });
const started = Date.now();
const say = (...a: unknown[]) => console.log(`${((Date.now() - started) / 1000).toFixed(0).padStart(4)} s `, ...a);

const { addresses, port, stop } = await serveGame({ port: 0 });
const browser = await chromium.launch();
let failed = '';
const open = async (url: string, name: string) => {
  const page = await (await browser.newContext({ viewport: { width: 960, height: 540 } })).newPage();
  page.on('pageerror', (e: Error) => (failed ||= `${name}: ${e.message}`));
  await page.goto(url);
  await page.click('[data-go=online]');
  await page.fill('[name=name]', name);
  return page;
};
try {
  const host = await open(`http://localhost:${port}`, 'Hana');
  await host.click('[data-make]');
  const code = (await host.textContent('.room .code b'))!.trim();
  await host.waitForSelector('.room .address');
  say('room', code, 'at', await host.textContent('.room .address b'));

  const guest = await open(addresses[0], 'Gus');
  await guest.fill('[name=code]', code);
  await guest.click('[data-join]');
  await guest.waitForSelector('.room .code');
  await host.waitForFunction(() => document.querySelectorAll('.slot:not(.empty)').length === 2);
  const pages = [host, guest];
  for (const p of pages) await p.click('.slot [data-do=ready]');
  await host.screenshot({ path: `${folder}/lobby.png` });
  await host.click('[data-do=game]');
  await host.click(`[data-rounds="${rounds}"]`);
  await host.click(`[data-mode="${choice}"]`);
  await host.click('[data-do=next]');

  for (let round = 1; round <= Number(rounds); round++) {
    for (const p of pages) await p.click('.intro [data-next]', { timeout: 60_000 });
    const name = await host.textContent('.intro h2').catch(() => '');
    say('round', round, name);
    // Hold a key for a while, then another, on both keyboards.
    let playing = true;
    const keys = ['KeyW', 'KeyA', 'KeyS', 'KeyD', 'Space', 'ShiftLeft', 'KeyC'];
    const mash = pages.map(async (p, i) => {
      for (let n = i; playing; n++) {
        const pair = [keys[(n * 5 + i) % 4], keys[4 + ((n * 7 + i) % 3)]];
        for (const k of pair) await p.keyboard.down(k);
        await p.waitForTimeout(450);
        for (const k of pair) await p.keyboard.up(k);
      }
    });
    await host.waitForTimeout(20_000);
    for (const [i, p] of pages.entries()) await p.screenshot({ path: `${folder}/round${round}-${i ? 'guest' : 'host'}.png` });
    if (round === 2) {
      say('the guest refreshes the page in the middle of the round');
      await guest.reload();
    }
    await Promise.all(pages.map((p) => p.waitForSelector('.results', { timeout: 200_000 })));
    playing = false;
    await Promise.all(mash);
    await host.waitForTimeout(5000);
    const tables = await Promise.all(pages.map((p) => p.$$eval('.results h2, .results .rows li', (all: Element[]) => all.map((e) => (e.querySelector('.total') ? `${e.querySelector('b')!.textContent} ${e.querySelector('.total')!.textContent}` : e.textContent)))));
    say(...tables[0]);
    if (JSON.stringify(tables[0]) !== JSON.stringify(tables[1])) throw new Error(`The scores differ: ${JSON.stringify(tables)}`);
    for (const p of pages) await p.click('.results [data-next]');
  }
  await Promise.all(pages.map((p) => p.waitForSelector('[data-menu]', { timeout: 60_000 })));
  await host.waitForTimeout(3000);
  for (const [i, p] of pages.entries()) await p.screenshot({ path: `${folder}/final-${i ? 'guest' : 'host'}.png` });
  say('final scores on both');
} catch (e) {
  failed ||= String(e);
  for (const [i, c] of browser.contexts().entries()) for (const p of c.pages()) await p.screenshot({ path: `${folder}/failed-${i}.png` }).catch(() => {});
}
await browser.close();
stop();
console.log(failed ? `FAILED ${failed}` : 'OK');
process.exit(failed ? 1 : 0);
