import * as THREE from 'three';
import { KINDS } from '../sim/kinds';
import { gripPoint, notchOf } from '../sim/moves';
import { FLOP, Surface } from '../sim/tuning';
import { AIR, type Body, Button, FLOOR, type Player, Pose, type World } from '../sim/world';
import { SOCK_STOPS, bareFoot, grippyBands, grippyFoot, hand, sockBands, sockFoot } from './character/body';
import { Face, MOODS, starRing } from './character/face';
import { type Band, Limbs, Springy } from './character/limb';
import { CENTRE, HIP, SHOULDER, WAIST, beanShape, girth, onBody, squeezeAt, squeezed } from './character/shape';
import * as pose from './character/stance';
import { type Clothes, dress } from './character/wardrobe';
import { type Look, type Outfit, outfitOf } from './looks';
import { compact, gloss, group, mesh, moving } from './materials';
import { TROLLEY_BASKET } from './props/supermarket';

/**
 * A bean in socks. The simulation only knows a sliding disc; everything
 * floppy here (lean, flailing hands, a face full of regret) is worked out
 * from how that disc moves, and never feeds back into it.
 *
 * In a game call `update` every frame. Menus and results have no simulation:
 * put `object` where you want it and call `show`.
 */

/** What a character can do by itself in a menu. `object` faces +z. */
export type ShowPose = 'idle' | 'cheer' | 'sad' | 'wave' | 'dance' | 'shrug' | 'dizzy' | 'ride' | 'skid' | 'shuffle' | 'flop' | 'charge';

const V = THREE.Vector3;
const UP = new V(0, 1, 0);
const { clamp } = THREE.MathUtils;

let limbShine: THREE.MeshPhysicalMaterial | null = null;
/** Arms and legs carry their colours in their rings, so everyone shares this. */
const limbMaterial = () =>
  (limbShine ??= new THREE.MeshPhysicalMaterial({ vertexColors: true, roughness: 0.32, clearcoat: 0.6, clearcoatRoughness: 0.2 }));

export class Character {
  readonly object = new THREE.Group();
  /** Stands under the character and turns with it. Everything else is inside. */
  private readonly frame = group();
  private readonly body = group();
  private readonly face: Face;
  private readonly tie: THREE.Object3D | null;
  private readonly stars = starRing();
  private readonly arms: Limbs;
  private readonly legs: Limbs;
  private readonly hands: THREE.Object3D[];
  /** Per foot: in a sock, bare, in the grippy sock. */
  private readonly feet: THREE.Object3D[][];
  private readonly legStyles: (readonly Band[])[];
  private readonly wearing = [0, 0];
  private readonly s = new pose.Stance();

  // Springs, and the values that follow the stance.
  private readonly handAt = [new Springy(), new Springy()];
  private readonly footAt = [new Springy(), new Springy()];
  private readonly lean = new Springy();
  private readonly swing = new Springy();
  private pitch = 0;
  private roll = 0;
  private yaw = 0;
  private lift = 0;
  private stretch = 0;
  private headYaw = 0;
  private headPitch = 0;
  private handSize = 1;
  private readonly toes = [0, 0];
  private squash = 0;
  private squashSpeed = 0;
  private lunge = 0;
  private throwing = false;

  // What happened lately.
  private readonly lastV = new V();
  private readonly accel = { x: 0, z: 0 };
  private readonly to = { x: 0, z: 1 };
  private readonly gaze = { x: 0, z: 0 };
  private readonly gazeGoal = { x: 0, z: 0 };
  private nextGaze = 1;
  private stride = 0;
  private scrabble = 0;
  private lastFacing = 0;
  private lastNotch = 0;
  private lastSocks = 2;
  private carried = false;
  private lastPose: Pose = Pose.Up;
  private way = 1;
  private wasTumbling = false;
  private readonly chainHand = [1, 0];
  private grippy = false;
  private seed: number;

  /** The body's own meshes, with a second shape for when they are wedged in a basket. */
  private readonly shells: { mesh: THREE.Mesh; loose: THREE.BufferGeometry; tight: THREE.BufferGeometry | null }[] = [];
  private tight = false;
  private readonly tieAt = new V();
  private flat = 1;
  private readonly shift = new V();
  private hopLeft = 0;
  private lastRiding = -1;
  private lastGrippy = 0;
  private sinceSwap = 1;
  /** Where they were drawn last, and how far they still are from their new seat. */
  private readonly lastAt = new V();
  private readonly glide = new V();
  /** They crawl whichever way they push, though the simulation keeps their old aim. */
  private veer = 0;

  /** A place in the room to stretch a free arm to, however far it is. A mode sets it, and null ends it. */
  reachFor: THREE.Vector3 | null = null;

