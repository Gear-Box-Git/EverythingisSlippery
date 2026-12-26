import type * as THREE from 'three';
import type { Body } from '../../sim/world';

/**
 * Makes the model for a body. It stands on y = 0. The simulation's x is the
 * model's x, and its y is the model's z.
 */
export type Builder = (b: Body) => THREE.Object3D;

/** Models with parts that move by themselves put this in `userData.animate`. `speed` is how fast the body goes. */
export type Animate = (time: number, dt: number, speed: number) => void;
