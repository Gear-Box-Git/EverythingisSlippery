import * as THREE from 'three';
import { type Look, type Mood, mood } from '../looks';
import { Ball, Pill, box, compact, gloss, group, mesh, moving, tube } from '../materials';
import { CENTRE, DOME_R, DOME_Y, girth, onHead } from './shape';
import { type Hat, faceFeature, topFeature } from './wardrobe';

/** Faces that every player can pull. Their resting face is their own (see looks.ts). */
export const MOODS = {
  determined: mood({ brow: 0.55, browLift: -0.015, lid: 0.1, wide: 0.75, open: 0.12, smile: -0.25, teeth: 0.9, grit: 0.6 }),
  focused: mood({ brow: 0.2, browLift: 0.01, eye: 1.04, pupil: 0.95, wide: 0.55, smile: 0, squiggle: 0.6 }),
  panic: mood({ brow: -0.62, browLift: 0.065, eye: 1.2, pupil: 0.62, wide: 0.92, open: 1.15, smile: -0.35 }),
  strain: mood({ brow: 0.6, browLift: -0.02, lid: 0.22, eye: 0.98, pupil: 0.75, wide: 1.2, open: 0.62, smile: -0.35, teeth: 1, grit: 1 }),
  happy: mood({ brow: -0.22, browLift: 0.05, pupil: 1.12, wide: 1.3, open: 0.95, smile: 0.9, teeth: 0.75 }),
  whee: mood({ brow: -0.3, browLift: 0.05, eye: 1.1, pupil: 0.85, wide: 1.25, open: 1.15, smile: 0.6, teeth: 0.7 }),
  dizzy: mood({ brow: -0.35, browLift: 0.03, browSkew: 0.7, eye: 1.08, wide: 1.05, open: 0.12, smile: -0.1, squiggle: 1.3 }),
  sad: mood({ brow: -0.85, browLift: 0.01, lid: 0.24, pupil: 1.12, wide: 0.85, open: 0.05, smile: -1 }),
  smug: mood({ brow: 0.2, browLift: 0.015, browSkew: 0.7, lid: 0.34, wide: 1.05, open: 0.16, smile: 0.95, teeth: 1 }),
  shout: mood({ brow: 0.6, browLift: -0.01, eye: 1.06, pupil: 0.8, wide: 1.15, open: 1.1, smile: 0.1, teeth: 0.8 }),
} satisfies Record<string, Mood>;

const KEYS = Object.keys(MOODS.panic) as (keyof Mood)[];
const EYE_R = 0.124;
const MOUTH_UP = -0.4;

/**
 * One mouth that can be any mouth. The lips, tongue and teeth are drawn in a
 * flat disc, and each frame the disc is bent into shape and laid on the skin.
 */
class Mouth {
  readonly mesh: THREE.Mesh;
  private static readonly AROUND = 28;
  private static readonly RINGS = 4;
  private static readonly STRIP = 12;
  private readonly position: THREE.BufferAttribute;
  private readonly normal: THREE.BufferAttribute;
  private next = 0;
  private m!: Mood;
  /** The turn of the head, to find the skin below it. */
  private sin = 0;
  private cos = 1;
  /** Where the middle of the upper lip is, for a tooth that sticks out. */
  readonly lip = new THREE.Vector3();