  constructor(
    readonly look: Look,
    outfit: Outfit = 'waiter',
  ) {
    this.outfit = outfitOf(look, outfit);
    this.seed = 1 + (look.skin % 9973);
    const clothes: Clothes = dress(look, this.outfit);
    const skin = gloss(look.skin, 0.3, 0.7);

    this.face = new Face(look, clothes.hat, () => this.random());
    this.body.add(mesh(beanShape(), skin, 0, -CENTRE, 0), clothes.body);
    this.tie = clothes.tie && moving(compact(group(clothes.tie)), 'tie');
    if (this.tie) this.body.add(onBody(this.tie, 0, WAIST + 0.01, 0.03));
    this.body.add(moving(this.face.object, 'face'));
    compact(this.body);
    for (const m of this.body.children) if (m instanceof THREE.Mesh && !m.userData.moving) this.shells.push({ mesh: m, loose: m.geometry, tight: null });
    if (this.tie) this.tieAt.copy(this.tie.position);

    const sleeveStops = clothes.sleeve.map((b) => b.to);
    this.arms = new Limbs(limbMaterial(), 0.076, 0.066, sleeveStops);
    this.legs = new Limbs(limbMaterial(), 0.09, 0.076, SOCK_STOPS);
    this.legStyles = [sockBands(look), [{ to: 1, colour: look.skin }], grippyBands];
    this.hands = [0, 1].map(() => hand(clothes.hands, clothes.cuff));
    this.feet = [0, 1].map(() => [sockFoot(look), bareFoot(look), grippyFoot()]);
    for (let i = 0; i < 2; i++) {
      this.arms.paint(i, clothes.sleeve);
      this.legs.paint(i, this.legStyles[0]);
      this.feet[i].forEach((f, k) => (f.visible = k === 0));
    }
    this.stars.visible = false;
    this.frame.add(this.body, this.arms.mesh, this.legs.mesh, ...this.hands, ...this.feet.flat(), this.stars);
    this.object.add(this.frame);
  }

  readonly outfit: Outfit;

  /** Shakes the whole bean, for bumps and shoves. */
  jolt(strength: number): void {
    this.squashSpeed -= Math.min(9, strength * 2.2);
    for (const h of this.handAt) h.kick((this.random() - 0.5) * strength * 3, strength * 1.4, (this.random() - 0.5) * strength * 3);
  }

  /** Arms shoot out for a shove. If they had something in their hands, it is a throw. */
  thrust(): void {
    this.lunge = 1;
    this.throwing = this.carried;
  }

  /** A quick jump with a stretch and a squash, for getting on or off something. Getting on a ride does it by itself. */
  hop(): void {
    this.hopLeft = 1;
    this.squashSpeed += 2.2;
  }

  /** Puts the grippy sock on in a menu. In a game `update` sees to it. It goes on foot 1, over whatever is there. */
  setGrippySock(on: boolean): void {
    this.grippy = on;
  }

  /** Frees the models. Call it when a menu throws a character away. */
  dispose(): void {
    this.object.removeFromParent();
    this.wedge(false);
    for (const s of this.shells) s.tight?.dispose();
    this.object.traverse((o) => o instanceof THREE.Mesh && (o.geometry as THREE.BufferGeometry).dispose());
  }

  /** Small repeatable dice, so that a scene looks the same each time. */
  private random(): number {
    this.seed = (Math.imul(this.seed, 48271) >>> 0) % 2147483647 || 1;
    return this.seed / 2147483647;
  }

  // --- In a menu ---------------------------------------------------------------

  show(what: ShowPose, dt: number, time: number): void {
    const { s, look, to } = this;
    this.frame.position.set(0, 0, 0);
    this.frame.rotation.y = 0;
    const seed = (look.skin % 100) * 0.13;
    this.accel.x = this.accel.z = 0;
    to.x = 0;
    to.z = 1;
    s.reset(look.rest);
    this.lookAbout(dt);
    pose.idle(s, time, look.energy, this.gaze, seed);
    if (what === 'cheer') pose.cheer(s, time, seed);
    else if (what === 'sad') pose.sad(s, time);
    else if (what === 'wave') pose.wave(s, time);
    else if (what === 'dance') pose.dance(s, time, seed);
    else if (what === 'shrug') pose.shrug(s, time);
    else if (what === 'dizzy') pose.sit(s, time);
    else if (what === 'ride') pose.ride(s, time, 3);
    else if (what === 'skid') pose.skid(s, 1, to, time, look.rest);
    else if (what === 'flop') pose.flop(s, time, 1, 3);
    else if (what === 'charge') pose.windUp(s, 3, time, false);
    else if (what === 'shuffle') {
      this.stride += dt * 26;
      s.face(MOODS.focused);
      pose.shuffle(s, 1, this.stride, 1.2);
    }
    this.lastPose = Pose.Up;
    this.wedge(false);
    this.settle(dt, time);
    this.dressFeet(2, this.grippy);
  }

  // --- In a game ---------------------------------------------------------------

