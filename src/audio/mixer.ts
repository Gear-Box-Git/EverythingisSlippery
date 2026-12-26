import { type Group, SOUNDS, type SoundId } from './library';

/** Sound settings, each from 0 to 1. */
export interface Volumes {
  master: number;
  sound: number;
  music: number;
}

export interface PlayOptions {
  /** 0 to 1. */
  volume?: number;
  /** 1 is as recorded, 2 is an octave up. */
  pitch?: number;
  /** -1 is left, 1 is right. */
  pan?: number;
  /** Seconds from now. */
  delay?: number;
}

/** A lasting sound that follows something in the room. */
export interface Lasting {
  volume: number;
  pitch: number;
  pan: number;
}

interface Running {
  source: AudioBufferSourceNode;
  gain: GainNode;
  pan: StereoPannerNode;
  /** When it went quiet, or -1. */
  quietSince: number;
}

const MOST_AT_ONCE = 28;
/** The same sound twice within this many seconds is one sound. */
const SAME_SOUND_GAP = 0.035;
const FOLLOW = 0.06;
/** Music is recorded as loud as a hard bump. This sets it back behind the action. */
const MUSIC_LEVEL = 0.6;
const GROUPS: readonly Group[] = ['effects', 'voices', 'ambience', 'interface'];
/** Five players in a heap make a lot of noise. This leaves the music some air. */
const ROOM_LEVEL = 0.8;

/** Sliders feel even when loudness follows the square of their place. */
const curve = (v: number) => Math.min(1, Math.max(0, v)) ** 2;

/** Loads sounds and plays them through one set of volume controls. */
export class Mixer {
  readonly context: AudioContext;
  readonly music: GainNode;
  /** Music dips through this one, so that it never fights with the settings. */
  readonly musicDip: GainNode;
  private readonly master: GainNode;
  private readonly sound: GainNode;
  private readonly groups = {} as Record<Group, GainNode>;
  /** Everything in the room, hushed while the game is paused. */
  private readonly room: GainNode;
  private readonly buffers = new Map<string, AudioBuffer>();
  private readonly lasting = new Map<string, Running>();
  private readonly lastFile = new Map<SoundId, number>();
  private readonly lastTime = new Map<SoundId, number>();
  private readonly playing = new Set<AudioBufferSourceNode>();

  constructor() {
    const c = new AudioContext({ latencyHint: 'interactive' });
    this.context = c;
    const limiter = new DynamicsCompressorNode(c, { threshold: -7, knee: 5, ratio: 12, attack: 0.003, release: 0.16 });
    limiter.connect(c.destination);
    const bus = (into: AudioNode) => {
      const g = c.createGain();
      g.connect(into);
      return g;
    };
    this.master = bus(limiter);
    this.sound = bus(this.master);
    this.music = bus(this.master);
    this.musicDip = bus(this.music);
    this.room = bus(this.sound);
    this.room.gain.value = ROOM_LEVEL;
    for (const g of GROUPS) this.groups[g] = bus(g === 'interface' ? this.sound : this.room);
  }

  setVolumes(v: Volumes): void {
    const now = this.context.currentTime;
    this.master.gain.setTargetAtTime(curve(v.master), now, 0.02);
    this.sound.gain.setTargetAtTime(curve(v.sound), now, 0.02);
    this.music.gain.setTargetAtTime(curve(v.music) * MUSIC_LEVEL, now, 0.02);
  }

  /** Fetches and decodes one file from public/audio. */
  async load(path: string): Promise<AudioBuffer> {
    const answer = await fetch(new URL(`audio/${path}`, document.baseURI));
    if (!answer.ok) throw new Error(`${path}: ${answer.status}`);
    return this.context.decodeAudioData(await answer.arrayBuffer());
  }

  /** Gets every sound ready, the menu's first. One that fails stays silent and the rest carry on. */
  async loadSounds(): Promise<void> {
    const ids = Object.keys(SOUNDS) as SoundId[];
    const rank = (id: SoundId) => (SOUNDS[id].group === 'interface' ? 0 : SOUNDS[id].group === 'ambience' ? 2 : 1);
    const files = ids.sort((a, b) => rank(a) - rank(b)).flatMap((id) => SOUNDS[id].files);
    const next = async (): Promise<void> => {
      for (let f = files.shift(); f; f = files.shift()) {
        try {
          this.buffers.set(f, await this.load(`sfx/${f}`));
        } catch (e) {
          console.warn('A sound did not load.', e);
        }
      }
    };
    await Promise.all(Array.from({ length: 6 }, next));
  }

