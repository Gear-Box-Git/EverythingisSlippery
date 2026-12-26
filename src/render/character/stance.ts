import * as THREE from 'three';
import type { Mood } from '../looks';
import { MOODS } from './face';
import { CENTRE } from './shape';

const V = THREE.Vector3;
const { clamp, lerp } = THREE.MathUtils;
export const smooth = (from: number, to: number, x: number) => {
  const k = clamp((x - from) / (to - from), 0, 1);
  return k * k * (3 - 2 * k);
};

/** A direction or a push in the character's own frame: x is towards hand 1, z is the way they face. */
export interface Flat {
  x: number;
  z: number;
}

/**
 * What the body should be doing this frame. The poses below fill it in, and
 * springs in the character chase it, so any pose can follow any other.
 * Everything is in the character's own frame: x to the side, y up from the
 * floor, z the way they face. Hand and foot 0 are at negative x.
 */
export class Stance {
  /** How far the body tips, as a slope. */
  readonly lean = new V();
  /** Turns of the body about its middle, in radians. Pitch is forwards. */
  pitch = 0;
  roll = 0;
  yaw = 0;
  /** Up or down from standing height. */
  lift = 0;
  /** Longer (above 0) or squashed (below 0). */
  stretch = 0;
  headYaw = 0;
  headPitch = 0;
  readonly hands = [new V(), new V()];
  handSize = 1;
  stiff = 190;
  damp = 13;
  /** How long the arms may get. */
  reach = 1.05;
  readonly feet = [new V(), new V()];
  readonly toes = [0, 0];
  footStiff = 420;
  /** Hands and feet are given from the middle of the body and turn with it. */
  whirl = false;
  /** How fast the body follows, per second. */
  quick = 14;
  moodA: Mood = MOODS.happy;
  moodB: Mood = MOODS.happy;
  mix = 0;
  moodQuick = 14;
  lookX = 0;
  lookY = 0;
  dizzy = false;

  /** Stands still with a face. Every pose starts from here. */
  reset(rest: Mood): void {
    this.lean.set(0, 0, 0);
    this.pitch = this.roll = this.yaw = this.lift = this.stretch = this.headYaw = 0;
    this.headPitch = -0.1;
    this.handSize = 1;
    this.stiff = 190;
    this.damp = 13;
    this.reach = 1.05;
    this.footStiff = 420;
    this.whirl = this.dizzy = false;
    this.quick = 14;
    this.moodA = this.moodB = rest;
    this.mix = this.lookX = this.lookY = 0;
    this.moodQuick = 14;
    for (let i = 0; i < 2; i++) {
      const s = i ? 1 : -1;
      this.hands[i].set(s * 0.53, 0.5, 0.1);
      this.feet[i].set(s * 0.16, 0.065, 0.02);
      this.toes[i] = 0;
    }
  }
  face(a: Mood, b: Mood = a, mix = 0): void {
    this.moodA = a;
    this.moodB = b;
    this.mix = mix;
  }
}

/** Breathes, sways, looks about. In socks the feet creep apart, and get pulled back with a hop. */
export function idle(s: Stance, t: number, energy: number, gaze: Flat, seed: number): void {
  const breath = Math.sin(t * 2.1 * energy + seed);
  s.stretch = breath * 0.016;
  s.lean.x = Math.sin(t * 0.9 * energy + seed) * 0.035;
  s.roll = -s.lean.x * 0.6;
  const cycle = (t * 0.22 * energy + seed * 0.37) % 1;
  const creep = cycle < 0.9 ? cycle / 0.9 : 1 - (cycle - 0.9) / 0.1;
  const hop = cycle > 0.9 ? Math.sin(((cycle - 0.9) / 0.1) * Math.PI) : 0;
  s.lift = hop * 0.05 - creep * 0.018;
  for (let i = 0; i < 2; i++) {
    const side = i ? 1 : -1;
    s.feet[i].x = side * (0.14 + creep * 0.075);
    s.feet[i].y += hop * 0.05;
    s.hands[i].x += side * (hop * 0.12 + breath * 0.012);
    s.hands[i].y += hop * 0.22 + breath * 0.018 + Math.sin(t * 1.3 + i * 2 + seed) * 0.015;
  }
  s.headYaw = gaze.x * 0.55;
  s.headPitch = -0.1 + gaze.z * 0.16;
  s.lookX = gaze.x * 0.8;
  s.lookY = -gaze.z * 0.6;
}