  update(w: World, p: Player, b: Body, x: number, y: number, z: number, facing: number, dt: number, time: number): void {
    const { s, look, to, accel } = this;
    this.move(p, b, x, y, z, dt);
    const crawling = p.pose === Pose.Flop && p.poseTicks > FLOP.minTicks + 2 && !(p.buttons & Button.Flop);
    const paddling = crawling && Math.hypot(b.vx, b.vy) > 0.2;
    if (paddling) {
      const off = Math.atan2(b.vy, b.vx) - facing;
      this.veer += Math.atan2(Math.sin(off - this.veer), Math.cos(off - this.veer)) * (1 - Math.exp(-dt * 10));
    } else if (!crawling) this.veer *= Math.exp(-dt * 8);
    facing += this.veer;
    this.frame.rotation.y = Math.PI / 2 - facing;

    // Everything below is seen from the character: x to the side, z ahead.
    const fx = Math.cos(facing);
    const fz = Math.sin(facing);
    const speed = Math.hypot(b.vx, b.vy);
    if (speed > 0.05) {
      to.x = (b.vx * fz - b.vy * fx) / speed;
      to.z = (b.vx * fx + b.vy * fz) / speed;
    }
    const inv = 1 / Math.max(dt, 1e-3);
    let ax = (b.vx - this.lastV.x) * inv;
    let az = (b.vy - this.lastV.z) * inv;
    const big = Math.hypot(ax, az);
    if (big > 40) {
      ax *= 40 / big;
      az *= 40 / big;
    }
    this.lastV.set(b.vx, 0, b.vy);
    const soft = 1 - Math.exp(-dt * 12);
    accel.x += (ax * fz - az * fx - accel.x) * soft;
    accel.z += (ax * fx + az * fz - accel.z) * soft;
    const turning = Math.abs(Math.atan2(Math.sin(facing - this.lastFacing), Math.cos(facing - this.lastFacing))) * inv;
    this.lastFacing = facing;

    s.reset(look.rest);
    this.notice(p, b, fx, fz);
    if (p.pose === Pose.Tumble) pose.tumble(s, Math.min(1, p.poseTicks / FLOP.tumbleTicks), this.way);
    else if (crawling) pose.crawl(s, time, paddling ? 1 : 0);
    else if (p.pose === Pose.Flop) pose.flop(s, time, p.poseTicks / 60, speed);
    else if (p.pose === Pose.GettingUp) pose.getUp(s, Math.min(1, p.poseTicks / FLOP.getUpTicks), this.wasTumbling, time, look.rest);
    else this.stand(w, p, b, speed, turning, dt, time);

    if (this.hopLeft > 0) {
      const k = 1 - this.hopLeft;
      s.lift += Math.sin(k * Math.PI) * 0.3;
      s.stretch += Math.cos(k * Math.PI) * 0.12;
      s.quick = 40;
      this.hopLeft -= dt * 3.2;
      // The landing.
      if (this.hopLeft <= 0) this.squashSpeed -= 3;
    }
    this.lunge = Math.max(0, this.lunge - dt * 2.5);
    this.wedge(p.riding >= 0 && (w.bodies[p.riding].kind === 'trolley' || w.bodies[p.riding].kind === 'officeChair'));
    this.settle(dt, time);
    this.dressFeet(p.socks, this.grippy || p.grippy > 0);
    this.carried = p.carrying >= 0;
  }

  /**
   * Puts the character on its spot. Getting on or off a ride moves the body in
   * one tick, so what is left of that jump is made up during the hop.
   */
  private move(p: Player, b: Body, x: number, y: number, z: number, dt: number): void {
    const { glide, lastAt } = this;
    if (p.riding !== this.lastRiding) {
      this.lastRiding = p.riding;
      this.sinceSwap = 0;
      this.hop();
    }
    if (this.sinceSwap < 0.05) glide.add(GOAL.set(lastAt.x + b.vx * dt - x, lastAt.y - z, lastAt.z + b.vy * dt - y));
    this.sinceSwap += dt;
    // A new round is not a jump.
    if (glide.lengthSq() > 5) glide.set(0, 0, 0);
    glide.multiplyScalar(Math.exp(-dt * 13));
    lastAt.set(x, z, y);
    this.frame.position.copy(lastAt).add(glide);
  }

  /** Squeezes the body between the wires of a basket, or lets it out again. */
  private wedge(on: boolean): void {
    if (on === this.tight) return;
    this.tight = on;
    for (const s of this.shells) s.mesh.geometry = on ? (s.tight ??= squeezed(s.loose)) : s.loose;
    if (this.tie) this.tie.position.z = this.tieAt.z - (on ? girth(WAIST) * (1 - squeezeAt(WAIST)) : 0);
  }

