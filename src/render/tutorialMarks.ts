import * as THREE from 'three';
import type { Target } from '../modes/tutorial/lessons';
import { canvasTexture, gloss, mesh } from './materials';

const YELLOW = 0xffd21f;
const PINK = 0xff2f6d;
const INK = '#17121f';
/** Marks are drawn on their own layer, which the mirror in the floor doesn't see. Mirrored words are hard to ignore. */
const LAYER = 1;
/** How long the arrows after a throw stay, in seconds. */
const THROW_SECONDS = 3;

/** A label like the ones in the concept pictures: a rounded card with a thick edge. It always faces the camera. */
function label(text: string, dark: boolean): THREE.Sprite {
  const font = '64px "Bowlby One", Impact, sans-serif';
  const measure = document.createElement('canvas').getContext('2d')!;
  measure.font = font;
  const w = Math.ceil(measure.measureText(text).width) + 90;
  const h = 136;
  const map = canvasTexture(w, h, (c) => {
    c.fillStyle = INK;
    c.beginPath();
    c.roundRect(0, 0, w, h, 30);
    c.fill();
    if (!dark) {
      c.fillStyle = '#ffffff';
      c.beginPath();
      c.roundRect(8, 8, w - 16, h - 28, 23);
      c.fill();
    }
    c.fillStyle = dark ? '#ffffff' : INK;
    c.font = font;
    c.textAlign = 'center';
    c.textBaseline = 'middle';
    c.fillText(text, w / 2, h / 2 - 3);
  });
  const s = new THREE.Sprite(new THREE.SpriteMaterial({ map, transparent: true, depthTest: false, depthWrite: false, toneMapped: false }));
  s.scale.set((w / h) * 0.46, 0.46, 1);
  s.renderOrder = 10;
  return s;
}

function freeLabel(s: THREE.Sprite): void {
  s.material.map?.dispose();
  s.material.dispose();
}

/** A fat arrow that lies on the floor and points along +x. */
function floorArrow(): THREE.ExtrudeGeometry {
  const s = new THREE.Shape();
  s.moveTo(0, -0.13);
  s.quadraticCurveTo(0.7, -0.2, 1.3, -0.13);
  s.lineTo(1.3, -0.34);
  s.lineTo(1.95, 0);
  s.lineTo(1.3, 0.34);
  s.lineTo(1.3, 0.13);
  s.quadraticCurveTo(0.7, 0.06, 0, 0.13);
  const g = new THREE.ExtrudeGeometry(s, { depth: 0.04, bevelEnabled: false });
  return g.rotateX(-Math.PI / 2);
}

/** A chunky arrow that hangs over something and points down at it. Its tip is at y = 0. */
function pointer(): THREE.ExtrudeGeometry {
  const s = new THREE.Shape();
  for (const [x, y] of [[0, 0], [0.22, 0.24], [0.09, 0.24], [0.09, 0.5], [-0.09, 0.5], [-0.09, 0.24], [-0.22, 0.24]]) s.lineTo(x, y);
  const g = new THREE.ExtrudeGeometry(s, { depth: 0.08, bevelEnabled: true, bevelSize: 0.02, bevelThickness: 0.02, bevelSegments: 2 });
  return g.translate(0, 0, -0.04);
}

/** One place the lesson points at: a ring on the floor, an arrow in the air, or a floor's name. */
class Mark {
  readonly object = new THREE.Group();
  private readonly ring: THREE.Mesh;
  private readonly glow: THREE.Mesh;
  private readonly arrow: THREE.Mesh;
  private name: THREE.Sprite | null = null;
  private named = '';

  constructor(arrow: THREE.BufferGeometry) {
    const flat = (g: THREE.BufferGeometry, opacity: number) => {
      const m = new THREE.Mesh(
        g.rotateX(-Math.PI / 2),
        new THREE.MeshBasicMaterial({ color: YELLOW, transparent: true, opacity, depthWrite: false, toneMapped: false }),
      );
      m.renderOrder = 2;
      return m;
    };
    this.ring = flat(new THREE.RingGeometry(0.88, 1, 64), 1);
    this.glow = flat(new THREE.CircleGeometry(0.88, 64), 0.3);
    this.arrow = mesh(arrow, gloss(YELLOW, 0.3, 0.8));
    this.arrow.receiveShadow = false;
    this.object.add(this.ring, this.glow, this.arrow);
  }

