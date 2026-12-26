import { KINDS } from '../sim/kinds';
import { surfaceUnder } from '../sim/moves';
import { Surface } from '../sim/tuning';
import { type Body, type GameEvent, type Player, Pose, type World } from '../sim/world';
import { CUES } from './cues';
import type { SoundId } from './library';
import { HIT, hitSound, materialOf } from './materials';
import type { Lasting, Mixer, PlayOptions } from './mixer';

/** How each player's voice differs, in order of LOOKS: Yellow, Pink, Blue, Green, Purple. */
const VOICES: readonly number[] = [1, 1.2, 0.84, 0.93, 1.1];

const SLIDE: Readonly<Record<Surface, SoundId>> = {
  [Surface.Wax]: 'slide-wax',
  [Surface.Butter]: 'slide-butter',
  [Surface.Suds]: 'slide-suds',
  [Surface.Honey]: 'slide-honey',
};
const ENTER: Partial<Record<Surface | 'rug', SoundId>> = {
  [Surface.Butter]: 'enter-butter',
  [Surface.Suds]: 'enter-suds',
  [Surface.Honey]: 'enter-honey',
  rug: 'enter-rug',
};
const SPILL: Partial<Record<Surface, SoundId>> = {
  [Surface.Butter]: 'spill-butter',
  [Surface.Suds]: 'spill-suds',
  [Surface.Honey]: 'spill-honey',
};

const speedOf = (b: Body) => Math.hypot(b.vx, b.vy);
const clamp01 = (v: number) => Math.min(1, Math.max(0, v));
/** How loud a hit at this speed is. A gentle touch is silent. */
export const force = (speed: number) => clamp01((speed - 0.25) / 5) ** 0.8;
/** Never the same twice, but never far off. */
const vary = (pitch = 1) => pitch * (0.95 + Math.random() * 0.1);

type Ground = Surface | 'rug' | 'other';

/** What a player was doing last tick, so that changes can be heard. */
interface Memory {
  ground: Ground;
  speed: number;
  grippy: number;
  sinceStep: number;
  sinceSqueak: number;
}

/** Turns what happens in the room into sound. It only ever reads the world. */
export class WorldSound {
  private tick = -1;
  private memory: Memory[] = [];
  private readonly touched = new Map<string, number>();
  private polisher = false;
  private spraying = new Set<number>();
  private warned = new Set<string>();

  constructor(private readonly mixer: Mixer) {}

  /** Forgets the round, for when another starts. */
  reset(): void {
    this.tick = -1;
    this.memory = [];
    this.touched.clear();
    this.polisher = false;
    this.spraying.clear();
    this.mixer.follow(new Map());
  }

  /** Once after each tick. */
  react(w: World): void {
    // A replayed tick has been heard already. A clock that jumps far back is a new round.
    if (w.tick <= this.tick) {
      if (this.tick - w.tick < 60) return;
      this.reset();
    }
    const first = this.tick < 0;
    this.tick = w.tick;
    this.spraying.clear();
    for (const e of w.events) this.hear(w, e);
    w.players.forEach((p, i) => this.watch(w, p, i, first));
    this.watchPolisher(w);
  }

  private at(w: World, x: number): number {
    return Math.max(-0.75, Math.min(0.75, (x / w.floor.width) * 1.5 - 0.75));
  }

