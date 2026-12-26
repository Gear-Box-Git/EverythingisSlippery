import * as THREE from 'three';

/**
 * The shape of the bean, in metres above the floor when it stands. The top is
 * exactly half a ball, so a face or a hat can slide over it to look up, down
 * or round without ever leaving the surface.
 */
export const DOME_R = 0.345;
export const DOME_Y = 0.99;
const BELLY_R = 0.375;
const BELLY_Y = 0.625;
const BOTTOM = 0.255;
/** The middle of the body. It leans and rolls about this point. */
export const CENTRE = 0.79;
/** Where trousers end and the bean begins. */
export const WAIST = 0.655;
export const SHOULDER = 0.755;
export const HIP = 0.365;

/** How wide the bean is at a height. */
export function girth(y: number): number {
  if (y >= DOME_Y) return Math.sqrt(Math.max(0, DOME_R ** 2 - (y - DOME_Y) ** 2));
  if (y >= BELLY_Y) {
    const k = (DOME_Y - y) / (DOME_Y - BELLY_Y);
    return DOME_R + (BELLY_R - DOME_R) * k * k * (3 - 2 * k);
  }
  const k = (BELLY_Y - y) / (BELLY_Y - BOTTOM);
  return BELLY_R * Math.sqrt(Math.max(0, 1 - k * k));
}

/** Half the outline between two heights, from the bottom up, moved outwards by `grow`. */
function outline(from: number, to: number, grow: number): THREE.Vector2[] {
  const points: THREE.Vector2[] = [];
  const add = (r: number, y: number) => {
    if (y >= from - 1e-6 && y <= to + 1e-6) points.push(new THREE.Vector2(r, y));
  };
  for (let i = 0; i <= 12; i++) {
    const a = (i / 12) * (Math.PI / 2);
    add(Math.sin(a) * (BELLY_R + grow), BELLY_Y - Math.cos(a) * (BELLY_Y - BOTTOM + grow));
  }
  for (let i = 1; i < 10; i++) {
    const y = BELLY_Y + ((DOME_Y - BELLY_Y) * i) / 10;
    add(girth(y) + grow, y);
  }
  for (let i = 0; i <= 12; i++) {
    const a = (i / 12) * (Math.PI / 2);
    add(Math.cos(a) * (DOME_R + grow), DOME_Y + Math.sin(a) * (DOME_R + grow));
  }
  return points;
}

/** The whole bean in one piece, so there is never a gap to look through. */
export const beanShape = () => new THREE.LatheGeometry(outline(-1, 9, 0), 40);

/** Clothes from the bottom up to `top`, with a rounded edge. */
export function bowlShape(top = WAIST, grow = 0.014): THREE.LatheGeometry {
  const points = outline(-1, top - 0.012, grow);
  const r = girth(top);
  points.push(
    new THREE.Vector2(r + grow, top - 0.008),
    new THREE.Vector2(r + grow * 0.75, top),
    new THREE.Vector2(r + grow * 0.3, top + 0.004),
    new THREE.Vector2(r - 0.01, top + 0.003),
  );
  return new THREE.LatheGeometry(points, 40);
}

/** Puts `part` on the skin of the body, facing outwards. `around` is 0 at the front. The result is centred on CENTRE. */
export function onBody<T extends THREE.Object3D>(part: T, around: number, y: number, out = 0): T {
  const slope = (girth(y + 0.01) - girth(y - 0.01)) / 0.02;
  const r = girth(y) + out;
  part.position.set(Math.sin(around) * r, y - CENTRE, Math.cos(around) * r);
  part.rotation.set(Math.atan(slope), around, 0, 'YXZ');
  return part;
}

const RAD = Math.PI / 180;
/** Puts `part` on the head, facing outwards. Degrees; the result is centred on the dome. */
export function onHead<T extends THREE.Object3D>(part: T, around: number, up: number, out = 0): T {
  const a = around * RAD;
  const e = up * RAD;
  const r = DOME_R + out;
  part.position.set(Math.sin(a) * Math.cos(e) * r, Math.sin(e) * r, Math.cos(a) * Math.cos(e) * r);
  part.rotation.set(-e, a, 0, 'YXZ');
  return part;
}

/** A bowl that fits over the head down to `up` degrees above the middle of the dome. */
export function capShape(up: number, grow: number, tall = 1): THREE.LatheGeometry {
  const points: THREE.Vector2[] = [];
  for (let i = 0; i <= 12; i++) {
    const a = (up + ((90 - up) * i) / 12) * RAD;
    const base = Math.sin(up * RAD);
    points.push(new THREE.Vector2(Math.cos(a) * (DOME_R + grow), (base + (Math.sin(a) - base) * tall) * (DOME_R + grow)));
  }
  return new THREE.LatheGeometry(points, 32);
}

/** How wide someone wedged into a basket is, `h` metres above their bottom: thin between the wires, and bulging out over the top. */
function wedged(h: number, free: number): number {
  const inside = 0.2 + 0.062 * Math.min(1, h / 0.38);
  const k = Math.min(1, Math.max(0, (h - 0.44) / 0.16));
  return Math.min(free, inside + (free - inside) * k * k * (3 - 2 * k));
}
/** Width in a basket compared with the usual width, at a height. */
export const squeezeAt = (y: number) => (y > BOTTOM + 0.6 || y <= BOTTOM ? 1 : wedged(y - BOTTOM, girth(y)) / Math.max(0.01, girth(y)));

/** A copy of part of the body (centred on CENTRE), squeezed into a basket. */
export function squeezed(shape: THREE.BufferGeometry): THREE.BufferGeometry {
  const g = shape.clone();
  const p = g.attributes.position;
  const n = g.attributes.normal;
  for (let i = 0; i < p.count; i++) {
    const [x, y, z] = [p.getX(i), p.getY(i), p.getZ(i)];
    const f = squeezeAt(y + CENTRE);
    const slope = (squeezeAt(y + CENTRE + 0.005) - squeezeAt(y + CENTRE - 0.005)) / 0.01;
    p.setXYZ(i, x * f, y, z * f);
    const [nx, nz] = [n.getX(i) / f, n.getZ(i) / f];
    const ny = n.getY(i) - slope * (x * nx + z * nz);
    const d = Math.hypot(nx, ny, nz) || 1;
    n.setXYZ(i, nx / d, ny / d, nz / d);
  }
  return g;
}
export const SEAT_LIFT = -BOTTOM;
