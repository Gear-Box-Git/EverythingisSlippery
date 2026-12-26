import * as THREE from 'three';
import { CELL, type Floor } from '../sim/floor';
import { Surface } from '../sim/tuning';
import { CLEAR_BUBBLE, NOISE, ballMaterial, squares } from './sprites';

const MAX_BUBBLES = 9000;
const MAX_FLOATERS = 90;
const MAX_GLINTS = 160;
/** How far a change on one cell can be seen in the softened picture. */
const SOFTEN = 1;
/** Cells from the edge of the suds where the heap stops growing. */
const HEAP = 7;
/** Older than any animation. */
const LONG_AGO = -100;

/** The same number every time for the same place. */
function scatter(x: number, y: number, k: number): number {
  let h = Math.imul(x + 1, 374761393) ^ Math.imul(y + 1, 668265263) ^ Math.imul(k + 1, 1274126177);
  h = Math.imul(h ^ (h >>> 13), 1103515245);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}

/** Draws butter and honey as thick glossy puddles and suds as a heap of bubbles. */
export class SpillView {
  readonly object = new THREE.Group();
  private seen = -1;
  private time = 0;
  private readonly clock = { value: 0 };
  /** What the picture shows now, to find what changed. */
  private readonly drawn: Uint8Array;
  private readonly data: Uint16Array<ArrayBuffer>;
  private readonly texture: THREE.DataTexture;
  /** When each cell of suds appeared, and how deep inside the heap it is. */
  private readonly born: Float32Array;
  private readonly inside: Float32Array;
  private readonly heap = squares(MAX_BUBBLES, { aBall: 4, aLook: 2 });
  private readonly floaters = squares(MAX_FLOATERS, { aBall: 4 });
  private readonly glints = squares(MAX_GLINTS, { aBall: 4 });
  private readonly glintMesh: THREE.Mesh;
  private readonly floaterMesh: THREE.Mesh;
  private readonly heapMesh: THREE.Mesh;
  private nextGlint = 0;
  private lastGlint = LONG_AGO;

  constructor(floor: Floor) {
    const { cols, rows, width, depth } = floor;
    this.drawn = new Uint8Array(cols * rows);
    this.born = new Float32Array(cols * rows).fill(LONG_AGO);
    this.inside = new Float32Array(cols * rows);
    this.data = new Uint16Array(cols * rows * 4);
    this.texture = new THREE.DataTexture(this.data, cols, rows, THREE.RGBAFormat, THREE.HalfFloatType);
    this.texture.magFilter = this.texture.minFilter = THREE.LinearFilter;
    this.texture.needsUpdate = true;

    const sheet = new THREE.Mesh(new THREE.PlaneGeometry(width, depth), gooMaterial(this.texture, this.clock));
    sheet.rotation.x = -Math.PI / 2;
    sheet.position.set(width / 2, 0.006, depth / 2);
    sheet.receiveShadow = true;
    sheet.renderOrder = -1;

    this.heapMesh = new THREE.Mesh(this.heap.geometry, sudsMaterial(this.clock));
    this.heapMesh.receiveShadow = true;
    this.floaterMesh = new THREE.Mesh(this.floaters.geometry, floaterMaterial(this.clock));
    this.glintMesh = new THREE.Mesh(this.glints.geometry, glintMaterial(this.clock));
    for (const m of [this.heapMesh, this.floaterMesh, this.glintMesh]) m.frustumCulled = false;
    this.floaterMesh.renderOrder = 2;
    this.glintMesh.renderOrder = 2;
    this.heapMesh.visible = this.floaterMesh.visible = this.glintMesh.visible = false;
    this.object.add(sheet, this.heapMesh, this.floaterMesh, this.glintMesh);
  }

