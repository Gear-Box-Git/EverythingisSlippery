import * as THREE from 'three';
import type { Kind } from '../../sim/kinds';
import type { Body } from '../../sim/world';
import { compact } from '../materials';
import type { Builder } from './builder';
import { lobbyProps } from './lobby';
import { museumProps } from './museum';
import { officeProps } from './office';
import { restaurantProps } from './restaurant';
import { sharedProps } from './shared';
import { supermarketProps } from './supermarket';

/** Players and walls have their own files. */
const MODELS: Record<Exclude<Kind, 'player' | 'wall'>, Builder> = {
  ...sharedProps,
  ...restaurantProps,
  ...supermarketProps,
  ...museumProps,
  ...lobbyProps,
  ...officeProps,
};

export const modelFor = (b: Body): THREE.Object3D | null =>
  b.kind === 'player' || b.kind === 'wall' ? null : compact(MODELS[b.kind](b));
