import { box, gloss, group, mesh } from '../materials';
import type { Builder } from './builder';

const block: Builder = (b) => group(mesh(box(b.hx * 2, b.h, b.hy * 2), gloss(0xff00ff), 0, b.h / 2, 0));

export const supermarketProps = {
  trolley: block,
  shelf: block,
  shelfEnd: block,
  freezer: block,
  checkout: block,
  crate: block,
  can: block,
  cereal: block,
  milk: block,
  melon: block,
  bread: block,
  looRoll: block,
} satisfies Record<string, Builder>;
