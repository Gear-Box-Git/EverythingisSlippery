import * as THREE from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { disposeScene, pixelRatio, sharedRenderer, tooSlow } from './renderer';
import { DAYLIGHT, type RoomLight } from './rooms/parts';

/** Part of the floor, in metres. */
export interface Box {
  x0: number;
  y0: number;
  x1: number;
  y1: number;
}

/** Stretches a span to at least `least`, kept inside 0 to `size`. */
function widen(lo: number, hi: number, least: number, size: number): [number, number] {
  const span = Math.min(size, Math.max(hi - lo, least));
  const start = Math.min(size - span, Math.max(0, (lo + hi) / 2 - span / 2));
  return [start, start + span];
}

/** The renderer, the lights and the camera. */
export class Stage {
  readonly renderer: THREE.WebGLRenderer;
  readonly scene = new THREE.Scene();
  readonly camera = new THREE.PerspectiveCamera(30, 1, 1, 120);

  private readonly shared: ReturnType<typeof sharedRenderer>;
  private readonly onResize = () => this.resize();
  private framing: ((camera: THREE.PerspectiveCamera) => void) | null = null;
  private shown: Box | null = null;

  constructor(
    canvas: HTMLCanvasElement,
    private width: number,
    private depth: number,
    light: RoomLight = DAYLIGHT,
  ) {
    this.shared = sharedRenderer(canvas);
    this.renderer = this.shared.renderer;
    this.renderer.toneMappingExposure = light.exposure;

    const pmrem = new THREE.PMREMGenerator(this.renderer);
    this.scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.03).texture;
    this.scene.environmentIntensity = light.shine;
    pmrem.dispose();

    this.scene.add(new THREE.HemisphereLight(light.sky, light.bounce, light.fill));
    const sun = new THREE.DirectionalLight(light.sun, light.sunStrength);
    sun.position.set(width / 2 + light.from[0], light.from[1], depth / 2 + light.from[2]);
    sun.target.position.set(width / 2, 0, depth / 2);
    sun.castShadow = true;
    sun.shadow.mapSize.set(2048, 2048);
    sun.shadow.radius = 5;
    sun.shadow.bias = -0.0004;
    sun.shadow.normalBias = 0.03;
    const reach = Math.max(width, depth) * 0.72;
    Object.assign(sun.shadow.camera, { left: -reach, right: reach, top: reach, bottom: -reach, near: 1, far: 40 });
    this.scene.add(sun, sun.target);

    this.resize();
    addEventListener('resize', this.onResize);
  }

  /** Points the camera by hand, now and whenever the window changes size. */
  frameWith(framing: (camera: THREE.PerspectiveCamera) => void): void {
    this.framing = framing;
    this.resize();
  }

  resize(): void {
    const w = innerWidth;
    const h = innerHeight;
    this.renderer.setPixelRatio(pixelRatio(this.shared));
    this.renderer.setSize(w, h, false);
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
    if (this.framing) this.framing(this.camera);
    else this.frameRoom();
  }

  /** Rooms up to this size stay in the picture whole, with a camera that never moves. */
  private get fitsOneScreen(): boolean {
    return this.width <= 16.5 && this.depth <= 12;
  }

  private frameRoom(): void {
    if (this.fitsOneScreen) this.frame({ x0: 0, y0: 0, x1: this.width, y1: this.depth }, 2.3);
    else if (this.shown) this.frame(this.shown, 1.5);
  }

  /** In a bigger room, glides to keep a part of the floor in the picture. Never closer than about 12 m wide. */
  follow(want: Box, dt: number): void {
    if (this.fitsOneScreen) return;
    const [x0, x1] = widen(want.x0, want.x1, 12, this.width);
    const [y0, y1] = widen(want.y0, want.y1, 8, this.depth);
    const goal: Box = { x0, y0, x1, y1 };
    if (!this.shown) this.shown = goal;
    const s = this.shown;
    // Quick to open up when someone is about to leave the picture, slow to close in again.
    const out = 1 - Math.exp(-dt * 5);
    const back = 1 - Math.exp(-dt * 1.6);
    s.x0 += (goal.x0 - s.x0) * (goal.x0 < s.x0 ? out : back);
    s.y0 += (goal.y0 - s.y0) * (goal.y0 < s.y0 ? out : back);
    s.x1 += (goal.x1 - s.x1) * (goal.x1 > s.x1 ? out : back);
    s.y1 += (goal.y1 - s.y1) * (goal.y1 > s.y1 ? out : back);
    this.frame(s, 1.5);
  }

  /** Backs the camera off until this part of the floor, and things `high` along its back, are in the picture. */
  private frame({ x0, y0, x1, y1 }: Box, high: number): void {
    const { camera } = this;
    const look = new THREE.Vector3((x0 + x1) / 2, 0.55, (y0 + y1) / 2 + 0.15);
    const from = new THREE.Vector3(0, 0.86, 1).normalize();
    const corners = [
      [x0 - 0.3, 0, y1 + 0.4],
      [x1 + 0.3, 0, y1 + 0.4],
      [x0 - 0.3, high, y0],
      [x1 + 0.3, high, y0],
    ].map(([x, y, z]) => new THREE.Vector3(x, y, z));
    const place = (d: number) => {
      camera.position.copy(look).addScaledVector(from, d);
      camera.lookAt(look);
      camera.updateMatrixWorld();
    };
    let near = 8;
    let far = 75;
    // Halving finds the closest distance that fits, smoothly enough to glide.
    for (let i = 0; i < 16; i++) {
      const d = (near + far) / 2;
      place(d);
      const fits = corners.every((c) => {
        const p = c.clone().project(camera);
        // Leave the bottom edge free for the score cards.
        return Math.abs(p.x) < 0.99 && p.y > -0.76 && p.y < 1.05;
      });
      if (fits) far = d;
      else near = d;
    }
    place(far);
  }

  /** Draws fewer pixels on a computer that can't keep up. Smooth sliding matters more than sharp edges. */
  keepUp(dt: number): void {
    if (tooSlow(this.shared, dt)) this.resize();
  }

  /** Where a place in the room is on the page, in pixels. y is up. */
  onScreen(x: number, y: number, z: number): { x: number; y: number } {
    this.point.set(x, y, z).project(this.camera);
    return { x: ((this.point.x + 1) / 2) * innerWidth, y: ((1 - this.point.y) / 2) * innerHeight };
  }
  private readonly point = new THREE.Vector3();

  render(): void {
    this.renderer.render(this.scene, this.camera);
  }

  dispose(): void {
    removeEventListener('resize', this.onResize);
    disposeScene(this.scene);
  }
}
