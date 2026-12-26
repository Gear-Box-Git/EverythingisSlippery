import * as THREE from 'three';
import { Reflector } from 'three/addons/objects/Reflector.js';
import { canvasTexture, gloss, mesh } from '../materials';

/** The light in a room. */
export interface RoomLight {
  /** Light from above, light bounced off the floor, and how much of both. */
  sky: number;
  bounce: number;
  fill: number;
  sun: number;
  sunStrength: number;
  /** Where the sun stands, from the middle of the room. */
  from: [number, number, number];
  /** How strongly glossy things mirror the room. */
  shine: number;
  exposure: number;
}

export interface Room {
  object: THREE.Group;
  background: number;
  light: RoomLight;
  /** For fittings that move or flicker. */
  update?(time: number, dt: number): void;
}

export const DAYLIGHT: RoomLight = {
  sky: 0xfff4e6,
  bounce: 0xffc9a8,
  fill: 0.9,
  sun: 0xfff1dc,
  sunStrength: 2.3,
  from: [5, 13, 7],
  shine: 0.55,
  exposure: 1.02,
};

export const WALL_H = 3.1;

export interface FloorStyle {
  /** The two tile colours, as CSS colours. */
  a: string;
  b: string;
  grout: string;
  /** Side of a tile in metres. */
  tile?: number;
  /** 0 is a perfect mirror and 1 hides the reflection. */
  cover?: number;
}

/** Freshly waxed tiles: a mirror underneath, seen through a checked floor. The corner is at 0, 0. */
export function waxFloor(width: number, depth: number, style: FloorStyle): THREE.Group {
  const { a, b, grout, tile = 1, cover = 0.84 } = style;
  const tiles = canvasTexture(1024, 1024, (c) => {
    for (let y = 0; y < 2; y++)
      for (let x = 0; x < 2; x++) {
        c.fillStyle = (x + y) % 2 ? b : a;
        c.fillRect(x * 512, y * 512, 512, 512);
      }
    c.strokeStyle = grout;
    c.lineWidth = 5;
    for (const k of [0, 512, 1024]) {
      c.strokeRect(k, -9, 0, 1050);
      c.strokeRect(-9, k, 1050, 0);
    }
  });
  tiles.wrapS = tiles.wrapT = THREE.RepeatWrapping;
  tiles.repeat.set(width / (tile * 2), depth / (tile * 2));
  const wax = new THREE.MeshPhysicalMaterial({
    map: tiles,
    roughness: 0.3,
    clearcoat: 0.35,
    clearcoatRoughness: 0.15,
    transparent: true,
    opacity: cover,
  });
  const top = mesh(new THREE.PlaneGeometry(width, depth), wax, width / 2, 0, depth / 2);
  top.rotation.x = -Math.PI / 2;
  top.castShadow = false;
  top.renderOrder = -2;
  const mirror = new Reflector(new THREE.PlaneGeometry(width, depth), {
    textureWidth: 1024,
    textureHeight: 640,
    multisample: 0,
    clipBias: 0.002,
  });
  mirror.rotation.x = -Math.PI / 2;
  mirror.position.set(width / 2, -0.004, depth / 2);
  return new THREE.Group().add(mirror, top);
}

/** The thick edge that shows the room is a cutaway model. */
export function kerb(width: number, depth: number, colour: number): THREE.Group {
  const dark = gloss(colour, 0.5);
  return new THREE.Group().add(
    mesh(new THREE.BoxGeometry(width + 0.7, 0.5, 0.35), dark, width / 2, -0.17, depth + 0.175),
    mesh(new THREE.BoxGeometry(0.35, 0.5, depth), dark, -0.175, -0.26, depth / 2),
    mesh(new THREE.BoxGeometry(0.35, 0.5, depth), dark, width + 0.175, -0.26, depth / 2),
  );
}