  update(t: Target | undefined, time: number, k: number): void {
    this.object.visible = !!t;
    if (!t) return;
    this.object.position.set(t.x, 0, t.y);
    const round = !!t.r;
    this.ring.visible = this.glow.visible = round;
    if (t.r) {
      this.ring.position.y = 0.034;
      this.glow.position.y = 0.031;
      this.ring.scale.setScalar(t.r * (1 + Math.sin(time * 4) * 0.03));
      this.glow.scale.setScalar(t.r);
    }
    const want = t.floor ?? '';
    if (want !== this.named) {
      this.named = want;
      if (this.name) {
        this.object.remove(this.name);
        freeLabel(this.name);
      }
      this.name = want ? label(want, true) : null;
      if (this.name) this.object.add(this.name);
    }
    this.name?.position.set(0, 0.75, 0);
    this.arrow.visible = !want;
    this.arrow.position.y = t.z + 0.28 + Math.abs(Math.sin(time * 3.2 + k)) * 0.16;
    this.arrow.rotation.y = Math.sin(time * 1.6 + k) * 0.5;
  }

  dispose(): void {
    if (this.name) freeLabel(this.name);
    for (const m of [this.ring, this.glow]) {
      m.geometry.dispose();
      (m.material as THREE.Material).dispose();
    }
  }
}

/** Everything the tutorial draws in the room: targets, and the two arrows that explain a throw. */
export class TutorialMarks {
  readonly object = new THREE.Group();
  private readonly marks: Mark[] = [];
  private readonly pointerShape = pointer();
  private readonly arrowShape = floorArrow();
  private readonly throwArrows = new THREE.Group();
  private readonly ink: THREE.MeshBasicMaterial[];
  /** Made at the first throw, when the font is sure to be there. */
  private you: THREE.Sprite | null = null;
  private readonly things = new Map<string, THREE.Sprite>();
  private time = 0;
  private left = 0;

  constructor(camera: THREE.Camera) {
    camera.layers.enable(LAYER);
    this.ink = [0xffffff, PINK].map((color) => new THREE.MeshBasicMaterial({ color, transparent: true, toneMapped: false }));
    const [it, me] = this.ink.map((m) => new THREE.Mesh(this.arrowShape, m));
    it.position.set(0.9, 0.05, 0);
    me.position.set(-0.9, 0.05, 0);
    me.rotation.y = Math.PI;
    this.throwArrows.add(it, me);
    this.throwArrows.visible = false;
    this.object.add(this.throwArrows);
  }

  /** Shows which way each of them goes. `ax`, `ay` is the way the thing was thrown. */
  explainThrow(thing: string, x: number, y: number, ax: number, ay: number, width: number, depth: number): void {
    this.left = THROW_SECONDS;
    this.throwArrows.position.set(x, 0, y);
    this.throwArrows.rotation.y = -Math.atan2(ay, ax);
    let its = this.things.get(thing);
    if (!its) {
      its = label(`${thing} goes that way`, false);
      this.things.set(thing, its);
      this.object.add(its);
    }
    for (const s of this.things.values()) s.visible = s === its;
    if (!this.you) this.object.add((this.you = label('You go this way', true)));
    this.you.visible = true;
    const place = (s: THREE.Sprite, d: number) => {
      const half = s.scale.x / 2;
      const keep = (v: number, most: number, edge: number) => Math.min(most - edge, Math.max(edge, v));
      // Nearer the camera than the arrows when they run left to right, so that nothing overlaps.
      const near = Math.abs(ax) > 0.5 ? 0.85 : 0;
      s.position.set(keep(x + ax * d, width, half), 0.3, keep(y + ay * d + near, depth, 0.2));
    };
    place(its, 2.1);
    place(this.you, -2.1);
  }

  private labels(): THREE.Sprite[] {
    return [...(this.you ? [this.you] : []), ...this.things.values()];
  }

  /** Drops the arrows early, when the lesson moves on. */
  clearThrow(): void {
    this.left = 0;
  }

  update(targets: readonly Target[], dt: number): void {
    this.time += dt;
    while (this.marks.length < targets.length) {
      const m = new Mark(this.pointerShape);
      this.marks.push(m);
      this.object.add(m.object);
    }
    this.marks.forEach((m, k) => m.update(targets[k], this.time, k));

    this.object.traverse((o) => o.layers.set(LAYER));

    this.left = Math.max(0, this.left - dt);
    const seen = Math.min(1, this.left / 0.4);
    this.throwArrows.visible = seen > 0;
    for (const m of this.ink) m.opacity = seen;
    for (const s of this.labels()) {
      s.material.opacity = seen;
      if (!seen) s.visible = false;
    }
  }

  dispose(): void {
    this.object.removeFromParent();
    for (const m of this.marks) m.dispose();
    this.pointerShape.dispose();
    this.arrowShape.dispose();
    for (const m of this.ink) m.dispose();
    for (const s of this.labels()) freeLabel(s);
  }
}
