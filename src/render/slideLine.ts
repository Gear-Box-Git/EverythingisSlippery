import * as THREE from 'three';
import type { Forecast, Path } from '../sim/predict';

const MAX_POINTS = 160;

/** A flat ribbon on the floor that follows a path. */
class Ribbon {
  readonly mesh: THREE.Mesh;
  private readonly position: THREE.BufferAttribute;
  private readonly along: THREE.BufferAttribute;
  private readonly material: THREE.ShaderMaterial;
  readonly end = new THREE.Vector2();
  length = 0;

  constructor(
    colour: THREE.ColorRepresentation,
    private readonly width: number,
    dash: number,
    strength: number,
  ) {
    const g = new THREE.BufferGeometry();
    this.position = new THREE.BufferAttribute(new Float32Array(MAX_POINTS * 6), 3);
    this.along = new THREE.BufferAttribute(new Float32Array(MAX_POINTS * 4), 2);
    const index: number[] = [];
    for (let i = 0; i < MAX_POINTS - 1; i++) index.push(i * 2, i * 2 + 1, i * 2 + 2, i * 2 + 1, i * 2 + 3, i * 2 + 2);
    g.setAttribute('position', this.position);
    g.setAttribute('along', this.along);
    g.setIndex(index);
    this.material = new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      side: THREE.DoubleSide,
      uniforms: {
        uColour: { value: new THREE.Color(colour) },
        uTime: { value: 0 },
        uLength: { value: 1 },
        uDash: { value: dash },
        uStrength: { value: strength },
      },
      vertexShader: `attribute vec2 along; varying vec2 vAlong;
        void main() { vAlong = along; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
      fragmentShader: `varying vec2 vAlong; uniform vec3 uColour; uniform float uTime, uLength, uDash, uStrength;
        void main() {
          float side = abs(vAlong.y);
          float edge = fwidth(vAlong.y) * 1.5;
          float shape = 1.0 - smoothstep(1.0 - edge, 1.0, side);
          float core = 1.0 - smoothstep(0.5, 0.5 + edge, side);
          float wave = fract(vAlong.x / uDash - uTime * 1.6);
          float dash = smoothstep(0.0, 0.06, wave) * (1.0 - smoothstep(0.62, 0.68, wave));
          float fade = smoothstep(0.35, 0.7, vAlong.x) * mix(1.0, 0.35, clamp(vAlong.x / max(uLength, 0.1), 0.0, 1.0));
          gl_FragColor = vec4(mix(uColour, vec3(1.0), core), shape * dash * fade * uStrength);
          #include <colorspace_fragment>
        }`,
    });
    this.mesh = new THREE.Mesh(g, this.material);
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = 3;
  }

  show(path: Path | null, x: number, y: number, time: number): void {
    this.mesh.visible = !!path && path.points.length >= 4;
    this.length = 0;
    if (!path || !this.mesh.visible) return;
    const p = path.points;
    const n = Math.min(MAX_POINTS, p.length / 2);
    let dx = 0;
    let dy = 0;
    let used = 0;
    for (let i = 0; i < n; i++) {
      const px = i ? p[i * 2] : x;
      const py = i ? p[i * 2 + 1] : y;
      if (i) this.length += Math.hypot(px - this.end.x, py - this.end.y);
      const k = Math.min(n - 1, i + 1);
      const ex = p[k * 2] - px;
      const ey = p[k * 2 + 1] - py;
      const d = Math.hypot(ex, ey);
      if (d > 1e-5) {
        dx = ex / d;
        dy = ey / d;
      }
      const w = this.width / 2;
      this.position.setXYZ(i * 2, px - dy * w, 0.032, py + dx * w);
      this.position.setXYZ(i * 2 + 1, px + dy * w, 0.032, py - dx * w);
      this.along.setXY(i * 2, this.length, 1);
      this.along.setXY(i * 2 + 1, this.length, -1);
      this.end.set(px, py);
      used = i + 1;
    }
    this.mesh.geometry.setDrawRange(0, Math.max(0, used - 1) * 6);
    this.position.needsUpdate = this.along.needsUpdate = true;
    this.material.uniforms.uTime.value = time;
    this.material.uniforms.uLength.value = this.length;
  }
}

const flat = (material: THREE.Material, geometry: THREE.BufferGeometry) => {
  const m = new THREE.Mesh(geometry.rotateX(-Math.PI / 2), material);
  m.renderOrder = 4;
  return m;
};

function chevron(): THREE.BufferGeometry {
  const s = new THREE.Shape();
  s.moveTo(-0.05, -0.13);
  s.lineTo(0.03, -0.13);
  s.lineTo(0.12, 0);
  s.lineTo(0.03, 0.13);
  s.lineTo(-0.05, 0.13);
  s.lineTo(0.04, 0);
  return new THREE.ShapeGeometry(s);
}

/** Everything drawn on the floor for one player: their line, the other thing's line, and the push. */
export class SlideLine {
  readonly object = new THREE.Group();
  private readonly mine: Ribbon;
  private readonly theirs: Ribbon;
  private readonly stop: THREE.Mesh;
  private readonly foot: THREE.Mesh;
  private readonly notches: THREE.Mesh[];
  private readonly arrow = new THREE.Group();

  constructor(colour: string) {
    this.mine = new Ribbon(colour, 0.15, 0.42, 0.8);
    this.theirs = new Ribbon('#17121f', 0.075, 0.24, 0.6);
    const ink = (c: string, opacity: number) => new THREE.MeshBasicMaterial({ color: c, transparent: true, opacity, depthWrite: false });
    this.stop = flat(ink(colour, 0.75), new THREE.RingGeometry(0.2, 0.27, 36));
    this.foot = flat(ink(colour, 0.6), new THREE.RingGeometry(0.42, 0.47, 48));
    this.notches = [0, 1, 2].map((i) => {
      const m = flat(ink('#ffffff', 0.35), chevron());
      m.position.x = 0.62 + i * 0.17;
      return m;
    });
    this.arrow.add(...this.notches);
    this.object.add(this.mine.mesh, this.theirs.mesh, this.stop, this.foot, this.arrow);
  }

  update(f: Forecast | null, x: number, y: number, otherX: number, otherY: number, time: number, active: boolean): void {
    this.object.visible = active;
    if (!active) return;
    this.foot.position.set(x, 0.03, y);
    this.mine.show(f?.me ?? null, x, y, time);
    this.theirs.show(f?.other ?? null, otherX, otherY, time);
    this.stop.visible = !!f && f.me.stops && this.mine.length > 0.45;
    if (this.stop.visible) {
      this.stop.position.set(this.mine.end.x, 0.033, this.mine.end.y);
      this.stop.scale.setScalar(1 + Math.sin(time * 5) * 0.06);
    }
    const notch = f?.notch ?? 0;
    this.arrow.visible = notch > 0;
    if (!f || !notch) return;
    const works = !!f.other || !!f.contact;
    this.arrow.position.set(x, 0.036, y);
    this.arrow.rotation.y = -Math.atan2(f.aim.y, f.aim.x);
    this.notches.forEach((m, i) => {
      const ink = m.material as THREE.MeshBasicMaterial;
      const lit = i < notch;
      ink.color.set(lit && works ? '#ff2f6d' : '#ffffff');
      ink.opacity = lit ? 0.95 : 0.35;
    });
  }
}