  /** `time` in seconds moves the bubbles and the shine. Without it, every call counts as a sixtieth of a second. */
  update(floor: Floor, time = this.time + 1 / 60): void {
    this.time = time;
    this.clock.value = time;
    this.glintMesh.visible = time - this.lastGlint < 1.5;
    if (floor.version === this.seen) return;
    const first = this.seen < 0;
    this.seen = floor.version;

    const { cols, rows, cells } = floor;
    let x0 = cols;
    let x1 = -1;
    let y0 = rows;
    let y1 = -1;
    let suds = false;
    for (let y = 0; y < rows; y++) {
      for (let x = 0; x < cols; x++) {
        const i = y * cols + x;
        const now = cells[i];
        const old = this.drawn[i];
        if (now === old) continue;
        this.drawn[i] = now;
        if (x < x0) x0 = x;
        if (x > x1) x1 = x;
        if (y < y0) y0 = y;
        if (y > y1) y1 = y;
        if (now === Surface.Suds || old === Surface.Suds) suds = true;
        if (now === Surface.Suds) this.born[i] = first ? LONG_AGO : time;
        else if (now === Surface.Wax && scatter(x, y, 9) < 0.2) this.glint(x, y);
      }
    }
    if (x1 < 0) return;
    this.soften(cols, rows, Math.max(0, x0 - SOFTEN), Math.min(cols - 1, x1 + SOFTEN), Math.max(0, y0 - SOFTEN), Math.min(rows - 1, y1 + SOFTEN));
    if (suds) {
      this.measureHeap(cols, rows);
      this.pileBubbles(cols, rows);
    }
  }

  /** Softens the cells in one part of the floor, so that edges come out as curves. */
  private soften(cols: number, rows: number, x0: number, x1: number, y0: number, y1: number): void {
    const { drawn, data } = this;
    for (let y = y0; y <= y1; y++) {
      for (let x = x0; x <= x1; x++) {
        let butter = 0;
        let honey = 0;
        let suds = 0;
        for (let dy = -1; dy <= 1; dy++) {
          const yy = Math.min(rows - 1, Math.max(0, y + dy));
          for (let dx = -1; dx <= 1; dx++) {
            const xx = Math.min(cols - 1, Math.max(0, x + dx));
            const k = (dx ? 1 : 2) * (dy ? 1 : 2);
            const s = drawn[yy * cols + xx];
            if (s === Surface.Butter) butter += k;
            else if (s === Surface.Honey) honey += k;
            else if (s === Surface.Suds) suds += k;
          }
        }
        const o = (y * cols + x) * 4;
        data[o] = SIXTEENTHS[butter];
        data[o + 1] = SIXTEENTHS[honey];
        data[o + 2] = SIXTEENTHS[suds];
      }
    }
    this.texture.needsUpdate = true;
  }

  /** The distance from each cell of suds to the edge of its heap, in cells. */
  private measureHeap(cols: number, rows: number): void {
    const { inside, drawn } = this;
    const at = (x: number, y: number) => (x < 0 || y < 0 || x >= cols || y >= rows ? HEAP : inside[y * cols + x]);
    for (let y = 0; y < rows; y++)
      for (let x = 0; x < cols; x++)
        inside[y * cols + x] =
          drawn[y * cols + x] === Surface.Suds ? Math.min(HEAP, at(x - 1, y) + 1, at(x, y - 1) + 1, at(x - 1, y - 1) + 1.4, at(x + 1, y - 1) + 1.4) : 0;
    for (let y = rows - 1; y >= 0; y--)
      for (let x = cols - 1; x >= 0; x--) {
        const i = y * cols + x;
        inside[i] = Math.min(inside[i], at(x + 1, y) + 1, at(x, y + 1) + 1, at(x + 1, y + 1) + 1.4, at(x - 1, y + 1) + 1.4);
      }
  }

