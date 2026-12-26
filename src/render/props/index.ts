import * as THREE from 'three';
import type { Theme } from '../../maps/map';
import type { Kind } from '../../sim/kinds';
import type { Body } from '../../sim/world';
import { compact } from '../materials';
import type { Builder } from './builder';
import { lobbyProps } from './lobby';
import { museumProps } from './museum';
import { officeColumn, officeProps } from './office';
import { restaurantProps } from './restaurant';
import { sharedProps } from './shared';
import { supermarketProps } from './supermarket';

/** Players and walls have their own files, and the guard is drawn by src/ui/modes/nightShift.ts. */
const MODELS: Record<Exclude<Kind, 'player' | 'wall' | 'guard'>, Builder> = {
  ...sharedProps,
  ...restaurantProps,
  ...supermarketProps,
  ...museumProps,
  ...lobbyProps,
  ...officeProps,
};

/** A few things are painted to suit the room they stand in. */
const REPAINTED: Partial<Record<Theme, Partial<Record<Kind, Builder>>>> = {
  office: { column: officeColumn },
};

export function modelFor(b: Body, theme?: Theme): THREE.Object3D | null {
  if (b.kind === 'player' || b.kind === 'wall' || b.kind === 'guard') return null;
  const build = (theme && REPAINTED[theme]?.[b.kind]) ?? MODELS[b.kind];
  return compact(build(b));
}
