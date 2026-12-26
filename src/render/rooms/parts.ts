import * as THREE from 'three';
import { Reflector } from 'three/addons/objects/Reflector.js';
import { gloss, mesh } from '../materials';

/** The light in a room. */
export interface RoomLight {
  /** Light from above, light bounced off the floor, and how much of both. */
  sky: number;
  bounce: number;
  fill: number;
  sun: number;
  sunStrength: number;
  /** Where the sun stands, from the middle of the room. */
  from: [number, number, number];
  /** How strongly glossy things mirror the room. */
  shine: number;
  exposure: number;
}

export interface Room {
  object: THREE.Group;
  background: number;
  light: RoomLight;
  /** For fittings that move or flicker. */
  update?(time: number, dt: number): void;
  /** Doors that a mode can drive: 0 is shut, 1 is open, and null leaves them to themselves. */
  doors?: { open: number | null }[];
  lift?: { open: number | null | undefined };
}

export const DAYLIGHT: RoomLight = {
  sky: 0xfff4e6,
  bounce: 0xffc9a8,
  fill: 0.9,
  sun: 0xfff1dc,
  sunStrength: 2.3,
  from: [5, 13, 7],
  shine: 0.55,
  exposure: 1.02,
};

export const WALL_H = 3.1;

export interface FloorStyle {
  /** The two tile colours, as CSS colours. */
  a: string;
  b: string;
  grout: string;
  /** Side of a tile in metres. */
  tile?: number;
  /** 0 is a perfect mirror and 1 hides the reflection. */
  cover?: number;
}

/** A CSS colour with its opacity, for a shader. */
function ink(css: string): THREE.Vector4 {
  const [r, g, b, alpha = 1] = (css.match(/^rgba?\(([^)]+)\)/)?.[1] ?? '').split(/[,/\s]+/).filter(Boolean).map(Number);
  const c = new THREE.Color().setStyle(b === undefined ? css : `rgb(${r}, ${g}, ${b})`);
  return new THREE.Vector4(c.r, c.g, c.b, alpha);
}

const MIRROR_W = 1280;
const MIRROR_H = 720;
const MIRROR_BIAS = 0.002;

/** Tiles drawn from their position, so each one can differ a little and the lines never shimmer. */
const TILE_COLOUR = `
  vec2 tileAt = vFloor / uTile;
  vec2 tileId = floor(tileAt);
  vec2 soft = fwidth(tileAt) + 1e-4;
  vec2 stripe = 2.0 * (abs(fract((tileAt - 0.5 * soft) * 0.5) - 0.5) - abs(fract((tileAt + 0.5 * soft) * 0.5) - 0.5)) / soft;
  float dark = 0.5 - 0.5 * stripe.x * stripe.y;
  float odd = tileHash(tileId);
  vec3 tile = mix(uTileA, uTileB, dark) * (0.975 + 0.05 * odd);
  // A rounded edge: it catches the light on the far left and falls away on the near right.
  vec2 px = soft * uTile;
  vec2 into = fract(tileAt) * uTile;
  vec2 lit = 1.0 - smoothstep(vec2(0.0), vec2(0.03) + px, into);
  vec2 shaded = 1.0 - smoothstep(vec2(0.0), vec2(0.03) + px, uTile - into);
  tile *= 1.0 + 0.07 * max(lit.x, lit.y) - 0.09 * max(shaded.x, shaded.y);
  vec2 gap = min(into, uTile - into);
  vec2 line = (1.0 - smoothstep(vec2(0.005), vec2(0.005) + px, gap)) * min(vec2(1.0), 0.016 / px);
  tile = mix(tile, uGrout.rgb, max(line.x, line.y) * uGrout.a);
  // Lamps wash colours out, so start from richer ones.
  diffuseColor.rgb = pow(tile, vec3(1.16));`;

/**
 * The mirror picture, blurred more the higher a thing stands above the floor.
 * The clip plane of the mirror camera is the floor itself, so its depth
 * picture gives that height with very little work.
 */
const REFLECTION = `
  {
    vec2 at = vMirror.xy / vMirror.w;
    float far = length(vViewPosition);
    vec3 up = normalize((viewMatrix * vec4(0.0, 1.0, 0.0, 0.0)).xyz);
    float steep = max(0.05, dot(vViewPosition / far, up));
    float away = 0.0;
    for (int i = 0; i < 5; i++) {
      vec2 o = i == 0 ? vec2(0.0) : vec2(i < 3 ? 1.0 : -1.0, i % 2 == 0 ? 1.0 : -1.0) * vec2(0.0035, 0.006);
      float k = 2.0 * texture2D(uMirrorDepth, at + o).r * vMirror.w / uClipScale;
      away += min(9.0, k / max(0.02, steep - k / far));
    }
    away /= 5.0;
    // Every tile lies a hair out of true, which breaks the picture at the joints.
    at += (vec2(odd, fract(odd * 7.3)) - 0.5) * 0.0035;
    vec2 blur = uLens * 0.034 * away / (vMirror.w * (1.0 + away / far));
    float level = clamp(log2(max(1.0, blur.y * ${MIRROR_H}.0)) - 0.6, 0.0, 5.0);
    vec3 seen = vec3(0.0);
    for (int i = 0; i < 8; i++) {
      float a = float(i) * 2.39996;
      seen += min(vec3(1.6), textureLod(uMirror, at + vec2(cos(a), sin(a)) * sqrt((float(i) + 0.5) / 8.0) * blur, level).rgb);
    }
    float grazing = pow(1.0 - steep, 3.0);
    float amount = uShine * (1.0 + 2.0 * grazing) * exp(-0.2 * away);
    // Soft lamps far above, which the room itself does not have. They make the wax gleam where nothing else is mirrored.
    vec3 eye = (vec4(vViewPosition / far, 0.0) * viewMatrix).xyz;
    vec2 roof = vFloor - eye.xz / max(0.2, eye.y) * 6.0 + (vec2(odd, fract(odd * 5.1)) - 0.5) * 0.25;
    float panel = smoothstep(0.1, 0.9, 0.5 + 0.5 * sin(roof.x * 1.15 + roof.y * 0.55)) * smoothstep(0.15, 0.8, 0.5 + 0.5 * sin(roof.y * 0.8 - roof.x * 0.3 + 1.0));
    outgoingLight += vec3(1.0, 0.97, 0.92) * panel * uShine * 0.3 * (0.35 + 0.65 * outgoingLight);
    outgoingLight = outgoingLight * (1.0 - 0.6 * amount) + seen * 0.125 * amount;
  }
  #include <opaque_fragment>`;