  private pileBubbles(cols: number, rows: number): void {
    const { drawn, inside, born, heap, floaters } = this;
    let n = 0;
    let free = 0;
    for (let y = 0; y < rows; y++) {
      for (let x = 0; x < cols; x++) {
        const i = y * cols + x;
        if (drawn[i] !== Surface.Suds) continue;
        const middle = inside[i] / HEAP;
        const top = 0.05 + 0.3 * Math.sin((Math.PI / 2) * Math.min(1, middle * 1.1));
        // Scattered by place, so bubbles stay put when the floor changes elsewhere.
        const count = middle < 0.2 ? 1 + Math.round(scatter(x, y, 50)) : 2;
        for (let k = 0; k < count && n < MAX_BUBBLES; k++) {
          const a = scatter(x, y, k * 4);
          const b = scatter(x, y, k * 4 + 1);
          const c = scatter(x, y, k * 4 + 2);
          const big = k === 0 && c > 0.92 && middle > 0.25;
          const r = big ? 0.15 + 0.06 * b : (0.042 + 0.07 * c * c) * (0.8 + 0.4 * middle);
          // The first makes the skin of the heap and the second fills the gaps below it.
          const level = k ? 0.75 : 1;
          const o = n++ * heap.stride;
          heap.data[o] = (x + a) * CELL;
          heap.data[o + 1] = Math.max(r * 0.8, top * level * (0.8 + 0.3 * b) - r * 0.4);
          heap.data[o + 2] = (y + scatter(x, y, k * 4 + 3)) * CELL;
          heap.data[o + 3] = r;
          heap.data[o + 4] = scatter(x, y, k + 40);
          heap.data[o + 5] = born[i] + a * 0.15;
        }
        if (scatter(x, y, 77) < 0.035 && free < MAX_FLOATERS) {
          const o = free++ * floaters.stride;
          floaters.data[o] = (x + 0.5) * CELL;
          floaters.data[o + 1] = top;
          floaters.data[o + 2] = (y + 0.5) * CELL;
          floaters.data[o + 3] = scatter(x, y, 78);
        }
      }
    }
    heap.geometry.instanceCount = n;
    floaters.geometry.instanceCount = free;
    this.heapMesh.visible = n > 0;
    this.floaterMesh.visible = free > 0;
    heap.changed();
    floaters.changed();
  }

  /** A twinkle where the floor has just been cleaned. */
  private glint(x: number, y: number): void {
    const o = (this.nextGlint++ % MAX_GLINTS) * this.glints.stride;
    this.glints.data[o] = (x + scatter(x, y, 3)) * CELL;
    this.glints.data[o + 1] = 0.02 + 0.12 * scatter(x, y, 4);
    this.glints.data[o + 2] = (y + scatter(x, y, 5)) * CELL;
    this.glints.data[o + 3] = this.time + 0.35 * scatter(x, y, 6);
    this.lastGlint = this.time;
    this.glintMesh.visible = true;
    this.glints.changed();
  }
}

const SIXTEENTHS = Array.from({ length: 17 }, (_, i) => THREE.DataUtils.toHalfFloat(i / 16));

/** Butter, honey and the foam under the bubbles, all on one sheet just above the floor. */
function gooMaterial(texture: THREE.Texture, clock: THREE.IUniform<number>): THREE.Material {
  const goo = new THREE.MeshPhysicalMaterial({ roughness: 0.25, specularIntensity: 0.3, clearcoat: 0.4, clearcoatRoughness: 0.08, transparent: true, depthWrite: false });
  goo.onBeforeCompile = (s) => {
    s.uniforms.uSpill = { value: texture };
    s.uniforms.uTime = clock;
    s.vertexShader = s.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec2 vSpot;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvSpot = (modelMatrix * vec4(position, 1.0)).xz;');
    s.fragmentShader = s.fragmentShader
      .replace('#include <common>', `#include <common>\n${NOISE}\n${GOO_TOOLS}`)
      .replace('#include <color_fragment>', GOO_COLOUR)
      .replace(
        '#include <normal_fragment_begin>',
        `float faceDirection = 1.0;
        vec3 normal = normalize((viewMatrix * vec4(gooNormal, 0.0)).xyz);
        vec3 nonPerturbedNormal = normal;`,
      )
      .replace('#include <roughnessmap_fragment>', 'float roughnessFactor = mix(roughness, 0.9, foam * (1.0 - body));')
      // Without this the steep rim mirrors the ceiling as a thin white line.
      .replace(
        '#include <lights_physical_fragment>',
        `#include <lights_physical_fragment>
        material.clearcoat *= smoothstep(0.3, 0.9, height);
        material.specularF90 *= smoothstep(0.3, 0.9, height);`,
      )
      .replace('#include <emissivemap_fragment>', 'totalEmissiveRadiance += glow;')
      .replace(
        '#include <opaque_fragment>',
        `outgoingLight = mix(vec3(0.05, 0.02, 0.03), outgoingLight, solid / max(0.001, diffuseColor.a));
        #include <opaque_fragment>`,
      );
  };
  return goo;
}