  /** Plays a sound once, choosing a different recording from last time. */
  play(id: SoundId, o: PlayOptions = {}): void {
    const volume = o.volume ?? 1;
    const c = this.context;
    if (volume < 0.02 || c.state !== 'running') return;
    const at = c.currentTime + (o.delay ?? 0);
    if (Math.abs(at - (this.lastTime.get(id) ?? -1)) < SAME_SOUND_GAP) return;
    const { files, group } = SOUNDS[id];
    if (this.playing.size >= MOST_AT_ONCE && group !== 'interface') return;
    const last = this.lastFile.get(id) ?? -1;
    let n = Math.floor(Math.random() * (last < 0 ? files.length : files.length - 1));
    if (last >= 0 && n >= last) n++;
    if (files.length === 1) n = 0;
    const buffer = this.buffers.get(files[n]);
    if (!buffer) return;
    this.lastFile.set(id, n);
    this.lastTime.set(id, at);

    const source = new AudioBufferSourceNode(c, { buffer, playbackRate: o.pitch ?? 1 });
    const gain = new GainNode(c, { gain: volume });
    const pan = new StereoPannerNode(c, { pan: o.pan ?? 0 });
    source.connect(gain).connect(pan).connect(this.groups[group]);
    this.playing.add(source);
    source.onended = () => {
      this.playing.delete(source);
      pan.disconnect();
    };
    source.start(at);
  }

  /**
   * Sets which lasting sounds should be heard now, by name. Call it every frame with all of them:
   * new ones fade in, changed ones follow, and missing ones fade away.
   */
  follow(wanted: ReadonlyMap<string, Lasting & { id: SoundId }>): void {
    const c = this.context;
    if (c.state !== 'running') return;
    for (const [name, w] of wanted) {
      if (w.volume < 0.01) continue;
      let r = this.lasting.get(name);
      if (!r) {
        const sound = SOUNDS[w.id];
        const buffer = this.buffers.get(sound.files[0]);
        if (!buffer || !sound.loop) continue;
        const { start, end } = sound.loop;
        const source = new AudioBufferSourceNode(c, { buffer, loop: true, loopStart: start, loopEnd: end });
        r = { source, gain: new GainNode(c, { gain: 0 }), pan: new StereoPannerNode(c), quietSince: -1 };
        source.connect(r.gain).connect(r.pan).connect(this.groups[sound.group]);
        // Two players on the same floor must not play the same grains at the same moment.
        source.start(0, start + Math.random() * (end - start));
        this.lasting.set(name, r);
      }
      r.quietSince = -1;
      r.gain.gain.setTargetAtTime(w.volume, c.currentTime, FOLLOW);
      r.pan.pan.setTargetAtTime(w.pan, c.currentTime, FOLLOW);
      r.source.playbackRate.setTargetAtTime(w.pitch, c.currentTime, FOLLOW);
    }
    for (const [name, r] of this.lasting) {
      if ((wanted.get(name)?.volume ?? 0) >= 0.01) continue;
      if (r.quietSince < 0) {
        r.quietSince = c.currentTime;
        r.gain.gain.setTargetAtTime(0, c.currentTime, FOLLOW);
      } else if (c.currentTime - r.quietSince > FOLLOW * 8) {
        r.source.stop();
        r.pan.disconnect();
        this.lasting.delete(name);
      }
    }
  }

  /** Quietens the room and dips the music, or brings them back. */
  hush(on: boolean): void {
    const now = this.context.currentTime;
    this.room.gain.setTargetAtTime(on ? 0 : ROOM_LEVEL, now, 0.05);
    this.musicDip.gain.cancelScheduledValues(now);
    this.musicDip.gain.setTargetAtTime(on ? 0.35 : 1, now, 0.12);
  }

  /** Makes room for a fanfare. */
  dipMusic(seconds: number): void {
    const g = this.musicDip.gain;
    const now = this.context.currentTime;
    g.cancelScheduledValues(now);
    g.setTargetAtTime(0.25, now, 0.05);
    g.setTargetAtTime(1, now + seconds, 0.4);
  }
}
