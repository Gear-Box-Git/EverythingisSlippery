/**
 * Maths for the simulation.
 *
 * Every machine in an online game must compute exactly the same numbers, so
 * the simulation may only use + - * / and Math.sqrt/floor/abs/min/max, which
 * are exact in every browser. Math.sin, cos, atan2, pow, exp and hypot are NOT
 * (engines may round them differently), so use the versions here instead.
 * tests/determinism.test.ts fails if one of those slips into src/sim.
 */
export const PI = 3.141592653589793;
export const TAU = 6.283185307179586;

export const clamp = (v: number, lo: number, hi: number) => (v < lo ? lo : v > hi ? hi : v);
export const len = (x: number, y: number) => Math.sqrt(x * x + y * y);

/** Wraps an angle into [-PI, PI). */
export const wrapAngle = (a: number) => a - TAU * Math.floor(a / TAU + 0.5);

export function sin(a: number): number {
  let x = wrapAngle(a);
  if (x > PI / 2) x = PI - x;
  else if (x < -PI / 2) x = -PI - x;
  const q = x * x;
  return (
    x *
    (1 - (q / 6) * (1 - (q / 20) * (1 - (q / 42) * (1 - (q / 72) * (1 - (q / 110) * (1 - (q / 156) * (1 - (q / 210) * (1 - q / 272))))))))
  );
}

export const cos = (a: number) => sin(a + PI / 2);

function atanUnit(z: number): number {
  // Halve the range first so that the series converges quickly.
  if (z > 0.4142135623730951) return PI / 4 + atanUnit((z - 1) / (z + 1));
  const q = z * z;
  let sum = 0;
  for (let n = 27; n >= 1; n -= 2) sum = 1 / n - q * sum;
  return z * sum;
}

export function atan2(y: number, x: number): number {
  const ax = Math.abs(x);
  const ay = Math.abs(y);
  if (ax === 0 && ay === 0) return 0;
  let a = ay <= ax ? atanUnit(ay / ax) : PI / 2 - atanUnit(ax / ay);
  if (x < 0) a = PI - a;
  return y < 0 ? -a : a;
}
