import * as THREE from 'three';

const MAX = 260;

interface Bit {
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  size: number;
  life: number;
  age: number;
  fall: number;
}

/** Puffs, splashes and droplets. Only for looks. */
export class Effects {
  readonly object: THREE.InstancedMesh;
  private readonly bits: (Bit | null)[] = Array.from({ length: MAX }, () => null);
  private next = 0;
  private readonly m = new THREE.Matrix4();
  private readonly colour = new THREE.Color();

  constructor() {
    const material = new THREE.MeshPhysicalMaterial({ roughness: 0.4, clearcoat: 0.5, transparent: true, opacity: 0.9 });
    this.object = new THREE.InstancedMesh(new THREE.IcosahedronGeometry(1, 1), material, MAX);
    this.object.frustumCulled = false;
    this.m.makeScale(0, 0, 0);
    for (let i = 0; i < MAX; i++) {
      this.object.setMatrixAt(i, this.m);
      this.object.setColorAt(i, this.colour.set(0xffffff));
    }
  }

  burst(x: number, y: number, z: number, count: number, speed: number, colour: number, size = 0.07, fall = 2): void {
    for (let i = 0; i < count; i++) {
      const a = Math.random() * Math.PI * 2;
      const s = speed * (0.4 + Math.random() * 0.8);
      const k = this.next++ % MAX;
      this.bits[k] = {
        x,
        y,
        z,
        vx: Math.cos(a) * s,
        vy: (0.3 + Math.random()) * speed * 0.7,
        vz: Math.sin(a) * s,
        size: size * (0.5 + Math.random()),
        life: 0.3 + Math.random() * 0.35,
        age: 0,
        fall,
      };
      this.object.setColorAt(k, this.colour.set(colour));
    }
    this.object.instanceColor!.needsUpdate = true;
  }

  /** A stream of foam from a point, along (dx, dz). */
  jet(x: number, y: number, z: number, dx: number, dz: number, colour: number): void {
    for (let i = 0; i < 2; i++) {
      const k = this.next++ % MAX;
      const s = 4.5 + Math.random() * 2;
      const side = (Math.random() - 0.5) * 1.3;
      this.bits[k] = {
        x,
        y,
        z,
        vx: dx * s - dz * side,
        vy: (Math.random() - 0.35) * 1.1,
        vz: dz * s + dx * side,
        size: 0.13 + Math.random() * 0.12,
        life: 0.35 + Math.random() * 0.2,
        age: 0,
        fall: 0,
      };
      this.object.setColorAt(k, this.colour.set(colour));
    }
    this.object.instanceColor!.needsUpdate = true;
  }

  update(dt: number): void {
    this.bits.forEach((b, i) => {
      if (!b) return;
      b.age += dt;
      const k = b.age / b.life;
      if (k >= 1) {
        this.bits[i] = null;
        this.m.makeScale(0, 0, 0);
      } else {
        b.vy -= b.fall * dt * 4;
        b.x += b.vx * dt;
        b.y = Math.max(0.03, b.y + b.vy * dt);
        b.z += b.vz * dt;
        const r = b.size * Math.sin(Math.PI * Math.min(1, k * 0.85 + 0.2));
        this.m.makeScale(r, r, r);
        this.m.setPosition(b.x, b.y, b.z);
      }
      this.object.setMatrixAt(i, this.m);
    });
    this.object.instanceMatrix.needsUpdate = true;
  }
}
