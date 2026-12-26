import * as THREE from 'three';
import { gripPoint } from '../sim/moves';
import { type Body, type Player, Pose, type World } from '../sim/world';
import type { Look, Outfit } from './looks';
import { canvasTexture, gloss, mesh } from './materials';

/**
 * A bean in socks. The simulation only knows a sliding disc; everything
 * floppy here (lean, flailing hands, feet that lag behind) is worked out from
 * how that disc moves, and never feeds back into it.
 */

const V = THREE.Vector3;
const UP = new V(0, 1, 0);

/** A bendy arm or leg between two points in the room. */
class Limb {
  readonly mesh: THREE.Mesh;
  private static readonly RINGS = 11;
  private static readonly SIDES = 10;
  private readonly position: THREE.BufferAttribute;
  private readonly normal: THREE.BufferAttribute;

  constructor(
    material: THREE.Material,
    private readonly thick: number,
    private readonly thin: number,
  ) {
    const { RINGS, SIDES } = Limb;
    const g = new THREE.BufferGeometry();
    const count = RINGS * (SIDES + 1);
    this.position = new THREE.BufferAttribute(new Float32Array(count * 3), 3);
    this.normal = new THREE.BufferAttribute(new Float32Array(count * 3), 3);
    const uv = new Float32Array(count * 2);
    const index: number[] = [];
    for (let r = 0; r < RINGS; r++)
      for (let s = 0; s <= SIDES; s++) {
        const i = r * (SIDES + 1) + s;
        uv[i * 2] = s / SIDES;
        uv[i * 2 + 1] = r / (RINGS - 1);
        if (r < RINGS - 1 && s < SIDES) index.push(i, i + 1, i + SIDES + 1, i + 1, i + SIDES + 2, i + SIDES + 1);
      }
    g.setAttribute('position', this.position);
    g.setAttribute('normal', this.normal);
    g.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
    g.setIndex(index);
    this.mesh = new THREE.Mesh(g, material);
    this.mesh.castShadow = true;
    this.mesh.frustumCulled = false;
  }

  private static readonly p = new V();
  private static readonly t = new V();
  private static readonly u = new V();
  private static readonly v = new V();

  set(a: THREE.Vector3, bend: THREE.Vector3, b: THREE.Vector3): void {
    const { RINGS, SIDES, p, t, u, v } = Limb;
    for (let r = 0; r < RINGS; r++) {
      const k = r / (RINGS - 1);
      const q = 1 - k;
      p.set(0, 0, 0).addScaledVector(a, q * q).addScaledVector(bend, 2 * q * k).addScaledVector(b, k * k);
      t.set(0, 0, 0).addScaledVector(a, -q).addScaledVector(bend, q - k).addScaledVector(b, k).normalize();
      u.crossVectors(t, Math.abs(t.y) > 0.9 ? V_X : UP).normalize();
      v.crossVectors(t, u);
      const radius = this.thick * q + this.thin * k;
      for (let s = 0; s <= SIDES; s++) {
        const c = Math.cos((s / SIDES) * Math.PI * 2);
        const d = Math.sin((s / SIDES) * Math.PI * 2);
        const i = r * (SIDES + 1) + s;
        const nx = u.x * c + v.x * d;
        const ny = u.y * c + v.y * d;
        const nz = u.z * c + v.z * d;
        this.normal.setXYZ(i, nx, ny, nz);
        this.position.setXYZ(i, p.x + nx * radius, p.y + ny * radius, p.z + nz * radius);
      }
    }
    this.position.needsUpdate = this.normal.needsUpdate = true;
  }
}
const V_X = new V(1, 0, 0);

/** A point on a spring. This is where all the wobble comes from. */
class Springy {
  readonly at = new V();
  private readonly speed = new V();
  private fresh = true;
  constructor(
    private readonly stiffness: number,
    private readonly damping: number,
  ) {}
  follow(goal: THREE.Vector3, dt: number, stiffness = this.stiffness, damping = this.damping): void {
    if (this.fresh || this.at.distanceToSquared(goal) > 9) {
      this.at.copy(goal);
      this.speed.set(0, 0, 0);
      this.fresh = false;
      return;
    }
    // Small steps keep a stiff spring steady at a low frame rate.
    const steps = Math.ceil(dt / 0.008);
    const h = dt / steps;
    for (let i = 0; i < steps; i++) {
      this.speed.x += ((goal.x - this.at.x) * stiffness - this.speed.x * damping) * h;
      this.speed.y += ((goal.y - this.at.y) * stiffness - this.speed.y * damping) * h;
      this.speed.z += ((goal.z - this.at.z) * stiffness - this.speed.z * damping) * h;
      this.at.addScaledVector(this.speed, h);
    }
  }
  kick(x: number, y: number, z: number): void {
    this.speed.add(new V(x, y, z));
  }
}

