import * as THREE from 'three';
import { Character, type ShowPose } from './character';
import { Effects } from './effects';
import { LOOKS, type Outfit } from './looks';
import { gloss, mesh } from './materials';
import { Stage } from './stage';

export interface Stand {
  look: number;
  /** Metres from the middle, and the height of the box they stand on. */
  x: number;
  height: number;
  outfit?: Outfit;
  /** A number painted on the front of the box. */
  label?: string;
}

const W = 24;
const D = 16;

interface Shown extends Stand {
  character: Character;
  /** What they do once they stand. */
  pose: ShowPose;
  box: THREE.Object3D | null;
  /** Height above where they stand, for hops and for dropping in. */
  up: number;
  speed: number;
}

/** Characters on show in front of a plain backdrop, for choosing one and for the podium. */
export class Showcase {
  readonly stage: Stage;
  private readonly shown: (Shown | null)[] = [];
  private readonly front: number;
  private time = 0;
  private readonly effects = new Effects();
  /** Paper keeps falling while this is on. */
  party = false;

  constructor(canvas: HTMLCanvasElement, colour: number, camera: { width: number; tall: number; look: number; up: number }) {
    this.stage = new Stage(canvas, W, D);
    this.front = D / 2;
    const { scene } = this.stage;
    scene.background = new THREE.Color(colour);
    const floor = new THREE.Mesh(new THREE.PlaneGeometry(80, 80), new THREE.ShadowMaterial({ color: 0x17121f, opacity: 0.28 }));
    floor.rotation.x = -Math.PI / 2;
    floor.position.set(W / 2, 0, D / 2);
    floor.receiveShadow = true;
    scene.add(floor, this.effects.object);
    this.stage.frameWith((c) => {
      // Wide enough for everyone, whatever the shape of the window.
      const half = Math.tan(THREE.MathUtils.degToRad(c.fov / 2));
      const away = Math.max(camera.width / (2 * half * c.aspect), camera.tall / (2 * half));
      c.position.set(W / 2, camera.look + away * camera.up, this.front + away);
      c.lookAt(W / 2, camera.look, this.front);
    });
  }

  /** Puts someone in a place, or changes who stands there. Null takes them away. */
  set(place: number, stand: Stand | null): void {
    const old = this.shown[place];
    if (old && stand && old.look === stand.look && old.x === stand.x && old.height === stand.height) return;
    if (old) {
      old.character.dispose();
      if (old.box) this.stage.scene.remove(old.box);
    }
    this.shown[place] = null;
    if (!stand) return;
    const character = new Character(LOOKS[stand.look % LOOKS.length], stand.outfit ?? 'waiter');
    this.stage.scene.add(character.object);
    let box: THREE.Object3D | null = null;
    if (stand.height > 0) {
      box = mesh(new THREE.BoxGeometry(1.5, stand.height, 1.4), gloss(new THREE.Color(LOOKS[stand.look].colour).getHex()));
      box.position.set(W / 2 + stand.x, stand.height / 2, this.front);
      this.stage.scene.add(box);
    }
    // A newcomer drops in. Someone who only changed clothes gives a hop.
    this.shown[place] = { ...stand, character, pose: 'idle', box, up: old ? 0 : 2.6, speed: old ? 2.2 : 0 };
  }

  hop(place: number, speed = 3): void {
    const s = this.shown[place];
    if (!s || s.up > 0.05) return;
    s.speed = speed;
  }

  pose(place: number, pose: ShowPose): void {
    const s = this.shown[place];
    if (s) s.pose = pose;
  }

  /** A popper goes off over someone. */
  pop(place: number): void {
    const s = this.shown[place];
    if (s) this.effects.confetti(W / 2 + s.x, s.height + 1.3, this.front + 0.3);
  }

  /** Where a place is on the screen, in pixels: `height` metres above the feet. */
  point(x: number, height: number): { x: number; y: number } {
    return this.stage.onScreen(W / 2 + x, height, this.front);
  }

  draw(dt: number): void {
    this.time += dt;
    this.shown.forEach((s, i) => {
      if (!s) return;
      s.speed -= 9.8 * dt;
      s.up += s.speed * dt;
      if (s.up < 0) {
        if (s.speed < -2) {
          s.character.jolt(-s.speed);
          this.effects.puff(W / 2 + s.x, s.height + 0.08, this.front, 7, 0.13);
        }
        s.up = 0;
        s.speed = 0;
      }
      s.character.object.position.set(W / 2 + s.x, s.height + s.up, this.front);
      s.character.object.rotation.y = Math.sin(this.time * 0.9 + i * 1.7) * 0.18;
      s.character.show(s.up > 0.5 ? 'dizzy' : s.pose, dt, this.time + i * 0.7);
    });
    if (this.party) this.effects.confettiRain(W, D, dt);
    this.effects.update(dt);
    this.stage.render();
  }

  dispose(): void {
    this.stage.dispose();
  }
}
