import type { Controls } from '../game/registry';
import { Button, type Input, NO_INPUT } from '../sim/world';

/** One stick and three buttons, from a keyboard or a gamepad. */
export interface Device {
  id: string;
  name: string;
  readonly keys: Controls;
  read(): Input;
  /** A shake in the hands, 0 to 1. Keyboards ignore it. */
  rumble(strength: number, ms: number): void;
}

export const ACTIONS = ['up', 'left', 'down', 'right', 'shove', 'grab', 'flop'] as const;
export type Action = (typeof ACTIONS)[number];
/** Which keys do what, as KeyboardEvent codes. */
export type Bindings = Record<Action, string[]>;

export interface KeyboardSet {
  id: string;
  name: string;
  /** What it starts with. */
  standard: Bindings;
}
const set = (id: string, name: string, move: string[], shove: string[], grab: string[], flop: string[]): KeyboardSet => ({
  id,
  name,
  standard: { up: [move[0]], left: [move[1]], down: [move[2]], right: [move[3]], shove, grab, flop },
});

export const KEYBOARD_SETS: readonly KeyboardSet[] = [
  set('keys-left', 'Left keys', ['KeyW', 'KeyA', 'KeyS', 'KeyD'], ['Space', 'KeyF'], ['ShiftLeft', 'KeyG'], ['KeyC', 'KeyV']),
  set('keys-right', 'Right keys', ['ArrowUp', 'ArrowLeft', 'ArrowDown', 'ArrowRight'], ['Comma', 'Numpad1'], ['Period', 'Numpad2'], ['Slash', 'Numpad3']),
  set('keys-middle', 'Middle keys', ['KeyI', 'KeyJ', 'KeyK', 'KeyL'], ['KeyU'], ['KeyO'], ['KeyP']),
];

const bindings = new Map<string, Bindings>(KEYBOARD_SETS.map((s) => [s.id, structuredClone(s.standard)]));

export const bindingsOf = (id: string): Bindings => bindings.get(id)!;
export function rebind(id: string, b: Bindings): void {
  bindings.set(id, structuredClone(b));
}

// --- Keyboards ---------------------------------------------------------------

const down = new Set<string>();
/** Keys that would scroll the page or open a search box. */
const PAGE_KEYS = /^(Arrow|Space|Slash|Quote|Numpad)/;
const typing = (e: Event) => e.target instanceof HTMLInputElement && e.target.type === 'text';
/** Set while a screen waits for a key to bind, so that the key does nothing else. */
let catcher: ((code: string) => void) | null = null;
export function catchKey(fn: ((code: string) => void) | null): void {
  catcher = fn;
}

addEventListener(
  'keydown',
  (e) => {
    if (catcher) {
      e.preventDefault();
      e.stopImmediatePropagation();
      const fn = catcher;
      catcher = null;
      fn(e.code);
      return;
    }
    if (e.ctrlKey || e.metaKey || e.altKey || typing(e)) return;
    if (PAGE_KEYS.test(e.code) && !(document.activeElement instanceof HTMLButtonElement)) e.preventDefault();
    down.add(e.code);
  },
  true,
);
addEventListener('keyup', (e) => down.delete(e.code), true);
addEventListener('blur', () => down.clear());

export const spaceDown = (): boolean => down.has('Space');

const NAMES: Record<string, string> = {
  Space: 'Space', ShiftLeft: 'Shift', ShiftRight: 'Right Shift', ControlLeft: 'Ctrl', ControlRight: 'Right Ctrl',
  AltLeft: 'Alt', AltRight: 'Right Alt', Comma: ',', Period: '.', Slash: '/', Semicolon: ';', Quote: "'", BracketLeft: '[',
  BracketRight: ']', Backslash: '\\', Minus: '-', Equal: '=', Backquote: '`', ArrowUp: '↑', ArrowLeft: '←', ArrowDown: '↓',
  ArrowRight: '→', NumpadEnter: 'Num Enter', NumpadAdd: 'Num +', NumpadSubtract: 'Num -', NumpadMultiply: 'Num *',
  NumpadDivide: 'Num /', NumpadDecimal: 'Num .',
};
/** What is printed on the keys of this keyboard, where the browser can tell. */
let printed: Map<string, string> | null = null;
(navigator as { keyboard?: { getLayoutMap(): Promise<Map<string, string>> } }).keyboard
  ?.getLayoutMap()
  .then((m) => (printed = m))
  .catch(() => {});

export function keyName(code: string): string {
  if (NAMES[code]) return NAMES[code];
  const known = printed?.get(code);
  if (known) return known.toUpperCase();
  return code.replace(/^(Key|Digit)/, '').replace(/^Numpad/, 'Num ');
}

function moveName(b: Bindings): string {
  const all = [b.up, b.left, b.down, b.right].map((c) => keyName(c[0] ?? '?'));
  if (all.join('') === '↑←↓→') return 'Arrows';
  return all.every((n) => n.length === 1) ? all.join('') : all.join(' ');
}

