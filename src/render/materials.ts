import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

const cache = new Map<string, THREE.MeshPhysicalMaterial>();

/** The glossy toy plastic that everything in the game is made of. */
export function gloss(color: number, roughness = 0.38, clearcoat = 0.5): THREE.MeshPhysicalMaterial {
  const key = `${color}/${roughness}/${clearcoat}`;
  let m = cache.get(key);
  if (!m) {
    m = new THREE.MeshPhysicalMaterial({ color, roughness, clearcoat, clearcoatRoughness: 0.2 });
    m.userData.finish = true;
    cache.set(key, m);
  }
  return m;
}

export const metal = (color = 0xd8dde2, roughness = 0.22) => {
  const key = `metal/${color}/${roughness}`;
  let m = cache.get(key);
  if (!m) {
    m = new THREE.MeshPhysicalMaterial({ color, roughness, metalness: 0.95 });
    m.userData.finish = true;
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

// Short names for the shapes that models are built from.
export const { SphereGeometry: Ball, CylinderGeometry: Cylinder, TorusGeometry: Ring, CapsuleGeometry: Pill } = THREE;
export const box = (x: number, y: number, z: number, r = 0.03) => new RoundedBoxGeometry(x, y, z, 3, Math.min(r, x / 2, y / 2, z / 2));
export const group = (...parts: THREE.Object3D[]) => (parts.length ? new THREE.Group().add(...parts) : new THREE.Group());

/** Spins an outline of [radius, height] points round the upright axis. */
export const lathe = (points: [number, number][], segments = 32) =>
  new THREE.LatheGeometry(
    points.map(([x, y]) => new THREE.Vector2(x, y)),
    segments,
  );

/** A round pipe through some points. */
export const tube = (points: [number, number, number][], radius: number, steps = points.length * 8, sides = 8, closed = false) =>
  new THREE.TubeGeometry(new THREE.CatmullRomCurve3(points.map((p) => new THREE.Vector3(...p)), closed), steps, radius, sides, closed);

/** Mark a part that will move or change by itself, so that `compact` leaves it alone. */
export function moving<T extends THREE.Object3D>(o: T, name: string): T {
  o.name = name;
  o.userData.moving = true;
  return o;
}

const painted = new Map<string, THREE.MeshPhysicalMaterial>();

/** The same finish with its colour moved into the vertices, so that differently coloured parts can be one mesh. */
function paintable(m: THREE.Material): m is THREE.MeshPhysicalMaterial {
  return (
    m instanceof THREE.MeshPhysicalMaterial &&
    m.userData.finish &&
    !m.map && !m.transparent && !m.vertexColors && m.emissive.getHex() === 0
  );
}

/**
 * Joins the still parts of a model into as few meshes as possible. A model of
 * fifty parts would otherwise cost fifty draw calls, three times over (picture,
 * shadow and reflection). Call it once, on the finished model.
 */
export function compact(model: THREE.Object3D): THREE.Object3D {
  model.updateMatrixWorld(true);
  const home = model.matrixWorld.clone().invert();
  const batches = new Map<string, { material: THREE.Material; parts: THREE.BufferGeometry[]; cast: boolean; receive: boolean; order: number }>();
  const done: THREE.Mesh[] = [];
  const visit = (o: THREE.Object3D) => {
    if (o !== model && (o.userData.moving || !o.visible)) return;
    o.children.forEach(visit);
    if (!(o instanceof THREE.Mesh) || o instanceof THREE.InstancedMesh || o instanceof THREE.SkinnedMesh || Array.isArray(o.material)) return;
    // Lights and other things hung on a mesh would be lost with it.
    if (o === model || o.children.some((c) => !(c instanceof THREE.Mesh)) || Object.getPrototypeOf(o) !== THREE.Mesh.prototype) return;
    const material = o.material as THREE.Material;
    const paint = paintable(material);
    const finish = paint ? `${material.roughness}/${material.clearcoat}/${material.metalness}/${material.side}` : material.uuid;
    const key = `${finish}/${o.castShadow}/${o.receiveShadow}/${o.renderOrder}`;
    let batch = batches.get(key);
    if (!batch) {
      let shared: THREE.Material = material;
      if (paint) {
        let p = painted.get(finish);
        if (!p) {
          p = material.clone();
          p.color.set(0xffffff);
          p.vertexColors = true;
          painted.set(finish, p);
        }
        shared = p;
      }
      batch = { material: shared, parts: [], cast: o.castShadow, receive: o.receiveShadow, order: o.renderOrder };
      batches.set(key, batch);
    }
    const source = o.geometry as THREE.BufferGeometry;
    const g = new THREE.BufferGeometry();
    const flat = source.index ? source.toNonIndexed() : source.clone();
    const count = flat.attributes.position.count;
    for (const name of ['position', 'normal', 'uv'] as const)
      g.setAttribute(name, flat.attributes[name] ?? new THREE.BufferAttribute(new Float32Array(count * (name === 'uv' ? 2 : 3)), name === 'uv' ? 2 : 3));
    if (paint) {
      const { r, g: green, b } = material.color;
      const colours = new Float32Array(count * 3);
      for (let i = 0; i < count; i++) colours.set([r, green, b], i * 3);
      g.setAttribute('color', new THREE.BufferAttribute(colours, 3));
    }
    const matrix = new THREE.Matrix4().multiplyMatrices(home, o.matrixWorld);
    g.applyMatrix4(matrix);
    if (matrix.determinant() < 0) {
      // A mirrored part comes out inside out, so turn its triangles round.
      for (const a of Object.values(g.attributes) as THREE.BufferAttribute[])
        for (let i = 0; i < count; i += 3)
          for (let k = 0; k < a.itemSize; k++) {
            const from = (i + 1) * a.itemSize + k;
            const to = (i + 2) * a.itemSize + k;
            [a.array[from], a.array[to]] = [a.array[to], a.array[from]];
          }
    }
    batch.parts.push(g);
    done.push(o);
  };
  visit(model);
  for (const o of done) {
    // Moving parts can hang on a still one; keep them where they are.
    for (const c of [...o.children]) if (c.userData.moving) model.attach(c);
    o.removeFromParent();
  }
  for (const b of batches.values()) {
    const m = new THREE.Mesh(mergeGeometries(b.parts), b.material);
    m.castShadow = b.cast;
    m.receiveShadow = b.receive;
    m.renderOrder = b.order;
    model.add(m);
    b.parts.forEach((g) => g.dispose());
  }
  return model;
}
