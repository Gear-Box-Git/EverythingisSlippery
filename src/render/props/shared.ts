import * as THREE from 'three';
import { Ball, Cylinder, Pill, Ring, box, canvasTexture, compact, gloss, group, lathe, mesh, metal, moving, tube } from '../materials';
import type { Animate, Builder } from './builder';

/** Things that turn up in every room, and a few helpers that the rooms' own props use as well. */

/** Makes something the first time it is asked for, and hands out the same one after that. */
export function once<T>(make: () => T): () => T {
  let made: T | undefined;
  return () => (made ??= make());
}

/** A picture with words on it. The game's typeface can arrive late, so the words are drawn again once it has. */
export function lettering(w: number, h: number, draw: (c: CanvasRenderingContext2D) => void): THREE.CanvasTexture {
  const t = canvasTexture(w, h, draw);
  document.fonts?.load("40px 'Bowlby One'").then(
    () => {
      draw((t.image as HTMLCanvasElement).getContext('2d')!);
      t.needsUpdate = true;
    },
    () => {},
  );
  return t;
}

/** A soft round glow, white in the middle. */
export const glowTexture = once(() =>
  canvasTexture(128, 128, (c) => {
    const fade = c.createRadialGradient(64, 64, 0, 64, 64, 64);
    fade.addColorStop(0, 'rgba(255,255,255,1)');
    fade.addColorStop(0.3, 'rgba(255,255,255,.5)');
    fade.addColorStop(1, 'rgba(255,255,255,0)');
    c.fillStyle = fade;
    c.fillRect(0, 0, 128, 128);
  }),
);

/** A pipe of `steps` rings without a shape yet. `bend` gives it one, as often as you like. */
function pipe(steps: number, sides: number): THREE.BufferGeometry {
  const g = new THREE.BufferGeometry();
  const count = (steps + 1) * (sides + 1);
  const uv = new Float32Array(count * 2);
  const index: number[] = [];
  for (let i = 0; i <= steps; i++)
    for (let j = 0; j <= sides; j++) {
      const k = i * (sides + 1) + j;
      uv.set([j / sides, i / steps], k * 2);
      if (i < steps && j < sides) index.push(k, k + sides + 1, k + 1, k + 1, k + sides + 1, k + sides + 2);
    }
  g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(count * 3), 3));
  g.setAttribute('normal', new THREE.BufferAttribute(new Float32Array(count * 3), 3));
  g.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
  g.setIndex(index);
  return g;
}

type Path = (t: number, out: THREE.Vector3) => void;
const here = new THREE.Vector3();
const next = new THREE.Vector3();
const across = new THREE.Vector3();
const over = new THREE.Vector3();
const UP = new THREE.Vector3(0, 1, 0);

/**
 * Lays a pipe along a path. `up` is any direction that the path never runs in.
 * `spread` puts more of the rings where the shape changes quickly.
 */
function bend(g: THREE.BufferGeometry, steps: number, sides: number, path: Path, radius: (t: number) => number, up = UP, spread = (k: number) => k): void {
  const uv = g.attributes.uv as THREE.BufferAttribute;
  const p = g.attributes.position as THREE.BufferAttribute;
  const n = g.attributes.normal as THREE.BufferAttribute;
  for (let i = 0; i <= steps; i++) {
    const t = spread(i / steps);
    const r = radius(t);
    path(t, here);
    path(t + 0.01, next);
    next.sub(here);
    // How fast the pipe narrows, which tips its surface forward.
    const slope = (radius(Math.min(1, t + 0.004)) - radius(t - 0.004)) / (next.length() * 0.8);
    next.normalize();
    across.crossVectors(next, up).normalize();
    over.crossVectors(across, next);
    for (let j = 0; j <= sides; j++) {
      const a = (j / sides) * Math.PI * 2;
      const c = Math.cos(a);
      const s = Math.sin(a);
      const nx = across.x * c + over.x * s;
      const ny = across.y * c + over.y * s;
      const nz = across.z * c + over.z * s;
      const k = i * (sides + 1) + j;
      const size = Math.hypot(1, slope);
      n.setXYZ(k, (nx - next.x * slope) / size, (ny - next.y * slope) / size, (nz - next.z * slope) / size);
      p.setXYZ(k, here.x + nx * r, here.y + ny * r, here.z + nz * r);
      uv.setY(k, t);
    }
  }
  p.needsUpdate = n.needsUpdate = uv.needsUpdate = true;
}

