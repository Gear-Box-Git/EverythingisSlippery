import type { Theme } from '../maps/map';

/** What people wear. Every room has its own, and staff wear theirs anywhere. */
export type Outfit = 'waiter' | 'chef' | 'office' | 'grocer' | 'thief' | 'guard' | 'bellhop';

export const OUTFIT_FOR: Readonly<Record<Theme, Outfit>> = {
  restaurant: 'waiter',
  supermarket: 'grocer',
  museum: 'thief',
  lobby: 'bellhop',
  office: 'office',
};

/** The one thing that makes them themselves. It stays with them in every outfit. */
export type Feature = 'tuft' | 'daisy' | 'curl' | 'sprout' | 'bow' | 'moustache' | 'tooth';

/** A face, as numbers that can be blended. 0 is relaxed unless it says otherwise. */
export interface Mood {
  /** Brows: above 0 is cross, below 0 is worried. */
  brow: number;
  browLift: number;
  /** One brow higher than the other. */
  browSkew: number;
  /** Upper lids: 0 open, 1 shut. */
  lid: number;
  /** 1 is normal. */
  eye: number;
  pupil: number;
  /** 1 is normal. */
  wide: number;
  open: number;
  /** Corners of the mouth, -1 to 1. */
  smile: number;
  squiggle: number;
  /** How much of the mouth the top and the bottom teeth fill. */
  teeth: number;
  grit: number;
}

const RELAXED: Mood = {
  brow: 0, browLift: 0, browSkew: 0, lid: 0, eye: 1, pupil: 1, wide: 1, open: 0, smile: 0.3, squiggle: 0, teeth: 0, grit: 0,
};
export const mood = (part: Partial<Mood>): Mood => ({ ...RELAXED, ...part });

export interface Look {
  name: string;
  /** A line for the choice screen. */
  title: string;
  /** For the scoreboard and the slide line. */
  colour: string;
  skin: number;
  sock: number;
  feature: Feature;
  /** Their face when nothing is going wrong yet. */
  rest: Mood;
  /** How lively they stand about. 1 is normal. */
  energy: number;
}

/** The first five are the original players. The game never needs more than five at once, so there is always a choice. */
export const LOOKS: readonly Look[] = [
  {
    name: 'Yellow', title: 'Falls over with great confidence', colour: '#ffbd2e', skin: 0xffbd1c, sock: 0xe8323c, feature: 'tuft', energy: 1.1,
    rest: mood({ brow: 0.12, browSkew: 0.5, open: 0.3, smile: 0.5, wide: 0.85 }),
  },
  {
    name: 'Pink', title: 'Small flower, enormous shove', colour: '#ff6cab', skin: 0xff5a9e, sock: 0x3556e8, feature: 'daisy', energy: 1,
    rest: mood({ brow: 0.42, browLift: -0.012, open: 0.32, smile: 0.45, wide: 1.1, teeth: 0.8 }),
  },
  {
    name: 'Blue', title: 'Cooks fast, stops never', colour: '#3f93ff', skin: 0x2b7ff0, sock: 0xff7a2e, feature: 'curl', energy: 1.3,
    rest: mood({ brow: -0.3, browLift: 0.015, eye: 1.05, pupil: 0.9, open: 0.28, smile: -0.1, wide: 0.6 }),
  },
  {
    name: 'Green', title: 'Still growing, mostly sideways', colour: '#4fcf63', skin: 0x33c04d, sock: 0xffa928, feature: 'sprout', energy: 0.8,
    rest: mood({ brow: -0.15, browLift: 0.02, pupil: 1.1, open: 0.55, smile: 0.9, wide: 1.15, teeth: 0.7 }),
  },
  {
    name: 'Purple', title: 'Overdressed for every crash', colour: '#9a6bff', skin: 0x8250f2, sock: 0xffc72e, feature: 'bow', energy: 0.7,
    rest: mood({ brow: 0.05, browLift: 0.02, browSkew: -0.4, lid: 0.32, smile: 0.35, wide: 0.75 }),
  },
  {
    name: 'Orange', title: 'The moustache does the steering', colour: '#ff8a3c', skin: 0xff7420, sock: 0x3f63f0, feature: 'moustache', energy: 0.8,
    rest: mood({ brow: 0.5, browLift: -0.02, lid: 0.12, smile: -0.4, wide: 0.7 }),
  },
  {
    name: 'Teal', title: 'One tooth, no brakes', colour: '#1fc9bb', skin: 0x14bdb0, sock: 0xff4f7d, feature: 'tooth', energy: 1.4,
    rest: mood({ brow: -0.25, browLift: 0.03, eye: 1.04, open: 0.6, smile: 0.95, wide: 1.2 }),
  },
];

/** What someone really wears. Blue owns the kitchen, so among waiters Blue is the chef. */
export const outfitOf = (look: Look, outfit: Outfit): Outfit => (outfit === 'waiter' && look.name === 'Blue' ? 'chef' : outfit);
