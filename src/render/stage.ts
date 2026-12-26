import * as THREE from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { DAYLIGHT, type RoomLight } from './rooms/parts';

/** The renderer, the lights and the camera. */
export class Stage {
  readonly renderer: THREE.WebGLRenderer;
  readonly scene = new THREE.Scene();
  readonly camera = new THREE.PerspectiveCamera(30, 1, 1, 80);

  private sharpness = 1;
  private slow = 0;

  constructor(
    canvas: HTMLCanvasElement,
    private width: number,
    private depth: number,
    light: RoomLight = DAYLIGHT,
  ) {
    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
    this.renderer.toneMapping = THREE.NeutralToneMapping;
    this.renderer.toneMappingExposure = light.exposure;
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFShadowMap;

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
    addEventListener('resize', () => this.resize());
  }

  resize(): void {
    const w = innerWidth;
    const h = innerHeight;
    this.renderer.setPixelRatio(Math.min(devicePixelRatio, 2) * this.sharpness);
    this.renderer.setSize(w, h, false);
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
    this.frameRoom();
  }

  /** Backs the camera off until the whole floor and most of the back wall are in the picture. */
  private frameRoom(): void {
    const { width, depth, camera } = this;
    const look = new THREE.Vector3(width / 2, 0.55, depth / 2 + 0.15);
    const from = new THREE.Vector3(0, 0.86, 1).normalize();
    const corners = [
      [-0.3, 0, depth + 0.4],
      [width + 0.3, 0, depth + 0.4],
      [-0.3, 2.3, 0],
      [width + 0.3, 2.3, 0],
    ].map(([x, y, z]) => new THREE.Vector3(x, y, z));
    for (let d = 10; d < 60; d += 0.25) {
      camera.position.copy(look).addScaledVector(from, d);
      camera.lookAt(look);
      camera.updateMatrixWorld();
      const fits = corners.every((c) => {
        const p = c.clone().project(camera);
        // Leave the bottom edge free for the score cards.
        return Math.abs(p.x) < 0.99 && p.y > -0.76 && p.y < 1.05;
      });
      if (fits) break;
    }
  }

  /** Draws fewer pixels on a computer that can't keep up. Smooth sliding matters more than sharp edges. */
  keepUp(dt: number): void {
    this.slow = Math.max(0, this.slow + (dt > 0.021 ? 1 : -0.5));
    if (this.slow < 60 || this.sharpness <= 0.5) return;
    this.sharpness -= 0.15;
    this.slow = 0;
    this.resize();
  }

  render(): void {
    this.renderer.render(this.scene, this.camera);
  }
}