/** The middle line of a sock that lies on its side: the cuff at -x, a bend at the heel, and the toes at +z. */
const sockLine = once(
  () =>
    new THREE.CatmullRomCurve3(
      [[-0.15, 0.06, -0.05], [-0.05, 0.06, -0.055], [0.045, 0.06, -0.04], [0.085, 0.06, 0.04], [0.09, 0.06, 0.145]].map(
        ([x, y, z]) => new THREE.Vector3(x, y, z),
      ),
    ),
);

/** Straight at the cuff, thicker round the heel, and closed at the toes. */
function sockRadius(t: number): number {
  const heel = 0.05 + 0.013 * Math.exp(-(((t - 0.6) / 0.16) ** 2));
  return t > 0.8 ? heel * Math.sqrt(Math.max(0, 1 - ((t - 0.8) / 0.2) ** 2)) : heel;
}

/** A sock, about 0.3 long, lying on its side. Its texture runs from the cuff (v = 0) to the toes (v = 1). */
export const sockGeometry = once(() => {
  const g = pipe(26, 16);
  bend(g, 26, 16, (t, out) => void sockLine().getPoint(Math.min(1, t), out).setX(out.x + Math.max(0, t - 1) * 0.02).setZ(out.z + Math.max(0, t - 1) * 0.3), sockRadius, UP, (k) =>
    k < 0.65 ? (k / 0.65) * 0.8 : 0.8 + 0.2 * Math.sin(((k - 0.65) / 0.35) * (Math.PI / 2)),
  );
  return g;
});

// ---------------------------------------------------------------- the polisher

const hazard = once(() => {
  const t = canvasTexture(128, 128, (c) => {
    c.fillStyle = '#ffcf12';
    c.fillRect(0, 0, 128, 128);
    c.fillStyle = '#1b1620';
    for (const x of [-128, 0, 128]) {
      c.beginPath();
      for (const [px, py] of [[x, 128], [x + 64, 128], [x + 128, 0], [x + 64, 0]]) c.lineTo(px, py);
      c.fill();
    }
  });
  t.wrapS = THREE.RepeatWrapping;
  t.repeat.set(12, 1);
  return new THREE.MeshPhysicalMaterial({ map: t, roughness: 0.35, clearcoat: 0.6 });
});

/** The grille at the front, which happens to look like a snarl. */
const snarl = once(() => {
  const t = canvasTexture(512, 192, (c) => {
    c.lineJoin = 'round';
    c.beginPath();
    c.moveTo(28, 150);
    c.quadraticCurveTo(256, -50, 484, 150);
    c.quadraticCurveTo(256, 110, 28, 150);
    c.closePath();
    c.fillStyle = '#26101a';
    c.strokeStyle = '#26101a';
    c.lineWidth = 34;
    c.stroke();
    c.fill();
    c.save();
    c.clip();
    c.fillStyle = '#ffffff';
    for (let i = 0; i < 9; i++) {
      const x = 256 + (i - 4) * 52;
      for (const [from, to] of [[20, 92], [170, 100]]) {
        c.beginPath();
        c.moveTo(x - 25 + (to === 100 ? 26 : 0), from);
        c.lineTo(x + 25 + (to === 100 ? 26 : 0), from);
        c.lineTo(x + (to === 100 ? 26 : 0), to);
        c.fill();
      }
    }
    c.restore();
  });
  return new THREE.MeshPhysicalMaterial({ map: t, transparent: true, roughness: 0.3, clearcoat: 0.6 });
});

const eyeGlow = once(() => new THREE.MeshPhysicalMaterial({ color: 0xffffff, emissive: 0xfff0b0, emissiveIntensity: 0.45, roughness: 0.15, clearcoat: 1 }));

