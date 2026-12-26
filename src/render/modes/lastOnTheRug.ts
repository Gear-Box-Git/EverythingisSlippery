import * as THREE from 'three';
import { FOUNTAIN } from '../../maps/lobby';
import { rugCues } from '../../modes/rug/cues';
import { stateOf } from '../../modes/rug/state';
import type { World } from '../../sim/world';
import { LOOKS, type Look } from '../looks';
import { canvasTexture, gloss, mesh } from '../materials';
import type { GameView } from '../view';

const WATER = 0x3aa8ff;
const FOAM = 0xffffff;

/** Everything Last One on the Rug adds to the lobby: the big rug with its folds, splashes, and whoever is in the fountain. */
export class RugScenery {
  private readonly scene = new THREE.Group();
  private rug: BigRug | null = null;
  private readonly swimmers: Swimmer[] = [];
  private time = 0;
  /** Seconds that the fountain goes on frothing. */
  private froth = 0;

  constructor(
    private readonly view: GameView,
    private readonly looks: readonly number[],
  ) {
    view.stage.scene.add(this.scene);
  }

  react(w: World): void {
    const { effects } = this.view;
    for (const c of rugCues(w)) {
      if (c.name === 'rug-splash') {
        effects.burst(c.x, 0.55, c.y, 34, 3.4, WATER, 0.1, 2.6);
        effects.burst(c.x, 0.6, c.y, 14, 2.2, FOAM, 0.08, 2.2);
      } else if (c.name === 'rug-foam') this.froth = 2.2;
      else if (c.name === 'rug-climbed' || c.name === 'rug-fell') effects.burst(c.x, 0.08, c.y, 6, 1.1, 0xffe2b0, 0.05, 1);
    }
  }

  draw(w: World, dt: number, seen: { x: number; y: number; z: number; angle: number }): void {
    this.time += dt;
    const s = stateOf(w);
    const body = w.bodies[s.rug];
    // The folded rug takes the place of the flat one.
    const flat = this.view.modelOf(body);
    if (flat) for (const part of flat.children) part.visible = false;
    if (!this.rug) {
      this.rug = new BigRug(s.fullHx, s.fullHy);
      this.scene.add(this.rug.object);
    }
    this.rug.object.position.set(seen.x, seen.z, seen.y);
    this.rug.object.rotation.y = -seen.angle;
    this.rug.shape(body.hx, body.hy);

    w.players.forEach((p, i) => {
      const inside = s.out[i] > 0;
      if (!inside && !this.swimmers[i]) return;
      this.swimmers[i] ??= new Swimmer(LOOKS[this.looks[i] ?? i % LOOKS.length], i);
      const swimmer = this.swimmers[i];
      if (!swimmer.object.parent) this.scene.add(swimmer.object);
      const b = w.bodies[p.body];
      swimmer.update(inside, b.x, b.y, dt, this.time);
      if (inside && Math.random() < dt * 9) this.view.effects.burst(b.x, 0.5, b.y, 2, 1.1, WATER, 0.05, 2);
    });

    if (this.froth > 0) {
      this.froth -= dt;
      const a = Math.PI + (Math.random() - 0.5) * 2.2;
      this.view.effects.burst(FOUNTAIN.x + Math.cos(a) * 1.5, 0.45, FOUNTAIN.y + Math.sin(a) * 1.5, 4, 1.6, FOAM, 0.13, 1.2);
    }
  }

  dispose(): void {
    this.scene.removeFromParent();
    this.scene.traverse((o) => {
      if (o instanceof THREE.Mesh) o.geometry.dispose();
    });
  }
}

// --- The rug ---------------------------------------------------------------

const ALONG = 72;
const ACROSS = 14;
/** Where the folds are along the rug (0 to 1), how wide, and how high when it is fully rucked up. */
const FOLDS: readonly [number, number, number][] = [
  [0.93, 0.022, 0.2],
  [0.84, 0.02, 0.13],
  [0.07, 0.022, 0.1],
  [0.5, 0.05, 0.02],
];