  /** Spots what changed since the last frame. */
  private notice(p: Player, b: Body, fx: number, fz: number): void {
    if (p.pose !== this.lastPose) {
      if (p.pose === Pose.Tumble) this.way = b.vx * fx + b.vy * fz >= 0 ? 1 : -1;
      if (p.pose === Pose.Tumble || p.pose === Pose.Flop) this.wasTumbling = p.pose === Pose.Tumble;
      // Coming out of a somersault is the same as never having turned.
      if (this.lastPose === Pose.Tumble) this.pitch -= Math.round(this.pitch / (Math.PI * 2)) * Math.PI * 2;
      this.lastPose = p.pose;
    }
    if (p.socks < this.lastSocks && this.lunge > 0.9) this.throwing = true;
    this.lastSocks = p.socks;
    if (p.grippy === 2 && this.lastGrippy !== 2) this.squashSpeed -= 5;
    this.lastGrippy = p.grippy;
    // Each notch of a push lands with a bounce.
    const notch = notchOf(p);
    if (notch > this.lastNotch && notch > 1) this.squashSpeed -= 1.6 + notch * 0.5;
    this.lastNotch = notch;
  }

  private lookAbout(dt: number): void {
    const { gaze, gazeGoal } = this;
    this.nextGaze -= dt * this.look.energy;
    if (this.nextGaze < 0) {
      this.nextGaze = 0.8 + this.random() * 2.4;
      // Often straight ahead, so that the face is mostly in view.
      const away = this.random() > 0.4;
      gazeGoal.x = away ? this.random() * 2 - 1 : 0;
      gazeGoal.z = away ? this.random() * 1.4 - 0.7 : 0;
    }
    const k = 1 - Math.exp(-dt * 9);
    gaze.x += (gazeGoal.x - gaze.x) * k;
    gaze.z += (gazeGoal.z - gaze.z) * k;
  }

  /** Everything they do on their feet, from the calmest to the most urgent. */
  private stand(w: World, p: Player, b: Body, speed: number, turning: number, dt: number, time: number): void {
    const { s, look, to, accel } = this;
    this.lookAbout(dt);
    pose.idle(s, time, look.energy, this.gaze, b.id * 1.7);

    const vehicle = p.riding >= 0 ? w.bodies[p.riding] : null;
    const held = p.carrying >= 0 ? w.bodies[p.carrying] : null;
    const def = held && KINDS[held.kind];
    // A trolley by its handle, on foot: the only thing they hold that lets them walk.
    const pushing = !vehicle && p.gripping >= 0 && !!KINDS[w.bodies[p.gripping].kind].steers;
    const busy = p.charge >= 0 || (p.gripping >= 0 && !pushing) || !!vehicle;
    const flying = !vehicle && b.support === AIR && b.z > 0.12;
    const slide = vehicle || p.gripping >= 0 ? 0 : pose.smooth(1.75, 3.6, speed);
    // Feet run when they speed up, hold their speed or turn on the spot. Coasting slows down steadily, and then they only stand and hope.
    const coasting = accel.z * Math.sign(to.z) < -0.28 && speed > 0.1;
    const running = Math.max(
      coasting ? 0 : pose.smooth(0.15, 0.5, speed) * pose.smooth(0.2, 0.8, to.z),
      pose.smooth(0.5, 1.6, accel.z),
      pose.smooth(2.5, 7, turning) * 0.7,
    );
    const goal = busy || flying ? 0 : running * (1 - slide);
    this.scrabble += (goal - this.scrabble) * (1 - Math.exp(-dt * 14));
    this.stride += dt * (19 + speed * 7);
    if (this.scrabble > 0.05) s.face(look.rest, MOODS.focused, this.scrabble);
    pose.shuffle(s, this.scrabble, this.stride, speed);
    // A slow slide on still feet: a stiff, worried lean.
    const drift = (1 - this.scrabble) * (1 - slide) * pose.smooth(0.4, 1.6, speed);
    s.lean.x -= to.x * 0.16 * drift;
    s.lean.z -= to.z * 0.16 * drift;
    for (let i = 0; i < 2; i++) s.hands[i].y += drift * 0.2;
    pose.skid(s, slide, to, time, look.rest);

    if (b.support === FLOOR && w.floor.at(b.x, b.y) === Surface.Honey && !busy) {
      // Stuck: they haul on one leg after the other.
      const pull = Math.sin(time * 6);
      s.face(MOODS.strain);
      s.roll += pull * 0.12;
      s.stretch += Math.abs(pull) * 0.07;
      s.lean.z += 0.12;
    }
    if (flying) {
      s.face(MOODS.panic);
      for (let i = 0; i < 2; i++) {
        s.hands[i].set((i ? 1 : -1) * 0.58, 1.12 + Math.sin(time * 22 + i * 2) * 0.14, 0.1);
        s.feet[i].y += 0.05;
        s.feet[i].z = Math.sin(time * 20 + i * Math.PI) * 0.22;
      }
    }

    if (vehicle) this.rideArms(vehicle, speed, time);
    if (p.grippy === 2 && !vehicle && !flying) pose.brace(s, to, speed, time);
    const holding = !!held && !def?.oneHand;
    if (p.charge >= 0) pose.windUp(s, notchOf(p), time, holding);
    if (held && !def?.oneHand) {
      // The item is turned to face forwards, so its long side points ahead and hands go on the outside of the short one.
      this.toFrame(held.x - b.x, held.y - b.y, B, true);
      const deep = held.r || held.hx;
      const up = held.z - b.z;
      const spraying = !!def?.jet && held.fuel > 0 && (p.buttons & Button.Shove) > 0;
      if (def?.jet && p.charge < 0) pose.extinguish(s, B.x, up, B.z, spraying, time);
      else pose.carry(s, (held.r || held.hy) + 0.06, up + 0.02 + Math.min(0.2, held.h * 0.4), B.z - (held.r ? 0 : deep * 0.25), clamp(KINDS[held.kind].mass / 17, 0, 1), clamp(girth(0.7) + deep - B.z, 0, 0.3));
    }
    if (this.lunge > 0) pose.pushOut(s, this.lunge, this.throwing);
    if (pushing) this.pushTrolley(w.bodies[p.gripping], b, speed);
    else this.holdOn(w, p, b, speed, time);
    if (held && def?.oneHand) {
      this.toFrame(held.x - b.x, held.y - b.y, B, true);
      pose.waiterTray(s, B.x, held.z - b.z, B.z);
    }
    if (this.reachFor) this.stretchOut(p, held, vehicle, time);
    if (vehicle) this.sitIn(w, vehicle, speed, time);
  }