  private hear(w: World, e: GameEvent): void {
    const by = 'player' in e && e.player >= 0 ? w.players[e.player] : undefined;
    const x = 'x' in e ? e.x : by ? w.bodies[by.body].x : 'body' in e ? w.bodies[e.body].x : w.floor.width / 2;
    const play = (id: SoundId, o: PlayOptions = {}) => this.mixer.play(id, { pan: this.at(w, x), ...o, pitch: vary(o.pitch) });
    const say = (id: SoundId, volume = 0.8) => {
      if ('player' in e) play(id, { volume, pitch: VOICES[e.player % VOICES.length] });
    };

    switch (e.type) {
      case 'bump': {
        // Things that lie against each other bump on every tick. Hear the first.
        const pair = e.a < e.b ? `${e.a},${e.b}` : `${e.b},${e.a}`;
        const last = this.touched.get(pair) ?? -99;
        this.touched.set(pair, w.tick);
        const volume = force(e.speed);
        if (w.tick - last < 8 || !volume) break;
        const [a, b] = [w.bodies[e.a], w.bodies[e.b]];
        play(hitSound(a.kind, b.kind), { volume });
        const person = a.kind === 'player' ? a : b.kind === 'player' ? b : null;
        if (person && e.speed > 1.2) {
          play('bump-player', { volume: volume * 0.7 });
          const who = w.players.findIndex((p) => p.body === person.id);
          if (e.speed > 3 && who >= 0) play('voice-oof', { volume: 0.7, pitch: VOICES[who % VOICES.length] });
        }
        break;
      }
      case 'shove':
        play(e.notch > 2 ? 'shove-heavy' : 'shove', { volume: 0.4 + 0.2 * e.notch });
        if (e.notch > 1) say('voice-effort', 0.3 + 0.15 * e.notch);
        break;
      case 'throw':
        play('throw', { volume: 0.5 + 0.16 * e.notch });
        if (e.notch > 2) say('voice-effort', 0.6);
        break;
      case 'sock':
        play('sock-off');
        play('sock-throw', { delay: 0.12 });
        break;
      case 'whiff':
        play('swing', { volume: 0.5 });
        break;
      case 'pickup':
        play('grab', { volume: 0.7 });
        break;
      case 'grip':
        play('grab');
        break;
      case 'drop':
      case 'dismount':
        play('release');
        break;
      case 'mount':
        play('grab');
        play('hit-trolley', { volume: 0.3 });
        break;
      case 'stow':
        play('item-pickup');
        break;
      case 'lose':
        play('trolley-boost', { volume: 0.4 });
        break;
      case 'climb':
        play('fringe-climb');
        break;
      case 'flop':
        play('flop');
        break;
      case 'getup':
        play('get-up', { volume: 0.6 });
        break;
      case 'knock': {
        const b = by && w.bodies[by.body];
        const mown = b && w.bodies.some((p) => p.alive && KINDS[p.kind].bowls && Math.hypot(p.x - b.x, p.y - b.y) < 1.6);
        play(mown ? 'polisher-hit' : 'flop');
        say(mown ? 'voice-panic' : 'voice-whoa');
        break;
      }
      case 'brake':
        play('sock-grip');
        break;
      case 'spray':
        this.spraying.add(e.player);
        break;
      case 'spill': {
        const id = SPILL[e.surface as Surface];
        if (id) play(id);
        break;
      }
      case 'land': {
        const b = w.bodies[e.body];
        if (b.kind === 'player') play('flop', { volume: force(e.speed) });
        else play(HIT[materialOf(b.kind)], { volume: force(e.speed) });
        break;
      }
      case 'cue': {
        const recipe = CUES[e.cue];
        if (!recipe) {
          if (import.meta.env.DEV && !this.warned.has(e.cue)) console.warn(`No sound for the cue "${e.cue}". Add it to src/audio/cues.ts.`);
          this.warned.add(e.cue);
          break;
        }
        for (const { id, pitch = 1, ...rest } of recipe(e.value)) {
          // Tuned sounds keep their exact pitch, and people keep their own voice.
          const voice = id.startsWith('voice-') && e.player >= 0 ? VOICES[e.player % VOICES.length] : 1;
          this.mixer.play(id, { pan: this.at(w, x), ...rest, pitch: pitch * voice });
        }
        break;
      }
    }
  }

  private ground(w: World, b: Body): Ground {
    const under = surfaceUnder(w, b);
    if (typeof under === 'number') return under;
    return under === 'platform' && KINDS[w.bodies[b.support].kind].flat ? 'rug' : 'other';
  }

  /** Footsteps, squeaks and new floors: things no event reports. */
  private watch(w: World, p: Player, i: number, first: boolean): void {
    const b = w.bodies[p.body];
    const ground = this.ground(w, b);
    const speed = speedOf(b);
    const m = this.memory[i];
    if (first || !m) {
      this.memory[i] = { ground, speed, grippy: p.grippy, sinceStep: 0, sinceSqueak: 0 };
      return;
    }
    const pan = this.at(w, b.x);
    if (b.alive && ground !== m.ground && ground !== 'other') {
      const id = ENTER[ground];
      if (id && speed > 0.3) this.mixer.play(id, { pan, pitch: vary(), volume: 0.35 + 0.65 * clamp01(speed / 4) });
      if (m.ground === Surface.Honey) this.mixer.play('leave-honey', { pan, pitch: vary(), volume: 0.7 });
    }
    // In the air for a moment is still the same floor.
    if (ground !== 'other') m.ground = ground;

    // Without feet to drive it a slide only ever slows down, so one that doesn't is a shuffle.
    const walking =
      b.alive && p.pose === Pose.Up && p.riding < 0 && p.gripping < 0 && ground !== 'other' && speed > 0.25 && speed < 2.4 && speed - m.speed > -0.001;
    m.sinceStep = walking ? m.sinceStep + 1 : 0;
    if (m.sinceStep > 0 && m.sinceStep % 13 === 5) this.mixer.play('shuffle', { pan, pitch: vary(), volume: 0.6 });

    m.sinceSqueak++;
    const bare = b.alive && p.socks < 2 && p.pose === Pose.Up && p.riding < 0 && ground !== 'other' && speed > 0.5;
    if (bare && m.sinceSqueak > 26 && Math.random() < 0.06) {
      this.mixer.play('bare-squeak', { pan, pitch: vary(0.9 + speed * 0.05), volume: 0.6 });
      m.sinceSqueak = 0;
    }

    if (p.grippy === 1 && m.grippy === 0) this.mixer.play('sock-award', { pan });
    if (p.grippy === 0 && m.grippy === 2) this.mixer.play('sock-worn-out', { pan });
    m.grippy = p.grippy;
    m.speed = speed;
  }

