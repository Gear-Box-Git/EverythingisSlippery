import musicList from './music.json';
import soundList from './sfx.json';

/** Every recorded sound. tools/audio builds the files and these two lists. */
export type SoundId = keyof typeof soundList;
export type TrackId = keyof typeof musicList;

export type Group = 'effects' | 'voices' | 'ambience' | 'interface';
export interface Loop {
  start: number;
  end: number;
}
export interface Sound {
  files: string[];
  group: Group;
  loop?: Loop;
}
export interface Track {
  title: string;
  main: string;
  /** Joins the main part late in a round, or during an alarm. The same length, so the two stay together. */
  rush?: string;
  loop: Loop;
}

export const SOUNDS = soundList as unknown as Readonly<Record<SoundId, Sound>>;
export const TRACKS = musicList as Readonly<Record<TrackId, Track>>;