  /** Where a spot in the room is, seen from the character. */
  private toFrame(wx: number, wz: number, out: THREE.Vector3, relative = false): THREE.Vector3 {
    const dx = relative ? wx : wx - this.frame.position.x;
    const dz = relative ? wz : wz - this.frame.position.z;
    const sin = Math.sin(this.frame.rotation.y);
    const cos = Math.cos(this.frame.rotation.y);
    return out.set(dx * cos - dz * sin, 0, dx * sin + dz * cos);
  }

  /** How far the side of a box is from its middle, going (x, z) in the character's own frame. */
  private edgeOf(vehicle: Body, x: number, z: number, hx: number, hy: number): number {
    const turn = vehicle.angle + this.frame.rotation.y - Math.PI / 2;
    // In this frame "ahead" is z and a quarter turn to the right is -x.
    const along = Math.abs(z * Math.cos(turn) - x * Math.sin(turn));
    const across = Math.abs(x * Math.cos(turn) + z * Math.sin(turn));
    return Math.min(hx / Math.max(along, 1e-3), hy / Math.max(across, 1e-3));
  }

  /** Hands on the rim when it rolls along, and in the air when it flies. */
  private rideArms(vehicle: Body, speed: number, time: number): void {
    const { s } = this;
    const fast = pose.smooth(1.3, 3, speed);
    for (let i = 0; i < 2; i++) {
      const side = i ? 1 : -1;
      // Where the rim passes beside their knees, clear of the belly.
      if (vehicle.kind === 'trolley') s.hands[i].set(side * 0.76, 0, 0.65).multiplyScalar(Math.max(0.44, this.edgeOf(vehicle, side * 0.76, 0.65, 0.47, 0.3))).setY(0.5);
      else s.hands[i].set(side * 0.43, 0.2, 0.16);
    }
    pose.handsUp(s, time, fast);
    s.face(this.look.rest, MOODS.whee, Math.max(fast, pose.smooth(0.3, 1, speed) * 0.4));
    if (speed > 4.5) s.face(MOODS.whee, MOODS.panic, pose.smooth(4.5, 6.5, speed));
  }

  private sitIn(w: World, vehicle: Body, speed: number, time: number): void {
    const { s, accel } = this;
    const trolley = vehicle.kind === 'trolley';
    let up = trolley ? 0.01 : vehicle.kind === 'luggageCart' ? -0.03 : 0.06;
    // Groceries make a lumpy cushion.
    if (trolley) for (const o of w.bodies) if (o.alive && o.inside === vehicle.id && o.kind !== 'player') up = 0.12;
    pose.seated(s, time, speed, accel, trolley ? 0.06 : 0.25, up);
    s.floor = -(KINDS[vehicle.kind].seat ?? 0);
    // Away from the back of a chair, and to the middle of a basket.
    const off = trolley ? TROLLEY_BASKET.x : vehicle.kind === 'chair' ? 0.13 : vehicle.kind === 'officeChair' ? 0.07 : 0;
    this.toFrame(Math.cos(vehicle.angle) * off, Math.sin(vehicle.angle) * off, s.shift, true);
    const out = trolley ? this.edgeOf(vehicle, 0, 1, 0.5, 0.3) : 0.46;
    for (let i = 0; i < 2; i++) {
      const side = i ? 1 : -1;
      // In a trolley the feet hang over the edge. On a chair they dangle.
      const kick = Math.sin(time * 6 + i * 2.4) * (trolley ? 0.02 : 0.05);
      s.feet[i].set(side * 0.13, trolley ? 0.4 + up * 0.4 + kick : 0.06 + kick, out);
      s.toes[i] = trolley ? -0.85 : -0.45 + kick * 3;
    }
    if (vehicle.kind === 'luggageCart') s.stretch -= 0.1;
  }

