import { type Bindings, KEYBOARD_SETS, bindingsOf, rebind } from '../input/devices';
import { type Quality, setQuality } from '../render/renderer';

export interface Settings {
  /** Loudness from 0 to 1. */
  master: number;
  sound: number;
  music: number;
  quality: Quality;
  /** The line on the floor that shows where a slide will go. */
  line: boolean;
  /** Names over heads, for telling people apart without colour. */
  names: boolean;
  rumble: boolean;
  /** What friends see when playing online. */
  name: string;
  keys: Record<string, Bindings>;
  /** Modes whose rules have been read, so they show in full only once. */
  seen: string[];
  /** How the last match was set up, to start the next one from. */
  lastMode: string;
  lastRounds: number;
}

const STANDARD: Settings = {
  master: 0.8,
  sound: 0.9,
  music: 0.6,
  quality: 'auto',
  line: true,
  names: false,
  rumble: true,
  name: '',
  keys: {},
  seen: [],
  lastMode: 'mix',
  lastRounds: 4,
};

const KEY = 'everything-is-slippery';

function load(): Settings {
  try {
    const saved = JSON.parse(localStorage.getItem(KEY) ?? '{}') as Partial<Settings>;
    const s = { ...structuredClone(STANDARD) };
    // Take only what is still the right type, so an old save can't break the game.
    for (const k of Object.keys(s) as (keyof Settings)[])
      if (typeof saved[k] === typeof s[k] && Array.isArray(saved[k]) === Array.isArray(s[k])) Object.assign(s, { [k]: saved[k] });
    return s;
  } catch {
    // Nothing saved, or the browser doesn't allow it.
    return structuredClone(STANDARD);
  }
}

export const settings: Settings = load();
const listeners = new Set<() => void>();
export const onSettings = (fn: () => void): void => void listeners.add(fn);

function apply(): void {
  setQuality(settings.quality);
  for (const set of KEYBOARD_SETS) {
    const saved = settings.keys[set.id];
    const whole = saved && Object.keys(set.standard).every((a) => Array.isArray(saved[a as keyof Bindings]) && saved[a as keyof Bindings].length);
    rebind(set.id, whole ? saved : set.standard);
  }
  for (const fn of listeners) fn();
}

export function change(patch: Partial<Settings>): void {
  Object.assign(settings, patch);
  apply();
  try {
    localStorage.setItem(KEY, JSON.stringify(settings));
  } catch {
    // Not allowed here. The choice still holds until the page closes.
  }
}

/** Gives a key to an action, and takes it from whatever had it. */
export function bindKey(id: string, action: keyof Bindings, code: string): void {
  const keys: Record<string, Bindings> = {};
  let spare: string[] = [];
  const mine = bindingsOf(id)[action];
  for (const set of KEYBOARD_SETS) {
    const b = structuredClone(bindingsOf(set.id));
    for (const a of Object.keys(b) as (keyof Bindings)[]) {
      if (!b[a].includes(code) || (set.id === id && a === action)) continue;
      b[a] = b[a].filter((c) => c !== code);
      // An action with no key left gets the one that this action just gave up.
      if (!b[a].length) {
        spare = mine.filter((c) => c !== code).slice(0, 1);
        b[a] = spare;
      }
    }
    keys[set.id] = b;
  }
  keys[id][action] = [code];
  change({ keys });
}

export const standardKeys = (): void => change({ keys: {} });

apply();
