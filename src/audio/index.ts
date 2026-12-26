import type { World } from '../sim/world';
import { climbScale } from './cues';
import { Jukebox } from './jukebox';
import type { SoundId, TrackId } from './library';
import { Mixer, type PlayOptions, type Volumes } from './mixer';
import { WorldSound } from './worldSound';

/**
 * All the sound in the game. Browsers allow none until the first key or click, so
 * call `unlock` then. Everything else is safe to call at any time.
 */
export type { Volumes };

/** Names used by the menus and modes, and the tune each one plays. */
const TUNES = {
  menu: 'menu',
  office: 'office',
  practice: 'office',
  'dinner-rush': 'dinner',
  'trolley-derby': 'trolley',
  'night-shift': 'night',
  'last-on-the-rug': 'rug',
  results: 'results',
  /** The podium: the results tune with its brass section. */
  final: 'results',
} satisfies Record<string, TrackId>;
export type MusicName = keyof typeof TUNES;

/** The background of each mode's building. */
const ROOMS: Readonly<Record<string, SoundId>> = {
  practice: 'amb-restaurant',
  office: 'amb-office',
  'dinner-rush': 'amb-restaurant',
  'trolley-derby': 'amb-supermarket',
  'night-shift': 'amb-museum',
  'last-on-the-rug': 'amb-lobby',
};

const UI = {
  move: 'ui-move',
  choose: 'ui-select',
  back: 'ui-back',
  toggle: 'ui-toggle',
  slider: 'ui-slider',
  join: 'ui-join',
  leave: 'ui-leave',
  ready: 'ui-ready',
  deny: 'ui-error',
  pause: 'ui-pause',
  resume: 'ui-resume',
  countdown: 'countdown-tick',
  go: 'countdown-go',
  hurry: 'last-seconds',
  time: 'time-up',
  point: 'score-tick',
  place: 'podium-place',
  up: 'rank-up',
  round: 'round-win',
  win: 'match-win',
  draw: 'draw',
  sock: 'sock-award',
  step: 'tutorial-step',
  done: 'tutorial-done',
} satisfies Record<string, SoundId>;
export type UiSound = keyof typeof UI;

/** Seconds that the music steps back for the bigger ones. */
const DIP: Partial<Record<UiSound, number>> = { time: 1.6, round: 2.6, win: 4.8, draw: 1.9, sock: 1.4, done: 2 };

let mixer: Mixer | null = null;
let jukebox: Jukebox | null = null;
let room: WorldSound | null = null;
let volumes: Volumes = { master: 1, sound: 1, music: 1 };
let tune: MusicName | null = null;
let mode = '';
let paused = false;
let points = 0;
let lastPoint = 0;

/** Starts the sound. Call it from every key press or click: only the first one that works matters. */
export function unlock(): void {
  if (!mixer) {
    mixer = new Mixer();
    jukebox = new Jukebox(mixer);
    room = new WorldSound(mixer);
    mixer.setVolumes(volumes);
    void mixer.loadSounds();
    playTune();
  }
  if (mixer.context.state !== 'running') void mixer.context.resume();
}

export function setVolumes(v: Volumes): void {
  volumes = { ...v };
  mixer?.setVolumes(volumes);
}

/** Changes the music, or fades it out with null. */
export function music(name: MusicName | null): void {
  tune = name;
  playTune();
}

function playTune(): void {
  void jukebox?.change(tune && TUNES[tune]);
  jukebox?.lift(tune === 'final' ? 1 : 0);
}

/** Brings in a busier layer of the same tune, for the end of a round. */
export function lift(on: boolean): void {
  jukebox?.lift(on ? 1 : 0);
}

/** Call once after each tick, with the mode's id. */
export function react(w: World, modeId: string): void {
  mode = modeId;
  room?.react(w);
  if (w.events.some((e) => e.type === 'cue' && e.cue === 'last-orders')) lift(true);
}

/** Call once per frame during a round. */
export function update(w: World, _dt: number): void {
  if (paused) return;
  const alarm = mode === 'night-shift' && typeof w.mode.alarm === 'number' ? w.mode.alarm : 0;
  if (mode === 'night-shift') jukebox?.lift(Math.min(1, Math.max(0, (alarm - 25) / 50)));
  room?.update(w, ROOMS[mode] ?? null, alarm >= 100);
}

/** Hushes the room and dips the music while the game is paused. */
export function pause(on: boolean): void {
  paused = on;
  mixer?.hush(on);
}

/** Ends every lasting sound when a round is torn down. */
export function stopWorld(): void {
  room?.reset();
  mode = '';
  pause(false);
}

/** A menu or score sound. */
export function ui(name: UiSound): void {
  if (!mixer) return;
  const o: PlayOptions = {};
  if (name === 'point') {
    // Points counted in a row climb the scale.
    const now = mixer.context.currentTime;
    points = now - lastPoint < 0.6 ? points + 1 : 1;
    lastPoint = now;
    o.pitch = climbScale(points);
  }
  mixer.play(UI[name], o);
  const dip = DIP[name];
  if (dip) mixer.dipMusic(dip);
}
