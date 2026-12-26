import type { Kind } from '../sim/kinds';
import type { SoundId } from './library';

/** What a thing is made of, which decides how it sounds when it is hit. */
export type Material = 'wall' | 'wood' | 'metal' | 'ceramic' | 'glass' | 'soft' | 'can' | 'trolley' | 'food' | 'player';

const MATERIAL: Partial<Record<Kind, Material>> = {
  player: 'player', guard: 'player', wall: 'wall', counter: 'wood', sink: 'metal', column: 'wall', table: 'wood', chair: 'wood',
  plant: 'ceramic', sign: 'can', rug: 'soft', plate: 'ceramic', burger: 'food', cake: 'food', jelly: 'food',
  sock: 'soft', butterDish: 'ceramic', soap: 'can', honeyJar: 'glass',
  polisher: 'metal', grippySock: 'soft', extinguisher: 'metal', tray: 'metal', drink: 'glass',
  trolley: 'trolley', shelf: 'metal', shelfEnd: 'metal', freezer: 'metal', checkout: 'metal', crate: 'wood',
  can: 'can', cereal: 'soft', milk: 'soft', melon: 'food', bread: 'soft', looRoll: 'soft',
  pillar: 'wall', plinth: 'wall', goldenDuck: 'metal', vase: 'ceramic', bust: 'wall', armour: 'metal',
  glassCase: 'glass', bench: 'wood', ropePost: 'metal', laserPost: 'metal',
  fountain: 'wall', receptionDesk: 'wood', luggageCart: 'trolley', suitcase: 'soft', suitcaseSmall: 'soft',
  hatBox: 'soft', sofa: 'soft', armchair: 'soft', floorLamp: 'metal', palm: 'ceramic', deskBell: 'metal',
  desk: 'wood', officeChair: 'metal', computer: 'can', mug: 'ceramic', paperStack: 'soft', bin: 'can',
  filingCabinet: 'metal', waterCooler: 'can', copier: 'metal', cardboardBox: 'soft',
};

/** A new prop with no row here sounds like wood until it gets one. */
export const materialOf = (kind: Kind): Material => MATERIAL[kind] ?? 'wood';

export const HIT: Readonly<Record<Material, SoundId>> = {
  wall: 'hit-wall', wood: 'hit-wood', metal: 'hit-metal', ceramic: 'hit-ceramic', glass: 'hit-glass',
  soft: 'hit-soft', can: 'hit-can', trolley: 'hit-trolley', food: 'spill-food', player: 'bump-player',
};

/** When two things meet, the one further along this list is the one you hear. */
const RINGS: readonly Material[] = ['player', 'food', 'soft', 'wall', 'wood', 'can', 'metal', 'glass', 'ceramic', 'trolley'];

export function hitSound(a: Kind, b: Kind): SoundId {
  const [m, n] = [materialOf(a), materialOf(b)];
  return HIT[RINGS.indexOf(m) > RINGS.indexOf(n) ? m : n];
}