function polisherEye(side: number): THREE.Group {
  const black = gloss(0x17121f, 0.25, 0.8);
  const brow = mesh(box(0.1, 0.045, 0.225, 0.02), black, 0.03, 0.102, 0);
  // Down towards the middle: that is what makes it angry.
  brow.rotation.x = side * 0.5;
  const eye = group(
    mesh(new Ball(0.112, 22, 14), eyeGlow()),
    mesh(new Ring(0.108, 0.02, 8, 26).rotateY(Math.PI / 2), metal(), -0.012, 0, 0),
    mesh(new Ball(0.05, 14, 10), black, 0.076, -0.004, -side * 0.022),
    mesh(new Ball(0.016, 8, 6), gloss(0xffffff, 0.2, 1), 0.119, 0.022, -side * 0.034, false),
    brow,
  );
  eye.position.set(0.185, 0.6, side * 0.122);
  eye.rotation.set(0, -side * 0.12, 0.42);
  return eye;
}

function polisherBody(): THREE.Object3D {
  const red = gloss(0xe3172d, 0.25, 1);
  const dark = gloss(0x241c2b, 0.45);
  const chrome = metal();
  const yellow = gloss(0xffcf12);
  const parts = group(
    // The wide skirt over the brush.
    mesh(new Cylinder(0.425, 0.452, 0.13, 40, 1, true), hazard(), 0, 0.155, 0),
    mesh(new Ring(0.446, 0.024, 8, 44).rotateX(Math.PI / 2), dark, 0, 0.095, 0),
    mesh(lathe([[0.427, 0.218], [0.415, 0.24], [0.33, 0.272], [0.3, 0.28]], 40), red),
    mesh(new Ring(0.305, 0.02, 8, 36).rotateX(Math.PI / 2), chrome, 0, 0.285, 0),
    // The drum with the motor.
    mesh(lathe([[0.29, 0.27], [0.305, 0.31], [0.31, 0.42], [0.295, 0.53], [0.25, 0.61], [0.17, 0.66], [0, 0.675]], 36), red),
    mesh(new Cylinder(0.13, 0.15, 0.05, 24), dark, -0.09, 0.675, 0),
  );
  const mouth = mesh(new Cylinder(0.311, 0.317, 0.19, 24, 1, true, Math.PI / 2 - 0.85, 1.7), snarl(), 0, 0.395, 0, false);
  parts.add(mouth, polisherEye(1), polisherEye(-1));
  // Cooling slots on both sides, and bolts round the skirt.
  for (const side of [1, -1])
    for (let i = 0; i < 4; i++) {
      const slot = mesh(new Pill(0.014, 0.1, 2, 6), dark, -0.05 - i * 0.052, 0.43, side * Math.sqrt(0.306 ** 2 - (0.05 + i * 0.052) ** 2));
      slot.rotation.y = -side * i * 0.17;
      parts.add(slot);
    }
  for (let i = 0; i < 8; i++) {
    const a = ((i + 0.5) / 8) * Math.PI * 2;
    parts.add(mesh(new Ball(0.018, 8, 5), chrome, Math.cos(a) * 0.375, 0.262, Math.sin(a) * 0.375));
  }
  // The fork that the handle hangs in.
  for (const side of [1, -1]) parts.add(mesh(box(0.13, 0.17, 0.035, 0.015), yellow, -0.265, 0.53, side * 0.095));
  const pin = mesh(new Cylinder(0.022, 0.022, 0.26, 10).rotateX(Math.PI / 2), chrome, -0.285, 0.57, 0);
  return parts.add(pin);
}

function polisherHandle(): THREE.Object3D {
  const chrome = metal();
  const dark = gloss(0x241c2b, 0.45);
  const g = group();
  for (const side of [1, -1]) {
    g.add(mesh(tube([[0, 0, side * 0.05], [-0.05, 0.21, side * 0.06], [-0.12, 0.42, side * 0.13], [-0.18, 0.465, side * 0.2]], 0.02, 14, 8), chrome));
    const grip = mesh(new Pill(0.034, 0.13, 4, 10), gloss(0xffcf12), -0.19, 0.467, side * 0.235);
    grip.rotation.x = Math.PI / 2;
    g.add(grip);
  }
  const bar = mesh(new Cylinder(0.02, 0.02, 0.3, 8).rotateX(Math.PI / 2), chrome, -0.182, 0.466, 0);
  const plate = mesh(box(0.05, 0.13, 0.17, 0.02), dark, -0.075, 0.28, 0);
  plate.rotation.z = 0.3;
  const button = mesh(new Cylinder(0.032, 0.032, 0.03, 14).rotateZ(Math.PI / 2), gloss(0x2fd45a), -0.047, 0.29, 0);
  button.rotation.z = 0.3;
  return g.add(bar, plate, button);
}