/** Freshly waxed tiles with a soft mirror in them. The corner is at 0, 0. */
export function waxFloor(width: number, depth: number, style: FloorStyle): THREE.Group {
  const { a, b, grout, tile = 1, cover = 0.84 } = style;
  const mirror = new Reflector(new THREE.PlaneGeometry(width, depth), {
    textureWidth: MIRROR_W,
    textureHeight: MIRROR_H,
    multisample: 0,
    clipBias: MIRROR_BIAS,
  });
  const target = mirror.getRenderTarget();
  target.texture.generateMipmaps = true;
  target.texture.minFilter = THREE.LinearMipmapLinearFilter;
  target.depthTexture = new THREE.DepthTexture(MIRROR_W, MIRROR_H);

  // The reflector only takes the picture. Its own flat material makes way for one that is lit like everything else.
  const plain = mirror.material as THREE.ShaderMaterial;
  const uniforms = {
    uMirror: { value: target.texture },
    uMirrorDepth: { value: target.depthTexture },
    uMirrorMatrix: { value: plain.uniforms.textureMatrix.value as THREE.Matrix4 },
    uClipScale: { value: 1 },
    uLens: { value: new THREE.Vector2(1, 1) },
    uShine: { value: (1 - cover) * 2.3 },
    uTile: { value: tile },
    uTileA: { value: new THREE.Color(a) },
    uTileB: { value: new THREE.Color(b) },
    uGrout: { value: ink(grout) },
  };
  const wax = new THREE.MeshPhysicalMaterial({ roughness: 0.32, specularIntensity: 0.45 });
  wax.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, uniforms);
    s.vertexShader = s.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec2 vFloor;\nvarying vec4 vMirror;\nuniform mat4 uMirrorMatrix;')
      .replace(
        '#include <begin_vertex>',
        `#include <begin_vertex>
        vFloor = vec2(position.x, position.y) + 0.5 * vec2(${width.toFixed(4)}, ${depth.toFixed(4)});
        vFloor.y = ${depth.toFixed(4)} - vFloor.y;
        vMirror = uMirrorMatrix * vec4(position, 1.0);`,
      );
    s.fragmentShader = s.fragmentShader
      .replace(
        '#include <common>',
        `#include <common>
        varying vec2 vFloor;
        varying vec4 vMirror;
        uniform sampler2D uMirror;
        uniform highp sampler2D uMirrorDepth;
        uniform float uClipScale, uShine, uTile;
        uniform vec2 uLens;
        uniform vec3 uTileA, uTileB;
        uniform vec4 uGrout;
        float tileHash(vec2 p) { vec3 q = fract(vec3(p.xyx) * 0.1031); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }`,
      )
      .replace('#include <color_fragment>', TILE_COLOUR)
      .replace('#include <opaque_fragment>', REFLECTION);
  };
  mirror.material = wax;
  plain.dispose();

  const takePicture = mirror.onBeforeRender;
  mirror.onBeforeRender = function (...args) {
    takePicture.apply(this, args);
    const e = mirror.getReflectionCamera(args[2]).projectionMatrix.elements;
    uniforms.uClipScale.value = Math.hypot(e[2], e[6], e[10] - 1 + MIRROR_BIAS);
    uniforms.uLens.value.set(e[0] / 2, e[5] / 2);
  };
  mirror.rotation.x = -Math.PI / 2;
  mirror.position.set(width / 2, 0, depth / 2);
  mirror.receiveShadow = true;
  // Last of the solid things, so that hidden floor is never shaded.
  mirror.renderOrder = 1;
  return new THREE.Group().add(mirror);
}

/** The thick edge that shows the room is a cutaway model. */
export function kerb(width: number, depth: number, colour: number): THREE.Group {
  const dark = gloss(colour, 0.5);
  return new THREE.Group().add(
    mesh(new THREE.BoxGeometry(width + 0.7, 0.5, 0.35), dark, width / 2, -0.17, depth + 0.175),
    mesh(new THREE.BoxGeometry(0.35, 0.5, depth), dark, -0.175, -0.26, depth / 2),
    mesh(new THREE.BoxGeometry(0.35, 0.5, depth), dark, width + 0.175, -0.26, depth / 2),
  );
}
