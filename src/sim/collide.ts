import { KINDS } from './kinds';
import { cos, sin } from './math';
import type { Body } from './world';

export interface Contact {
  a: Body;
  b: Body;
  /** Unit normal from a to b. */
  nx: number;
  ny: number;
  depth: number;
  px: number;
  py: number;
}

/** Free to be bumped, pushed or grabbed: not in someone's hands or in a trolley. */
export const isLoose = (b: Body) => b.alive && b.heldBy < 0 && b.inside < 0;

/** Distance from the middle to the furthest side. */
export const girth = (b: Body) => (b.r > 0 ? b.r : Math.max(b.hx, b.hy));

export const invMass = (b: Body) => (b.mass > 0 ? 1 / b.mass : 0);

/** Players never spin, so that a bump can't turn them away from their aim. */
export function invInertia(b: Body): number {
  if (b.mass === 0 || b.kind === 'player') return 0;
  return b.r > 0 ? 2 / (b.mass * b.r * b.r) : 3 / (b.mass * (b.hx * b.hx + b.hy * b.hy));
}

export const isMoving = (b: Body) => b.vx !== 0 || b.vy !== 0 || b.spin !== 0 || b.vz !== 0;

export function applyImpulse(b: Body, jx: number, jy: number, px: number, py: number): void {
  const im = invMass(b);
  b.vx += jx * im;
  b.vy += jy * im;
  b.spin += ((px - b.x) * jy - (py - b.y) * jx) * invInertia(b);
}

/** Speed that a push of one unit along (nx, ny) at (px, py) gives to that point. */
export function give(b: Body, nx: number, ny: number, px: number, py: number): number {
  const cross = (px - b.x) * ny - (py - b.y) * nx;
  return invMass(b) + cross * cross * invInertia(b);
}

/** Speed of b relative to a at a point, along (nx, ny). */
export function closing(a: Body, b: Body, nx: number, ny: number, px: number, py: number): number {
  const vx = b.vx - b.spin * (py - b.y) - (a.vx - a.spin * (py - a.y));
  const vy = b.vy + b.spin * (px - b.x) - (a.vy + a.spin * (px - a.x));
  return vx * nx + vy * ny;
}

/** Nearest point on the outline of b to (x, y), and whether (x, y) is inside. */
export function closestPoint(b: Body, x: number, y: number): { x: number; y: number; inside: boolean } {
  const dx = x - b.x;
  const dy = y - b.y;
  if (b.r > 0) {
    const d = Math.sqrt(dx * dx + dy * dy);
    if (d === 0) return { x: b.x + b.r, y: b.y, inside: true };
    return { x: b.x + (dx / d) * b.r, y: b.y + (dy / d) * b.r, inside: d < b.r };
  }
  const c = cos(b.angle);
  const s = sin(b.angle);
  const lx = dx * c + dy * s;
  const ly = dy * c - dx * s;
  let qx = Math.max(-b.hx, Math.min(b.hx, lx));
  let qy = Math.max(-b.hy, Math.min(b.hy, ly));
  const inside = qx === lx && qy === ly;
  if (inside) {
    if (b.hx - Math.abs(lx) < b.hy - Math.abs(ly)) qx = lx < 0 ? -b.hx : b.hx;
    else qy = ly < 0 ? -b.hy : b.hy;
  }
  return { x: b.x + qx * c - qy * s, y: b.y + qx * s + qy * c, inside };
}

export function contains(b: Body, x: number, y: number): boolean {
  const dx = x - b.x;
  const dy = y - b.y;
  if (b.r > 0) return dx * dx + dy * dy < b.r * b.r;
  // Save the turning for points that could be inside.
  if (dx * dx + dy * dy > b.hx * b.hx + b.hy * b.hy) return false;
  const c = cos(b.angle);
  const s = sin(b.angle);
  return Math.abs(dx * c + dy * s) < b.hx && Math.abs(dy * c - dx * s) < b.hy;
}

const boundingRadius = (b: Body) => (b.r > 0 ? b.r : Math.sqrt(b.hx * b.hx + b.hy * b.hy));