/** Tiny quick steps that hardly grip. */
export function shuffle(s: Stance, amount: number, stride: number, speed: number): void {
  if (amount < 0.01) return;
  const step = 0.13 + Math.min(0.07, speed * 0.04);
  s.lean.z += 0.3 * amount;
  s.headPitch += -0.24 * amount;
  s.lift += (Math.abs(Math.cos(stride)) * 0.03 - 0.015) * amount;
  s.roll += Math.sin(stride) * 0.1 * amount;
  s.yaw += Math.sin(stride) * 0.14 * amount;
  s.footStiff = lerp(s.footStiff, 2600, amount);
  for (let i = 0; i < 2; i++) {
    const side = i ? 1 : -1;
    const a = stride + i * Math.PI;
    const up = Math.max(0, Math.cos(a));
    s.feet[i].x = lerp(s.feet[i].x, side * 0.14, amount);
    s.feet[i].z += (Math.sin(a) * step - 0.03) * amount;
    s.feet[i].y += up * 0.11 * amount;
    s.toes[i] += (Math.sin(a) * -0.35 + up * 0.25) * amount;
    // Elbows out and little fists pumping.
    s.hands[i].lerp(TMP.set(side * 0.47, 0.6 + Math.sin(a) * 0.05, 0.22 - Math.sin(a) * 0.17), amount);
  }
  s.stiff = lerp(s.stiff, 520, amount);
  s.damp = lerp(s.damp, 30, amount);
}

/** Sliding for real: feet first, body behind, arms like windmills. `to` is the way they go. */
export function skid(s: Stance, amount: number, to: Flat, t: number, rest: Mood): void {
  if (amount < 0.01) return;
  const spin = t * 13;
  s.lean.x += (-to.x * 0.5 + Math.sin(t * 7.3) * 0.07) * amount;
  s.lean.z += (-to.z * 0.52 + Math.cos(t * 6.1) * 0.06) * amount;
  s.roll += Math.sin(t * 8.1) * 0.09 * amount;
  s.lift += 0.02 * amount;
  s.stretch += 0.05 * amount;
  s.headYaw += (to.z > -0.35 ? clamp(Math.atan2(to.x, to.z), -0.8, 0.8) : 0) * amount;
  s.headPitch += (to.z * 0.12 - 0.05) * amount;
  for (let i = 0; i < 2; i++) {
    const side = i ? 1 : -1;
    // One foot leads in the air, the other skids behind it.
    const ahead = i ? 0.52 : 0.06;
    s.feet[i].x = lerp(s.feet[i].x, side * 0.16 + to.x * ahead, amount);
    s.feet[i].z = lerp(s.feet[i].z, to.z * ahead, amount);
    s.feet[i].y += (i ? 0.25 + Math.sin(t * 9) * 0.05 : 0.005) * amount;
    s.toes[i] += (i ? -0.75 : -0.22) * to.z * amount;
    const a = spin + (i ? Math.PI * 0.8 : 0);
    s.hands[i].lerp(TMP.set(side * 0.55, 0.93 + Math.sin(a) * 0.33, -0.02 + Math.cos(a) * 0.36), amount);
  }
  s.stiff = lerp(s.stiff, 420, amount);
  s.damp = lerp(s.damp, 22, amount);
  s.face(s.moodA === rest ? rest : s.moodA, MOODS.panic, Math.max(s.mix, amount));
}

const WIND = { lean: [0.1, 0.24, 0.42], squash: [0.04, 0.1, 0.17], up: [0.6, 0.72, 0.86], back: [0.24, 0, -0.24], size: [1.15, 1.42, 1.75] } as const;

/** Winding up a push. Three clear steps: the fists pull further back and swell each time. */
export function windUp(s: Stance, notch: number, t: number, holding: boolean): void {
  const n = clamp(notch, 1, 3) - 1;
  const full = n === 2 ? 1 : 0;
  const shake = full * Math.sin(t * 62) * 0.016;
  s.lean.set(shake * 0.6, 0, -WIND.lean[n]);
  s.stretch = -WIND.squash[n];
  s.lift = -WIND.squash[n] * 0.4;
  s.quick = 26;
  s.headPitch = 0.02 + n * 0.08;
  s.headYaw = 0;
  s.feet[0].set(-0.17, 0.065, 0.14 + n * 0.05);
  s.feet[1].set(0.18, 0.065, -0.1 - n * 0.06);
  s.toes[0] = -0.25 * n;
  if (!holding) {
    s.handSize = WIND.size[n];
    for (let i = 0; i < 2; i++) s.hands[i].set((i ? 1 : -1) * (0.5 + n * 0.03) + shake, WIND.up[n] + shake, WIND.back[n]);
    s.stiff = 700;
    s.damp = 34;
  }
  s.face(MOODS.determined, MOODS.strain, n / 2);
  s.moodQuick = 26;
}