  /** Both hands on the handle of a trolley or the rail of a cart. */
  private pushTrolley(vehicle: Body, b: Body, speed: number): void {
    const { s } = this;
    pose.pushAlong(s, speed);
    const cart = vehicle.kind === 'luggageCart';
    const back = cart ? vehicle.hx - 0.05 : 0.5;
    const c = Math.cos(vehicle.angle);
    const n = Math.sin(vehicle.angle);
    for (let i = 0; i < 2; i++) {
      const side = (i ? -1 : 1) * 0.19;
      this.toFrame(vehicle.x - b.x - c * back - n * side, vehicle.y - b.y - n * back + c * side, s.hands[i], true);
      s.hands[i].y = cart ? 0.76 : 0.95;
      s.firm[i] = true;
    }
    // Before it has swung round behind, the hands could be crossed.
    if (s.hands[0].x > s.hands[1].x) {
      B.copy(s.hands[0]);
      s.hands[0].copy(s.hands[1]);
      s.hands[1].copy(B);
    }
    s.reach = 1.4;
  }

  /** The long arm: whichever hand has nothing better to do goes for `reachFor`. */
  private stretchOut(p: Player, held: Body | null, vehicle: Body | null, time: number): void {
    const { s } = this;
    const at = this.toFrame(this.reachFor!.x, this.reachFor!.z, B);
    at.y = this.reachFor!.y - this.frame.position.y;
    let i = at.x > 0 ? 1 : 0;
    if (held) i = 0;
    else if (p.gripping >= 0) i = 1 - this.chainHand[0];
    pose.stretchFor(s, i, at, time, !!vehicle);
    s.reach = Math.max(s.reach, at.length() + 0.5);
  }

  /** Hands on a post, a table or a friend. Friends hold hands half way, which is what makes a chain. */
  private holdOn(w: World, p: Player, b: Body, speed: number, time: number): void {
    const { s } = this;
    const at = A;
    let anchored = false;
    if (p.gripping >= 0) {
      const t = w.bodies[p.gripping];
      const g = gripPoint(w, p);
      this.toFrame(g.x, g.y, at);
      const d = Math.hypot(at.x, at.z) || 1;
      AWAY.x = -at.x / d;
      AWAY.z = -at.z / d;
      if (KINDS[t.kind].flat) {
        // Coming in to a rug they climb. Behind one that pulls away they ski.
        const closing = ((b.vx - t.vx) * (g.x - b.x) + (b.vy - t.vy) * (g.y - b.y)) / d;
        if (closing > 0.15) {
          TO.x = -AWAY.x;
          TO.z = -AWAY.z;
          pose.haul(s, at.x, at.z, TO, time);
          return;
        }
      }
      pose.hang(s, AWAY, speed, time);
      const hands = p.carrying >= 0 ? 1 : 2;
      anchored = true;
      s.stiff = 1500;
      s.damp = 72;
      if (t.kind === 'player') this.takeHand(0, at, d, hands === 1);
      else if (hands === 1) {
        s.hands[0].set(at.x, Math.min(0.9, t.h * 0.94) + t.z - b.z, at.z);
        s.firm[0] = true;
      }
      else {
        // Round both sides of a post, or side by side on an edge.
        const post = KINDS[t.kind].post;
        const apart = post ? t.r * 0.92 : 0.13;
        const near = post ? t.r * 0.45 : 0;
        const high = KINDS[t.kind].flat ? 0.09 : Math.min(0.9, t.h * 0.94) + t.z - b.z;
        // Never cross the arms.
        const flip = AWAY.z > 0 ? 1 : -1;
        for (let i = 0; i < 2; i++) {
          const side = (i ? 1 : -1) * flip;
          s.hands[i].set(at.x + AWAY.x * near + AWAY.z * side * apart, high, at.z + AWAY.z * near - AWAY.x * side * apart);
        }
      }
    }
    // Someone hangs on to us: give them a hand.
    for (const o of w.players) {
      if (o.gripping !== p.body || o === p) continue;
      const other = w.bodies[o.body];
      this.toFrame(other.x, other.y, at);
      const d = Math.hypot(at.x, at.z) || 1;
      if (!anchored) {
        // Nobody holds the front of the chain, so this one braces against the pull.
        s.lean.x = s.lean.x * 0.4 - (at.x / d) * 0.32;
        s.lean.z = s.lean.z * 0.4 - (at.z / d) * 0.32;
        s.reach = 1.75;
        if (s.mix < 0.5 && p.charge < 0) s.face(MOODS.determined, MOODS.panic, pose.smooth(2.5, 5, speed));
      }
      if (p.charge < 0 && this.lunge < 0.3 && (p.carrying < 0 || KINDS[w.bodies[p.carrying].kind].oneHand)) this.takeHand(1, at, d, p.carrying >= 0);
      break;
    }
  }