function overlapsInHeight(a: Body, b: Body): boolean {
  // Rugs go under furniture and feet, and are stopped only by the building.
  if (KINDS[a.kind].flat || KINDS[b.kind].flat)
    return (a.mass === 0 || b.mass === 0) && !KINDS[a.kind].driven && !KINDS[b.kind].driven;
  const aLow = a.z + (KINDS[a.kind].gap ?? 0);
  const bLow = b.z + (KINDS[b.kind].gap ?? 0);
  // A little slack lets something that rests on a table top clear its edge.
  return aLow < b.z + b.h - 0.03 && bLow < a.z + a.h - 0.03;
}

export function findContacts(a: Body, b: Body, out: Contact[]): void {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  // Cheap test first: this runs for every pair of things in the room.
  const near = a.hx + a.hy + b.hx + b.hy;
  if (dx > near || dx < -near || dy > near || dy < -near) return;
  const reach = boundingRadius(a) + boundingRadius(b);
  if (dx * dx + dy * dy >= reach * reach || !overlapsInHeight(a, b)) return;
  if (a.r > 0 && b.r > 0) {
    const d = Math.sqrt(dx * dx + dy * dy);
    const nx = d > 0 ? dx / d : 1;
    const ny = d > 0 ? dy / d : 0;
    out.push({ a, b, nx, ny, depth: reach - d, px: a.x + nx * a.r, py: a.y + ny * a.r });
  } else if (a.r > 0) {
    discBox(a, b, out);
  } else if (b.r > 0) {
    discBox(b, a, out);
  } else {
    boxBox(a, b, out);
  }
}

function discBox(disc: Body, box: Body, out: Contact[]): void {
  const q = closestPoint(box, disc.x, disc.y);
  let nx = q.x - disc.x;
  let ny = q.y - disc.y;
  const d = Math.sqrt(nx * nx + ny * ny);
  if (d === 0 || (!q.inside && d >= disc.r)) return;
  nx /= d;
  ny /= d;
  if (q.inside) out.push({ a: disc, b: box, nx: -nx, ny: -ny, depth: disc.r + d, px: q.x, py: q.y });
  else out.push({ a: disc, b: box, nx, ny, depth: disc.r - d, px: q.x, py: q.y });
}

function corners(b: Body): [number, number][] {
  const c = cos(b.angle);
  const s = sin(b.angle);
  const at = (x: number, y: number): [number, number] => [b.x + x * c - y * s, b.y + x * s + y * c];
  return [at(b.hx, b.hy), at(-b.hx, b.hy), at(-b.hx, -b.hy), at(b.hx, -b.hy)];
}

function boxBox(a: Body, b: Body, out: Contact[]): void {
  const ca = corners(a);
  const cb = corners(b);
  let depth = Infinity;
  let nx = 0;
  let ny = 0;
  for (const box of [a, b]) {
    const c = cos(box.angle);
    const s = sin(box.angle);
    for (const [ax, ay] of [
      [c, s],
      [-s, c],
    ]) {
      let aLo = Infinity;
      let aHi = -Infinity;
      let bLo = Infinity;
      let bHi = -Infinity;
      for (let i = 0; i < 4; i++) {
        const pa = ca[i][0] * ax + ca[i][1] * ay;
        const pb = cb[i][0] * ax + cb[i][1] * ay;
        aLo = Math.min(aLo, pa);
        aHi = Math.max(aHi, pa);
        bLo = Math.min(bLo, pb);
        bHi = Math.max(bHi, pb);
      }
      const forward = aHi - bLo;
      const back = bHi - aLo;
      if (forward <= 0 || back <= 0) return;
      const d = Math.min(forward, back);
      if (d < depth) {
        depth = d;
        const side = forward < back ? 1 : -1;
        nx = ax * side;
        ny = ay * side;
      }
    }
  }
  const points = [...ca.filter(([x, y]) => contains(b, x, y)), ...cb.filter(([x, y]) => contains(a, x, y))];
  if (points.length === 0) points.push([(a.x + b.x) / 2, (a.y + b.y) / 2]);
  for (const [px, py] of points.slice(0, 2)) out.push({ a, b, nx, ny, depth, px, py });
}
