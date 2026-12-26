/**
 * Races imperfect test players round the supermarket and prints how it went, to
 * tune Trolley Derby by. Run it with `npx tsx tools/derbytest.ts <players> <races> <first race>`.
 */
import { startMode, stepMode } from '../src/modes/run';
import { FIRST_ROUND } from '../src/modes/mode';
import { trolleyDerby } from '../src/modes/trolleyDerby';
import { basketOf, derby } from '../src/modes/trolleyDerby/rules';
import { Racer, reseed } from './racer';

const [crowd = 4, races = 4, first = 0, trace = 0] = process.argv.slice(2).map(Number);
const count: Record<string, number> = {};
const times: number[] = [];
const kept: number[] = [];
const THRIFT = [3, 3, 4, 6];
const byThrift: Record<number, number[]> = { 3: [], 4: [], 6: [] };
const winners: number[] = [];
let ends = 0;
let changes = 0;
let throws = 0;
let pushes = 0;
let afoot = 0;
let speedSum = 0;
let still = 0;
let ticks = 0;
for (let g = first; g < first + races; g++) {
  reseed(101 + g * 977);
  const w = startMode(trolleyDerby, crowd, { ...FIRST_ROUND, seed: g + 1 });
  const racers = w.players.map((_, i) => new Racer(THRIFT[(i + g) % THRIFT.length]));
  let leader = -1;
  while (!trolleyDerby.result(w)) {
    stepMode(trolleyDerby, w, racers.map((r, i) => r.act(w, i)));
    for (const e of w.events) {
      const k = e.type === 'cue' ? `cue:${e.cue}` : e.type;
      count[k] = (count[k] ?? 0) + 1;
    }
    const d = derby(w);
    const now = d.place.indexOf(1);
    if (now !== leader && d.clock > 120) changes++;
    leader = now;
    w.players.forEach((p, i) => {
      if (d.done[i]) return;
      const v = Math.hypot(w.bodies[p.body].vx, w.bodies[p.body].vy);
      ticks++;
      speedSum += v;
      if (v < 0.15) still++;
    });
    if (trace && d.clock % 60 === 0)
      console.log(d.clock / 60, w.players.map((p, i) => `${w.bodies[p.body].x.toFixed(1)},${w.bodies[p.body].y.toFixed(1)} leg${d.leg[i]} ${d.toGo[i].toFixed(0)}m ${basketOf(w, i)}it${p.riding < 0 ? ' FOOT' : ''}`).join(' | '));
  }
  const d = derby(w);
  ends += d.clock / 60;
  winners.push(d.place.indexOf(1) + 1);
  d.done.forEach((t, i) => {
    if (t) {
      times.push(t / 60);
      kept.push(d.kept[i]);
      byThrift[THRIFT[(i + g) % THRIFT.length]].push(d.time[i] / 60);
    }
  });
  for (const r of racers) {
    throws += r.throws;
    pushes += r.pushes;
    afoot += r.afoot;
  }
}
times.sort((a, b) => a - b);
const at = (k: number) => times[Math.min(times.length - 1, Math.floor(times.length * k))]?.toFixed(0);
const n = crowd * races;
const per = (v: number) => (v / n).toFixed(1);
console.log(`${crowd} racing, ${races} races: ${times.length} of ${n} finished. Times ${at(0)} / ${at(0.5)} / ${at(1)} s. Races end after ${(ends / races).toFixed(0)} s.`);
console.log(`  kept ${(kept.reduce((a, b) => a + b, 0) / kept.length).toFixed(1)} items. Per player: ${per(throws)} throws, ${per(pushes)} shoves. Lead changes ${(changes / races).toFixed(1)} a race. Won by player ${winners.join(', ')}.`);
console.log(`  average speed ${(speedSum / ticks).toFixed(2)} m/s, still ${((still / ticks) * 100).toFixed(0)}%, on foot ${((afoot / ticks) * 100).toFixed(0)}%`);
console.log(`  per race: ${Object.entries(count).filter(([k]) => k !== 'bump' && k !== 'land').map(([k, v]) => `${k} ${(v / races).toFixed(1)}`).join(', ')}`);
for (const [k, v] of Object.entries(byThrift)) console.log(`  keeping ${k}: ${v.length} home, average time after bonus ${(v.reduce((a, b) => a + b, 0) / v.length).toFixed(0)} s`);
