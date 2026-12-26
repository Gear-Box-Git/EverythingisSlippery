import '@fontsource/bowlby-one/latin-400.css';
import '@fontsource/figtree/latin-600.css';
import '@fontsource/figtree/latin-800.css';
import './ui/style.css';
import { type Device, KEYBOARDS, devices } from './input/devices';
import { practice } from './modes/practice';
import { startMode, stepMode } from './modes/run';
import { GameView } from './render/view';
import { TICK_RATE } from './sim/tuning';
import { NO_INPUT, type World, addPlayer } from './sim/world';
import { PracticeHud } from './ui/practiceHud';

const START_PLAYERS = 3;
const mode = practice;

let world: World = startMode(mode, START_PLAYERS);
/** Who plays which character. Empty seats are there to be shoved. */
const seats: (Device | null)[] = [KEYBOARDS[0], null, null];

const view = new GameView(document.querySelector<HTMLCanvasElement>('#game')!, mode.map, world);
const hud = new PracticeHud(document.querySelector('#hud')!, () => {
  world = startMode(mode, seats.length);
  view.remember(world);
});

function join(): void {
  for (const d of devices()) {
    if (seats.includes(d)) continue;
    const i = d.read();
    if (!i.buttons && !(d.id.startsWith('keys') && (i.x || i.y))) continue;
    const free = seats.indexOf(null);
    if (free >= 0) seats[free] = d;
    else if (seats.length < mode.map.spawns.length) {
      const s = mode.map.spawns[seats.length];
      addPlayer(world, s.x, s.y, s.facing);
      seats.push(d);
    }
  }
}

function tick(): void {
  view.remember(world);
  stepMode(
    mode,
    world,
    seats.map((d) => d?.read() ?? NO_INPUT),
  );
  view.react(world);
  hud.track(world);
}

const STEP = 1000 / TICK_RATE;
let last = performance.now();
let behind = 0;

function frame(now: number): void {
  // After a long pause, such as a hidden tab, carry on from here rather than race to catch up.
  const passed = Math.min(100, Math.max(0, now - last));
  last = now;
  behind += passed;
  view.stage.keepUp(passed / 1000);
  join();
  while (behind >= STEP) {
    tick();
    behind -= STEP;
  }
  view.draw(world, behind / STEP, passed / 1000, (i) => !!seats[i]);
  hud.draw(world, seats);
}
view.stage.renderer.setAnimationLoop(frame);

if (import.meta.env.DEV) {
  // For tests in a browser: stop the clock and step it by hand.
  Object.assign(window, {
    slippery: {
      get world() {
        return world;
      },
      stop: () => view.stage.renderer.setAnimationLoop(null),
      step(ticks: number, inputs = seats.map(() => NO_INPUT)) {
        for (let i = 0; i < ticks; i++) {
          view.remember(world);
          stepMode(mode, world, inputs);
          view.react(world);
          hud.track(world);
        }
      },
      draw(dt = 1 / 60, all = false) {
        view.draw(world, 1, dt, (i) => all || !!seats[i]);
        hud.draw(world, seats);
      },
    },
  });
}