const GOO_TOOLS = `
  varying vec2 vSpot;
  uniform highp sampler2D uSpill;
  uniform float uTime;
  const float EDGE = 0.31;
  /** The cells as one smooth field, with its slope, so that a staircase of cells reads as a curve. */
  void readSpill(vec2 cell, out vec3 value, out vec3 dx, out vec3 dy) {
    vec2 p = cell - 0.5;
    vec2 i = floor(p), f = p - i, g = 1.0 - f;
    vec4 wx = vec4(g.x * g.x * g.x, 4.0 - 6.0 * f.x * f.x + 3.0 * f.x * f.x * f.x, 4.0 - 6.0 * g.x * g.x + 3.0 * g.x * g.x * g.x, f.x * f.x * f.x) / 6.0;
    vec4 wy = vec4(g.y * g.y * g.y, 4.0 - 6.0 * f.y * f.y + 3.0 * f.y * f.y * f.y, 4.0 - 6.0 * g.y * g.y + 3.0 * g.y * g.y * g.y, f.y * f.y * f.y) / 6.0;
    vec4 sx = vec4(-g.x * g.x, f.x * (3.0 * f.x - 4.0), g.x * (4.0 - 3.0 * g.x), f.x * f.x) * 0.5;
    vec4 sy = vec4(-g.y * g.y, f.y * (3.0 * f.y - 4.0), g.y * (4.0 - 3.0 * g.y), f.y * f.y) * 0.5;
    ivec2 last = textureSize(uSpill, 0) - 1;
    value = dx = dy = vec3(0.0);
    for (int b = 0; b < 4; b++)
      for (int a = 0; a < 4; a++) {
        vec3 t = texelFetch(uSpill, clamp(ivec2(i) + ivec2(a - 1, b - 1), ivec2(0), last), 0).rgb;
        value += t * wx[a] * wy[b];
        dx += t * sx[a] * wy[b];
        dy += t * wx[a] * sy[b];
      }
  }
  /** Long soft waves, as a knife or a sock leaves them. */
  float streaks(vec2 p) {
    float bend = noise2(p * 1.3) * 2.5;
    return noise2(vec2(p.x * 0.9 + p.y * 0.5 + bend, (p.y - p.x * 0.45) * 9.0 + bend * 3.0));
  }
  float swell(vec2 p) { return noise2(p * 2.6) + 0.5 * noise2(p * 5.7 + 4.0); }`;

