import type { Object3D } from 'three';
import type { Controls, ModeEntry, ModeShow, ShowContext } from '../../game/registry';
import { STOP_TICKS, tutorial, tutorialState } from '../../modes/tutorial';
import { FloorBit, LESSON_COUNT, LIFT_SPOT, Lesson, Miss, targets } from '../../modes/tutorial/lessons';
import { LOOKS } from '../../render/looks';
import { goalMat } from '../../render/rooms/office';
import { TutorialMarks } from '../../render/tutorialMarks';
import type { Kind } from '../../sim/kinds';
import type { World } from '../../sim/world';
import './office.css';

type Move = 'move' | 'shove' | 'grab' | 'flop';
/** What to press on each device, until the player setup says otherwise. */
const ANY_KEYS: Controls = { move: 'the stick', shove: 'shove', grab: 'grab', flop: 'flop' };

/** `{shove}` and so on turn into the keys of whoever is playing. */
const LESSONS: Record<Lesson, { title: string; say: string; late: string }> = {
  [Lesson.Shuffle]: {
    title: 'Shuffle',
    say: 'Use {move} to reach the yellow ring. Getting moving is easy.',
    late: 'Keep holding {move} towards the ring. Socks take a moment to get going.',
  },
  [Lesson.Shove]: {
    title: 'Shove',
    say: 'Stand by the wall, aim at it and hold {shove}. The line on the floor shows where you will slide. Let go to reach the ring.',
    late: 'Aim at the wall, not the ring. You always go the opposite way. A longer hold is a harder push.',
  },
  [Lesson.Grab]: {
    title: 'Grab',
    say: 'Grab is your brakes. Slide at a wall or a striped post and hold {grab} just before you hit it.',
    late: 'Shove off a wall first, then hold {grab} early. You will catch whatever comes within reach.',
  },
  [Lesson.Throw]: {
    title: 'Throw',
    say: 'Tap {grab} to pick up a plant or a box. Aim, hold {shove}, then let go. It goes one way and you go the other.',
    late: 'Nothing nearby? Hold {shove} for full power and you will throw a sock instead.',
  },
  [Lesson.Flop]: {
    title: 'Flop',
    say: 'Slide at one of the desks in the middle and press {flop} to go underneath. Getting up takes a second.',
    late: 'Shove off something first so you have the speed, then press {flop} before you reach the desk.',
  },
  [Lesson.Floors]: {
    title: 'Mind the floor',
    say: 'Everything so far was wax. Now slide over all four of these.',
    late: 'One hard push off the left wall crosses the butter and the suds, and the honey stops you.',
  },
  [Lesson.Jet]: {
    title: 'Fire drill',
    say: 'Tap {grab} to pick up an extinguisher. Press {flop} beside a swivel chair to hop on, then hold {shove} to spray.',
    late: 'Face the chair when you press {flop}. Press it again to get off.',
  },
  [Lesson.Lift]: {
    title: 'Home time',
    say: 'Get to the lift and stop on the green mat. Stopping is the game.',
    late: 'Hold {grab} beside the lift to stop. The wall is not going anywhere.',
  },
};

const MISSES: Record<Miss, string> = {
  [Miss.None]: '',
  [Miss.NoPush]: 'You got there, but on foot. Go back and shove off something.',
  [Miss.LooseGrab]: 'That came with you. Only walls and posts stay put.',
  [Miss.SlowGrab]: 'Good catch, but you were barely moving. Slide in faster.',
  [Miss.LightThrow]: 'Too light to move you much. Heavier things send you further.',
  [Miss.StoodAtDesk]: 'Too tall. Press {flop} before you get to the desk.',
  [Miss.SatDown]: 'That is a chair. Press {flop} again to hop off.',
  [Miss.OnFoot]: 'That works on foot too, but it is better on a chair. Press {flop} beside one.',
  [Miss.TooFast]: 'Too fast. Hold {grab} by the wall to stop.',
};

const FLOORS: { name: keyof typeof FloorBit; colour: string; say: string }[] = [
  { name: 'Butter', colour: '#ffc61a', say: 'Sticks to your socks and leaves a slick trail.' },
  { name: 'Suds', colour: '#ffb3e6', say: 'The slickest. You hardly slow down at all.' },
  { name: 'Honey', colour: '#e88a00', say: 'Stops you dead. What you carry keeps going.' },
  { name: 'Rug', colour: '#d8263a', say: 'You grip the rug. The rug grips nothing.' },
];

const NAMES: Partial<Record<Kind, string>> = {
  plant: 'Plant',
  cardboardBox: 'Box',
  officeChair: 'Chair',
  computer: 'Computer',
  bin: 'Bin',
  mug: 'Mug',
  extinguisher: 'Extinguisher',
};

/** Seconds before the second piece of advice, and before the way to skip. */
const LATE = 14;
const SKIP = 25;

const seconds = (ticks: number) => ticks / 60;

class OfficeShow implements ModeShow {
  private readonly marks: TutorialMarks;
  private readonly card: HTMLElement;
  private shown = '';
  /** How far the lift doors are open, from 0 to 1. */
  private open = 0;
  private doors: Object3D[] | null = null;
  private readonly mat = goalMat(LIFT_SPOT.r);
  private time = 0;

