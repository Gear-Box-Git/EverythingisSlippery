import * as THREE from 'three';
import { CELL, type Floor } from '../sim/floor';
import { Surface } from '../sim/tuning';

const MAX_BUBBLES = 7000;

/** Draws butter and honey as thick glossy puddles and suds as a heap of bubbles. */
export class SpillView {
  readonly object = new THREE.Group();
  private seen = -1;
  private readonly data: Uint8Array<ArrayBuffer>;
  private readonly texture: THREE.DataTexture;
  private readonly bubbles: THREE.InstancedMesh;
  private readonly raw: Float32Array;

  constructor(floor: Floor) {
    const { cols, rows, width, depth } = floor;
    this.data = new Uint8Array(cols * rows * 4);
    this.raw = new Float32Array(cols * rows * 2);
    this.texture = new THREE.DataTexture(this.data, cols, rows);
    this.texture.magFilter = this.texture.minFilter = THREE.LinearFilter;

    const goo = new THREE.MeshPhysicalMaterial({ roughness: 0.12, clearcoat: 1, clearcoatRoughness: 0.05, transparent: true });
    goo.onBeforeCompile = (s) => {
      s.uniforms.uSpill = { value: this.texture };
      s.uniforms.uStep = { value: new THREE.Vector2(0.5 / cols, 0.5 / rows) };
      s.vertexShader = s.vertexShader
        .replace('#include <common>', '#include <common>\nvarying vec2 vSpill;')
        .replace('#include <uv_vertex>', '#include <uv_vertex>\nvSpill = vec2(uv.x, 1.0 - uv.y);');
      s.fragmentShader = s.fragmentShader
        .replace(
          '#include <common>',
          `#include <common>
          varying vec2 vSpill;
          uniform sampler2D uSpill;
          uniform vec2 uStep;
          float thickness(vec2 p) {
            vec4 t = texture2D(uSpill, p);
            return smoothstep(0.3, 0.75, max(t.r, t.g));
          }`,
        )
        .replace(
          '#include <color_fragment>',
          `vec4 spill = texture2D(uSpill, vSpill);
          float cover = max(spill.r, spill.g);
          float honey = smoothstep(0.4, 0.6, spill.g / max(0.001, spill.r + spill.g));
          float edge = fwidth(cover) + 0.02;
          float rim = 1.0 - smoothstep(0.42, 0.62, cover);
          vec3 butter = mix(vec3(1.0, 0.66, 0.06), vec3(0.96, 0.44, 0.01), rim);
          vec3 amber = mix(vec3(0.80, 0.22, 0.01), vec3(0.42, 0.08, 0.0), rim);
          diffuseColor.rgb = mix(butter, amber, honey);
          diffuseColor.a = smoothstep(0.42 - edge, 0.42 + edge, cover) * mix(0.93, 0.9, honey);
          if (diffuseColor.a < 0.02) discard;`,
        )
        .replace(
          '#include <normal_fragment_begin>',
          `#include <normal_fragment_begin>
          vec2 slope = vec2(thickness(vSpill + vec2(uStep.x, 0.0)) - thickness(vSpill - vec2(uStep.x, 0.0)),
                            thickness(vSpill + vec2(0.0, uStep.y)) - thickness(vSpill - vec2(0.0, uStep.y)));
          normal = normalize((viewMatrix * vec4(normalize(vec3(-slope.x * 1.1, 1.0, -slope.y * 1.1)), 0.0)).xyz);`,
        )
        .replace('#include <clearcoat_normal_fragment_begin>', 'vec3 clearcoatNormal = normal;');
    };
    const sheet = new THREE.Mesh(new THREE.PlaneGeometry(width, depth), goo);
    sheet.rotation.x = -Math.PI / 2;
    sheet.position.set(width / 2, 0.006, depth / 2);
    sheet.receiveShadow = true;
    sheet.renderOrder = -1;

    const film = new THREE.MeshPhysicalMaterial({
      color: 0xffffff,
      roughness: 0.1,
      clearcoat: 1,
      iridescence: 0.8,
      iridescenceIOR: 1.4,
      transparent: true,
      opacity: 0.86,
    });
    this.bubbles = new THREE.InstancedMesh(new THREE.IcosahedronGeometry(1, 2), film, MAX_BUBBLES);
    this.bubbles.frustumCulled = false;
    this.bubbles.receiveShadow = true;
    this.object.add(sheet, this.bubbles);
  }

  update(floor: Floor): void {
    if (floor.version === this.seen) return;
    this.seen = floor.version;
    this.drawGoo(floor);
    this.drawBubbles(floor);
  }

  private drawGoo(floor: Floor): void {
    const { cols, rows, cells } = floor;
    const { raw, data } = this;
    for (let i = 0; i < cells.length; i++) {
      raw[i * 2] = cells[i] === Surface.Butter ? 1 : 0;
      raw[i * 2 + 1] = cells[i] === Surface.Honey ? 1 : 0;
    }
    // Soften the cells, so that the edge comes out as a curve.
    const weights = [1, 2, 1];
    for (let y = 0; y < rows; y++) {
      for (let x = 0; x < cols; x++) {
        let butter = 0;
        let honey = 0;
        for (let dy = -1; dy <= 1; dy++) {
          const yy = Math.min(rows - 1, Math.max(0, y + dy));
          for (let dx = -1; dx <= 1; dx++) {
            const xx = Math.min(cols - 1, Math.max(0, x + dx));
            const k = weights[dx + 1] * weights[dy + 1];
            butter += raw[(yy * cols + xx) * 2] * k;
            honey += raw[(yy * cols + xx) * 2 + 1] * k;
          }
        }
        const o = (y * cols + x) * 4;
        data[o] = (butter / 16) * 255;
        data[o + 1] = (honey / 16) * 255;
        data[o + 3] = 255;
      }
    }
    this.texture.needsUpdate = true;
  }

  private drawBubbles(floor: Floor): void {
    const { cols, rows, cells } = floor;
    const m = new THREE.Matrix4();
    const colour = new THREE.Color();
    const tints = [0xffffff, 0xe3f7ff, 0xffd9f1, 0xeaddff, 0xd4fff6].map((c) => new THREE.Color(c));
    let n = 0;
    for (let y = 0; y < rows; y++) {
      for (let x = 0; x < cols; x++) {
        if (cells[y * cols + x] !== Surface.Suds) continue;
        for (let k = 0; k < 3 && n < MAX_BUBBLES; k++) {
          // Scattered by position, so bubbles stay put when the floor changes elsewhere.
          const h = Math.abs(Math.sin(x * 127.1 + y * 311.7 + k * 74.7) * 43758.5453);
          const a = h % 1;
          const b = (h * 7.13) % 1;
          const c = (h * 13.7) % 1;
          const r = 0.028 + 0.075 * c * c;
          m.makeScale(r, r, r);
          m.setPosition((x + a) * CELL, r * 0.55 + b * 0.07, (y + b) * CELL);
          this.bubbles.setMatrixAt(n, m);
          this.bubbles.setColorAt(n, colour.copy(tints[Math.floor(a * 5)]));
          n++;
        }
      }
    }
    this.bubbles.count = n;
    this.bubbles.instanceMatrix.needsUpdate = true;
    if (this.bubbles.instanceColor) this.bubbles.instanceColor.needsUpdate = true;
  }
}