const GOO_COLOUR = `
  vec3 spill, spillX, spillY;
  readSpill(vSpot / ${CELL.toFixed(4)}, spill, spillX, spillY);
  float goo = spill.r + spill.g;
  float shade = dot(texture2D(uSpill, (vSpot + vec2(-0.02, -0.085)) / ${CELL.toFixed(4)} / vec2(textureSize(uSpill, 0))).rg, vec2(1.0));
  float under = max(smoothstep(0.2, 0.55, shade), smoothstep(EDGE - 0.16, EDGE, goo)) * 0.42;
  float brim = fwidth(goo) * 0.8 + 0.004;
  float body = smoothstep(EDGE - brim, EDGE + brim, goo);
  float foam = smoothstep(0.5, 0.85, spill.b + goo) * step(0.02, spill.b);
  if (max(max(body, foam), under) < 0.01) discard;

  float honey = smoothstep(0.35, 0.65, spill.g / max(0.001, goo));
  // A quarter circle from the edge up to the flat top.
  float climb = clamp((goo - EDGE) / 0.45, 0.0, 1.0);
  float height = sqrt(max(0.0, climb * (2.0 - climb)));
  float steepness = (1.0 - climb) / max(0.3, height) / 0.45 / ${CELL.toFixed(4)};
  vec2 slope = vec2(spillX.r + spillX.g, spillY.r + spillY.g) * steepness * mix(0.034, 0.05, honey);
  vec2 drift = vSpot + honey * vec2(sin(uTime * 0.23), cos(uTime * 0.19)) * 0.16;
  float streak = streaks(vSpot);
  float wave = swell(drift);
  vec2 e = vec2(0.02, 0.0);
  vec2 ripple = vec2(swell(drift + e) - wave, swell(drift + e.yx) - wave) / e.x;
  vec2 comb = vec2(streaks(vSpot + e) - streak, streaks(vSpot + e.yx) - streak) / e.x;
  slope += height * (ripple * mix(0.03, 0.022, honey) + comb * 0.014 * (1.0 - honey));
  vec3 gooNormal = normalize(vec3(-slope.x, 1.0, -slope.y));
  gooNormal = normalize(mix(vec3(0.0, 1.0, 0.0), gooNormal, body));

  vec3 butter = mix(vec3(0.66, 0.19, 0.0), vec3(0.81, 0.49, 0.0), smoothstep(0.35, 0.95, height));
  butter = mix(butter, vec3(0.95, 0.62, 0.02), smoothstep(0.55, 0.85, streak) * 0.6 * height);
  butter = mix(butter, vec3(0.80, 0.37, 0.0), smoothstep(0.42, 0.2, streak) * 0.4 * height);
  // Honey is clear: thin at the edge it glows, thick in the middle it goes dark.
  float deep = smoothstep(0.1, 1.0, height) * (0.7 + 0.2 * wave);
  vec3 amber = mix(vec3(0.74, 0.21, 0.0), vec3(0.30, 0.052, 0.0), deep);
  vec3 glow = vec3(0.0);
  float curl = abs(noise2(drift * 3.1 + vec2(uTime * 0.05, 0.0)) - noise2(drift * 2.7 - vec2(0.0, uTime * 0.06) + 9.0));
  glow += honey * body * vec3(0.9, 0.28, 0.0) * (0.07 * smoothstep(0.2, 0.0, curl) * height + 0.22 * (1.0 - deep));
  // Lamps above, mirrored in the bumps. They give the wet shine that the soft light of a room lacks.
  vec3 toEye = normalize((vec4(vViewPosition, 0.0) * viewMatrix).xyz);
  vec3 bounce = reflect(-toEye, normalize(gooNormal * vec3(0.55, 1.0, 0.55)));
  vec2 roof = (vSpot + bounce.xz / max(0.25, bounce.y) * 4.0) * vec2(0.24, 0.36);
  vec2 lamp = abs(fract(roof) - 0.5);
  // Where the picture of the lamp is squeezed below a pixel it would only flicker.
  vec2 squeezed = fwidth(roof);
  glow += vec3(1.0, 0.94, 0.8) * smoothstep(0.17, 0.09, lamp.x) * smoothstep(0.085, 0.035, lamp.y) * mix(0.34, 0.42, honey) * body * smoothstep(0.75, 0.97, height) * smoothstep(0.16, 0.05, max(squeezed.x, squeezed.y));
  diffuseColor.rgb = mix(mix(butter, amber, honey), vec3(0.72, 0.70, 0.88), foam * (1.0 - body));
  // The puddle lies over its own shadow.
  float solid = max(foam * 0.92, body * mix(0.98, 0.93, honey));
  diffuseColor.a = solid + under * (1.0 - solid);`;

/** The heap. Each bubble breathes a little, and some pop and grow back. */
const sudsMaterial = (clock: THREE.IUniform<number>) =>
  ballMaterial({
    uniforms: { uTime: clock },
    roughness: 0.18,
    vertex: `
      attribute vec4 aBall; // middle and radius
      attribute vec2 aLook; // seed, and when it appeared
      uniform float uTime;
      void place(out vec3 centre, out vec2 size, out vec2 along) {
        float seed = aLook.x;
        float grown = clamp((uTime - aLook.y) * 5.0, 0.0, 1.0);
        float r = aBall.w * grown * (1.0 + 0.5 * sin(grown * 3.14159));
        r *= 1.0 + 0.05 * sin(uTime * (1.5 + seed * 2.0) + seed * 60.0);
        // One in three swells up, pops and starts again.
        float round = fract(uTime / (3.0 + 6.0 * hash1(seed + 0.3)) + seed * 17.0);
        if (hash1(seed + 0.7) < 0.33) r *= smoothstep(0.0, 0.12, round) * (1.0 + 0.3 * smoothstep(0.75, 0.97, round)) * step(round, 0.985);
        centre = aBall.xyz + vec3(0.0, 0.010 * sin(uTime * 1.7 + seed * 40.0), 0.0);
        size = vec2(r);
        along = vec2(1.0, 0.0);
        vSeed = seed;
        float pick = hash1(seed + 0.11);
        vTint = pick < 0.40 ? vec3(0.86, 0.87, 0.93) : pick < 0.60 ? vec3(0.95, 0.56, 0.78) : pick < 0.80 ? vec3(0.48, 0.75, 0.95) : pick < 0.93 ? vec3(0.50, 0.90, 0.76) : vec3(0.70, 0.60, 0.95);
      }`,
    colour: `
      float rim = 1.0 - ball.z;
      vec3 sheen = film(rim * 1.1 + vSeed * 3.0 + ball.y * 0.35);
      diffuseColor.rgb = mix(vTint, sheen, 0.45 * smoothstep(0.12, 0.8, rim));
      // Light comes through from behind, brighter near the bottom edge.
      totalEmissiveRadiance += diffuseColor.rgb * (0.02 + 0.20 * smoothstep(0.35, 1.0, rim) * (0.6 - 0.4 * ball.y));
      // The bright spot that sells it as a bubble.
      totalEmissiveRadiance += vec3(0.9) * smoothstep(0.93, 0.98, dot(ball, normalize(vec3(-0.42, 0.55, 0.72))));`,
  });

