import * as THREE from 'three';
import { DAYLIGHT, type Room, kerb, waxFloor } from './parts';

/** Walls, floor and fittings of the museum. Nothing here can be bumped into. */
export function buildMuseum(width: number, depth: number): Room {
  const object = new THREE.Group();
  object.add(waxFloor(width, depth, { a: '#d9d2f5', b: '#2b2391', grout: 'rgba(60,40,60,.15)' }), kerb(width, depth, 0x2a1c26));
  return { object, background: 0x2a1c26, light: DAYLIGHT };
}