  private watchPolisher(w: World): void {
    const b = w.bodies.find((o) => o.alive && o.kind === 'polisher');
    if (!!b === this.polisher) return;
    this.polisher = !!b;
    this.mixer.play(b ? 'polisher-start' : 'polisher-stop', { pan: b ? this.at(w, b.x) : 0 });
  }

  /** Once per frame: every sound that lasts. */
  update(w: World, room: SoundId | null, alarm: boolean): void {
    const all = new Map<string, Lasting & { id: SoundId }>();
    const add = (name: string, id: SoundId, volume: number, pitch: number, x: number) => {
      const old = all.get(name);
      if (!old || old.volume < volume) all.set(name, { id, volume, pitch, pan: this.at(w, x) });
    };
    if (room) all.set('room', { id: room, volume: 1, pitch: 1, pan: 0 });
    if (alarm) all.set('alarm', { id: 'alarm', volume: 0.6, pitch: 1, pan: 0 });

    w.players.forEach((p, i) => {
      const b = w.bodies[p.body];
      if (!b.alive) return;
      const v = speedOf(b);
      const ground = this.ground(w, b);
      if (p.riding < 0 && ground !== 'other') {
        const rug = ground === 'rug' ? w.bodies[b.support] : null;
        const slip = rug ? Math.hypot(b.vx - rug.vx, b.vy - rug.vy) : v;
        const loud = clamp01((slip - 0.15) / 5) ** 0.7;
        const id = rug ? 'slide-rug' : SLIDE[ground as Surface];
        add(`${i}:${id}`, id, loud * 0.6, 0.85 + Math.min(slip, 8) * 0.06, b.x);
        if (p.pose === Pose.Flop || p.pose === Pose.Tumble) add(`${i}:belly`, 'slide-belly', loud * 0.55, 0.9 + v * 0.04, b.x);
        else if (p.socks < 2) add(`${i}:bare`, 'slide-barefoot', loud * 0.4, 0.9 + v * 0.05, b.x);
      }
      if (this.spraying.has(i)) add(`${i}:spray`, 'extinguisher', 0.9, 1, b.x);
      let pile = 0;
      for (const o of w.bodies) if (o.heldBy === i && o.stack > pile) pile = o.stack;
      if (pile > 2) add(`${i}:pile`, 'plates-wobble', clamp01((pile - 2) / 6) * clamp01(0.25 + v / 5), 0.9 + v * 0.05, b.x);
    });

    for (const b of w.bodies) {
      if (!b.alive || b.heldBy >= 0 || b.inside >= 0 || b.kind === 'player') continue;
      const def = KINDS[b.kind];
      if (b.kind === 'polisher') add('polisher', 'polisher', 1, 1, b.x);
      else if (b.kind === 'laserPost') add('laser', 'laser', 0.5, 1, w.floor.width / 2);
      if (b.mass === 0 || def.driven || typeof surfaceUnder(w, b) !== 'number') continue;
      const v = speedOf(b);
      const loud = clamp01((v - 0.15) / 4) ** 0.8;
      if (b.kind === 'guard') add('guard', SLIDE[w.floor.at(b.x, b.y)], loud * 0.6, 0.8 + v * 0.05, b.x);
      else if (def.flat) add('rug', 'slide-rug', loud * clamp01(0.5 + b.hx / 4), 0.8 + v * 0.05, b.x);
      else if (def.basket) add(`cart${b.id}`, 'slide-trolley', loud * 0.8, 0.8 + v * 0.08, b.x);
      else if (def.rolls) add('chair', 'slide-chair', loud * 0.7, 0.85 + v * 0.07, b.x);
      else if (b.mass > 8) add('furniture', 'slide-furniture', loud * clamp01(b.mass / 45) * 0.8, 1.1 - clamp01(b.mass / 90) * 0.3 + v * 0.03, b.x);
    }
    this.mixer.follow(all);
  }
}