const BODY_R = 0.36;
const HIP_Y = 0.42;

/** Half the outline of the bean, from the bottom up. */
function beanOutline(from: number, to: number, grow = 0): THREE.Vector2[] {
  const points: THREE.Vector2[] = [];
  const low = 0.34;
  const high = 0.78;
  for (let i = 0; i <= 40; i++) {
    const a = -Math.PI / 2 + (i / 40) * Math.PI;
    const y = (a < 0 ? low : high) + Math.sin(a) * BODY_R * (a < 0 ? 0.92 : 1.06);
    if (y < from || y > to) continue;
    const r = Math.cos(a) * BODY_R * (1 - 0.07 * (y / 1.1));
    points.push(new THREE.Vector2(Math.max(0, r) + (r > 0.001 ? grow : 0), y));
  }
  return points;
}

export class Character {
  readonly object = new THREE.Group();
  private readonly body = new THREE.Group();
  private readonly arms: Limb[];
  private readonly legs: Limb[];
  private readonly hands: THREE.Object3D[];
  private readonly feet: THREE.Object3D[];
  private readonly bareFeet: THREE.Object3D[];
  private readonly socked: THREE.Material;
  private readonly bare: THREE.Material;
  private readonly handAt = [new Springy(190, 13), new Springy(190, 13)];
  private readonly footAt = [new Springy(420, 30), new Springy(420, 30)];
  private readonly lean = new Springy(130, 9);
  private readonly pupils: THREE.Object3D[] = [];
  private readonly brows: THREE.Object3D[] = [];
  private readonly mouth: THREE.Group;
  private pitch = 0;
  private squash = 0;
  private squashSpeed = 0;
  private lunge = 0;
  private stride = 0;
  private blink = 1 + Math.random() * 3;
  private readonly lastV = new V();
  private readonly push = new V();

  constructor(
    readonly look: Look,
    readonly outfit: Outfit = 'waiter',
  ) {
    const skin = gloss(look.skin, 0.3, 0.7);
    this.socked = new THREE.MeshPhysicalMaterial({ map: legTexture(look), roughness: 0.45, clearcoat: 0.3 });
    this.bare = skin;

    const mid = 0.5;
    this.body.add(
      mesh(new THREE.LatheGeometry(beanOutline(mid - 0.05, 2), 40), skin),
      mesh(new THREE.LatheGeometry(beanOutline(-1, mid + 0.03, 0.006), 40), gloss(look.trousers, 0.4, 0.5)),
    );
    this.mouth = this.addFace();
    this.addHat();
    this.addNeck();

    this.arms = [0, 1].map(() => new Limb(skin, 0.075, 0.062));
    this.legs = [0, 1].map(() => new Limb(this.socked, 0.088, 0.07));
    const palm = gloss(look.hands, 0.3, 0.7);
    this.hands = [0, 1].map(() => mesh(new THREE.SphereGeometry(0.105, 20, 14), palm));
    this.feet = [0, 1].map(() => footModel(gloss(0xffffff, 0.6, 0.2), gloss(look.sock, 0.6, 0.2)));
    this.bareFeet = [0, 1].map(() => footModel(skin, skin));
    this.object.add(
      this.body,
      ...[...this.arms, ...this.legs].map((l) => l.mesh),
      ...this.hands,
      ...this.feet,
      ...this.bareFeet,
    );
  }