  constructor() {
    const { AROUND, RINGS, STRIP } = Mouth;
    const disc = 1 + RINGS * AROUND;
    const strip = (STRIP + 1) * 2;
    const count = disc * 2 + strip * 2;
    this.position = new THREE.BufferAttribute(new Float32Array(count * 3), 3);
    this.normal = new THREE.BufferAttribute(new Float32Array(count * 3), 3);
    const colour = new THREE.BufferAttribute(new Float32Array(count * 3), 3);
    const index: number[] = [];
    const c = new THREE.Color();
    const paint = (from: number, n: number, hex: number) => {
      c.set(hex);
      for (let i = from; i < from + n; i++) colour.setXYZ(i, c.r, c.g, c.b);
    };
    for (const from of [0, disc]) {
      for (let i = 0; i < AROUND; i++) index.push(from, from + 1 + i, from + 1 + ((i + 1) % AROUND));
      for (let r = 0; r < RINGS - 1; r++)
        for (let i = 0; i < AROUND; i++) {
          const a = from + 1 + r * AROUND + i;
          const b = from + 1 + r * AROUND + ((i + 1) % AROUND);
          index.push(a, a + AROUND, b, b, a + AROUND, b + AROUND);
        }
    }
    for (const from of [disc * 2, disc * 2 + strip])
      for (let i = 0; i < STRIP; i++) {
        const a = from + i * 2;
        index.push(a, a + 1, a + 2, a + 2, a + 1, a + 3);
      }
    paint(0, disc, 0x5a0c1c);
    paint(1 + (RINGS - 1) * AROUND, AROUND, 0x2a0710);
    paint(disc, disc, 0xff7384);
    paint(disc * 2, strip * 2, 0xffffff);
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', this.position);
    g.setAttribute('normal', this.normal);
    g.setAttribute('color', colour);
    g.setIndex(index);
    const material = mouthMaterial();
    this.mesh = new THREE.Mesh(g, material);
    this.mesh.frustumCulled = false;
    this.mesh.receiveShadow = true;
  }

  /** Lays one point of the disc on the face. */
  private put(u: number, v: number, out: number, hollow: number): void {
    const m = this.m;
    const w = 0.098 * m.wide;
    const half = 0.013 + 0.078 * m.open;
    // A happy open mouth is flat on top, and every jaw drops further than the lip rises.
    const y =
      v * half * (v > 0 ? 1 - 0.35 * Math.max(0, m.smile) * Math.min(1, m.open * 2) : 1.2) +
      m.smile * (u * u - 0.35) * 0.05 +
      m.squiggle * Math.sin(u * 5.6) * 0.016;
    const around = (u * w) / DOME_R;
    const up = MOUTH_UP + y / DOME_R;
    const dx = Math.sin(around) * Math.cos(up);
    const dy = Math.sin(up);
    const dz = Math.cos(around) * Math.cos(up);
    const r = skinAt(dy * this.cos - dz * this.sin) + out;
    const i = this.next++;
    this.position.setXYZ(i, dx * r, dy * r, dz * r);
    this.normal.setXYZ(i, dx - u * hollow, dy - v * hollow, dz);
  }

  update(m: Mood, headPitch: number): void {
    const { AROUND, RINGS, STRIP } = Mouth;
    this.m = m;
    this.sin = Math.sin(headPitch);
    this.cos = Math.cos(headPitch);
    this.next = 0;
    this.put(0, 0, 0.005, 0);
    for (let r = 1; r <= RINGS; r++)
      for (let i = 0; i < AROUND; i++) {
        const a = (i / AROUND) * Math.PI * 2;
        const k = r / RINGS;
        this.put(Math.cos(a) * k, Math.sin(a) * k, r === RINGS ? 0.002 : 0.007, 0.22);
      }
    // The tongue shrinks away as the mouth shuts.
    const size = Math.min(1, Math.max(0, (m.open - 0.2) * 1.8)) * (1 - m.grit);
    this.put(0, -0.5 * size, 0.018 * size, 0);
    for (let r = 1; r <= RINGS; r++)
      for (let i = 0; i < AROUND; i++) {
        const a = (i / AROUND) * Math.PI * 2;
        const k = (r / RINGS) * size;
        this.put(Math.cos(a) * k * 0.56, -0.5 * size + Math.sin(a) * k * 0.42, 0.018 * size - 0.012 * (r / RINGS) ** 2, -0.7);
      }
    for (const [side, amount] of [[1, m.teeth], [-1, m.grit]] as const) {
      const shown = amount * Math.min(1, m.open * 5);
      for (let i = 0; i <= STRIP; i++) {
        const u = ((i / STRIP) * 2 - 1) * 0.8;
        const edge = Math.sqrt(1 - u * u) * 0.86;
        const inner = edge * (1 - shown * (m.grit > 0.5 ? 0.94 : 0.55));
        // Swapping the order keeps both strips facing outwards.
        this.put(u, side > 0 ? edge : -inner, shown > 0.05 ? 0.012 : -0.02, 0);
        this.put(u, side > 0 ? inner : -edge, shown > 0.05 ? 0.012 : -0.02, 0);
      }
    }
    const top = 0.013 + 0.078 * m.open * (1 - 0.35 * Math.max(0, m.smile) * Math.min(1, m.open * 2)) - m.smile * 0.0175;
    const up = MOUTH_UP + top / DOME_R;
    const r = skinAt(Math.sin(up) * this.cos - Math.cos(up) * this.sin) + 0.012;
    this.lip.set(0, Math.sin(up) * r, Math.cos(up) * r);
    this.position.needsUpdate = this.normal.needsUpdate = true;
  }
}

