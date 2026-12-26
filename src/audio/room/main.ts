import '@fontsource/bowlby-one/latin-400.css';
import '@fontsource/figtree/latin-600.css';
import './style.css';
import { Jukebox } from '../jukebox';
import { SOUNDS, type SoundId, TRACKS, type TrackId } from '../library';
import { type Lasting, Mixer, type Volumes } from '../mixer';

/** The listening room: every tune and sound in the game, one button each. Development only. */

const TUNES: Record<TrackId, string> = {
  menu: 'Menu',
  office: 'Office tutorial',
  dinner: 'Dinner Rush',
  trolley: 'Trolley Derby',
  night: 'Night Shift',
  rug: 'Last One on the Rug',
  results: 'Final scores',
};
const SHELVES: [title: string, test: RegExp][] = [
  ['Moves', /^(shuffle|shove|throw|grab|release|swing|flop|get-up|sock-(off|throw)|bare-)/],
  ['Floors and spills', /^(enter-|leave-|spill-|foam|extinguisher|splash)/],
  ['Bumps and breakages', /^(bump|hit-|break-|furniture|vase)/],
  ['Voices', /^voice-/],
  ['Events', /^(event|polisher|sock-|knocked)/],
  ['Dinner Rush', /^(order-|plate)/],
  ['Trolley Derby', /^(item-|checkout-|trolley-|finish)/],
  ['Night Shift', /^(laser|alarm|guard-|chain-|duck-)/],
  ['Last One on the Rug', /^(rug-|fringe-|lift-|ticker)/],
  ['Menus and scores', /./],
];

const page = document.querySelector<HTMLElement>('#room')!;
let mixer: Mixer | null = null;
let jukebox: Jukebox;
const volumes: Volumes = { master: 1, sound: 1, music: 1 };
const lasting = new Map<string, Lasting & { id: SoundId }>();
let speed = 3;

function wake(): Mixer {
  if (!mixer) {
    mixer = new Mixer();
    jukebox = new Jukebox(mixer);
    mixer.setVolumes(volumes);
    void mixer.loadSounds();
  }
  void mixer.context.resume();
  return mixer;
}

function add<K extends keyof HTMLElementTagNameMap>(to: HTMLElement, tag: K, text = ''): HTMLElementTagNameMap[K] {
  const e = document.createElement(tag);
  e.textContent = text;
  to.append(e);
  return e;
}

function shelf(title: string, note = ''): HTMLElement {
  const s = add(page, 'section');
  add(s, 'h2', title);
  if (note) add(s, 'p', note);
  const row = add(s, 'div');
  row.className = 'row';
  return row;
}

function toggle(to: HTMLElement, text: string, press: (on: boolean) => void): HTMLButtonElement {
  const b = add(to, 'button', text);
  b.setAttribute('aria-pressed', 'false');
  b.onclick = () => {
    const on = b.getAttribute('aria-pressed') !== 'true';
    b.setAttribute('aria-pressed', String(on));
    wake();
    press(on);
  };
  return b;
}

function slider(to: HTMLElement, text: string, max: number, value: number, change: (v: number) => void): void {
  const label = add(to, 'label', text);
  const input = add(label, 'input');
  Object.assign(input, { type: 'range', min: '0', max: String(max), step: '0.01', value: String(value) });
  input.oninput = () => change(Number(input.value));
}

const words = (id: string) => id.replace(/^(voice|slide|amb|ui)-/, '').replace(/-/g, ' ');

add(page, 'h1', 'Listening room');
add(page, 'p', 'Every tune and sound in Everything Is Slippery. Press a sound again to hear its other recordings.');

const tunes = shelf('Music');
const tuneButtons = (Object.keys(TRACKS) as TrackId[]).map((id) => {
  const b = toggle(tunes, `${TUNES[id]}: ${TRACKS[id].title}`, (on) => {
    for (const other of tuneButtons) if (other !== b) other.setAttribute('aria-pressed', 'false');
    void jukebox.change(on ? id : null);
  });
  return b;
});
const late = shelf('Last 20 seconds', 'Adds the busier layer to the four modes and the podium. Night Shift brings it in as the alarm rises.');
toggle(late, 'Turn it on', (on) => jukebox.lift(on ? 1 : 0));

const loops = (Object.keys(SOUNDS) as SoundId[]).filter((id) => SOUNDS[id].loop);
const slides = shelf('Sliding', 'These follow your speed in the game, so there is a slider for it.');
const rooms = shelf('Rooms and machines');
for (const id of loops) {
  const slide = id.startsWith('slide-');
  toggle(slide ? slides : rooms, words(id), (on) => {
    if (on) lasting.set(id, { id, volume: 1, pitch: 1, pan: 0 });
    else lasting.delete(id);
  });
}
slider(slides, 'Speed', 8, speed, (v) => (speed = v));

const left = (Object.keys(SOUNDS) as SoundId[]).filter((id) => !SOUNDS[id].loop);
for (const [title, test] of SHELVES) {
  const mine = left.filter((id) => test.test(id));
  if (!mine.length) continue;
  const row = shelf(title);
  for (const id of mine) {
    left.splice(left.indexOf(id), 1);
    add(row, 'button', words(id)).onclick = () => wake().play(id);
  }
}

const bar = add(document.body, 'div');
bar.className = 'sliders';
for (const v of ['master', 'sound', 'music'] as const)
  slider(bar, { master: 'Everything', sound: 'Sound', music: 'Music' }[v], 1, 1, (n) => {
    volumes[v] = n;
    mixer?.setVolumes(volumes);
  });

setInterval(() => {
  for (const [id, l] of lasting)
    if (id.startsWith('slide-')) Object.assign(l, { volume: Math.min(1, speed / 5) ** 0.7 * 0.9, pitch: 0.85 + speed * 0.06 });
  mixer?.follow(lasting);
}, 50);

// Wakes on any first touch, so that sounds are ready by the first press.
addEventListener('pointerdown', () => void wake(), { once: true });
