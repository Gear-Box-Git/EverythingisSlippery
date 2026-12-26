import type { Character, ShowPose } from '../render/character';
import type { Kind } from '../sim/kinds';
import { FLOP } from '../sim/tuning';
import * as THREE from 'three';
import { AIR, type Body, Button, type Player, Pose, type World } from '../sim/world';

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
  /** Something to hold or sit in: `ahead` metres in front, turned by `angle`. */
  prop?: { kind: Kind; ahead: number; how: 'carry' | 'grip' | 'ride' | 'beside'; angle?: number };
  /** What else is on the tray or in the basket. */
  load?: readonly Kind[];
  each: (o: Staged) => void;
}

const go = (o: Staged, ahead: number, side = 0) => {
  const b = o.p.riding >= 0 ? o.w.bodies[o.p.riding] : o.b;
  b.vx = Math.cos(o.p.facing) * ahead - Math.sin(o.p.facing) * side;
  b.vy = Math.sin(o.p.facing) * ahead + Math.cos(o.p.facing) * side;
};
/** Takes hold of the prop `along` from its middle. */
const hold = (o: Staged, along: number) => void (o.p.gripX = along);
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
  brake: { each: (o) => ((o.p.grippy = 2), go(o, 3)) },
  braked: { each: (o) => ((o.p.grippy = 2), go(o, 0.3)) },
  crawl: { prop: { kind: 'table', ahead: -0.35, how: 'beside' }, each: (o) => ((o.p.pose = Pose.Flop), (o.p.poseTicks = 60), go(o, 0.7)) },
  crawlOut: { each: (o) => ((o.p.pose = Pose.Flop), (o.p.poseTicks = 60), go(o, 0.5, 0.5)) },
  climb: { prop: { kind: 'rug', ahead: 1.95, how: 'grip' }, each: (o) => (hold(o, -1.35), go(o, 0.7)) },
  hop: { each: (o) => void (beat(o, 0.9, 0.42) && o.c.hop()) },
  suitcase: { prop: { kind: 'suitcase', ahead: 0, how: 'carry' }, each: () => {} },
  box: { prop: { kind: 'cardboardBox', ahead: 0, how: 'carry' }, each: () => {} },
  extinguisher: { prop: { kind: 'extinguisher', ahead: 0, how: 'carry' }, each: () => {} },
  spray: { prop: { kind: 'extinguisher', ahead: 0, how: 'carry' }, each: (o) => ((o.w.bodies[o.p.carrying].fuel = 100), (o.p.buttons = Button.Shove), go(o, -1)) },
  tray: { prop: { kind: 'tray', ahead: 0, how: 'carry' }, load: ['burger', 'cake', 'jelly'], each: () => {} },
  traySkid: { prop: { kind: 'tray', ahead: 0, how: 'carry' }, load: ['burger', 'cake', 'jelly'], each: (o) => go(o, 4) },
  trayCharge: { prop: { kind: 'tray', ahead: 0, how: 'carry' }, load: ['burger'], each: (o) => (o.p.charge = 40) },
  pushTrolley: { prop: { kind: 'trolley', ahead: 0.96, how: 'grip' }, each: (o) => go(o, 1.6) },
  rideSlow: { prop: { kind: 'trolley', ahead: 0, how: 'ride' }, each: () => {} },
  ride: { prop: { kind: 'trolley', ahead: 0, how: 'ride' }, load: ['can', 'cereal', 'milk', 'can'], each: (o) => go(o, 3.4) },
  rideSide: { prop: { kind: 'trolley', ahead: 0, how: 'ride', angle: 1.57 }, each: (o) => (o.p.charge = 40) },
  chair: { prop: { kind: 'chair', ahead: 0, how: 'ride' }, each: () => {} },
  chairFast: { prop: { kind: 'officeChair', ahead: 0, how: 'ride' }, each: (o) => go(o, 3) },
  cart: { prop: { kind: 'luggageCart', ahead: 0, how: 'ride', angle: 1.2 }, each: (o) => (o.p.charge = 12) },
  reach: { prop: { kind: 'column', ahead: -0.8, how: 'grip' }, each: (o) => (o.c.reachFor = new THREE.Vector3(o.b.x + Math.cos(o.p.facing) * 1.5, 1.05, o.b.y + Math.sin(o.p.facing) * 1.5)) },
};

/** Poses for menus, which don't come from the simulation. */
export const SHOWS: readonly ShowPose[] = ['cheer', 'sad', 'wave', 'dance', 'shrug', 'dizzy'];