/** The push itself, `k` runs from 1 down to 0. A throw goes over the top and topples after its item. */
export function pushOut(s: Stance, k: number, throwing: boolean): void {
  const hold = smooth(0, 0.35, k);
  s.quick = 24;
  s.stiff = 1500;
  s.damp = 62;
  s.reach = 1.25;
  if (throwing) {
    const over = 1 - k;
    s.lean.z = lerp(s.lean.z, 0.62, hold);
    s.pitch += 0.25 * hold;
    s.headPitch -= 0.35 * hold;
    for (let i = 0; i < 2; i++)
      s.hands[i].lerp(TMP.set((i ? 1 : -1) * (0.17 + over * 0.1), 1.3 - over * 0.95, 0.62 + Math.sin(over * Math.PI) * 0.25), hold);
    s.feet[0].lerp(TMP.set(-0.12, 0.065, 0.12), hold);
    s.feet[1].lerp(TMP.set(0.18, 0.5, -0.5), hold);
    s.toes[1] = 1.1 * hold;
  } else {
    s.lean.z = lerp(s.lean.z, 0.46, hold);
    s.stretch += 0.1 * hold;
    for (let i = 0; i < 2; i++) s.hands[i].lerp(TMP.set((i ? 1 : -1) * 0.15, 0.82, 1.02), hold);
    s.feet[0].lerp(TMP.set(-0.16, 0.065, 0.1), hold);
    s.feet[1].lerp(TMP.set(0.17, 0.16, -0.42), hold);
    s.toes[1] = 0.9 * hold;
    s.handSize = 1 + 0.4 * hold;
  }
  s.face(MOODS.shout, s.moodB, 1 - hold);
  s.moodQuick = 30;
}

/** On the belly like a penguin: chin up, arms ahead, feet kicking behind. `t0` is seconds since the jump. */
export function flop(s: Stance, t: number, t0: number, speed: number): void {
  const hop = t0 < 0.26 ? Math.sin((t0 / 0.26) * Math.PI) : 0;
  const land = smooth(0.12, 0.28, t0);
  const jiggle = Math.sin(t * 17) * 0.02 * Math.min(1, speed / 3);
  s.quick = 17;
  s.pitch = 1.16 - hop * 0.15;
  s.lift = 0.4 - CENTRE + hop * 0.3 + jiggle * 0.5;
  s.roll = Math.sin(t * 5.2) * 0.1 * Math.min(1, speed / 2);
  s.stretch = 0.07 + hop * 0.12;
  s.headPitch = -0.92;
  s.stiff = 480;
  s.damp = 26;
  s.reach = 1.05;
  const kick = Math.min(1, 0.25 + speed * 0.3);
  for (let i = 0; i < 2; i++) {
    const side = i ? 1 : -1;
    s.hands[i].set(side * (0.26 + 0.03 * Math.sin(t * 9 + i)), 0.13 + hop * 0.5 + Math.abs(jiggle), 1.02);
    s.feet[i].set(side * 0.17, 0.2 + Math.max(0, Math.sin(t * 15 + i * Math.PI)) * 0.17 * kick + hop * 0.35, -0.74);
    s.toes[i] = 1.45;
  }
  s.footStiff = 900;
  s.face(MOODS.whee, MOODS.panic, Math.max(1 - land, smooth(4.5, 7, speed)));
}

/** Head over heels. `k` runs from 0 to 1 and `way` is 1 for forwards. */
export function tumble(s: Stance, k: number, way: number): void {
  const eased = 1 - (1 - k) ** 1.6;
  s.pitch = way * Math.PI * 2 * eased;
  s.lift = -0.24 + Math.sin(Math.min(1, k * 1.1) * Math.PI) * 0.42;
  s.quick = 60;
  s.whirl = true;
  s.stiff = 1100;
  s.damp = 46;
  s.footStiff = 1100;
  for (let i = 0; i < 2; i++) {
    const side = i ? 1 : -1;
    s.hands[i].set(side * 0.66, 0.3, 0.16);
    s.feet[i].set(side * 0.3, -0.7, 0.12);
    s.toes[i] = -0.3;
  }
  s.face(MOODS.panic, MOODS.dizzy, smooth(0.5, 0.9, k));
  s.dizzy = k > 0.35;
  s.moodQuick = 20;
}

