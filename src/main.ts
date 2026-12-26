import '@fontsource/bowlby-one/latin-400.css';
import '@fontsource/figtree/latin-600.css';
import '@fontsource/figtree/latin-800.css';
import './ui/style.css';
import { App } from './game/app';
import * as audio from './audio';
import { Game } from './game/game';
import { onSettings, settings } from './game/settings';

const app = new App(audio);
const volumes = (): void => audio.setVolumes(settings);
volumes();
onSettings(volumes);
for (const event of ['keydown', 'pointerdown'] as const) addEventListener(event, audio.unlock, true);

const game = new Game(app);
game.open(new URLSearchParams(location.search));

let running = true;
const loop = (now: number): void => {
  if (running) app.frame(now);
  requestAnimationFrame(loop);
};
requestAnimationFrame(loop);

if (import.meta.env.DEV) {
  // For tests in a browser: stop the clock and step it by hand.
  let clock = 0;
  Object.assign(window, {
    slippery: {
      app,
      game,
      stop() {
        running = false;
        clock = performance.now();
      },
      run: () => (running = true),
      step(frames: number, ms = 1000 / 60) {
        for (let i = 0; i < frames; i++) app.frame((clock += ms));
      },
    },
  });
}
