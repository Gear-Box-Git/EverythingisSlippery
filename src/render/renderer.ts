import * as THREE from 'three';

/** How sharp the picture is. Auto starts sharp and eases off on a computer that can't keep up. */
export type Quality = 'auto' | 'sharp' | 'fast';

interface Shared {
  renderer: THREE.WebGLRenderer;
  sharpness: number;
  slow: number;
}
const shared = new WeakMap<HTMLCanvasElement, Shared>();
let quality: Quality = 'auto';

/** The one renderer of a canvas. Rooms come and go, but a browser only allows a few of these. */
export function sharedRenderer(canvas: HTMLCanvasElement): Shared {
  let s = shared.get(canvas);
  if (!s) {
    const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
    renderer.toneMapping = THREE.NeutralToneMapping;
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = THREE.PCFShadowMap;
    s = { renderer, sharpness: 1, slow: 0 };
    shared.set(canvas, s);
  }
  return s;
}

export function setQuality(q: Quality): void {
  quality = q;
}

export function pixelRatio(s: Shared): number {
  const most = Math.min(devicePixelRatio, 2);
  return quality === 'sharp' ? most : quality === 'fast' ? Math.min(1, most) * 0.75 : most * s.sharpness;
}

/** True when the picture should be drawn with fewer pixels from now on. */
export function tooSlow(s: Shared, dt: number): boolean {
  if (quality !== 'auto') return false;
  s.slow = Math.max(0, s.slow + (dt > 0.021 ? 1 : -0.5));
  if (s.slow < 60 || s.sharpness <= 0.5) return false;
  s.sharpness -= 0.15;
  s.slow = 0;
  return true;
}

/** Frees the memory of everything in a scene. */
export function disposeScene(scene: THREE.Scene): void {
  scene.traverse((o) => {
    (o as { dispose?: () => void }).dispose?.();
    const m = o as THREE.Mesh;
    m.geometry?.dispose();
    for (const mat of [m.material ?? []].flat()) {
      for (const v of Object.values(mat)) if (v instanceof THREE.Texture) v.dispose();
      mat.dispose();
    }
  });
  scene.environment?.dispose();
  scene.clear();
}
