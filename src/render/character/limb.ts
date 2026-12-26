import * as THREE from 'three';

const V = THREE.Vector3;
const SIDES = 14;
const COS = Array.from({ length: SIDES + 1 }, (_, i) => Math.cos((i / SIDES) * Math.PI * 2));
const SIN = Array.from({ length: SIDES + 1 }, (_, i) => Math.sin((i / SIDES) * Math.PI * 2));

/** A stretch of an arm or a leg in one colour. `to` runs from 0 (body) to 1 (hand or foot). */
export interface Band {
  to: number;
  colour: number;
  /** Thickness compared with the limb, for cuffs. */
  fat?: number;
}

/**
 * A pair of bendy arms or legs in one mesh. Stripes are coloured rings rather
 * than a picture, so their edges stay sharp at any distance.
 */
export class Limbs {
  readonly mesh: THREE.Mesh;
  /** Where along the limb each ring sits. Two rings share a place where the colour changes. */
  private readonly rings: number[] = [];
  private readonly fat: Float32Array[];
  private readonly position: THREE.BufferAttribute;
  private readonly normal: THREE.BufferAttribute;
  private readonly colour: THREE.BufferAttribute;
  /** Which way each limb points where it ends. */
  readonly ends = [new V(0, -1, 0), new V(0, -1, 0)];

  /** `stops` are the places where any of the styles changes colour. */
  constructor(
    material: THREE.Material,
    private readonly thick: number,
    private readonly thin: number,
    stops: readonly number[],
  ) {
    let from = 0;
    for (const to of stops) {
      const n = Math.max(1, Math.ceil((to - from) / 0.11));
      for (let i = 0; i <= n; i++) this.rings.push(from + ((to - from) * i) / n);
      from = to;
    }
    const rows = this.rings.length;
    const count = 2 * rows * (SIDES + 1);
    this.fat = [new Float32Array(rows).fill(1), new Float32Array(rows).fill(1)];
    const attribute = () => new THREE.BufferAttribute(new Float32Array(count * 3), 3);
    this.position = attribute();
    this.normal = attribute();
    this.colour = attribute();
    const index: number[] = [];
    for (let l = 0; l < 2; l++)
      for (let r = 0; r < rows - 1; r++)
        for (let s = 0; s < SIDES; s++) {
          const i = (l * rows + r) * (SIDES + 1) + s;
          index.push(i, i + 1, i + SIDES + 1, i + 1, i + SIDES + 2, i + SIDES + 1);
        }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', this.position);
    g.setAttribute('normal', this.normal);
    g.setAttribute('color', this.colour);
    g.setIndex(index);
    this.mesh = new THREE.Mesh(g, material);
    this.mesh.castShadow = this.mesh.receiveShadow = true;
    // The shape changes every frame, so its bounds are never right.
    this.mesh.frustumCulled = false;
  }

  /** Dresses one limb. */
  paint(limb: number, bands: readonly Band[]): void {
    const c = new THREE.Color();
    const rows = this.rings.length;
    for (let r = 0; r < rows; r++) {
      // Of two rings in one place, the first ends a band and the second starts the next.
      const starts = r > 0 && this.rings[r - 1] === this.rings[r];
      const at = this.rings[r] + (starts ? 1e-4 : -1e-4);
      const band = bands.find((b) => at < b.to) ?? bands[bands.length - 1];
      c.set(band.colour);
      this.fat[limb][r] = band.fat ?? 1;
      for (let s = 0; s <= SIDES; s++) this.colour.setXYZ((limb * rows + r) * (SIDES + 1) + s, c.r, c.g, c.b);
    }
    this.colour.needsUpdate = true;
  }

  private static readonly u = new V();
  private static readonly v = new V();
  private static readonly t = new V();

  /** Bends one limb from `a` to `b`, pulled towards `bend`. `slim` thins it, for when it stretches. */
  set(limb: number, a: THREE.Vector3, bend: THREE.Vector3, b: THREE.Vector3, slim = 1): void {
    const { u, v, t } = Limbs;
    const rows = this.rings.length;
    const pos = this.position.array;
    const nor = this.normal.array;
    let i = limb * rows * (SIDES + 1) * 3;
    // One steady sideways direction, carried along the limb, so that it never twists.
    t.subVectors(b, a);
    u.set(0, 0, 1);
    if (Math.abs(t.z) > 0.8 * t.length()) u.set(1, 0, 0);
    for (let r = 0; r < rows; r++) {
      const k = this.rings[r];
      const q = 1 - k;
      const px = a.x * q * q + bend.x * 2 * q * k + b.x * k * k;
      const py = a.y * q * q + bend.y * 2 * q * k + b.y * k * k;
      const pz = a.z * q * q + bend.z * 2 * q * k + b.z * k * k;
      t.set(0, 0, 0).addScaledVector(a, -q).addScaledVector(bend, q - k).addScaledVector(b, k).normalize();
      u.addScaledVector(t, -u.dot(t)).normalize();
      v.crossVectors(t, u);
      const radius = (this.thick * q + this.thin * k) * this.fat[limb][r] * slim;
      for (let s = 0; s <= SIDES; s++, i += 3) {
        const c = COS[s];
        const d = SIN[s];
        const nx = u.x * c + v.x * d;
        const ny = u.y * c + v.y * d;
        const nz = u.z * c + v.z * d;
        nor[i] = nx;
        nor[i + 1] = ny;
        nor[i + 2] = nz;
        pos[i] = px + nx * radius;
        pos[i + 1] = py + ny * radius;
        pos[i + 2] = pz + nz * radius;
      }
    }
    // Seen from a little way back, so that a cuff lines up with a tight bend too.
    this.ends[limb].copy(b).multiplyScalar(0.51).addScaledVector(a, -0.09).addScaledVector(bend, -0.42).normalize();
    this.position.needsUpdate = this.normal.needsUpdate = true;
  }
}

/** A point on a spring. This is where all the wobble comes from. */
export class Springy {
  readonly at = new V();
  private readonly speed = new V();
  private fresh = true;

  follow(goal: THREE.Vector3, dt: number, stiffness: number, damping: number): void {
    if (this.fresh) {
      this.at.copy(goal);
      this.fresh = false;
      return;
    }
    // Small steps keep a stiff spring steady at a low frame rate.
    const steps = Math.max(1, Math.ceil(dt / 0.008));
    const h = dt / steps;
    for (let i = 0; i < steps; i++) {
      this.speed.x += ((goal.x - this.at.x) * stiffness - this.speed.x * damping) * h;
      this.speed.y += ((goal.y - this.at.y) * stiffness - this.speed.y * damping) * h;
      this.speed.z += ((goal.z - this.at.z) * stiffness - this.speed.z * damping) * h;
      this.at.addScaledVector(this.speed, h);
    }
  }

  kick(x: number, y: number, z: number): void {
    this.speed.x += x;
    this.speed.y += y;
    this.speed.z += z;
  }
}