  private addFace(): THREE.Group {
    const white = gloss(0xffffff, 0.12, 1);
    const black = gloss(0x120d18, 0.08, 1);
    for (const side of [-1, 1]) {
      const eye = new THREE.Group();
      eye.add(mesh(new THREE.SphereGeometry(0.118, 24, 18), white));
      const pupil = new THREE.Group();
      const dot = mesh(new THREE.SphereGeometry(0.058, 18, 14), black, 0, 0, 0.083, false);
      dot.scale.z = 0.65;
      pupil.add(dot, mesh(new THREE.SphereGeometry(0.018, 8, 8), new THREE.MeshBasicMaterial({ color: 0xffffff }), 0.02, 0.027, 0.119, false));
      eye.add(pupil);
      eye.position.set(side * 0.135, 0.86, 0.275);
      eye.rotation.y = side * 0.16;
      this.pupils.push(pupil);
      const brow = mesh(new THREE.CapsuleGeometry(0.02, 0.125, 4, 8), black, side * 0.15, 1.01, 0.31, false);
      this.brows.push(brow);
      this.body.add(eye, brow);
    }
    const mouth = new THREE.Group();
    const hole = mesh(new THREE.SphereGeometry(0.095, 24, 16), gloss(0x5c0d1c, 0.4), 0, 0, 0, false);
    hole.scale.z = 0.45;
    const tongue = mesh(new THREE.SphereGeometry(0.055, 16, 12), gloss(0xff7d8a, 0.35), 0, -0.04, 0.026, false);
    tongue.scale.set(1.05, 0.6, 0.5);
    mouth.add(hole, tongue);
    mouth.position.set(0, 0.675, 0.335);
    this.body.add(mouth);
    return mouth;
  }

  private addHat(): void {
    const top = new THREE.Group();
    top.position.set(0, 1.13, 0);
    const black = gloss(0x17121f, 0.3, 0.6);
    if (this.look.hat === 'tuft') {
      for (let i = 0; i < 7; i++) {
        const a = (i / 6 - 0.5) * 2.1;
        const spike = mesh(new THREE.ConeGeometry(0.034, 0.2, 8), black, Math.sin(a) * 0.09, 0.06, -0.02 + (i % 2) * 0.04);
        spike.rotation.set((i % 2 ? 1 : -1) * 0.25, 0, -a * 0.75);
        top.add(spike);
      }
    } else if (this.look.hat === 'flower') {
      const petal = gloss(0xffffff, 0.4);
      const flower = new THREE.Group();
      for (let i = 0; i < 5; i++) {
        const a = (i / 5) * Math.PI * 2;
        const p = mesh(new THREE.SphereGeometry(0.05, 12, 10), petal, Math.cos(a) * 0.057, Math.sin(a) * 0.057, 0);
        p.scale.z = 0.6;
        flower.add(p);
      }
      flower.add(mesh(new THREE.SphereGeometry(0.036, 12, 10), gloss(0xffb71c), 0, 0, 0.025));
      flower.position.set(0.17, -0.05, 0.17);
      flower.rotation.set(-0.7, 0.55, 0);
      top.add(flower);
    } else if (this.look.hat === 'chef') {
      const cotton = gloss(0xffffff, 0.75, 0.1);
      top.add(mesh(new THREE.CylinderGeometry(0.2, 0.215, 0.16, 28), cotton, 0, 0.02, 0));
      for (let i = 0; i < 7; i++) {
        const a = (i / 7) * Math.PI * 2;
        top.add(mesh(new THREE.SphereGeometry(0.12, 16, 12), cotton, Math.cos(a) * 0.135, 0.17 + (i % 2) * 0.02, Math.sin(a) * 0.135));
      }
      top.add(mesh(new THREE.SphereGeometry(0.15, 18, 12), cotton, 0, 0.23, 0));
    }
    this.body.add(top);
  }

  private addNeck(): void {
    const { neck } = this.look;
    const blue = gloss(neck === 'scarf' ? 0xe3203a : 0x2f4fe6, 0.35);
    const g = new THREE.Group();
    if (neck === 'bow') {
      for (const side of [-1, 1]) {
        const wing = mesh(new THREE.SphereGeometry(0.065, 16, 12), blue, side * 0.062, 0, 0);
        wing.scale.set(1.05, 0.8, 0.6);
        g.add(wing);
      }
      g.add(mesh(new THREE.SphereGeometry(0.034, 12, 10), blue, 0, 0, 0.025));
      g.position.set(0, 0.505, 0.355);
    } else if (neck === 'tie') {
      const blade = mesh(new THREE.SphereGeometry(0.06, 14, 12), blue, 0, -0.11, 0);
      blade.scale.set(0.75, 1.75, 0.35);
      g.add(mesh(new THREE.SphereGeometry(0.036, 12, 10), blue), blade);
      g.position.set(0, 0.53, 0.36);
      g.rotation.x = 0.12;
    } else {
      const scarf = mesh(new THREE.TorusGeometry(0.355, 0.035, 10, 40), blue);
      scarf.rotation.x = Math.PI / 2;
      g.add(scarf, mesh(new THREE.SphereGeometry(0.05, 12, 10), blue, 0, -0.02, 0.38));
      g.position.y = 0.5;
    }
    this.body.add(g);
  }