/** How far the skin is from the middle of the dome, in a direction that rises by `dy`. */
function skinAt(dy: number): number {
  if (dy >= 0) return DOME_R;
  const flat = Math.sqrt(1 - dy * dy);
  const first = DOME_R / Math.max(0.3, flat);
  return girth(DOME_Y + dy * first) / Math.max(0.3, flat);
}

let mouthShine: THREE.MeshPhysicalMaterial | null = null;
function mouthMaterial(): THREE.MeshPhysicalMaterial {
  mouthShine ??= new THREE.MeshPhysicalMaterial({ vertexColors: true, roughness: 0.42, specularIntensity: 0.35 });
  return mouthShine;
}

function browShape(): THREE.BufferGeometry {
  const g = new Pill(0.026, 0.125, 5, 10, 8);
  g.rotateZ(Math.PI / 2);
  const p = g.attributes.position;
  for (let i = 0; i < p.count; i++) p.setY(i, p.getY(i) - p.getX(i) ** 2 * 2.6);
  g.computeVertexNormals();
  return g;
}

function swirl(): THREE.BufferGeometry {
  const points: [number, number, number][] = [];
  for (let i = 0; i <= 30; i++) {
    const a = (i / 30) * Math.PI * 5;
    const r = 0.006 + 0.082 * (i / 30);
    points.push([Math.cos(a) * r, Math.sin(a) * r, Math.sqrt(EYE_R ** 2 - r * r) + 0.002]);
  }
  return tube(points, 0.0095, 70, 5);
}

/** The head: everything that slides over the top of the bean when they look about. Its origin is the middle of the dome. */
export class Face {
  readonly object = group();
  private readonly hat = moving(group(), 'hat');
  private readonly eyes: THREE.Object3D[] = [];
  private readonly pupils: THREE.Object3D[] = [];
  private readonly swirls: THREE.Object3D[] = [];
  private readonly lids: THREE.Object3D[] = [];
  private readonly brows: THREE.Object3D[] = [];
  private readonly mouth = new Mouth();
  private readonly tooth: THREE.Object3D | null = null;
  private readonly now: Mood;
  private blink = 2;
  /** While this is on, the eyes are swirls. */
  dizzy = false;

  constructor(
    private readonly look: Look,
    hat: Hat | null,
    private readonly random: () => number,
  ) {
    this.now = { ...look.rest };
    this.object.position.y = DOME_Y - CENTRE;
    const white = gloss(0xffffff, 0.12, 1);
    const black = gloss(0x120d18, 0.1, 1);
    const skin = gloss(look.skin, 0.3, 0.7);
    for (const s of [-1, 1]) {
      const eye = moving(group(mesh(new Ball(EYE_R, 24, 18), white)), 'eye');
      onHead(eye, s * 20.6, 10, -0.028);
      eye.rotation.y *= 0.55;
      const pupil = moving(group(mesh(new Ball(0.062, 18, 14), black, 0, 0, 0.082, false)), 'pupil');
      pupil.add(mesh(new Ball(0.021, 10, 8), white, 0.022, 0.026, 0.13, false), mesh(new Ball(0.01, 8, 6), white, -0.02, -0.02, 0.135, false));
      pupil.children[0].scale.z = 0.86;
      compact(pupil);
      const spiral = moving(mesh(swirl(), black, 0, 0, 0, false), 'swirl');
      spiral.visible = false;
      const lid = moving(mesh(new THREE.SphereGeometry(EYE_R * 1.05, 22, 9, 0, Math.PI * 2, 0, Math.PI / 2), skin, 0, 0, 0, false), 'lid');
      eye.add(pupil, spiral, lid);
      const brow = moving(mesh(browShape(), gloss(0x17121f, 0.35, 0.5), 0, 0, 0, false), 'brow');
      this.eyes.push(eye);
      this.pupils.push(pupil);
      this.swirls.push(spiral);
      this.lids.push(lid);
      this.brows.push(brow);
      this.object.add(eye, brow);
    }
    this.object.add(faceFeature(look), moving(this.mouth.mesh, 'mouth'));
    if (look.feature === 'tooth') {
      this.tooth = moving(mesh(box(0.05, 0.062, 0.022, 0.011), white, 0, 0, 0, false), 'tooth');
      this.object.add(this.tooth);
    }

    // Hats sit a little back, so that the face shows from above.
    this.hat.add(topFeature(look.feature, hat));
    if (hat) this.hat.add(hat.object);
    this.hat.rotation.x = -0.12;
    compact(this.hat);
    this.object.add(this.hat);
    compact(this.object);
  }