function keyboard({ id, name }: KeyboardSet): Device {
  const held = (codes: string[]) => codes.some((c) => down.has(c));
  return {
    id,
    name,
    get keys() {
      const b = bindingsOf(id);
      const say = (codes: string[]) => codes.map(keyName).join(' or ') || '?';
      return { move: moveName(b), shove: say(b.shove), grab: say(b.grab), flop: say(b.flop) };
    },
    read() {
      const b = bindingsOf(id);
      const x = +held(b.right) - +held(b.left);
      const y = +held(b.down) - +held(b.up);
      const k = x && y ? 90 : 127;
      return {
        x: x * k,
        y: y * k,
        buttons: (held(b.shove) ? Button.Shove : 0) | (held(b.grab) ? Button.Grab : 0) | (held(b.flop) ? Button.Flop : 0),
      };
    },
    rumble() {},
  };
}

export const KEYBOARDS: Device[] = KEYBOARD_SETS.map(keyboard);

// --- Gamepads ----------------------------------------------------------------

function pads(): (Gamepad | null)[] {
  try {
    return [...navigator.getGamepads()];
  } catch {
    // Some embedded pages may not use gamepads.
    return [];
  }
}

/** Drift in a worn stick must not count as a push. */
const DEAD_ZONE = 0.18;

function gamepad(index: number): Device {
  return {
    id: `pad-${index}`,
    name: `Gamepad ${index + 1}`,
    get keys() {
      const sony = /playstation|dualsense|dualshock|054c/i.test(pads()[index]?.id ?? '');
      return sony
        ? { move: 'Stick', shove: 'Cross', grab: 'Circle', flop: 'Square' }
        : { move: 'Stick', shove: 'A', grab: 'B', flop: 'X' };
    },
    read() {
      const pad = pads()[index];
      if (!pad?.connected) return NO_INPUT;
      const on = (...ids: number[]) => ids.some((i) => pad.buttons[i]?.pressed);
      let x = pad.axes[0] ?? 0;
      let y = pad.axes[1] ?? 0;
      if (on(12, 13, 14, 15)) {
        x = +on(15) - +on(14);
        y = +on(13) - +on(12);
      }
      const far = Math.hypot(x, y);
      // Starts from nothing at the edge of the dead zone, so that small pushes stay small.
      const k = far < DEAD_ZONE ? 0 : Math.min(1, (far - DEAD_ZONE) / (0.95 - DEAD_ZONE)) / far;
      return {
        x: Math.round(x * k * 127),
        y: Math.round(y * k * 127),
        buttons: (on(0, 7) ? Button.Shove : 0) | (on(1, 6) ? Button.Grab : 0) | (on(2, 3) ? Button.Flop : 0),
      };
    },
    rumble(strength, ms) {
      pads()[index]?.vibrationActuator
        ?.playEffect('dual-rumble', { duration: ms, strongMagnitude: strength, weakMagnitude: strength * 0.6 })
        .catch(() => {});
    },
  };
}

const known = new Map<number, Device>();

/** Everything that could be used to play right now. */
export function devices(): Device[] {
  pads().forEach((p, i) => {
    if (p?.connected && !known.has(i)) known.set(i, gamepad(i));
  });
  return [...KEYBOARDS, ...known.values()];
}

export const isPad = (d: Device): boolean => d.id.startsWith('pad-');
export const isThere = (d: Device): boolean => !isPad(d) || !!pads()[Number(d.id.slice(4))]?.connected;
/** Start or Options on any gamepad. */
export const startPressed = (): boolean => pads().some((p) => p?.connected && p.buttons[9]?.pressed);

// --- Presses -------------------------------------------------------------------

export type Press = 'left' | 'right' | 'up' | 'down' | 'shove' | 'grab' | 'flop';

/** Turns held controls into single presses, for menus. A held stick repeats. */
export class Presses {
  private readonly was = new Map<string, { dir: string; buttons: number; next: number }>();

  /** Forget what is held, so that the press that opened a screen does nothing on it. */
  constructor() {
    for (const d of devices()) this.read(d, 0, true);
  }

  read(d: Device, now: number, swallow = false): Press[] {
    const i = d.read();
    const dir = Math.max(Math.abs(i.x), Math.abs(i.y)) < 70 ? '' : Math.abs(i.x) >= Math.abs(i.y) ? (i.x < 0 ? 'left' : 'right') : i.y < 0 ? 'up' : 'down';
    const fresh = { dir: '', buttons: 0, next: 0 };
    const old = this.was.get(d.id) ?? fresh;
    const out: Press[] = [];
    let next = old.next;
    if (dir && (dir !== old.dir || now > old.next)) {
      out.push(dir as Press);
      next = now + (dir === old.dir ? 130 : 380);
    }
    const hit = i.buttons & ~old.buttons;
    if (hit & Button.Shove) out.push('shove');
    if (hit & Button.Grab) out.push('grab');
    if (hit & Button.Flop) out.push('flop');
    this.was.set(d.id, { dir, buttons: i.buttons, next });
    return swallow ? [] : out;
  }
}
