import * as THREE from 'three';

/**
 * Round things drawn as one flat square each. The square always faces the
 * camera and the shader shades it like a ball, so a thousand bubbles cost two
 * thousand triangles and still have perfectly round edges.
 */

export const NOISE = `
  float hash1(float n) { return fract(sin(n * 12.9898) * 43758.5453); }
  float hash2(vec2 p) { vec3 q = fract(vec3(p.xyx) * 0.1031); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }
  float noise2(vec2 p) {
    vec2 i = floor(p), f = fract(p);
    f = f * f * (3.0 - 2.0 * f);
    return mix(mix(hash2(i), hash2(i + vec2(1.0, 0.0)), f.x), mix(hash2(i + vec2(0.0, 1.0)), hash2(i + vec2(1.0, 1.0)), f.x), f.y);
  }
  /** The colours of a soap film: pink, gold, mint and blue. */
  vec3 film(float t) { return 0.5 + 0.5 * cos(6.28318 * (t + vec3(0.0, 0.36, 0.68))); }`;

/** A see-through soap bubble on a disc from -1 to 1, with its colour already multiplied by its opacity. Needs NOISE. */
export const CLEAR_BUBBLE = `
  vec4 clearBubble(vec2 p, float seed) {
    float d = length(p);
    float soft = fwidth(d);
    float edge = 1.0 - smoothstep(1.0 - soft * 1.5, 1.0, d);
    float rim = smoothstep(0.45, 0.98, d);
    vec3 colour = mix(vec3(0.62, 0.88, 1.0), film(d * 1.3 + p.y * 0.4 + seed * 3.0), 0.7);
    float alpha = 0.16 + 0.84 * rim;
    float shine = smoothstep(0.24, 0.12, length((p - vec2(-0.38, 0.42)) * vec2(1.0, 1.3)));
    shine += 0.6 * smoothstep(0.12, 0.05, length(p - vec2(0.42, -0.45)));
    return vec4(colour * alpha + shine, min(1.0, alpha + shine)) * edge;
  }`;

/** One square, to be drawn `max` times with its own numbers for each copy. */
export function squares(max: number, layout: Record<string, number>): { geometry: THREE.InstancedBufferGeometry; data: Float32Array; stride: number; changed: () => void } {
  const stride = Object.values(layout).reduce((a, b) => a + b, 0);
  const data = new Float32Array(max * stride);
  const buffer = new THREE.InstancedInterleavedBuffer(data, stride);
  buffer.setUsage(THREE.DynamicDrawUsage);
  const geometry = new THREE.InstancedBufferGeometry();
  geometry.setAttribute('position', new THREE.BufferAttribute(new Float32Array([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0]), 3));
  geometry.setAttribute('normal', new THREE.BufferAttribute(new Float32Array([0, 1, 0, 0, 1, 0, 0, 1, 0, 0, 1, 0]), 3));
  geometry.setIndex([0, 1, 2, 0, 2, 3]);
  let at = 0;
  for (const [name, size] of Object.entries(layout)) {
    geometry.setAttribute(name, new THREE.InterleavedBufferAttribute(buffer, size, at));
    at += size;
  }
  geometry.instanceCount = max;
  return { geometry, data, stride, changed: () => void (buffer.needsUpdate = true) };
}

export interface BallShader {
  uniforms: Record<string, THREE.IUniform>;
  /** Attributes, and `void place(out vec3 centre, out vec2 size, out vec2 along)`: size runs along and across `along`, a direction on the screen. It also sets vTint and vSeed. */
  vertex: string;
  /** Sets `diffuseColor.rgb` and may add to `totalEmissiveRadiance`. Knows `ball` (the normal, towards the camera is z), `vTint` and `vSeed`. */
  colour: string;
  roughness?: number;
}

/** A lit, shadowed, solid ball for the squares above. */
export function ballMaterial({ uniforms, vertex, colour, roughness = 0.25 }: BallShader): THREE.Material {
  const m = new THREE.MeshPhysicalMaterial({ roughness });
  // Smooths the round edge with the samples that the canvas already has.
  m.alphaToCoverage = true;
  m.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, uniforms);
    s.vertexShader = s.vertexShader
      .replace('#include <common>', `#include <common>\nvarying vec2 vDisc;\nvarying vec2 vAlong;\nvarying vec3 vTint;\nvarying float vSeed;\n${NOISE}\n${vertex}`)
      .replace('#include <begin_vertex>', 'vec3 transformed;\nvec2 ballSize;\nvec2 ballAlong;\nplace(transformed, ballSize, ballAlong);')
      .replace(
        '#include <project_vertex>',
        `vec4 mvPosition = modelViewMatrix * vec4(transformed, 1.0);
        vDisc = position.xy * 1.04;
        vAlong = ballAlong;
        vec2 reach = vDisc * ballSize;
        mvPosition.xy += ballAlong * reach.x + vec2(-ballAlong.y, ballAlong.x) * reach.y;
        // Half way to the front of the ball, so that it covers what is inside it.
        mvPosition.z += ballSize.y * 0.45;
        gl_Position = projectionMatrix * mvPosition;`,
      );
    s.fragmentShader = s.fragmentShader
      .replace('#include <common>', `#include <common>\nvarying vec2 vDisc;\nvarying vec2 vAlong;\nvarying vec3 vTint;\nvarying float vSeed;\n${NOISE}`)
      .replace(
        '#include <color_fragment>',
        `float out2 = length(vDisc);
        float brim = fwidth(out2);
        if (out2 > 1.0 + brim) discard;
        vec2 onScreen = vAlong * vDisc.x + vec2(-vAlong.y, vAlong.x) * vDisc.y;
        vec3 ball = normalize(vec3(onScreen, sqrt(max(0.0, 1.0 - out2 * out2)) + 0.02));
        ${colour}
        diffuseColor.a = 1.0 - smoothstep(1.0 - brim, 1.0 + brim * 0.5, out2);`,
      )
      .replace('#include <normal_fragment_begin>', 'float faceDirection = 1.0;\nvec3 normal = ball;\nvec3 nonPerturbedNormal = normal;');
  };
  m.customProgramCacheKey = () => vertex + colour;
  return m;
}
