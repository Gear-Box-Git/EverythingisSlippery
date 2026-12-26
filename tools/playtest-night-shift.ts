/**
 * Plays Night Shift with a team of imperfect test thieves and prints how the
 * heists go, to judge changes in src/modes/night-shift/tuning.ts by. They only
 * shuffle, grab and flop, so people who push off walls can do better. Run it with
 * `npx tsx tools/playtest-night-shift.ts <players> <games> [mistakes 0 to 1]`.
 */
import { FIRST_ROUND } from '../src/modes/mode';
import { nightShift } from '../src/modes/night-shift';
import { state } from '../src/modes/night-shift/state';
import { startMode, stepMode } from '../src/modes/run';
import { Thief, reseed } from './night-shift-thief';

const [players = 3, games = 8, clumsy = 0.5] = process.argv.slice(2).map(Number);
const sum = { ducks: 0, busts: 0, vases: 0, loot: 0, won: 0, cues: {} as Record<string, number>, alarm: 0 };
const stars = [0, 0, 0, 0];
const firstDuck: number[] = [];
const firstLoose: number[] = [];
for (let g = 0; g < games; g++) {
  reseed(77 + g * 911);
  const w = startMode(nightShift, players, { ...FIRST_ROUND, seed: g + 1 });
  const team = w.players.map(() => new Thief(clumsy));
  let first = 0;
  let loose = 0;
  while (!nightShift.result(w)) {
    stepMode(nightShift, w, team.map((x, i) => x.act(w, i)));
    const s = state(w);
    sum.alarm += s.alarm;
    for (const e of w.events)
      if (e.type === 'cue') {
        sum.cues[e.cue] = (sum.cues[e.cue] ?? 0) + 1;
        if (e.cue === 'ns-loose' && !loose) loose = s.t / 60;
      }
    if (s.ducks && !first) first = s.t / 60;
  }
  const s = state(w);
  sum.ducks += s.ducks;
  sum.busts += s.busts;
  sum.vases += s.vases;
  sum.loot += s.loot;
  stars[s.stars]++;
  if (first) firstDuck.push(first);
  if (loose) firstLoose.push(loose);
}
const mean = (a: number[]) => (a.length ? (a.reduce((x, y) => x + y, 0) / a.length).toFixed(0) : '-');
const per = (n: number) => (n / games).toFixed(1);
console.log(
  `${players} playing, ${games} games: 0/1/2/3 stars ${stars.join('/')}, loot ${(sum.loot / games).toFixed(0)}\n` +
    `  ducks ${per(sum.ducks)}, busts ${per(sum.busts)}, vases ${per(sum.vases)}; first pulled loose at ${mean(firstLoose)} s (${firstLoose.length} games), out at ${mean(firstDuck)} s (${firstDuck.length} games)\n` +
    `  average alarm ${(sum.alarm / games / 5400).toFixed(0)}; per game: ${Object.entries(sum.cues)
      .map(([k, n]) => `${k.slice(3)} ${per(n)}`)
      .join(', ')}`,
);