  /** Shakes the whole bean, for bumps and shoves. */
  jolt(strength: number): void {
    this.squashSpeed -= Math.min(9, strength * 2.2);
    for (const h of this.handAt) h.kick((Math.random() - 0.5) * strength * 3, strength * 1.4, (Math.random() - 0.5) * strength * 3);
  }

  /** Arms shoot out, for a shove or a throw. */
  thrust(): void {
    this.lunge = 1;
  }

  private static readonly tmp = new V();
  private static readonly goal = new V();
  private static readonly root = new V();
  private static readonly bend = new V();

  update(w: World, p: Player, b: Body, x: number, y: number, z: number, facing: number, dt: number, time: number): void {
    const { tmp, goal, root, bend } = Character;
    const v = tmp.set(b.vx, 0, b.vy);
    const speed = v.length();
    const accel = this.push.copy(v).sub(this.lastV).divideScalar(Math.max(dt, 1e-3)).clampLength(0, 14);
    this.lastV.copy(v);

    const down = p.pose === Pose.Flop || p.pose === Pose.Tumble;
    const rising = p.pose === Pose.GettingUp ? Math.min(1, p.poseTicks / 60) : 0;
    const pitchGoal = down ? 1 : p.pose === Pose.GettingUp ? 1 - rising ** 2 * (3 - 2 * rising) : 0;
    this.pitch += (pitchGoal - this.pitch) * (1 - Math.exp(-dt * 16));
    const up = 1 - this.pitch;

    this.squashSpeed += (-this.squash * 260 - this.squashSpeed * 13) * dt;
    this.squash = THREE.MathUtils.clamp(this.squash + this.squashSpeed * dt, -0.28, 0.28);
    this.lunge = Math.max(0, this.lunge - dt * 2.6);

    // Feet slide out from under them, so they lean away from the way they speed up.
    const winding = p.charge >= 0 ? Math.min(1, p.charge / 28) : 0;
    const fx = Math.cos(facing);
    const fz = Math.sin(facing);
    const wobble = Math.min(1, speed / 3) * up;
    goal.set(
      -accel.x * 0.035 + b.vx * 0.045 + Math.sin(time * 7.3 + b.id) * 0.06 * wobble - fx * winding * 0.22 + fx * this.lunge * 0.35,
      0,
      -accel.z * 0.035 + b.vy * 0.045 + Math.cos(time * 6.1 + b.id * 2) * 0.06 * wobble - fz * winding * 0.22 + fz * this.lunge * 0.35,
    );
    if (p.gripping >= 0) {
      const g = gripPoint(w, p);
      goal.x -= (g.x - x) * 0.35;
      goal.z -= (g.y - y) * 0.35;
    }
    this.lean.follow(goal, dt);

    // Place the bean: lean about the feet, then tip right over for a flop.
    const l = this.lean.at;
    const body = this.body;
    body.position.set(x, z + 0.02 + this.pitch * 0.3, y);
    const turn = Q1.setFromAxisAngle(UP, Math.PI / 2 - facing);
    const tilt = Q2.setFromUnitVectors(UP, goal.set(l.x * up, 1, l.z * up).normalize());
    const flat = Q3.setFromAxisAngle(V_X, this.pitch * 1.45);
    body.quaternion.copy(tilt).multiply(turn).multiply(flat);
    const wide = 1 - this.squash * 0.7;
    body.scale.set(wide, 1 + this.squash, wide);
    if (this.pitch > 0.01) body.position.addScaledVector(goal.set(fx, 0, fz), -0.5 * this.pitch);
    body.updateMatrixWorld();

    // Hands.
    const sideX = -fz;
    const sideZ = fx;
    const held = p.carrying >= 0 ? w.bodies[p.carrying] : null;
    for (let i = 0; i < 2; i++) {
      const s = i ? 1 : -1;
      // The model's left is on the far side when it faces the other way.
      root.set(-s * 0.31, 0.7, 0.03).applyMatrix4(body.matrixWorld);
      let stiff = 190;
      let damp = 13;
      if (held) {
        const grip = Math.max(0.12, held.r * 0.95);
        const reach = 0.36 + held.r * 0.6;
        goal.set(x + fx * reach + sideX * s * grip, z + 0.68 + Math.min(0.12, held.h * 0.3), y + fz * reach + sideZ * s * grip);
        stiff = 900;
        damp = 50;
      } else if (p.gripping >= 0) {
        const t = w.bodies[p.gripping];
        const g = gripPoint(w, p);
        // Hold the outside of a post or a friend, not the middle.
        const dx = x - g.x;
        const dz = y - g.y;
        const d = Math.hypot(dx, dz) || 1;
        const out = t.kind === 'player' ? 0.36 : t.kind === 'column' ? t.r * 0.8 : 0;
        const high = t.kind === 'rug' ? 0.08 : Math.min(0.85, t.h * 0.95);
        goal.set(g.x + (dx / d) * out - (dz / d) * s * 0.08, high, g.y + (dz / d) * out + (dx / d) * s * 0.08);
        stiff = 1100;
        damp = 55;
      } else if (this.pitch > 0.5) {
        goal.set(x + fx * 0.72 + sideX * s * 0.28, z + 0.16, y + fz * 0.72 + sideZ * s * 0.28);
      } else if (this.lunge > 0.25) {
        goal.set(x + fx * 0.78 + sideX * s * 0.14, z + 0.78, y + fz * 0.78 + sideZ * s * 0.14);
        stiff = 1400;
        damp = 60;
      } else if (p.charge >= 0) {
        const pull = 0.42 - winding * 0.3;
        const shake = winding >= 1 ? Math.sin(time * 60 + i) * 0.015 : 0;
        goal.set(x + fx * pull + sideX * s * 0.36 + shake, z + 0.76, y + fz * pull + sideZ * s * 0.36);
        stiff = 500;
        damp = 34;
      } else {
        // Out to the sides, and windmilling once it gets fast.
        const panic = THREE.MathUtils.clamp((speed - 1.2) / 2.5, 0, 1);
        const a = time * 11 + (i ? Math.PI : 0.4);
        const spread = 0.5 + panic * 0.12;
        goal.set(
          x + sideX * s * spread + fx * (0.1 + Math.cos(a) * 0.24 * panic),
          z + 0.5 + panic * 0.42 + Math.sin(a) * 0.26 * panic,
          y + sideZ * s * spread + fz * (0.1 + Math.cos(a) * 0.24 * panic),
        );
      }
      this.handAt[i].follow(goal, dt, stiff, damp);
      const hand = this.handAt[i].at;
      const reach = tmp.copy(hand).sub(root);
      if (reach.length() > 1.05) hand.copy(root).addScaledVector(reach.normalize(), 1.05);
      this.hands[i].position.copy(hand);
      bend.copy(root).lerp(hand, 0.5);
      bend.x += sideX * s * 0.16;
      bend.z += sideZ * s * 0.16;
      bend.y -= 0.1 * up;
      this.arms[i].set(root, bend, hand);
    }

    // Feet.
    const walking = speed > 0.15 && speed < 2.2 && up > 0.9 ? 1 : 0;
    this.stride += dt * (4 + speed * 5);
    for (let i = 0; i < 2; i++) {
      const s = i ? 1 : -1;
      root.set(-s * 0.15, 0.13, 0).applyMatrix4(body.matrixWorld);
      if (this.pitch > 0.5) {
        const kick = Math.sin(time * 13 + i * Math.PI) * 0.09 * Math.min(1, speed);
        goal.set(x - fx * 0.95 + sideX * s * 0.17, z + 0.17 + Math.max(0, kick), y - fz * 0.95 + sideZ * s * 0.17);
      } else {
        const step = Math.sin(this.stride + i * Math.PI) * 0.13 * walking;
        const skid = THREE.MathUtils.clamp((speed - 2) / 2.5, 0, 1);
        const vx = speed > 0.1 ? b.vx / speed : 0;
        const vz = speed > 0.1 ? b.vy / speed : 0;
        const ahead = skid * (i ? 0.34 : 0.06) + step;
        goal.set(
          x + sideX * s * (0.16 + skid * 0.07) + vx * ahead,
          z + 0.065 + (walking ? Math.max(0, Math.cos(this.stride + i * Math.PI)) * 0.05 : 0) + skid * (i ? 0.1 + 0.05 * Math.sin(time * 9) : 0),
          y + sideZ * s * (0.16 + skid * 0.07) + vz * ahead,
        );
      }
      this.footAt[i].follow(goal, dt);
      const foot = this.footAt[i].at;
      // Feet leave the floor late, but never fall behind the body.
      foot.y = Math.max(foot.y, z + 0.06);
      const far = tmp.copy(foot).sub(root);
      if (far.length() > HIP_Y + 0.2) foot.copy(root).addScaledVector(far.normalize(), HIP_Y + 0.2);
      const hasSock = i < p.socks;
      this.feet[i].visible = hasSock;
      this.bareFeet[i].visible = !hasSock;
      this.legs[i].mesh.material = hasSock ? this.socked : this.bare;
      const shown = hasSock ? this.feet[i] : this.bareFeet[i];
      shown.position.copy(foot);
      shown.rotation.set(this.pitch * 1.3, Math.PI / 2 - facing + s * -0.2, 0, 'YXZ');
      bend.copy(root).lerp(foot, 0.5);
      bend.x += fx * 0.05 * up;
      bend.z += fz * 0.05 * up;
      this.legs[i].set(root, bend, foot);
    }

    this.updateFace(speed, winding, down, dt, time);
  }

