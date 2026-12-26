import { Button, type Input } from '../sim/world';

/** One stick and three buttons, from a keyboard or a gamepad. */
export interface Device {
  id: string;
  name: string;
  keys: { move: string; shove: string; grab: string; flop: string };
  read(): Input;
}

const down = new Set<string>();
const GAME_KEYS = /^(Arrow|Space|Slash|Period|Comma|Numpad)/;

addEventListener('keydown', (e) => {
  if (e.ctrlKey || e.metaKey || e.altKey) return;
  // Stop arrows and space from scrolling, and / from opening a search box.
  if (GAME_KEYS.test(e.code)) e.preventDefault();
  down.add(e.code);
});
addEventListener('keyup', (e) => down.delete(e.code));
addEventListener('blur', () => down.clear());

const any = (codes: string[]) => codes.some((c) => down.has(c));

function keyboard(
  id: string,
  name: string,
  [up, left, back, right]: string[],
  shove: string[],
  grab: string[],
  flop: string[],
  keys: Device['keys'],
): Device {
  return {
    id,
    name,
    keys,
    read() {
      const x = +down.has(right) - +down.has(left);
      const y = +down.has(back) - +down.has(up);
      const k = x && y ? 90 : 127;
      return {
        x: x * k,
        y: y * k,
        buttons: (any(shove) ? Button.Shove : 0) | (any(grab) ? Button.Grab : 0) | (any(flop) ? Button.Flop : 0),
      };
    },
  };
}

export const KEYBOARDS: Device[] = [
  keyboard('keys-left', 'Left keys', ['KeyW', 'KeyA', 'KeyS', 'KeyD'], ['KeyF', 'Space'], ['KeyG', 'ShiftLeft'], ['KeyH', 'KeyC'], {
    move: 'WASD',
    shove: 'Space or F',
    grab: 'Shift or G',
    flop: 'C or H',
  }),
  keyboard('keys-right', 'Right keys', ['ArrowUp', 'ArrowLeft', 'ArrowDown', 'ArrowRight'], ['Comma', 'Numpad1'], ['Period', 'Numpad2'], ['Slash', 'Numpad3'], {
    move: 'Arrows',
    shove: ', or Num 1',
    grab: '. or Num 2',
    flop: '/ or Num 3',
  }),
];

function pads(): (Gamepad | null)[] {
  try {
    return [...navigator.getGamepads()];
  } catch {
    // Some embedded pages may not use gamepads.
    return [];
  }
}

function gamepad(index: number): Device {
  return {
    id: `pad-${index}`,
    name: `Gamepad ${index + 1}`,
    keys: { move: 'Stick', shove: 'A', grab: 'B', flop: 'X' },
    read() {
      const pad = pads()[index];
      if (!pad?.connected) return { x: 0, y: 0, buttons: 0 };
      const on = (...ids: number[]) => ids.some((i) => pad.buttons[i]?.pressed);
      let x = pad.axes[0] ?? 0;
      let y = pad.axes[1] ?? 0;
      if (on(12, 13, 14, 15)) {
        x = +on(15) - +on(14);
        y = +on(13) - +on(12);
      }
      const n = Math.max(1, Math.hypot(x, y));
      return {
        x: Math.round((x / n) * 127),
        y: Math.round((y / n) * 127),
        buttons: (on(0, 7) ? Button.Shove : 0) | (on(1, 6) ? Button.Grab : 0) | (on(2, 3) ? Button.Flop : 0),
      };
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
