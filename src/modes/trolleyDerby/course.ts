import { SHOP } from '../../maps/supermarket';

/**
 * The race is a loop. Each lap goes through the gate, round the right-hand end,
 * back along either of the other aisles and round the left-hand end.
 */
export const LAPS = 2;

const FRONT = (SHOP.frontShelf + SHOP.depth) / 2;
const MIDDLE = (SHOP.backShelf + SHOP.frontShelf) / 2;
const RIGHT = (SHOP.shelfRight + SHOP.width) / 2;
const LEFT = SHOP.shelfLeft / 2;
const inFront = (y: number) => y > SHOP.frontShelf;

/** The gate, then the right-hand end, then the left-hand end, and so on. The last leg ends at the gate. */
export const LEGS = LAPS * 3 + 1;

const TO_RIGHT = RIGHT - SHOP.gate + (FRONT - MIDDLE);
const TO_LEFT = RIGHT - LEFT;
const TO_GATE = FRONT - MIDDLE + (SHOP.gate - LEFT);
const LAP = TO_RIGHT + TO_LEFT + TO_GATE;

/** Whether someone at (x, y) has done what this leg asks. */
export function reached(leg: number, x: number, y: number): boolean {
  switch (leg % 3) {
    case 0:
      return inFront(y) && x >= SHOP.gate;
    case 1:
      return !inFront(y) && x >= SHOP.shelfRight;
    default:
      return !inFront(y) && x <= SHOP.shelfLeft;
  }
}

/** Metres still to go along the aisles, from (x, y) on this leg. */
export function metresToGo(leg: number, x: number, y: number): number {
  const left = LEGS - 1 - leg;
  if (left < 0) return 0;
  const front = inFront(y);
  switch (leg % 3) {
    case 0: {
      const here = front ? Math.max(0, SHOP.gate - x) : Math.abs(x - LEFT) + Math.abs(FRONT - y) + SHOP.gate - LEFT;
      return here + (left / 3) * LAP;
    }
    case 1: {
      const here = front ? Math.abs(RIGHT - x) + (y - MIDDLE) : Math.max(0, RIGHT - x);
      return here + TO_LEFT + TO_GATE + ((left - 2) / 3) * LAP;
    }
    default: {
      const here = front ? Math.abs(RIGHT - x) + (y - MIDDLE) + TO_LEFT : Math.max(0, x - LEFT);
      return here + TO_GATE + ((left - 1) / 3) * LAP;
    }
  }
}