function polisherBrush(): THREE.Object3D {
  const g = group(mesh(new Cylinder(0.36, 0.38, 0.06, 28), gloss(0x2a63d8, 0.7, 0.1), 0, 0.06, 0));
  // Tufts in two colours, so that the spinning shows.
  for (let i = 0; i < 16; i++) {
    const a = (i / 16) * Math.PI * 2;
    const tuft = mesh(new THREE.BoxGeometry(0.075, 0.075, 0.13), gloss(i % 2 ? 0xffffff : 0x35a4ff, 0.8, 0), Math.cos(a) * 0.43, 0.04, Math.sin(a) * 0.43);
    tuft.rotation.set(0, -a, 0.25);
    g.add(tuft);
  }
  return g;
}

function plugModel(): THREE.Object3D {
  const dark = gloss(0x241c2b, 0.45);
  const g = group(
    mesh(box(0.11, 0.075, 0.1, 0.025), gloss(0xffcf12), 0.05, 0, 0),
    mesh(new Cylinder(0.03, 0.018, 0.05, 10).rotateZ(-Math.PI / 2), dark, -0.02, 0, 0),
  );
  for (const side of [1, -1]) g.add(mesh(new Cylinder(0.011, 0.011, 0.075, 8).rotateZ(Math.PI / 2), metal(), 0.135, 0, side * 0.026));
  return g;
}

const CABLE = 30;

/** The runaway floor polisher. It drives towards +x. */
const polisherModel: Builder = () => {
  const shell = moving(group(compact(polisherBody())), 'shell');
  const handle = moving(compact(polisherHandle()), 'handle');
  handle.position.set(-0.285, 0.57, 0);
  // Each polisher blinks by itself, so the lamp has its own material.
  const amber = new THREE.MeshPhysicalMaterial({ color: 0xff7a08, emissive: 0xff5a00, roughness: 0.12, clearcoat: 1 });
  const lamp = moving(mesh(new Pill(0.072, 0.06, 6, 18), amber, -0.09, 0.755, 0), 'beacon');
  const glare = new THREE.SpriteMaterial({ map: glowTexture(), color: 0xff9a2a, transparent: true, depthWrite: false });
  const halo = moving(new THREE.Sprite(glare), 'halo');
  halo.position.copy(lamp.position);
  shell.add(handle, lamp, halo);

  const brush = moving(compact(polisherBrush()), 'brush');
  const cord = pipe(CABLE, 7);
  const cable = moving(mesh(cord, gloss(0xff7a1a, 0.5)), 'cable');
  cable.frustumCulled = false;
  const plug = moving(compact(plugModel()), 'plug');

  let go = 0;
  let swing = 0;
  let ripple = 0;
  const from = new THREE.Vector3();
  const to = new THREE.Vector3();
  // Down from the back, then over the floor in waves that grow towards the plug.
  const path: Path = (t, out) => {
    const fall = Math.max(0, 1 - t / 0.3);
    const hop = Math.abs(Math.sin(ripple * 0.8 + 1)) * t ** 4 * (0.05 + 0.4 * go);
    out.set(-0.3 - t * (0.85 + 0.35 * go), 0.026 + 0.34 * fall * fall + hop, Math.sin(t * 8 - ripple) * t * (0.24 + 0.16 * go));
  };
  const animate = ((time, dt, speed) => {
    go += (Math.min(1, speed / 3.5) - go) * Math.min(1, dt * 6);
    swing += dt * (7 + 9 * go);
    ripple += dt * (2.2 + 9 * go);
    brush.rotation.y = -swing * 1.6;
    // The motor shakes the whole thing, and the handle flails with nobody holding it.
    shell.position.y = 0.006 * Math.sin(time * 47);
    shell.rotation.set(0.022 * Math.sin(time * 31), 0, 0.02 * Math.sin(time * 23) - 0.04 * go);
    handle.rotation.set(Math.sin(swing) * (0.16 + 0.22 * go), 0, Math.sin(swing * 0.73 + 1) * (0.1 + 0.16 * go) + 0.05);
    const on = (time * 2.2) % 1 < 0.5;
    amber.emissiveIntensity = on ? 0.75 : 0.05;
    glare.opacity = on ? 0.85 : 0;
    halo.scale.setScalar(on ? 0.62 : 0.3);
    bend(cord, CABLE, 7, path, () => 0.019);
    path(0.97, from);
    path(1, to);
    plug.position.copy(to);
    plug.position.y += 0.014;
    to.sub(from).normalize();
    plug.rotation.set(0, Math.atan2(-to.z, to.x), Math.asin(to.y), 'YZX');
  }) satisfies Animate;
  animate(0, 0, 0);
  const g = group(shell, brush, cable, plug);
  g.userData.animate = animate;
  return g;
};

