/** A pretend player for testing online play, in any browser. See check.ts. */
import { createRoom, joinRoom } from '../../src/net';
import { type Input, hashWorld } from '../../src/sim/world';

const query = new URLSearchParams(location.search);
const out = document.querySelector('#out')!;
const name = /Firefox|Chrome|Safari/.exec(navigator.userAgent)?.[0] ?? 'unknown';
const profiles = (extra = {}) => Array.from({ length: Number(query.get('seats') ?? 1) }, () => ({ name, ...extra }));

let held: Input[] = [];
let until = 0;
function mash(player: number, tick: number): Input {
  if (tick >= until) {
    until = tick + 20;
    held = Array.from({ length: 5 }, () => ({
      x: Math.round(Math.random() * 254 - 127),
      y: Math.round(Math.random() * 254 - 127),
      buttons: Math.floor(Math.random() * 8),
    }));
  }
  return held[player];
}

const code = query.get('code');
const room = await (code ? joinRoom(code, profiles()) : createRoom(profiles()));
Object.assign(window, { room });
room.on('closed', (message) => (out.textContent = message));
room.on('round', ({ play }) => {
  let frames = 0;
  let waited = 0;
  let slowest = 0;
  const timer = setInterval(() => {
    const t = performance.now();
    play.frame(t, (player) => mash(player, play.stats.tick));
    slowest = Math.max(slowest, performance.now() - t);
    frames++;
    if (play.waiting) waited++;
    out.textContent = JSON.stringify({ ...play.stats, waited }, null, 1);
    if (!play.ended) return;
    clearInterval(timer);
    // The answer goes back in the player's profile, which any browser can send.
    const { settled, replayed } = play.stats;
    room.setSeats(profiles({ round: play.id, settled, hash: hashWorld(play.confirmed), frames, waited, replayed, ping: Math.round(room.ping), slowest: Math.round(slowest) }));
  }, 1000 / 60);
});
