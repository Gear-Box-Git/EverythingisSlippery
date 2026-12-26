import * as THREE from 'three';
import { type Player, type World, addPlayer, createWorld } from '../sim/world';
import { Character } from './character';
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
  player: Player;
  box: THREE.Object3D | null;
  /** Height above where they stand, for hops and for dropping in. */
  up: number;
  speed: number;
  turn: number;
}

/** Characters on show in front of a plain backdrop, for choosing one and for the podium. */
export class Showcase {
  readonly stage: Stage;
  private readonly world: World = createWorld(W, D);
  private readonly shown: (Shown | null)[] = [];
  private readonly front: number;
  private time = 0;
  private readonly at = new THREE.Vector3();

  constructor(canvas: HTMLCanvasElement, colour: number, camera: { width: number; look: number; up: number }) {
    this.stage = new Stage(canvas, W, D);
    this.front = D / 2;
    const { scene } = this.stage;
    scene.background = new THREE.Color(colour);
    scene.fog = new THREE.Fog(colour, 22, 40);
    const floor = new THREE.Mesh(new THREE.CircleGeometry(40, 48), gloss(colour, 0.35, 0.7));
    floor.rotation.x = -Math.PI / 2;
    floor.position.set(W / 2, 0, D / 2);
    floor.receiveShadow = true;
    scene.add(floor);
    this.stage.frameWith((c) => {
      // Wide enough for everyone, whatever the shape of the window.
      const half = Math.tan(THREE.MathUtils.degToRad(c.fov / 2));
      const away = Math.max(camera.width / (2 * half * c.aspect), 3.6 / (2 * half));
      c.position.set(W / 2, camera.look + away * camera.up, this.front + away);
      c.lookAt(W / 2, camera.look, this.front);
    });
  }

  /** Puts someone in a place, or changes who stands there. Null takes them away. */
  set(place: number, stand: Stand | null): void {
    const old = this.shown[place];
    if (old && stand && old.look === stand.look && old.x === stand.x && old.height === stand.height) return;
    if (old) {
      this.stage.scene.remove(old.character.object);
      if (old.box) this.stage.scene.remove(old.box);
    }
    this.shown[place] = null;
    if (!stand) return;
    const player = addPlayer(this.world, W / 2 + stand.x, this.front, Math.PI / 2);
    const character = new Character(LOOKS[stand.look % LOOKS.length], stand.outfit ?? 'waiter');
    this.stage.scene.add(character.object);
    let box: THREE.Object3D | null = null;
    if (stand.height > 0) {
      box = mesh(new THREE.BoxGeometry(1.5, stand.height, 1.4), gloss(new THREE.Color(LOOKS[stand.look].colour).getHex()));
      box.position.set(W / 2 + stand.x, stand.height / 2, this.front);
      this.stage.scene.add(box);
    }
    // A newcomer drops in. Someone who only changed clothes gives a hop.
    this.shown[place] = { ...stand, character, player, box, up: old ? 0 : 2.6, speed: old ? 2.2 : 0, turn: 0 };
  }

  hop(place: number, speed = 3): void {
    const s = this.shown[place];
    if (!s || s.up > 0.05) return;
    s.speed = speed;
    s.character.thrust();
  }

  character(place: number): Character | null {
    return this.shown[place]?.character ?? null;
  }

  /** Where a place is on the screen, in pixels: `height` metres above the feet. */
  point(x: number, height: number): { x: number; y: number } {
    this.at.set(W / 2 + x, height, this.front).project(this.stage.camera);
    return { x: ((this.at.x + 1) / 2) * innerWidth, y: ((1 - this.at.y) / 2) * innerHeight };
  }

  draw(dt: number): void {
    this.time += dt;
    this.shown.forEach((s, i) => {
      if (!s) return;
      s.speed -= 9.8 * dt;
      s.up += s.speed * dt;
      if (s.up < 0) {
        if (s.speed < -2) s.character.jolt(-s.speed);
        s.up = 0;
        s.speed = 0;
      }
      const b = this.world.bodies[s.player.body];
      const z = s.height + s.up;
      b.z = z;
      const sway = Math.sin(this.time * 1.3 + i * 1.7) * 0.25;
      s.character.update(this.world, s.player, b, b.x, b.y, z, Math.PI / 2 + sway, dt, this.time + i);
    });
    this.stage.render();
  }

  dispose(): void {
    this.stage.dispose();
  }
}