// ---------------------------------------------------------------- the grippy sock

const limeKnit = once(() => {
  const t = canvasTexture(64, 256, (c) => {
    // The canvas is upside down: its bottom is the cuff.
    const band = (from: number, to: number, colour: string) => {
      c.fillStyle = colour;
      c.fillRect(0, 256 * (1 - to), 64, 256 * (to - from) + 1);
    };
    band(0, 1, '#8df01c');
    band(0, 0.2, '#58c400');
    for (let x = 0; x < 64; x += 8) {
      c.fillStyle = '#7ee012';
      c.fillRect(x, 256 * 0.8, 4, 256 * 0.2);
    }
    band(0.25, 0.3, '#ffffff');
    band(0.84, 1, '#58c400');
  });
  return new THREE.MeshPhysicalMaterial({ map: t, roughness: 0.6, emissive: 0x4a9a00, emissiveIntensity: 0.25 });
});

function grippySockBody(): THREE.Object3D {
  const rubber = gloss(0x6e7683, 0.45, 0.4);
  const line = sockLine();
  const g = group(
    mesh(sockGeometry(), limeKnit()),
    mesh(new Ring(0.045, 0.013, 8, 20).rotateY(Math.PI / 2), gloss(0x58c400, 0.7, 0), -0.15, 0.06, -0.05),
    mesh(new Cylinder(0.044, 0.044, 0.01, 18).rotateZ(Math.PI / 2), gloss(0x2f6a00, 0.9, 0), -0.146, 0.06, -0.05),
  );
  const dot = new Ball(0.017, 10, 7);
  const p = new THREE.Vector3();
  const along = new THREE.Vector3();
  // Rows of rubber dots over the whole foot, not just the sole, so that the camera always sees some.
  for (let row = 0; row < 4; row++)
    for (let i = 0; i < 6; i++) {
      const t = 0.47 + row * 0.115 + (i % 2) * 0.057;
      const a = (i / 6) * Math.PI * 2 + Math.PI / 6;
      line.getPoint(t, p);
      line.getTangent(t, along);
      const r = sockRadius(t) - 0.004;
      if (r > 0.03) g.add(mesh(dot, rubber, p.x - along.z * Math.cos(a) * r, p.y + Math.sin(a) * r, p.z + along.x * Math.cos(a) * r));
    }
  return g;
}

/** A column of light that fades towards the top. */
const beamTexture = once(() =>
  canvasTexture(8, 128, (c) => {
    const fade = c.createLinearGradient(0, 0, 0, 128);
    fade.addColorStop(0, 'rgba(255,255,255,0)');
    fade.addColorStop(1, 'rgba(255,255,255,.75)');
    c.fillStyle = fade;
    c.fillRect(0, 0, 8, 128);
  }),
);