  /** Holds hands half way to a friend, with the nearer hand. The other one waves about. */
  private takeHand(slot: number, at: THREE.Vector3, d: number, onlyFirst: boolean): void {
    const { s, chainHand } = this;
    const side = at.x / d;
    if (Math.abs(side) > 0.25) chainHand[slot] = side > 0 ? 1 : 0;
    if (slot === 1 && s.stiff > 1000) chainHand[1] = 1 - chainHand[0];
    if (onlyFirst) chainHand[slot] = 0;
    const i = chainHand[slot];
    // Whoever hangs on leans back, so the hands meet nearer to them, one on top of the other.
    const k = slot === 0 ? 0.4 : 0.6;
    s.hands[i].set(at.x * k, slot === 0 ? 0.87 : 0.77, at.z * k);
    if (slot === 0) {
      s.lean.x *= 0.6;
      s.lean.z *= 0.6;
      s.hands[1 - i].set(AWAY.x * 0.75 + (i ? -0.2 : 0.2), 1.2, AWAY.z * 0.75);
    }
    s.stiff = Math.max(s.stiff, 1500);
    s.damp = Math.max(s.damp, 72);
  }

  // --- From the stance to the screen ----------------------------------------------

  private settle(dt: number, time: number): void {
    const { s, body, accel } = this;
    const k = 1 - Math.exp(-dt * s.quick);
    this.pitch += (s.pitch - this.pitch) * k;
    this.roll += (s.roll - this.roll) * k;
    this.yaw += (s.yaw - this.yaw) * k;
    this.lift += (s.lift - this.lift) * k;
    this.stretch += (s.stretch - this.stretch) * k;
    const kHead = 1 - Math.exp(-dt * 12);
    this.headYaw += (s.headYaw - this.headYaw) * kHead;
    this.headPitch += (s.headPitch - this.headPitch) * kHead;
    this.handSize += (s.handSize - this.handSize) * (1 - Math.exp(-dt * 24));

    const steps = Math.max(1, Math.ceil(dt / 0.012));
    for (let i = 0; i < steps; i++) {
      this.squashSpeed += (-this.squash * 260 - this.squashSpeed * 13) * (dt / steps);
      this.squash = clamp(this.squash + this.squashSpeed * (dt / steps), -0.28, 0.28);
    }

    this.flat += (s.flat - this.flat) * k;
    this.shift.lerp(s.shift, k);

    // The body tips about the feet. A sudden push leaves it behind for a moment.
    GOAL.set(clamp(s.lean.x - accel.x * 0.022, -0.95, 0.95), 0, clamp(s.lean.z - accel.z * 0.022, -0.95, 0.95));
    this.lean.follow(GOAL, dt, 150, 12);
    const l = this.lean.at;
    const n = 1 / Math.hypot(l.x, 1, l.z);
    const tall = 1 + this.stretch + this.squash;
    // Squashing brings the middle down, so that the feet stay under them.
    const high = CENTRE + (CENTRE - 0.255) * (tall - 1) * Math.max(0, Math.cos(this.pitch));
    body.position.set(l.x * n * high, n * high + this.lift, l.z * n * high).add(this.shift);
    Q1.setFromUnitVectors(UP, GOAL.set(l.x * n, n, l.z * n));
    E1.set(this.pitch, this.yaw, this.roll, 'YXZ');
    body.quaternion.copy(Q1).multiply(Q2.setFromEuler(E1));
    const wide = 1 / Math.sqrt(tall);
    body.scale.set(wide, tall, wide * this.flat);
    body.updateMatrix();

    this.placeHands(dt);
    this.placeFeet(dt);

    // Head, hat and tie.
    this.face.object.rotation.set(this.headPitch, this.headYaw, 0, 'YXZ');
    this.face.dizzy = s.dizzy;
    this.face.update(s.moodA, s.moodB, clamp(s.mix, 0, 1), s.moodQuick, s.lookX, s.lookY, this.headPitch, dt, time);
    GOAL.set(l.x, this.squash, l.z);
    this.swing.follow(GOAL, dt, 210, 9);
    const lagX = clamp(this.swing.at.z - l.z, -0.3, 0.3);
    const lagZ = clamp(l.x - this.swing.at.x, -0.3, 0.3);
    this.face.setHat(lagX * 0.6, lagZ * 0.6, Math.max(0, this.swing.at.y - this.squash) * 0.22);
    if (this.tie) this.tie.rotation.z = clamp(lagZ * 1.6 - l.x * 0.7, -0.7, 0.7);

    this.stars.visible = s.dizzy;
    if (s.dizzy) {
      this.stars.position.set(0, 0.66, 0).applyMatrix4(body.matrix);
      this.stars.position.y = Math.max(0.5, this.stars.position.y);
      this.stars.rotation.set(Math.sin(time * 3) * 0.12, time * 5, Math.cos(time * 3) * 0.12);
    }
  }

