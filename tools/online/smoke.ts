/**
 * Checks a running game server, near or far: five players join, play, and one drops out and returns.
 *
 *   npx tsx tools/online/smoke.ts wss://play.example.com [rooms]
 */
import { practice } from '../../src/modes/practice';
import { startMode, stepMode } from '../../src/modes/run';
import { Room, type RoomOptions, type RoundStart, type Socket } from '../../src/net/room';
import { hashWorld } from '../../src/sim/world';

const server = process.argv[2] ?? 'ws://localhost:8787';
const count = Number(process.argv[3] ?? 1);
const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));

async function game(): Promise<boolean> {
  const sockets: WebSocket[] = [];
  const rounds: RoundStart[] = [];
  const options = (i: number): RoomOptions => ({
    server,
    build: 'smoke',
    rules: (_, seats) => ({ start: () => startMode(practice, seats), step: (w, inputs) => stepMode(practice, w, inputs) }),
    socket: (url) => (sockets[i] = new WebSocket(url)) as unknown as Socket,
  });
  const host = await Room.open(options(0), 'new', [{}]);
  const rooms = [host];
  for (let i = 1; i < 5; i++) rooms.push(await Room.open(options(i), host.state.code, [{}]));
  rooms.forEach((r, i) => r.on('round', (s) => (rounds[i] = s)));
  host.startRound(null);
  let waited = 0;
  const timer = setInterval(() => {
    rounds.forEach(({ play }, i) => {
      play.frame(performance.now(), (p) => {
        const t = Math.floor(play.stats.tick / 20) * (p + 3);
        return { x: ((t * 37) % 255) - 127, y: ((t * 91) % 255) - 127, buttons: t % 8 };
      });
      if (play.waiting && i !== 3) waited++;
    });
  }, 1000 / 60);
  await wait(4000);
  sockets[3].close();
  await wait(4000);
  host.endRound();
  await wait(1500);
  clearInterval(timer);
  const hashes = rounds.map((r) => hashWorld(r.play.confirmed));
  const ok = hashes.length === 5 && hashes.every((h) => h === hashes[0]) && rounds.every((r) => r.play.ended) && rooms[3].connection === 'open';
  console.log(`${ok ? 'OK' : 'FAILED'}  ${host.state.code}  ${rounds[0].play.stats.settled} ticks, ping ${Math.round(host.ping)} ms, frames spent waiting ${waited}`);
  for (const r of rooms) r.leave();
  return ok;
}

const missing = await Room.open({ server, build: 'smoke', rules: () => { throw new Error(); } }, 'ZZZZ', []).catch((e: Error) => e.message);
console.log('A wrong code says:', missing);
const results = await Promise.all(Array.from({ length: count }, game));
process.exit(results.every(Boolean) ? 0 : 1);