/** The only sock in the building that grips. It floats over a glowing ring until somebody has it. */
const grippySockModel: Builder = (b) => {
  const sock = compact(grippySockBody());
  const holder = moving(group(sock), 'sock');
  sock.scale.setScalar(1.5);
  const shine = new THREE.MeshBasicMaterial({ map: glowTexture(), color: 0xc4ff2e, transparent: true, depthWrite: false });
  const pool = moving(mesh(new THREE.PlaneGeometry(1.15, 1.15).rotateX(-Math.PI / 2), shine, 0, 0.06, 0, false), 'pool');
  const light = new THREE.MeshBasicMaterial({ color: 0xf3ff8a, transparent: true, depthWrite: false });
  const ring = moving(mesh(new Ring(0.27, 0.024, 6, 40).rotateX(Math.PI / 2), light, 0, 0.07, 0, false), 'ring');
  const rays = new THREE.MeshBasicMaterial({ map: beamTexture(), color: 0xe2ff6a, transparent: true, depthWrite: false, side: THREE.DoubleSide });
  const beam = moving(mesh(new Cylinder(0.36, 0.28, 0.75, 28, 1, true), rays, 0, 0.4, 0, false), 'beam');
  const stars = [0, 1, 2].map((i) => moving(mesh(new THREE.OctahedronGeometry(0.036).scale(0.6, 1.4, 0.6), light, 0, 0, 0, false), `star${i}`));

  // Over any spill, not under it.
  for (const o of [pool, ring, beam]) o.renderOrder = 4;

  const animate = ((time) => {
    const free = b.heldBy < 0;
    ring.visible = pool.visible = beam.visible = free;
    // It always turns its best side to the camera, whichever way the body lies: cuff up, toes to the side.
    holder.rotation.y = free ? b.angle : 0;
    holder.position.y = free ? 0.2 + 0.035 * Math.sin(time * 2.4) : 0;
    if (free) sock.rotation.set(0.8, -Math.PI / 2 + 0.35 * Math.sin(time * 1.6), 0);
    else sock.rotation.set(0, 0, 0);
    const beat = (time * 0.7) % 1;
    ring.scale.set(0.8 + beat * 0.6, 1, 0.8 + beat * 0.6);
    light.opacity = 1 - beat * beat;
    shine.opacity = 0.75 + 0.2 * Math.sin(time * 2.4);
    rays.opacity = 0.6 + 0.15 * Math.sin(time * 2.4);
    stars.forEach((s, i) => {
      const k = (time * 0.45 + i / 3) % 1;
      const a = i * 2.1 + time * 0.8;
      s.visible = free;
      s.position.set(Math.cos(a) * 0.24, 0.08 + k * 0.42, Math.sin(a) * 0.24);
      s.scale.setScalar(Math.sin(k * Math.PI) * 1.2 + 0.01);
    });
  }) satisfies Animate;
  animate(0);
  const g = group(holder, pool, ring, beam, ...stars);
  g.userData.animate = animate;
  return g;
};

// ---------------------------------------------------------------- small things

const fireLabel = once(() => {
  const t = lettering(512, 256, (c) => {
    c.fillStyle = '#fff8ea';
    c.fillRect(0, 0, 512, 256);
    c.fillStyle = '#17121f';
    c.fillRect(0, 0, 512, 14);
    c.fillRect(0, 242, 512, 14);
    // The same flame twice, so that one shows from most sides.
    for (const x of [128, 384]) {
      c.fillStyle = '#ff7a1a';
      c.beginPath();
      c.moveTo(x, 34);
      c.bezierCurveTo(x + 22, 78, x + 60, 88, x + 48, 138);
      c.bezierCurveTo(x + 40, 172, x - 40, 172, x - 48, 138);
      c.bezierCurveTo(x - 54, 108, x - 28, 104, x, 34);
      c.fill();
      c.fillStyle = '#ffd21f';
      c.beginPath();
      c.ellipse(x, 140, 22, 24, 0, 0, Math.PI * 2);
      c.fill();
      c.fillStyle = '#17121f';
      c.font = "50px 'Bowlby One', 'Arial Black', sans-serif";
      c.textAlign = 'center';
      c.fillText('FFFT!', x, 224);
    }
  });
  return new THREE.MeshPhysicalMaterial({ map: t, roughness: 0.4, clearcoat: 0.4 });
});

