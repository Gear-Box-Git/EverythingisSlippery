import * as THREE from 'three';
import type { Look } from '../looks';
import { Ball, Ring, compact, gloss, group, mesh } from '../materials';
import type { Band } from './limb';

/** Hands, feet and socks. */

export const SOCK_STOPS = [0.34, 0.47, 0.6, 0.73, 0.86, 1] as const;

/** Bare leg, then a fat striped sock. */
export function sockBands(look: Look): Band[] {
  return SOCK_STOPS.map((to, i) => ({ to, colour: i === 0 ? look.skin : i % 2 ? 0xffffff : look.sock, fat: i === 0 ? 1 : i === 1 ? 1.24 : 1.13 }));
}
export const GRIPPY = 0xa6ec1c;
const RUBBER = 0x6d7480;
export const grippyBands: readonly Band[] = SOCK_STOPS.map((to, i) => ({ to, colour: i === 0 ? GRIPPY : i % 2 ? GRIPPY : 0x7cc70e, fat: 1.24 }));

export function hand(colour: number, cuff: THREE.Material | null): THREE.Object3D {
  const g = group(mesh(new Ball(0.112, 20, 14), gloss(colour, 0.3, 0.7)));
  if (cuff) {
    const ring = mesh(new Ring(0.068, 0.024, 8, 20), cuff, 0, -0.098, 0);
    ring.rotation.x = Math.PI / 2;
    g.add(ring);
  }
  return compact(g);
}

/** A foot points along z. Its origin is where the leg goes in. */
function shoe(sole: THREE.Material, toe: THREE.Material): THREE.Group {
  const main = mesh(new Ball(0.105, 20, 14), sole, 0, 0.018, 0.055);
  main.scale.set(1, 0.8, 1.6);
  const tip = mesh(new Ball(0.08, 20, 12), toe, 0, 0.012, 0.163);
  tip.scale.set(1.02, 0.86, 0.84);
  return group(main, tip);
}

export const sockFoot = (look: Look) => compact(shoe(gloss(0xffffff, 0.5, 0.3), gloss(look.sock, 0.5, 0.3)));

export function bareFoot(look: Look): THREE.Object3D {
  const skin = gloss(look.skin, 0.3, 0.7);
  const g = group();
  const main = mesh(new Ball(0.1, 20, 14), skin, 0, 0.008, 0.05);
  main.scale.set(0.95, 0.66, 1.4);
  g.add(main);
  const nail = gloss(new THREE.Color(look.skin).lerp(new THREE.Color(0xffffff), 0.6).getHex(), 0.3, 0.7);
  for (let i = 0; i < 4; i++) {
    const size = 0.042 - i * 0.005;
    const x = -0.062 + i * 0.043;
    const z = 0.185 - (i - 0.8) ** 2 * 0.007;
    const n = mesh(new Ball(size * 0.55, 8, 6), nail, x, 0.012 + size * 0.6, z + size * 0.5, false);
    n.scale.y = 0.5;
    g.add(mesh(new Ball(size, 12, 8), skin, x, 0, z), n);
  }
  return compact(g);
}

/** The lime sock with rubber dots: the only thing in the building that grips. */
export function grippyFoot(): THREE.Object3D {
  const g = shoe(gloss(GRIPPY, 0.5, 0.3), gloss(GRIPPY, 0.5, 0.3));
  g.scale.setScalar(1.1);
  const rubber = gloss(RUBBER, 0.6, 0.2);
  // Dots all over: most lie underneath, but some show from above.
  for (let row = 0; row < 4; row++)
    for (let i = 0; i < 7; i++) {
      const a = ((i + (row % 2) * 0.5) / 7) * Math.PI * 2;
      const z = -0.03 + row * 0.056;
      const k = Math.sqrt(Math.max(0, 1 - ((z - 0.055) / 0.16) ** 2));
      const dot = mesh(new Ball(0.021, 8, 6), rubber, Math.cos(a) * 0.1 * k, 0.018 + Math.sin(a) * 0.08 * k, z, false);
      g.add(dot);
    }
  return compact(group(g));
}