/** Sitting on the floor, seeing stars. */
export function sit(s: Stance, t: number): void {
  s.lift = -0.245;
  s.lean.set(Math.sin(t * 5) * 0.16, 0, -0.2 + Math.cos(t * 5) * 0.12);
  s.headPitch = -0.15;
  s.headYaw = Math.sin(t * 5) * 0.25;
  for (let i = 0; i < 2; i++) {
    const side = i ? 1 : -1;
    s.feet[i].set(side * 0.24, 0.11, 0.46);
    s.toes[i] = -1;
    s.hands[i].set(side * 0.5, 0.13, -0.12);
  }
  s.dizzy = true;
  s.face(MOODS.dizzy);
}

/** Back on their feet, `k` runs from 0 to 1. After a flop the bottom goes up first. */
export function getUp(s: Stance, k: number, dizzy: boolean, t: number, rest: Mood): void {
  if (dizzy) {
    if (k < 0.42) {
      sit(s, t);
      return;
    }
    s.dizzy = k < 0.75;
    s.lean.set(Math.sin(t * 9) * 0.2 * (1 - k), 0, Math.cos(t * 9) * 0.14 * (1 - k));
    s.lift = Math.sin(smooth(0.42, 0.8, k) * Math.PI) * 0.12;
    s.face(MOODS.dizzy, rest, smooth(0.7, 1, k));
    for (let i = 0; i < 2; i++) s.hands[i].set((i ? 1 : -1) * 0.62, 0.82, 0.05);
    return;
  }
  s.quick = 15;
  const push = smooth(0, 0.3, k);
  const rise = smooth(0.4, 0.72, k);
  s.pitch = lerp(1.16 + push * 0.56, 0, rise) - Math.sin(smooth(0.6, 1, k) * Math.PI) * 0.28;
  s.lift = lerp(0.375 - CENTRE + push * 0.22, 0, rise) + Math.sin(rise * Math.PI) * 0.08;
  s.headPitch = lerp(-0.9, -0.1, rise);
  for (let i = 0; i < 2; i++) {
    const side = i ? 1 : -1;
    s.hands[i].set(side * lerp(0.36, 0.6, rise), lerp(0.11, 0.8, rise), lerp(0.46, 0.1, rise));
    s.feet[i].set(side * lerp(0.2, 0.15, rise), 0.065, lerp(-0.6 + push * 0.3, 0.02, rise));
    s.toes[i] = lerp(1.4 - push * 0.8, 0, rise);
  }
  s.stiff = 420;
  s.damp = 28;
  s.face(MOODS.strain, rest, smooth(0.65, 0.9, k));
}

/** Both hands round something. `wide` is half its width and `weight` 0 to 1. */
export function carry(s: Stance, wide: number, up: number, ahead: number, weight: number, room: number): void {
  s.lean.z -= 0.1 + weight * 0.16;
  s.lift -= weight * 0.02;
  s.stiff = 1300;
  s.damp = 64;
  for (let i = 0; i < 2; i++) s.hands[i].set((i ? 1 : -1) * Math.max(0.13, wide), up, ahead);
  // Step back a little, so that a big box isn't inside the belly.
  s.lean.z -= room * 0.5;
  s.headPitch -= 0.06;
}

/** Hanging on: the body stretches away from whatever it holds. */
export function hang(s: Stance, away: Flat, speed: number, t: number): void {
  const pull = 0.5 + Math.min(0.25, speed * 0.07);
  s.lean.x = away.x * pull + Math.sin(t * 23) * 0.008;
  s.lean.z = away.z * pull;
  s.stretch += 0.1 + Math.min(0.08, speed * 0.03);
  s.reach = 1.75;
  s.headYaw = clamp(Math.atan2(-away.x, -away.z || 1e-4), -0.9, 0.9) * 0.8;
  s.headPitch = -0.12 - away.z * 0.1;
  for (let i = 0; i < 2; i++) {
    const side = i ? 1 : -1;
    s.feet[i].set(side * 0.18 - away.x * (i ? 0.2 : 0.08), 0.065, -away.z * (i ? 0.24 : 0.06));
    s.toes[i] = -0.25;
  }
  s.face(MOODS.strain, MOODS.panic, smooth(3, 5, speed));
}

// --- Without a simulation, for menus and results ------------------------------

