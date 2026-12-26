import type { Character, ShowPose } from '../render/character';
import type { Kind } from '../sim/kinds';
import { FLOP } from '../sim/tuning';
import { AIR, type Body, type Player, Pose, type World } from '../sim/world';

/** Holds players in one moment of the game, so that a pose can be looked at for as long as you like. */
export interface Staged {
  w: World;
  p: Player;
  b: Body;
  c: Character;
  /** Seconds. */
  t: number;
}
export interface Setup {
  /** Something to hold: `ahead` metres in front. */
  prop?: { kind: Kind; ahead: number; how: 'carry' | 'grip' };
  each: (o: Staged) => void;
}

const go = (o: Staged, ahead: number, side = 0) => {
  o.b.vx = Math.cos(o.p.facing) * ahead - Math.sin(o.p.facing) * side;
  o.b.vy = Math.sin(o.p.facing) * ahead + Math.cos(o.p.facing) * side;
};
/** True once each `every` seconds, at `at`. */
const beat = (o: Staged, every: number, at: number) => (o.t - at + every) % every < 1 / 59;

export const SETUPS: Record<string, Setup> = {
  idle: { each: () => {} },
  shuffle: { each: (o) => go(o, 1.5) },
  drift: { each: (o) => go(o, 1.2 - ((o.t * 0.6) % 0.9)) },
  skid: { each: (o) => go(o, 4) },
  skidBack: { each: (o) => go(o, -4) },
  skidSide: { each: (o) => go(o, 0, 4) },
  charge1: { each: (o) => (o.p.charge = 1) },
  charge2: { each: (o) => (o.p.charge = 12) },
  charge3: { each: (o) => (o.p.charge = 40) },
  shove: { each: (o) => void (beat(o, 1.2, 0.5) && o.c.thrust()) },
  throw: {
    each: (o) => {
      if (beat(o, 1.2, 0.35)) {
        o.p.socks = 1;
        o.c.thrust();
      } else if (o.t % 1.2 < 0.3) o.p.socks = 2;
    },
  },
  carry: { prop: { kind: 'cake', ahead: 0, how: 'carry' }, each: () => {} },
  carryBig: { prop: { kind: 'chair', ahead: 0, how: 'carry' }, each: (o) => go(o, 1.4) },
  grip: { prop: { kind: 'column', ahead: 0.85, how: 'grip' }, each: () => {} },
  flop: { each: (o) => ((o.p.pose = Pose.Flop), (o.p.poseTicks = Math.floor(o.t * 60)), go(o, 3)) },
  tumble: { each: (o) => ((o.p.pose = Pose.Tumble), (o.p.poseTicks = Math.floor(o.t * 60) % FLOP.tumbleTicks), go(o, 2)) },
  dazed: {
    each: (o) => {
      o.p.pose = o.t < 0.2 ? Pose.Tumble : Pose.GettingUp;
      o.p.poseTicks = 10;
    },
  },
  getUp: {
    each: (o) => {
      o.p.pose = o.t < 0.1 ? Pose.Flop : Pose.GettingUp;
      o.p.poseTicks = Math.floor(o.t * 60) % FLOP.getUpTicks;
    },
  },
  bare: { each: (o) => (o.p.socks = 0) },
  grippy: { each: (o) => o.c.setGrippySock(true) },
  air: { each: (o) => ((o.b.support = AIR), (o.b.z = 0.5)) },
  ride: { each: (o) => ((o.c.riding = true), go(o, 3)) },
};

/** Poses for menus, which don't come from the simulation. */
export const SHOWS: readonly ShowPose[] = ['cheer', 'sad', 'wave', 'dance', 'shrug', 'dizzy'];