  constructor(private readonly context: ShowContext) {
    this.marks = new TutorialMarks(context.view.stage.camera);
    context.view.stage.scene.add(this.marks.object);
    this.mat.object.position.set(LIFT_SPOT.x, 0, LIFT_SPOT.y);
    context.view.stage.scene.add(this.mat.object);
    this.card = document.createElement('div');
    this.card.className = 'lesson';
    this.card.setAttribute('role', 'status');
    context.root.append(this.card);
  }

  react(w: World): void {
    if (w.mode.lesson !== Lesson.Throw) return;
    for (const e of w.events) {
      if (e.type !== 'throw') continue;
      const item = w.bodies[e.item];
      const b = w.bodies[w.players[e.player].body];
      const dx = item.vx - b.vx;
      const dy = item.vy - b.vy;
      const d = Math.hypot(dx, dy) || 1;
      this.marks.explainThrow(NAMES[item.kind] ?? 'That', b.x, b.y, dx / d, dy / d, w.floor.width, w.floor.depth);
    }
  }

  draw(w: World, dt: number): void {
    const s = tutorialState(w);
    if (s.lesson !== Lesson.Throw) this.marks.clearThrow();
    const home = s.finished || (s.lesson === Lesson.Lift && s.passed >= 0);
    this.open += ((home ? 1 : 0) - this.open) * Math.min(1, dt * 5);
    // The doors have a small life of their own, so this moves what hangs on them.
    this.doors ??= this.context.view.stage.scene.getObjectsByProperty('name', 'lift door');
    for (const d of this.doors) for (const part of d.children) part.position.x = Math.sign(d.position.x) * this.open * 0.72;

    const pointing = s.passed < 0 && !s.finished;
    this.time += dt;
    this.mat.object.visible = pointing && s.lesson === Lesson.Lift;
    this.mat.held = Math.min(1, Math.max(...s.hold) / STOP_TICKS);
    this.mat.update(this.time, dt);
    this.marks.update(pointing ? targets(w) : [], dt);
    const html = s.finished ? '' : this.html(w);
    if (html === this.shown) return;
    this.shown = html;
    this.card.innerHTML = html;
    this.card.hidden = !html;
    this.card.classList.toggle('passed', s.passed >= 0);
  }

  dispose(): void {
    this.marks.dispose();
    this.mat.object.removeFromParent();
    this.card.remove();
  }

  private html(w: World): string {
    const s = tutorialState(w);
    const lesson = LESSONS[s.lesson as Lesson];
    const people = w.players.map((_, i) => i).filter((i) => s.playing[i]);
    const colour = (i: number) => LOOKS[(this.context.looks[i] ?? i) % LOOKS.length].colour;
    const pips = Array.from({ length: LESSON_COUNT }, (_, i) => `<i class="${i < s.lesson || (i === s.lesson && s.passed >= 0) ? 'on' : ''}"></i>`).join('');
    const who =
      people.length > 1 ? `<div class="who">${people.map((i) => `<i class="${s.done[i] ? 'done' : ''}" style="background:${colour(i)}"></i>`).join('')}</div>` : '';
    const top = `<div class="top"><div class="pips" role="img" aria-label="Lesson ${s.lesson + 1} of ${LESSON_COUNT}">${pips}</div>${who}</div>`;
    if (s.passed >= 0) return `${top}<div class="big">${people.some((i) => s.done[i]) ? 'Nicely slid' : 'Skipped'}</div>`;

    const keys = (text: string) =>
      text.replace(/\{(\w+)\}/g, (_, move: Move) => {
        const all = (people.length ? people : [0]).map((i) => (this.context.controls[i] ?? ANY_KEYS)[move]);
        return [...new Set(all)].map((k) => `<kbd>${k}</kbd>`).join(' ');
      });

    // One mistake at a time, for the first person who still has this lesson to do.
    const stuck = people.find((i) => !s.done[i] && s.miss[i]);
    const waiting = s.first >= 0 && people.length > 1;
    let hint = '';
    if (stuck !== undefined) hint = keys(MISSES[s.miss[stuck] as Miss]);
    else if (seconds(s.ticks) > LATE && !waiting) hint = keys(lesson.late);
    const skip = seconds(s.ticks) > SKIP ? '<small>Stuck? Hold shove, grab and flop together to skip this one.</small>' : '';

    const floors =
      s.lesson === Lesson.Floors
        ? `<div class="floors">${FLOORS.map((f) => {
            const been = people.filter((i) => s.floors[i] & FloorBit[f.name]);
            const dots = been.map((i) => `<i style="background:${colour(i)}"></i>`).join('');
            return `<div class="${been.length && been.length === people.length ? 'been' : ''}" style="--f:${f.colour}"><b>${f.name}</b>${f.say}${people.length > 1 ? `<span>${dots}</span>` : ''}</div>`;
          }).join('')}</div>`
        : '';
    return `${top}<div class="big">${lesson.title}</div><p>${keys(lesson.say)}</p>${floors}${hint ? `<p class="hint">${hint}</p>` : ''}${skip}`;
  }
}

export default { mode: tutorial, show: (context) => new OfficeShow(context) } satisfies ModeEntry;
