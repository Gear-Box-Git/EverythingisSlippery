import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { CUES } from '../src/audio/cues';
import { SOUNDS, type SoundId, TRACKS } from '../src/audio/library';
import { HIT, hitSound, materialOf } from '../src/audio/materials';
import type { Mixer, PlayOptions } from '../src/audio/mixer';
import { WorldSound, force } from '../src/audio/worldSound';
import { KINDS, type Kind } from '../src/sim/kinds';
import { Surface } from '../src/sim/tuning';
import { addBody, addPlayer, createWorld, hashWorld } from '../src/sim/world';

const audio = new URL('../public/audio/', import.meta.url);

/** Writes down what would have been played. */
function listen() {
  const played: { id: SoundId; o: PlayOptions }[] = [];
  let lasting = new Map<string, { id: SoundId; volume: number }>();
  const mixer = {
    play: (id: SoundId, o: PlayOptions = {}) => played.push({ id, o }),
    follow: (m: typeof lasting) => (lasting = m),
  } as unknown as Mixer;
  return { sound: new WorldSound(mixer), played, ids: () => played.map((p) => p.id), lasting: () => [...lasting.values()].map((l) => l.id) };
}

describe('sound library', () => {
  it('has a file for every entry, and no strays', () => {
    const sfx = Object.values(SOUNDS).flatMap((s) => s.files);
    const music = Object.values(TRACKS).flatMap((t) => [t.main, ...(t.rush ? [t.rush] : [])]);
    expect(readdirSync(new URL('sfx', audio)).sort()).toEqual(sfx.sort());
    expect(readdirSync(new URL('music', audio)).sort()).toEqual(music.sort());
    expect(existsSync(new URL('sfx/shove-1.mp3', audio))).toBe(true);
  });

  it('only names real sounds in cues and materials', () => {
    for (const recipe of Object.values(CUES)) for (const v of [-1, 0, 0.5, 1, 9, 50]) for (const l of recipe(v)) expect(SOUNDS[l.id]).toBeDefined();
    for (const kind of Object.keys(KINDS) as Kind[]) expect(SOUNDS[HIT[materialOf(kind)]]).toBeDefined();
    expect(hitSound('player', 'plate')).toBe('hit-ceramic');
    expect(hitSound('wall', 'player')).toBe('hit-wall');
  });
});

describe('cues', () => {
  const modes = new URL('../src/modes/', import.meta.url);
  /** Every cue a mode pushes, with the file it is in. */
  const pushed = (readdirSync(modes, { recursive: true }) as string[])
    .filter((f) => f.endsWith('.ts'))
    .flatMap((file) => {
      const at = new URL(file.replace(/\\/g, '/'), modes);
      const code = readFileSync(at, 'utf8');
      const state = new URL('state.ts', at);
      // The first quoted names in a call to `cue`, up to the comma after them, or the name in an event.
      const calls = [...code.matchAll(/\bcue\(\s*w,([^,]*)/g), ...code.matchAll(/type: 'cue', cue: ([^,]*)/g)];
      // Night Shift adds its own prefix.
      const prefix = /cue: `([\w-]+)\$/.exec(existsSync(state) ? readFileSync(state, 'utf8') : '')?.[1] ?? '';
      return calls.flatMap((c) => [...c[1].matchAll(/'([\w-]+)'/g)].map((m) => ({ file, cue: prefix + m[1] })));
    });

  it('finds the cues of every mode', () => {
    for (const folder of ['dinnerRush', 'trolleyDerby', 'night-shift', 'rug', 'tutorial'])
      expect(pushed.some((p) => p.file.startsWith(folder)), folder).toBe(true);
  });

  it('has a row in src/audio/cues.ts for each one', () => {
    expect(pushed.filter((p) => !(p.cue in CUES))).toEqual([]);
  });
});

describe('sound of the room', () => {
  it('gets louder with speed and ignores a gentle touch', () => {
    expect(force(0.2)).toBe(0);
    expect(force(4)).toBeGreaterThan(force(2));
    expect(force(40)).toBe(1);
  });

  it('plays a tick once, even when it is replayed', () => {
    const w = createWorld(10, 10);
    addPlayer(w, 5, 5);
    const { sound, ids } = listen();
    w.tick = 5;
    w.events = [{ type: 'flop', player: 0 }];
    sound.react(w);
    sound.react(w);
    w.tick = 4;
    sound.react(w);
    expect(ids()).toEqual(['flop']);
  });

  it('hears two things that rest against each other once', () => {
    const w = createWorld(10, 10);
    const a = addBody(w, 'table', 5, 5).id;
    const b = addBody(w, 'wall', 6, 5).id;
    const { sound, ids } = listen();
    for (w.tick = 1; w.tick < 30; w.tick++) {
      w.events = [{ type: 'bump', x: 5, y: 5, z: 0, speed: 2, a, b }];
      sound.react(w);
    }
    expect(ids()).toEqual(['hit-wood']);
  });

  it('hears a new floor, and slides that match it', () => {
    const w = createWorld(10, 10);
    const p = addPlayer(w, 5, 5);
    const b = w.bodies[p.body];
    b.vx = 3;
    const { sound, ids, lasting } = listen();
    w.tick = 1;
    sound.react(w);
    sound.update(w, null, false);
    expect(lasting()).toEqual(['slide-wax']);
    w.floor.paint(5, 5, 1, Surface.Butter);
    w.tick = 2;
    b.vx = 2.9;
    sound.react(w);
    sound.update(w, null, false);
    expect(ids()).toEqual(['enter-butter']);
    expect(lasting()).toEqual(['slide-butter']);
  });

  it('never changes the world', () => {
    const w = createWorld(10, 10);
    addPlayer(w, 5, 5).socks = 1;
    addBody(w, 'rug', 3, 3).vx = 2;
    w.bodies[0].vx = 2;
    const { sound } = listen();
    const before = hashWorld(w);
    w.tick = 0;
    sound.react(w);
    sound.update(w, 'amb-lobby', true);
    expect(hashWorld(w)).toBe(before);
  });
});