class BigRug {
  readonly object = new THREE.Group();
  private readonly cloth: THREE.PlaneGeometry;
  private readonly ends: THREE.InstancedMesh[] = [];
  private shaped = -1;

  constructor(
    private readonly fullX: number,
    private readonly fullY: number,
  ) {
    this.cloth = new THREE.PlaneGeometry(1, 1, ALONG, ACROSS).rotateX(-Math.PI / 2) as THREE.PlaneGeometry;
    const pile = new THREE.MeshStandardMaterial({ map: pattern(fullX / fullY), roughness: 0.95, side: THREE.DoubleSide });
    const top = mesh(this.cloth, pile);
    top.frustumCulled = false;
    this.object.add(top);

    const wool = new THREE.MeshStandardMaterial({ color: 0xfff0cf, roughness: 1 });
    const count = Math.round((fullY * 2) / 0.055);
    const o = new THREE.Object3D();
    for (const side of [-1, 1]) {
      const tassels = new THREE.InstancedMesh(new THREE.CapsuleGeometry(0.013, 0.14, 2, 5), wool, count);
      for (let i = 0; i < count; i++) {
        o.position.set(side * 0.07, 0.014, ((i + 0.5) / count - 0.5) * fullY * 2);
        o.rotation.set(0, Math.sin(i * 7.1 + side) * 0.3, Math.PI / 2);
        o.updateMatrix();
        tassels.setMatrixAt(i, o.matrix);
      }
      tassels.castShadow = tassels.receiveShadow = true;
      this.ends.push(tassels);
      this.object.add(tassels);
    }
  }

  /** Pushes the cloth together until it is this long and wide. What it loses in length goes up into folds. */
  shape(hx: number, hy: number): void {
    const lost = 1 - hx / this.fullX;
    if (Math.abs(lost - this.shaped) < 0.002) return;
    this.shaped = lost;
    const k = Math.min(1, lost / 0.7);

    // Cloth inside a fold covers less floor.
    const x: number[] = [0];
    const high: number[] = [];
    for (let i = 0; i <= ALONG; i++) {
      const u = i / ALONG;
      let steep = 0;
      let h = 0;
      for (const [at, wide, up] of FOLDS) {
        const bump = Math.exp(-(((u - at) / (wide * 2)) ** 2));
        steep += bump * (up / 0.2);
        h += bump * up * k;
      }
      high.push(h);
      if (i < ALONG) x.push(x[i] + 1 / (1 + steep * k * 1.4));
    }
    const p = this.cloth.attributes.position;
    for (let r = 0; r <= ACROSS; r++) {
      const v = r / ACROSS;
      for (let i = 0; i <= ALONG; i++) {
        // Folds lie a little crooked and are lower at the sides.
        const lean = Math.sin(v * 5 + i * 0.05) * 0.035 * k * (high[i] > 0.02 ? 1 : 0.2);
        const n = r * (ALONG + 1) + i;
        p.setXYZ(n, (x[i] / x[ALONG] - 0.5) * 2 * hx + lean, 0.024 + high[i] * (0.75 + 0.25 * Math.sin(v * 7 + i)), (v - 0.5) * 2 * hy);
      }
    }
    p.needsUpdate = true;
    this.cloth.computeVertexNormals();
    this.ends.forEach((e, i) => {
      e.position.x = (i ? 1 : -1) * hx;
      e.scale.z = hy / this.fullY;
    });
  }
}

/** The red and gold rug from the concept picture. */
function pattern(shape: number): THREE.CanvasTexture {
  const w = 1400;
  const h = Math.round(w / shape);
  return canvasTexture(w, h, (c) => {
    c.fillStyle = '#e0202f';
    c.fillRect(0, 0, w, h);
    c.strokeStyle = '#ffc33d';
    c.lineWidth = 14;
    c.strokeRect(58, 58, w - 116, h - 116);
    c.lineWidth = 5;
    c.strokeRect(84, 84, w - 168, h - 168);
    for (const x of [0.24, 0.5, 0.76]) {
      c.save();
      c.translate(x * w, h / 2);
      c.fillStyle = '#ffeccb';
      c.beginPath();
      for (const [px, py] of [[0, -138], [130, 0], [0, 138], [-130, 0]]) c.lineTo(px, py);
      c.fill();
      c.fillStyle = '#f7ab2e';
      c.beginPath();
      c.arc(0, 0, 86, 0, Math.PI * 2);
      c.fill();
      c.rotate(Math.PI / 4);
      c.fillStyle = '#e0202f';
      c.fillRect(-41, -41, 82, 82);
      c.restore();
    }
  });
}

