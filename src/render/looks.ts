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

/** The five players. Outfits come from the concept pictures. */
export interface Look {
  name: string;
  /** For the scoreboard and the slide line. */
  colour: string;
  skin: number;
  trousers: number;
  hands: number;
  sock: number;
  hat: 'tuft' | 'flower' | 'chef' | 'none';
  neck: 'bow' | 'tie' | 'scarf';
}

export const LOOKS: readonly Look[] = [
  { name: 'Yellow', colour: '#ffbd2e', skin: 0xffb21c, trousers: 0x1f1a26, hands: 0xffffff, sock: 0xe8323c, hat: 'tuft', neck: 'bow' },
  { name: 'Pink', colour: '#ff6cab', skin: 0xff5a9e, trousers: 0x1f1a26, hands: 0xffffff, sock: 0x3556e8, hat: 'flower', neck: 'bow' },
  { name: 'Blue', colour: '#3f93ff', skin: 0x2b7ff0, trousers: 0xffffff, hands: 0x2b7ff0, sock: 0xff7a2e, hat: 'chef', neck: 'scarf' },
  { name: 'Green', colour: '#4fcf63', skin: 0x33c04d, trousers: 0xffffff, hands: 0x33c04d, sock: 0xffa928, hat: 'none', neck: 'tie' },
  { name: 'Purple', colour: '#9a6bff', skin: 0x8250f2, trousers: 0xffffff, hands: 0x8250f2, sock: 0xffb52e, hat: 'flower', neck: 'tie' },
];