  private updateFace(speed: number, winding: number, down: boolean, dt: number, time: number): void {
    const fear = down ? 1 : THREE.MathUtils.clamp((speed - 1.5) / 2.5, 0, 1);
    this.blink -= dt;
    if (this.blink < -0.12) this.blink = 1.5 + Math.random() * 3.5;
    this.pupils.forEach((p, i) => {
      p.rotation.set(-0.1 + fear * 0.15 + winding * 0.1, Math.sin(time * 0.7 + i * 0.2) * 0.18 * (1 - fear), 0);
      p.scale.setScalar(1 - fear * 0.22);
      p.parent!.scale.set(1 + fear * 0.12, this.blink < 0 ? 0.12 : 1 + fear * 0.12, 1);
    });
    this.brows.forEach((b, i) => {
      const s = i ? 1 : -1;
      b.position.y = 1.0 + fear * 0.055 - winding * 0.035;
      b.rotation.set(-0.35, 0, Math.PI / 2 + s * (0.28 + winding * 0.35 - fear * 0.75), 'ZYX');
    });
    const open = winding > 0.1 ? 0.35 : 0.42 + fear * 0.75;
    this.mouth.scale.set(winding > 0.1 ? 1.25 : 1.15 - fear * 0.25, open, 1);
  }
}
const Q1 = new THREE.Quaternion();
const Q2 = new THREE.Quaternion();
const Q3 = new THREE.Quaternion();

function footModel(sole: THREE.Material, toe: THREE.Material): THREE.Group {
  const g = new THREE.Group();
  const main = mesh(new THREE.SphereGeometry(0.1, 20, 14), sole, 0, 0.01, 0.045);
  main.scale.set(0.85, 0.66, 1.4);
  const tip = mesh(new THREE.SphereGeometry(0.085, 18, 12), toe, 0, 0.008, 0.115);
  tip.scale.set(0.9, 0.68, 0.98);
  g.add(main, tip);
  return g;
}

/** Trousers or skin at the top of the leg, then a striped sock. */
function legTexture(look: Look): THREE.Texture {
  const hex = (n: number) => `#${n.toString(16).padStart(6, '0')}`;
  return canvasTexture(8, 256, (c) => {
    // The canvas runs from the foot (top) to the hip (bottom).
    c.fillStyle = hex(look.skin);
    c.fillRect(0, 0, 8, 256);
    for (let i = 0; i < 9; i++) {
      c.fillStyle = i % 2 ? '#ffffff' : hex(look.sock);
      c.fillRect(0, i * 17, 8, 17);
    }
  });
}
