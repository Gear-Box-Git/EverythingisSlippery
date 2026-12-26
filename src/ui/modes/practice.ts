import type { ModeEntry } from '../../game/registry';
import { practice } from '../../modes/practice';
import { esc, make } from '../dom';

export default {
  mode: practice,
  show({ root, controls }) {
    const c = controls[0];
    const row = (name: string, key: string, text: string) => `<tr><th>${name}</th><td><kbd>${esc(key)}</kbd> ${text}</td></tr>`;
    root.append(
      make(
        'card corner-left practice',
        `<div class="big">To go one way, push something the other way</div>
        <table>
          ${row('Shuffle', c.move, 'Bends a slide. It won’t stop one.')}
          ${row('Shove', c.shove, 'Hold, aim at a wall, a table or a friend, let go.')}
          ${row('Grab', c.grab, 'Hold on to walls, posts, tables and people. Picks up small things.')}
          ${row('Flop', c.flop, 'Slide further, and under tables.')}
        </table>`,
      ),
    );
    return { dispose: () => root.replaceChildren() };
  },
} satisfies ModeEntry;