  private placeHands(dt: number): void {
    const { s, body, accel } = this;
    for (let i = 0; i < 2; i++) {
      const side = i ? 1 : -1;
      ROOT.set(side * (girth(SHOULDER) * (this.tight ? squeezeAt(SHOULDER) : 1) - 0.035), SHOULDER - CENTRE, 0.02).applyMatrix4(body.matrix);
      GOAL.copy(s.hands[i]);
      if (s.whirl) GOAL.applyMatrix4(body.matrix);
      GOAL.y = Math.max(GOAL.y, 0.1 + s.floor);
      const at = this.handAt[i];
      // Loose hands trail behind; busy ones don't.
      const firm = s.firm[i];
      const loose = firm || s.stiff >= 600 ? 0 : 0.55;
      at.kick(-accel.x * dt * loose, 0, -accel.z * dt * loose);
      at.follow(GOAL, dt, firm ? 1500 : s.stiff, firm ? 72 : s.damp);
      const hand = at.at;
      GOAL.copy(hand).sub(ROOT);
      const far = GOAL.length();
      if (far > s.reach) hand.copy(ROOT).addScaledVector(GOAL, s.reach / far);
      // Elbows go out, and hang a little when there is slack.
      const slack = Math.max(0, 1 - far / 0.75);
      BEND.copy(ROOT).lerp(hand, 0.5);
      GOAL.set(side, -0.35, 0).transformDirection(body.matrix);
      BEND.addScaledVector(GOAL, 0.07 + slack * 0.2);
      // Like rubber: the longer, the thinner.
      this.arms.set(i, ROOT, BEND, hand, far > 0.8 ? Math.max(0.55, Math.sqrt(0.8 / far)) : 1);
      this.hands[i].position.copy(hand);
      this.hands[i].quaternion.setFromUnitVectors(UP, this.arms.ends[i]);
      this.hands[i].scale.setScalar(firm ? 1 : this.handSize);
    }
  }

  private placeFeet(dt: number): void {
    const { s, body, accel } = this;
    for (let i = 0; i < 2; i++) {
      const side = i ? 1 : -1;
      ROOT.set(side * 0.155, HIP - CENTRE, 0.01).applyMatrix4(body.matrix);
      GOAL.copy(s.feet[i]);
      if (s.whirl) GOAL.applyMatrix4(body.matrix);
      const at = this.footAt[i];
      at.kick(-accel.x * dt * 0.2, 0, -accel.z * dt * 0.2);
      at.follow(GOAL, dt, s.footStiff, Math.sqrt(s.footStiff) * 1.5);
      const foot = at.at;
      // Legs stretch like rubber, but not for ever.
      GOAL.copy(foot).sub(ROOT);
      const far = GOAL.length();
      if (far > 0.66) foot.copy(ROOT).addScaledVector(GOAL, 0.66 / far);
      foot.y = Math.max(foot.y, 0.065 + s.floor);

      this.toes[i] += (s.toes[i] - this.toes[i]) * (1 - Math.exp(-dt * 26));
      Q1.setFromEuler(E1.set(this.toes[i], side * 0.16, 0, 'YXZ'));
      if (s.whirl) Q1.premultiply(body.quaternion);
      for (const f of this.feet[i]) {
        if (!f.visible) continue;
        f.position.copy(foot);
        f.quaternion.copy(Q1);
      }
      // Knees point forwards, and out when the leg is folded up.
      BEND.copy(ROOT).lerp(foot, 0.5);
      const fold = Math.max(0, 0.36 - far) * 0.8;
      BEND.x += side * fold * 0.5;
      BEND.z += fold * Math.cos(this.pitch);
      this.legs.set(i, ROOT, BEND, foot);
    }
  }

  private dressFeet(socks: number, grippy: boolean): void {
    for (let i = 0; i < 2; i++) {
      const wear = grippy && i === 1 ? 2 : i < socks ? 0 : 1;
      if (wear === this.wearing[i]) continue;
      const from = this.feet[i][this.wearing[i]];
      const next = this.feet[i][wear];
      next.position.copy(from.position);
      next.quaternion.copy(from.quaternion);
      from.visible = false;
      next.visible = true;
      this.wearing[i] = wear;
      this.legs.paint(i, this.legStyles[wear]);
    }
  }
}

// Shared scratch space, so that drawing makes no garbage.
const A = new V();
const B = new V();
const TO = { x: 0, z: 0 };
const AWAY = { x: 0, z: 0 };
const GOAL = new V();
const ROOT = new V();
const BEND = new V();
const Q1 = new THREE.Quaternion();
const Q2 = new THREE.Quaternion();
const E1 = new THREE.Euler();