  /** Blends towards a mix of two moods. `lookX`, `lookY` steer the pupils, -1 to 1. */
  update(a: Mood, b: Mood, mix: number, quick: number, lookX: number, lookY: number, headPitch: number, dt: number, time: number): void {
    const { now } = this;
    const rate = 1 - Math.exp(-dt * quick);
    for (const k of KEYS) now[k] += (a[k] + (b[k] - a[k]) * mix - now[k]) * rate;

    this.blink -= dt;
    if (this.blink < -0.13) this.blink = 1.4 + this.random() * 3.6;
    const shut = this.blink < 0 && !this.dizzy ? Math.sin((-this.blink / 0.13) * Math.PI) : 0;
    const lid = Math.max(now.lid, shut);
    for (let i = 0; i < 2; i++) {
      const s = i ? 1 : -1;
      this.eyes[i].scale.set(now.eye, now.eye, 0.84 * now.eye);
      this.pupils[i].visible = !this.dizzy;
      this.swirls[i].visible = this.dizzy;
      if (this.dizzy) this.swirls[i].rotation.z = -time * 9 * s;
      this.pupils[i].rotation.set(-lookY * 0.45, lookX * 0.5 - s * 0.07, 0);
      this.pupils[i].scale.set(now.pupil, now.pupil, 1);
      this.lids[i].visible = lid > 0.03;
      this.lids[i].rotation.set(-0.75 + lid * 2.1, 0, s * now.brow * 0.25);
      const brow = this.brows[i];
      const skew = now.browSkew * s;
      const up = 32.5 + (now.browLift + Math.max(0, skew) * 0.05) * 165;
      onHead(brow, s * 21.5, up, 0.034 + (now.eye - 1) * 0.06);
      brow.rotateZ(s * (now.brow - 0.12) * 0.75 + skew * 0.12);
    }
    this.mouth.update(now, headPitch);
    if (this.tooth) {
      this.tooth.position.copy(this.mouth.lip);
      this.tooth.position.y -= 0.03;
      this.tooth.position.x = 0.028;
      this.tooth.rotation.set(0.32, 0.05, 0.06);
    }
  }

  get rest(): Mood {
    return this.look.rest;
  }

  /** Hats lag behind and hop on bumps. */
  setHat(lagX: number, lagZ: number, hop: number): void {
    this.hat.rotation.set(-0.12 + lagX, 0, lagZ);
    this.hat.position.y = hop;
  }
}

/** Stars that circle a sore head. */
export function starRing(): THREE.Object3D {
  const g = group();
  const gold = gloss(0xffd21f, 0.3, 0.7);
  const shape = new THREE.Shape();
  for (let i = 0; i < 10; i++) {
    const a = (i / 10) * Math.PI * 2 + Math.PI / 2;
    const r = i % 2 ? 0.06 : 0.12;
    shape[i ? 'lineTo' : 'moveTo'](Math.cos(a) * r, Math.sin(a) * r);
  }
  const star = new THREE.ExtrudeGeometry(shape, { depth: 0.02, bevelSize: 0.012, bevelThickness: 0.012, bevelSegments: 2, curveSegments: 1 });
  for (let i = 0; i < 5; i++) {
    const a = (i / 5) * Math.PI * 2;
    const m = mesh(i % 2 ? new Ball(0.045, 10, 8) : star, i % 2 ? gloss(0xffffff, 0.3, 0.7) : gold, Math.sin(a) * 0.46, 0, Math.cos(a) * 0.46);
    m.rotation.y = a;
    g.add(m);
  }
  return compact(g);
}
