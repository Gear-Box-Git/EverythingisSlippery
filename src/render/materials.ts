import * as THREE from 'three';

const cache = new Map<string, THREE.MeshPhysicalMaterial>();

/** The glossy toy plastic that everything in the game is made of. */
export function gloss(color: number, roughness = 0.38, clearcoat = 0.5): THREE.MeshPhysicalMaterial {
  const key = `${color}/${roughness}/${clearcoat}`;
  let m = cache.get(key);
  if (!m) {
    m = new THREE.MeshPhysicalMaterial({ color, roughness, clearcoat, clearcoatRoughness: 0.2 });
    cache.set(key, m);
  }
  return m;
}

export const metal = (color = 0xd8dde2, roughness = 0.22) => {
  const key = `metal/${color}/${roughness}`;
  let m = cache.get(key);
  if (!m) {
    m = new THREE.MeshPhysicalMaterial({ color, roughness, metalness: 0.95 });
    cache.set(key, m);
  }
  return m;
};

export function mesh(
  geometry: THREE.BufferGeometry,
  material: THREE.Material,
  x = 0,
  y = 0,
  z = 0,
  shadows = true,
): THREE.Mesh {
  const m = new THREE.Mesh(geometry, material);
  m.position.set(x, y, z);
  m.castShadow = shadows;
  m.receiveShadow = shadows;
  return m;
}

export function canvasTexture(w: number, h: number, draw: (c: CanvasRenderingContext2D) => void): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  draw(canvas.getContext('2d')!);
  const t = new THREE.CanvasTexture(canvas);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 8;
  return t;
}