export function cheer(s: Stance, t: number, seed: number): void {
  const a = t * 7.4 + seed;
  const hop = Math.abs(Math.sin(a));
  s.lift = hop * 0.24;
  s.stretch = (hop - 0.45) * 0.14;
  s.roll = Math.sin(a) * 0.1;
  s.headPitch = -0.16;
  s.quick = 40;
  for (let i = 0; i < 2; i++) {
    const side = i ? 1 : -1;
    s.hands[i].set(side * (0.5 + 0.08 * Math.sin(a * 2 + i)), 1.32 + hop * 0.22, 0.12);
    s.feet[i].set(side * (0.15 + hop * 0.09), 0.065 + hop * 0.2, 0.02);
    s.toes[i] = hop * 0.5;
  }
  s.footStiff = 1800;
  s.stiff = 520;
  s.damp = 24;
  s.face(MOODS.happy);
}

export function sad(s: Stance, t: number): void {
  const sob = Math.max(0, Math.sin(t * 5)) * (Math.sin(t * 0.9) > 0 ? 1 : 0.2);
  s.lean.z = 0.1;
  s.lift = -0.05;
  s.stretch = -0.07 + sob * 0.03;
  s.headPitch = 0.16;
  s.headYaw = Math.sin(t * 0.8) * 0.2;
  s.lookY = -0.7;
  for (let i = 0; i < 2; i++) {
    const side = i ? 1 : -1;
    s.hands[i].set(side * 0.45, 0.34 + sob * 0.02, 0.14);
    s.feet[i].set(side * 0.12, 0.065, 0.02);
  }
  s.face(MOODS.sad);
}

export function wave(s: Stance, t: number): void {
  s.lean.x = -0.09;
  s.headPitch = -0.14;
  s.hands[1].set(0.6 + Math.sin(t * 11) * 0.16, 1.26, 0.14);
  s.stiff = 420;
  s.damp = 24;
  s.face(MOODS.happy);
}

/** Side to side on slippery feet. */
export function dance(s: Stance, t: number, seed: number): void {
  const a = t * 5.6;
  const beat = Math.sin(a);
  s.lean.x = beat * 0.24;
  s.roll = -beat * 0.12;
  s.yaw = Math.sin(a / 2 + seed) * 0.4;
  s.lift = Math.abs(beat) * 0.05;
  s.stretch = Math.cos(a * 2) * 0.05;
  s.headYaw = -s.yaw * 0.6;
  for (let i = 0; i < 2; i++) {
    const side = i ? 1 : -1;
    s.hands[i].set(side * 0.55, 0.86 + side * beat * 0.36, 0.2);
    s.feet[i].x = side * 0.17 + beat * 0.05;
    s.feet[i].y += Math.max(0, side * beat) * 0.15;
  }
  s.stiff = 420;
  s.damp = 24;
  s.quick = 30;
  s.face(MOODS.happy);
}

/** Hands up in a way that says it was the floor's fault. */
export function shrug(s: Stance, t: number): void {
  const k = smooth(-0.2, 0.4, Math.sin(t * 2.4));
  s.lift = k * 0.02;
  s.stretch = -k * 0.05;
  s.roll = 0.1 * k;
  s.headYaw = 0.15;
  for (let i = 0; i < 2; i++) s.hands[i].set((i ? 1 : -1) * 0.6, 0.55 + k * 0.32, 0.22);
  s.face(mixed);
}
const mixed: Mood = { ...MOODS.focused, browSkew: 0.8, browLift: 0.03, smile: -0.4 };

/** Sitting in a trolley. The character's own floor (y = 0) is the seat. */
export function ride(s: Stance, t: number, speed: number, push: Flat): void {
  const fast = smooth(1, 4, speed);
  s.lift = -0.235 + Math.abs(Math.sin(t * 11)) * 0.02 * fast;
  s.lean.set(clamp(-push.x * 0.03, -0.35, 0.35), 0, -0.1 + clamp(-push.z * 0.025, -0.3, 0.25));
  s.headPitch = -0.12;
  for (let i = 0; i < 2; i++) {
    const side = i ? 1 : -1;
    s.hands[i].set(side * (0.56 + Math.sin(t * 8 + i * 2) * 0.05), 1.05 + fast * 0.1 + Math.sin(t * 9 + i * 1.7) * 0.07, 0.08);
    s.feet[i].set(side * 0.17, 0.2, 0.44);
    s.toes[i] = -0.9;
  }
  s.stiff = 300;
  s.damp = 18;
  s.face(MOODS.happy, MOODS.whee, fast);
}

const TMP = new V();