// --- In the fountain --------------------------------------------------------

/** Someone upside down in the water. All you see is trousers and two kicking legs. */
class Swimmer {
  readonly object = new THREE.Group();
  private readonly legs: THREE.Group[] = [];
  private readonly arms: THREE.Group[] = [];
  private depth = 1;

  constructor(
    look: Look,
    private readonly beat: number,
  ) {
    const skin = gloss(look.skin, 0.3, 0.7);
    const bean = mesh(new THREE.SphereGeometry(0.37, 32, 24), skin, 0, -0.02, 0);
    bean.scale.y = 1.25;
    const seat = mesh(new THREE.SphereGeometry(0.378, 32, 16, 0, Math.PI * 2, 0, Math.PI * 0.47), gloss(look.trousers, 0.4, 0.5), 0, 0, 0);
    seat.scale.y = 1.25;
    this.object.add(bean, seat);

    const knit = new THREE.MeshPhysicalMaterial({ map: stripes(look), roughness: 0.6, clearcoat: 0.2 });
    for (const side of [-1, 1]) {
      const leg = new THREE.Group();
      leg.position.set(side * 0.16, 0.38, 0);
      const foot = mesh(new THREE.CapsuleGeometry(0.095, 0.13, 6, 16), gloss(0xffffff, 0.6, 0.2), 0, 0.47, 0.07);
      foot.rotation.x = Math.PI / 2;
      leg.add(
        mesh(new THREE.CylinderGeometry(0.088, 0.1, 0.2, 18), gloss(look.trousers, 0.4, 0.5), 0, 0.06, 0),
        mesh(new THREE.CylinderGeometry(0.082, 0.086, 0.3, 18), knit, 0, 0.28, 0),
        foot,
      );
      this.legs.push(leg);
      const arm = new THREE.Group();
      arm.position.set(side * 0.36, -0.05, 0.05);
      arm.add(
        mesh(new THREE.CapsuleGeometry(0.07, 0.24, 6, 12), skin, 0, 0.14, 0),
        mesh(new THREE.SphereGeometry(0.105, 18, 14), gloss(look.hands, 0.3, 0.7), 0, 0.33, 0),
      );
      this.arms.push(arm);
      this.object.add(leg, arm);
    }
  }

  update(inside: boolean, x: number, y: number, dt: number, time: number): void {
    this.object.visible = inside;
    if (!inside) {
      this.depth = 1;
      return;
    }
    // Under at first, then bobbing up feet first.
    this.depth *= Math.exp(-dt * 4);
    const t = time * 9 + this.beat * 1.7;
    this.object.position.set(x, 0.62 - this.depth * 1.1 + Math.sin(t * 0.35) * 0.035, y);
    this.object.rotation.set(Math.sin(t * 0.31) * 0.14, this.beat * 1.3, Math.cos(t * 0.27) * 0.14);
    this.legs.forEach((l, i) => l.rotation.set(Math.sin(t + i * Math.PI) * 0.55, 0, (i ? -1 : 1) * 0.22));
    this.arms.forEach((a, i) => a.rotation.set(Math.sin(t * 0.8 + i * 2) * 0.5, 0, (i ? -1 : 1) * (1.15 + Math.sin(t * 0.8 + i * 2) * 0.45)));
  }
}

function stripes(look: Look): THREE.CanvasTexture {
  return canvasTexture(16, 128, (c) => {
    for (let i = 0; i < 6; i++) {
      c.fillStyle = i % 2 ? '#ffffff' : `#${look.sock.toString(16).padStart(6, '0')}`;
      c.fillRect(0, (i * 128) / 6, 16, 128 / 6);
    }
  });
}
