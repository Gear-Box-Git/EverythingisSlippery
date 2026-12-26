import { TRACKS, type TrackId } from './library';
import type { Mixer } from './mixer';

const FADE = 0.5;

interface Playing {
  track: TrackId;
  out: GainNode;
  rush: GainNode;
  sources: AudioBufferSourceNode[];
}

/** Plays one tune at a time, and fades between them. */
export class Jukebox {
  private wanted: TrackId | null = null;
  private now: Playing | null = null;
  private rushLevel = 0;
  private turn = 0;

  constructor(private readonly mixer: Mixer) {}

  /** Changes the tune. Asking for the one that is already on does nothing, and null fades to silence. */
  async change(track: TrackId | null): Promise<void> {
    if (track === this.wanted) return;
    this.wanted = track;
    const turn = ++this.turn;
    this.stop();
    if (!track) return;
    const { main, rush } = TRACKS[track];
    try {
      const buffers = await Promise.all([main, ...(rush ? [rush] : [])].map((f) => this.mixer.load(`music/${f}`)));
      if (turn === this.turn) this.start(track, buffers);
    } catch (e) {
      console.warn('A tune did not load.', e);
      if (turn === this.turn) this.wanted = null;
    }
  }

  /** Brings in the busier layer of the tune: 0 is off, 1 is full. */
  lift(level: number): void {
    if (Math.abs(level - this.rushLevel) < 0.01) return;
    this.rushLevel = level;
    this.now?.rush.gain.setTargetAtTime(level, this.mixer.context.currentTime, 0.35);
  }

  private start(track: TrackId, buffers: AudioBuffer[]): void {
    const c = this.mixer.context;
    const { start, end } = TRACKS[track].loop;
    const out = new GainNode(c, { gain: 0 });
    out.connect(this.mixer.musicDip);
    out.gain.setTargetAtTime(1, c.currentTime, FADE / 4);
    const rush = new GainNode(c, { gain: this.rushLevel });
    rush.connect(out);
    // Both layers start on the same sample and have the same length, so they never drift apart.
    const at = c.currentTime + 0.06;
    const sources = buffers.map((buffer, i) => {
      const s = new AudioBufferSourceNode(c, { buffer, loop: true, loopStart: start, loopEnd: end });
      s.connect(i ? rush : out);
      s.start(at, start);
      return s;
    });
    this.now = { track, out, rush, sources };
  }

  private stop(): void {
    const old = this.now;
    this.now = null;
    if (!old) return;
    const c = this.mixer.context;
    old.out.gain.cancelScheduledValues(c.currentTime);
    old.out.gain.setTargetAtTime(0, c.currentTime, FADE / 3);
    for (const s of old.sources) s.stop(c.currentTime + FADE * 2);
    old.sources[0].onended = () => old.out.disconnect();
  }
}
