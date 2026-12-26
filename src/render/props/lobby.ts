import { box, gloss, group, mesh } from '../materials';
import type { Builder } from './builder';

const block: Builder = (b) => group(mesh(box(b.hx * 2, b.h, b.hy * 2), gloss(0xff00ff), 0, b.h / 2, 0));

export const lobbyProps = {
  fountain: block,
  receptionDesk: block,
  luggageCart: block,
  suitcase: block,
  suitcaseSmall: block,
  hatBox: block,
  sofa: block,
  armchair: block,
  floorLamp: block,
  palm: block,
  deskBell: block,
} satisfies Record<string, Builder>;
