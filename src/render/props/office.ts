import { box, gloss, group, mesh } from '../materials';
import type { Builder } from './builder';

const block: Builder = (b) => group(mesh(box(b.hx * 2, b.h, b.hy * 2), gloss(0xff00ff), 0, b.h / 2, 0));

export const officeProps = {
  desk: block,
  officeChair: block,
  computer: block,
  mug: block,
  paperStack: block,
  bin: block,
  filingCabinet: block,
  waterCooler: block,
  copier: block,
  cardboardBox: block,
} satisfies Record<string, Builder>;