/** Red, with the nozzle on the +x side. */
const extinguisherModel: Builder = () => {
  const red = gloss(0xe3172d, 0.2, 1);
  const black = gloss(0x1b1620, 0.4);
  const brass = metal(0xf2b33a, 0.2);
  const lever = mesh(box(0.15, 0.02, 0.04, 0.008), black, 0.03, 0.462, 0);
  lever.rotation.z = 0.2;
  const horn = mesh(lathe([[0.017, 0], [0.02, 0.03], [0.04, 0.12], [0.044, 0.125], [0.034, 0.12], [0.012, 0.03]], 14), black, 0.137, 0.21, 0.03);
  horn.rotation.x = Math.PI;
  return group(
    mesh(new Cylinder(0.106, 0.112, 0.03, 26), black, 0, 0.015, 0),
    mesh(lathe([[0.112, 0.028], [0.116, 0.04], [0.116, 0.3], [0.104, 0.345], [0.07, 0.378], [0.035, 0.392], [0, 0.392]], 28), red),
    mesh(new Cylinder(0.1175, 0.1175, 0.15, 28, 1, true).rotateY(-Math.PI / 2), fireLabel(), 0, 0.175, 0),
    mesh(new Cylinder(0.032, 0.036, 0.055, 14), brass, 0, 0.412, 0),
    mesh(box(0.13, 0.02, 0.038, 0.008), black, 0.035, 0.435, 0),
    lever,
    // The gauge.
    mesh(new Cylinder(0.034, 0.034, 0.022, 18).rotateX(Math.PI / 2), brass, 0, 0.412, 0.044),
    mesh(new Cylinder(0.027, 0.027, 0.004, 18).rotateX(Math.PI / 2), gloss(0xffffff), 0, 0.412, 0.056, false),
    mesh(new THREE.BoxGeometry(0.006, 0.024, 0.003), gloss(0x2fd45a), 0.003, 0.417, 0.06, false),
    // The pin that somebody will pull.
    mesh(new Ring(0.018, 0.005, 6, 14), brass, -0.042, 0.44, 0.02),
    mesh(tube([[0.01, 0.41, -0.02], [0.09, 0.415, -0.03], [0.155, 0.36, -0.01], [0.15, 0.27, 0.025], [0.137, 0.2, 0.03]], 0.017, 22, 8), black),
    horn,
  );
};

/** A round serving tray, polished like a mirror. */
export function trayModel(): THREE.Group {
  return group(
    mesh(lathe([[0, 0.004], [0.195, 0.004], [0.225, 0.028], [0.24, 0.032], [0.243, 0.038], [0.236, 0.042], [0.22, 0.036], [0.19, 0.013], [0, 0.013]], 44), metal(0xe9eef2, 0.12)),
    mesh(new Ring(0.15, 0.004, 5, 40).rotateX(Math.PI / 2), metal(0xb9c3cb, 0.3), 0, 0.0135, 0, false),
    mesh(new Ring(0.05, 0.004, 5, 28).rotateX(Math.PI / 2), metal(0xb9c3cb, 0.3), 0, 0.0135, 0, false),
  );
}

export function drinkModel(): THREE.Group {
  const lid = gloss(0xffffff, 0.2, 1);
  const red = gloss(0xe8202f, 0.25);
  return group(
    mesh(lathe([[0, 0], [0.054, 0], [0.06, 0.008], [0.074, 0.128]], 24), gloss(0xff7a14, 0.12, 1)),
    // Foam under the lid, and a stripe round the cup.
    mesh(lathe([[0.0735, 0.122], [0.0785, 0.158], [0, 0.158]], 24), gloss(0xffb45c, 0.2, 1)),
    mesh(lathe([[0.0655, 0.05], [0.0695, 0.084]], 24), gloss(0xfff1d8), 0, 0, 0, false),
    mesh(lathe([[0.07, 0.152], [0.087, 0.154], [0.089, 0.166], [0.083, 0.174], [0.07, 0.176], [0.055, 0.194], [0, 0.198]], 24), lid),
    mesh(tube([[0.005, 0.15, 0], [0.012, 0.225, 0], [0.018, 0.262, 0], [0.05, 0.287, 0]], 0.0115, 14, 8), red),
  );
}

export const sharedProps = {
  polisher: polisherModel,
  grippySock: grippySockModel,
  extinguisher: extinguisherModel,
  tray: trayModel,
  drink: drinkModel,
} satisfies Record<string, Builder>;