/** Clear bubbles that leave the heap, rise and pop. */
function floaterMaterial(clock: THREE.IUniform<number>): THREE.Material {
  return new THREE.ShaderMaterial({
    uniforms: { uTime: clock },
    transparent: true,
    depthWrite: false,
    premultipliedAlpha: true,
    vertexShader: `
      attribute vec4 aBall;
      uniform float uTime;
      varying vec2 vDisc;
      varying float vSeed;
      varying float vAge;
      ${NOISE}
      void main() {
        float seed = aBall.w;
        float cycle = uTime / (4.0 + 3.0 * seed) + seed * 13.0;
        float round = fract(cycle);
        float turn = hash1(floor(cycle) + seed * 7.0);
        vAge = clamp(round / 0.6, 0.0, 1.0);
        vSeed = seed + turn;
        vec3 p = aBall.xyz + vec3(turn - 0.5, 0.0, fract(turn * 9.0) - 0.5) * 0.5;
        p += vec3(sin(uTime * 1.3 + seed * 30.0) * 0.10, vAge * (0.9 + turn), cos(uTime * 1.1 + seed * 20.0) * 0.06) * smoothstep(0.0, 0.2, vAge);
        float r = (0.035 + 0.05 * turn) * smoothstep(0.0, 0.12, vAge) * (1.0 + 0.5 * smoothstep(0.96, 1.0, vAge)) * step(round, 0.6);
        vDisc = position.xy;
        vec4 mv = viewMatrix * vec4(p, 1.0);
        mv.xy += position.xy * r;
        gl_Position = projectionMatrix * mv;
      }`,
    fragmentShader: `
      varying vec2 vDisc;
      varying float vSeed;
      varying float vAge;
      ${NOISE}
      ${CLEAR_BUBBLE}
      void main() {
        gl_FragColor = clearBubble(vDisc, vSeed) * (1.0 - smoothstep(0.96, 1.0, vAge));
        #include <colorspace_fragment>
      }`,
  });
}

function glintMaterial(clock: THREE.IUniform<number>): THREE.Material {
  return new THREE.ShaderMaterial({
    uniforms: { uTime: clock },
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    vertexShader: `
      attribute vec4 aBall;
      uniform float uTime;
      varying vec2 vDisc;
      void main() {
        float age = (uTime - aBall.w) / 0.55;
        float r = age > 0.0 && age < 1.0 ? 0.19 * sin(age * 3.14159) : 0.0;
        float turn = age * 0.5;
        vDisc = position.xy;
        vec4 mv = viewMatrix * vec4(aBall.xyz, 1.0);
        mv.z += 0.2; // clear of the floor
        mv.xy += mat2(cos(turn), sin(turn), -sin(turn), cos(turn)) * position.xy * r;
        gl_Position = projectionMatrix * mv;
      }`,
    fragmentShader: `
      varying vec2 vDisc;
      void main() {
        vec2 p = abs(vDisc);
        float rays = smoothstep(1.15, 0.35, sqrt(p.x) + sqrt(p.y));
        float star = rays * rays + 0.12 * smoothstep(0.6, 0.0, length(p));
        gl_FragColor = vec4(vec3(1.0, 0.98, 0.9) * min(1.0, star), 1.0);
        #include <colorspace_fragment>
      }`,
  });
}
