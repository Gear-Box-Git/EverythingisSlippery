import * as THREE from 'three';
import type { Body } from '../../sim/world';
import { Ball, Cylinder, Pill, Ring, box, canvasTexture, gloss, group, lathe, mesh, metal, moving, tube } from '../materials';
import type { Animate, Builder } from './builder';
import { once, sockGeometry } from './shared';

/** Models for the restaurant, and the things that turn up in every room. */
const WOOD = 0x8a3f22;

/** No white one: it would vanish on a table cloth. */
const RIMS = [0xffcf66, 0x74dcc6, 0xff9fb8];

export function plateModel(rim = 0xffffff): THREE.Group {
  const white = gloss(0xffffff, 0.12, 1);
  return group(
    mesh(lathe([[0, 0.004], [0.095, 0.004], [0.1, 0.012], [0.155, 0.036]], 40), white),
    // The coloured rim, and the white middle.
    mesh(lathe([[0.155, 0.036], [0.173, 0.046], [0.175, 0.052], [0.168, 0.053], [0.112, 0.026]], 40), gloss(rim, 0.12, 1)),
    mesh(lathe([[0.112, 0.026], [0.095, 0.016], [0, 0.015]], 40), white),
  );
}

export function burgerModel(): THREE.Group {
  const bun = gloss(0xe58a2c, 0.35, 0.7);
  const g = group(
    mesh(lathe([[0, 0], [0.1, 0], [0.122, 0.014], [0.128, 0.034], [0.12, 0.042], [0, 0.042]], 28), bun),
    mesh(lathe([[0.1, 0.038], [0.134, 0.042], [0.141, 0.056], [0.134, 0.072], [0, 0.074]], 28), gloss(0x5f2814, 0.6, 0.3)),
    mesh(new Cylinder(0.126, 0.126, 0.014, 24), gloss(0xe8202f, 0.2, 1), 0, 0.093, 0),
    mesh(lathe([[0.1, 0.1], [0.138, 0.103], [0.143, 0.118], [0.128, 0.15], [0.095, 0.175], [0.05, 0.188], [0, 0.191]], 32), bun),
  );
  // A slice of cheese with its corners hanging down.
  const cheese = new THREE.PlaneGeometry(0.236, 0.236, 8, 8).rotateX(-Math.PI / 2);
  const c = cheese.attributes.position;
  for (let i = 0; i < c.count; i++) c.setY(i, -Math.max(0, Math.hypot(c.getX(i), c.getZ(i)) - 0.128) * 1.1);
  cheese.computeVertexNormals();
  g.add(mesh(cheese, melted(), 0, 0.079, 0));
  const leaf = new Ring(0.13, 0.024, 6, 44);
  const p = leaf.attributes.position;
  for (let i = 0; i < p.count; i++) p.setZ(i, p.getZ(i) * 0.6 + Math.sin(Math.atan2(p.getY(i), p.getX(i)) * 9) * 0.013);
  leaf.computeVertexNormals();
  g.add(mesh(leaf.rotateX(Math.PI / 2), gloss(0x55c832), 0, 0.094, 0));
  const seed = new Ball(0.0095, 6, 4).scale(1, 0.7, 1.6);
  for (let i = 0; i < 14; i++) {
    const a = i * 2.4;
    const r = 0.024 * Math.sqrt(i + 0.4);
    const s = mesh(seed, gloss(0xfff0c9), Math.cos(a) * r, 0.192 - r * r * 2.6 - (r > 0.075 ? 0.004 : 0), Math.sin(a) * r, false);
    s.rotation.y = a * 1.7;
    g.add(s);
  }
  return g;
}

const melted = once(() => {
  const m = gloss(0xffc21a, 0.3, 0.6).clone();
  m.side = THREE.DoubleSide;
  return m;
});

const ruby = once(
  () =>
    new THREE.MeshPhysicalMaterial({
      color: 0xb8002a, roughness: 0.05, clearcoat: 1, clearcoatRoughness: 0.03, transparent: true, opacity: 0.88,
    }),
);

const jellyGeometry = once(() => {
  const shape = lathe([[0, 0], [0.142, 0], [0.147, 0.012], [0.138, 0.055], [0.12, 0.098], [0.104, 0.102], [0.094, 0.15], [0.076, 0.172], [0.045, 0.176], [0.03, 0.164], [0, 0.16]], 80);
  const p = shape.attributes.position;
  for (let i = 0; i < p.count; i++) {
    // Round lobes with a sharp groove between them, like the mould.
    const lobe = Math.abs(Math.cos(Math.atan2(p.getZ(i), p.getX(i)) * 5));
    const k = 0.86 + 0.15 * Math.sqrt(lobe);
    p.setX(i, p.getX(i) * k);
    p.setZ(i, p.getZ(i) * k);
  }
  shape.computeVertexNormals();
  return shape;
});

/** It wobbles, and more so when it goes fast. */
export function jellyModel(): THREE.Group {
  const wobble = moving(group(mesh(jellyGeometry(), ruby())), 'wobble');
  // Something bright inside gives it depth.
  wobble.add(mesh(new Ball(0.07, 14, 10).scale(1, 0.75, 1), gloss(0xff2a48, 0.5, 0), 0, 0.065, 0, false));
  const g = group(wobble);
  let shake = 0.2;
  g.userData.animate = ((time, dt, speed) => {
    shake += (Math.min(1, 0.2 + speed * 0.3) - shake) * Math.min(1, dt * 3);
    const s = Math.sin(time * 13) * 0.07 * shake;
    wobble.scale.set(1 - s * 0.5, 1 + s, 1 - s * 0.5);
    wobble.rotation.set(Math.sin(time * 11) * 0.09 * shake, 0, Math.cos(time * 9.3) * 0.09 * shake);
  }) satisfies Animate;
  return g;
}

export function cakeModel(): THREE.Group {
  const sponge = gloss(0xffc4d8, 0.35);
  const icing = gloss(0xff6fa6, 0.2, 1);
  const cream = gloss(0xfffaf2, 0.3, 0.7);
  const cherry = gloss(0xd80f34, 0.08, 1);
  const g = group();
  // Two tiers. On each one the icing runs down in drips, and cream goes round the foot.
  for (const [r, from, to, drips] of [[0.132, 0, 0.1, 11], [0.082, 0.1, 0.178, 8]]) {
    g.add(
      mesh(new Cylinder(r, r, to - from, 28), sponge, 0, (from + to) / 2, 0),
      mesh(lathe([[r * 1.03, to - 0.024], [r * 1.05, to - 0.01], [r * 1.02, to + 0.006], [r * 0.9, to + 0.012], [0, to + 0.012]], 28), icing),
    );
    for (let i = 0; i < drips; i++) {
      const a = (i / drips) * Math.PI * 2;
      const long = 0.014 + 0.014 * ((i * 7) % 3);
      g.add(mesh(new Pill(r * 0.14, long, 3, 7), icing, Math.cos(a) * r * 0.97, to - 0.016 - long / 2, Math.sin(a) * r * 0.97));
      const b = a + Math.PI / drips;
      g.add(mesh(new Ball(r * 0.17, 8, 6), cream, Math.cos(b) * r, from + 0.014, Math.sin(b) * r));
    }
  }
  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * Math.PI * 2;
    g.add(mesh(new Ball(0.019, 8, 6), cream, Math.cos(a) * 0.057, 0.198, Math.sin(a) * 0.057));
  }
  return g.add(
    mesh(lathe([[0.032, 0.188], [0.034, 0.198], [0.018, 0.21], [0, 0.212]], 12), cream),
    mesh(new Ball(0.03, 14, 10), cherry, 0, 0.226, 0),
    mesh(tube([[0, 0.25, 0], [0.006, 0.272, 0], [0.022, 0.29, 0]], 0.0035, 6, 5), gloss(0x3a7d22), 0, 0, 0, false),
  );
}

const clothGeometry = once(() => {
  const g = lathe([[0.665, 0.43], [0.668, 0.44], [0.655, 0.52], [0.64, 0.62], [0.627, 0.7], [0.612, 0.738], [0.585, 0.752], [0.4, 0.753], [0, 0.753]], 120);
  const p = g.attributes.position;
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i);
    const z = p.getZ(i);
    const drop = Math.min(1, Math.max(0, 0.745 - p.getY(i)) / 0.31);
    const a = Math.atan2(z, x);
    // Folds that open towards the hem, and a scalloped edge.
    const fold = Math.sin(a * 12);
    const k = 1 + drop * (0.055 * fold + 0.012 * Math.sin(a * 5 + 1));
    p.setX(i, x * k);
    p.setZ(i, z * k);
    p.setY(i, p.getY(i) - drop ** 3 * 0.045 * (0.5 + 0.5 * fold));
  }
  g.computeVertexNormals();
  return g;
});

/** White linen with a woven coral stripe near the hem. The texture's v runs along the outline, from the hem to the middle. */
const linen = once(() => {
  const t = canvasTexture(8, 512, (c) => {
    c.fillStyle = '#ffffff';
    c.fillRect(0, 0, 8, 512);
    c.fillStyle = '#ff9d8a';
    c.fillRect(0, 512 * 0.755, 8, 512 * 0.05);
  });
  return new THREE.MeshPhysicalMaterial({ map: t, roughness: 0.7, side: THREE.DoubleSide });
});

function tableModel(): THREE.Group {
  const iron = gloss(0x1e1a26, 0.3);
  const tulip = (a: number, colour: number) => {
    const petals = lathe([[0, 0], [0.022, 0.006], [0.031, 0.026], [0.027, 0.05], [0.015, 0.06], [0, 0.05]], 10);
    const leaf = mesh(new Ball(0.03, 8, 6).scale(0.35, 1.3, 0.12), gloss(0x3fae49), 0.012, 0.045, 0);
    leaf.rotation.z = -0.4;
    const t = group(mesh(new Cylinder(0.006, 0.006, 0.11, 6), gloss(0x3fae49), 0, 0.055, 0), mesh(petals, gloss(colour, 0.25), 0, 0.1, 0), leaf);
    t.rotation.set(0, a, -0.24);
    t.position.set(Math.cos(a) * 0.012, 0.8, -Math.sin(a) * 0.012);
    return t;
  };
  return group(
    mesh(clothGeometry(), linen()),
    mesh(new Cylinder(0.05, 0.05, 0.7, 14), iron, 0, 0.37, 0),
    mesh(lathe([[0.31, 0], [0.31, 0.014], [0.27, 0.03], [0.1, 0.05], [0.06, 0.09], [0, 0.09]], 32), iron),
    mesh(lathe([[0, 0.752], [0.03, 0.753], [0.038, 0.78], [0.026, 0.82], [0.034, 0.842], [0.026, 0.842], [0.018, 0.82], [0, 0.82]], 16), gloss(0xffffff, 0.12, 1)),
    tulip(0.4, 0xff3b5f),
    tulip(2.5, 0xff3b5f),
    tulip(4.5, 0xff7f9c),
  );
}

function chairModel(b: Body): THREE.Group {
  const wood = gloss(WOOD, 0.3, 0.8);
  const cushion = gloss(b.id % 3 === 0 ? 0xf0483e : 0x18b8a6, 0.3, 0.7);
  // Its back is on the model's -x side.
  const g = group(
    mesh(lathe([[0.2, 0.452], [0.222, 0.462], [0.226, 0.478], [0.205, 0.497], [0.12, 0.506], [0, 0.508]], 28), cushion),
    mesh(new Ball(0.014, 8, 6), cushion, 0, 0.509, 0),
    mesh(new Cylinder(0.232, 0.224, 0.034, 28), wood, 0, 0.44, 0),
    mesh(new Ring(0.158, 0.011, 6, 28).rotateX(Math.PI / 2), wood, 0, 0.21, 0),
  );
  for (const [x, z] of [[1, 1], [1, -1], [-1, 1], [-1, -1]])
    g.add(mesh(tube([[x * 0.13, 0.43, z * 0.13], [x * 0.135, 0.22, z * 0.135], [x * 0.17, 0.005, z * 0.17]], 0.02, 8, 7), wood));
  const outer: [number, number, number][] = [[-0.12, 0.44, -0.18], [-0.19, 0.7, -0.195], [-0.235, 0.9, -0.13], [-0.25, 0.955, 0], [-0.235, 0.9, 0.13], [-0.19, 0.7, 0.195], [-0.12, 0.44, 0.18]];
  const inner: [number, number, number][] = [[-0.17, 0.44, -0.09], [-0.2, 0.66, -0.105], [-0.228, 0.79, -0.06], [-0.233, 0.82, 0], [-0.228, 0.79, 0.06], [-0.2, 0.66, 0.105], [-0.17, 0.44, 0.09]];
  return g.add(
    mesh(tube(outer, 0.023, 32, 8), wood),
    mesh(tube(inner, 0.014, 24, 6), wood),
    mesh(tube([[-0.185, 0.44, 0], [-0.21, 0.66, 0], [-0.246, 0.94, 0]], 0.014, 8, 6), wood),
  );
}

/** A leaf that starts at the origin, runs along +z and hangs down at the tip. */
const leafGeometry = once(() => {
  const long = 0.36;
  const g = new Ball(1, 14, 8).scale(0.1, 0.012, long / 2);
  const p = g.attributes.position;
  for (let i = 0; i < p.count; i++) {
    const t = p.getZ(i) / long + 0.5;
    // Widest past the middle, folded along the vein.
    p.setX(i, p.getX(i) * (0.75 + 0.45 * Math.sin(t * Math.PI * 0.8)));
    p.setY(i, p.getY(i) + Math.abs(p.getX(i)) * 0.3 - 0.12 * t * t);
    p.setZ(i, t * long);
  }
  g.computeVertexNormals();
  return g;
});

export function plantModel(pot = 0xd84a26): THREE.Group {
  const g = group(
    mesh(lathe([[0, 0], [0.165, 0], [0.175, 0.012], [0.222, 0.29], [0.25, 0.292], [0.258, 0.305], [0.262, 0.375], [0.25, 0.388], [0.228, 0.38], [0.22, 0.345], [0, 0.345]]), gloss(pot, 0.3, 0.8)),
    mesh(new Cylinder(0.224, 0.224, 0.02, 24), gloss(0x4b2a1b, 0.9, 0), 0, 0.345, 0),
  );
  const greens = [0x27a83f, 0x46c455, 0x1c9140];
  // Three storeys of big leaves: the lowest hang over the pot, the last few stand up.
  for (let i = 0; i < 15; i++) {
    const storey = i < 6 ? 0 : i < 11 ? 1 : 2;
    const a = i * 2.4 + storey * 0.5;
    const out = [0.17, 0.13, 0.05][storey];
    const up = [0.6, 0.78, 0.93][storey] + (i % 3) * 0.025;
    const tip = new THREE.Vector3(Math.cos(a) * out, up, Math.sin(a) * out);
    const stem = new THREE.QuadraticBezierCurve3(new THREE.Vector3(Math.cos(a) * 0.03, 0.34, Math.sin(a) * 0.03), new THREE.Vector3(tip.x * 0.25, up * 0.95, tip.z * 0.25), tip);
    g.add(mesh(new THREE.TubeGeometry(stem, 8, 0.011, 5), gloss(0x2b8f3d)));
    const leaf = mesh(leafGeometry(), gloss(greens[i % 3], 0.28, 0.8), tip.x, tip.y - 0.004, tip.z);
    leaf.rotation.set([0.12, -0.12, -0.55][storey], Math.PI / 2 - a, 0, 'YXZ');
    leaf.scale.setScalar([1, 0.95, 0.75][storey]);
    g.add(leaf);
  }
  return g;
}

const signArt = once(() => {
  const face = canvasTexture(384, 576, (c) => {
    c.fillStyle = '#ffcf12';
    c.fillRect(0, 0, 384, 576);
    c.strokeStyle = c.fillStyle = '#17121f';
    c.lineJoin = 'round';
    c.lineWidth = 26;
    c.beginPath();
    c.moveTo(192, 132);
    c.lineTo(318, 344);
    c.lineTo(66, 344);
    c.closePath();
    c.stroke();
    c.beginPath();
    c.roundRect(177, 196, 30, 82, 15);
    c.roundRect(177, 292, 30, 30, 15);
    c.roundRect(62, 408, 260, 30, 8);
    c.roundRect(92, 468, 200, 30, 8);
    c.fill();
  });
  return new THREE.MeshPhysicalMaterial({ map: face, roughness: 0.32, clearcoat: 0.6 });
});

function signModel(): THREE.Group {
  const yellow = gloss(0xffcf12, 0.32, 0.6);
  const dark = gloss(0x17121f);
  const g = group();
  for (const back of [0, 1]) {
    const panel = group(
      mesh(box(0.39, 0.6, 0.026, 0.012), yellow, 0, 0.3, 0),
      mesh(new THREE.PlaneGeometry(0.36, 0.55), signArt(), 0, 0.3, 0.0136, false),
      // The hole to carry it by.
      mesh(box(0.13, 0.034, 0.03, 0.014), dark, 0, 0.548, 0, false),
    );
    panel.position.z = 0.145;
    panel.rotation.x = -0.215;
    const turn = group(panel);
    turn.rotation.y = back * Math.PI;
    g.add(turn);
  }
  for (const side of [1, -1]) {
    g.add(mesh(new Cylinder(0.02, 0.02, 0.06, 10).rotateZ(Math.PI / 2), dark, side * 0.13, 0.592, 0));
    g.add(mesh(new THREE.BoxGeometry(0.012, 0.016, 0.17), dark, side * 0.19, 0.22, 0));
  }
  return g;
}

const rugArt = new Map<string, THREE.Material>();

/** The pattern keeps its proportions: a longer rug gets more medallions, and a larger one gets larger ones. */
function rugPile(w: number, d: number): THREE.Material {
  const key = `${w}/${d}`;
  const made = rugArt.get(key);
  if (made) return made;
  const scale = Math.min(380, 2048 / w, 2048 / d);
  const big = Math.min(2, Math.max(0.6, Math.min(w / 2.7, d / 1.6)));
  const art = canvasTexture(Math.round(w * scale), Math.round(d * scale), (c) => {
    c.scale(scale, scale);
    c.fillStyle = '#dd1b2b';
    c.fillRect(0, 0, w, d);
    const frame = (inset: number, line: number, colour: string) => {
      c.strokeStyle = colour;
      c.lineWidth = line * big;
      c.strokeRect(inset * big, inset * big, w - 2 * inset * big, d - 2 * inset * big);
    };
    frame(0.045, 0.09, '#b01022');
    frame(0.125, 0.034, '#ffbe35');
    frame(0.185, 0.012, '#ffbe35');
    const columns = Math.max(1, Math.round((w - 0.6 * big) / (0.7 * big)));
    const rows = Math.max(1, Math.floor((d - 0.6 * big) / (0.8 * big)));
    for (let i = 0; i < columns * rows; i++) {
      c.save();
      c.translate(w / 2 + ((i % columns) - (columns - 1) / 2) * 0.68 * big, d / 2 + (Math.floor(i / columns) - (rows - 1) / 2) * 0.8 * big);
      c.scale(big, big);
      const diamond = (half: number, colour: string) => {
        c.fillStyle = colour;
        c.beginPath();
        for (const [x, y] of [[0, -half], [half, 0], [0, half], [-half, 0]]) c.lineTo(x, y);
        c.fill();
      };
      diamond(0.285, '#ffeccb');
      c.fillStyle = '#f7a928';
      c.beginPath();
      c.arc(0, 0, 0.178, 0, Math.PI * 2);
      c.fill();
      diamond(0.125, '#dd1b2b');
      c.restore();
    }
    // Rows of tufts, so faint that they only take the flatness off.
    c.fillStyle = 'rgba(70,0,10,.07)';
    for (let x = 0; x < w; x += 0.035) c.fillRect(x, 0, 0.014, d);
  });
  const pile = new THREE.MeshPhysicalMaterial({ map: art, roughness: 0.95, sheen: 0.4, sheenColor: 0xff8a7a });
  rugArt.set(key, pile);
  return pile;
}

const wool = once(() => new THREE.MeshStandardMaterial({ color: 0xfff0cf, roughness: 1 }));

function rugModel(b: Body): THREE.Group {
  const w = b.hx * 2;
  const d = b.hy * 2;
  const top = mesh(new THREE.PlaneGeometry(w, d).rotateX(-Math.PI / 2), rugPile(w, d), 0, 0.0245, 0);
  const g = group(mesh(new THREE.BoxGeometry(w, 0.022, d), gloss(0xa80f20, 0.9, 0), 0, 0.013, 0), top);
  const count = Math.round(d / 0.055);
  const fringe = new THREE.InstancedMesh(new Pill(0.013, 0.11, 2, 5), wool(), count * 2);
  const o = new THREE.Object3D();
  for (let i = 0; i < count * 2; i++) {
    const side = i % 2 ? 1 : -1;
    const k = (Math.floor(i / 2) + 0.5) / count;
    o.position.set(side * (b.hx + 0.055), 0.014, (k - 0.5) * d);
    o.rotation.set(0, Math.sin(i * 7.1) * 0.25, Math.PI / 2);
    o.updateMatrix();
    fringe.setMatrixAt(i, o.matrix);
  }
  fringe.castShadow = fringe.receiveShadow = true;
  return g.add(fringe);
}

const knits = new Map<number, THREE.Material>();

/** Striped leg, white foot, coloured toes. */
function stripedKnit(colour: number): THREE.Material {
  let knit = knits.get(colour);
  if (!knit) {
    const css = `#${colour.toString(16).padStart(6, '0')}`;
    const map = canvasTexture(16, 256, (c) => {
      c.fillStyle = '#ffffff';
      c.fillRect(0, 0, 16, 256);
      c.fillStyle = css;
      // The canvas is upside down: the toes are at its top.
      c.fillRect(0, 0, 16, 256 * 0.19);
      for (let i = 0; i < 5; i++) c.fillRect(0, 256 * (0.955 - i * 0.1), 16, 256 * 0.05);
    });
    knits.set(colour, (knit = new THREE.MeshPhysicalMaterial({ map, roughness: 0.8 })));
  }
  return knit;
}

export function sockModel(colour = 0xe8323c): THREE.Group {
  return group(
    mesh(sockGeometry(), stripedKnit(colour)),
    mesh(new Ring(0.044, 0.012, 7, 18).rotateY(Math.PI / 2), gloss(colour, 0.8, 0), -0.15, 0.06, -0.05),
    mesh(new Cylinder(0.044, 0.044, 0.01, 16).rotateZ(Math.PI / 2), gloss(0x5a1420, 0.9, 0), -0.146, 0.06, -0.05),
  );
}

function butterDishModel(): THREE.Group {
  const blue = gloss(0x3f8cf2, 0.12, 1);
  const butter = gloss(0xffcb2e, 0.22, 0.9);
  const g = group(
    mesh(lathe([[0, 0.004], [0.11, 0.004], [0.165, 0.045], [0.168, 0.056], [0.158, 0.056], [0.11, 0.026], [0, 0.024]], 36), blue),
    mesh(new Ring(0.163, 0.007, 6, 36).rotateX(Math.PI / 2), gloss(0xffffff, 0.15, 1), 0, 0.055, 0),
    mesh(box(0.17, 0.095, 0.115, 0.024), butter, -0.012, 0.074, 0),
    // It has begun to melt.
    mesh(new Ball(0.1, 18, 8).scale(1.12, 0.13, 0.86), butter, 0.012, 0.03, 0),
  );
  // Two pats cut off, about to fall over.
  for (const [x, lean] of [[0.086, 0.16], [0.112, 0.42]]) {
    const pat = mesh(box(0.02, 0.09, 0.108, 0.009), gloss(0xffde6b, 0.25, 0.8), x, 0.072, 0);
    pat.rotation.z = -lean;
    g.add(pat);
  }
  return g;
}

const bubbleLabel = once(() => {
  const t = canvasTexture(512, 192, (c) => {
    c.fillStyle = '#ffffff';
    c.fillRect(0, 0, 512, 192);
    c.fillStyle = '#2f86f5';
    c.fillRect(0, 0, 512, 16);
    c.fillRect(0, 176, 512, 16);
    for (const x of [0, 128, 256, 384, 512])
      for (const [dx, y, r] of [[-22, 108, 40], [30, 76, 25], [34, 130, 16]]) {
        c.fillStyle = '#8fd0ff';
        c.beginPath();
        c.arc(x + dx, y, r, 0, Math.PI * 2);
        c.fill();
        c.fillStyle = '#ffffff';
        c.beginPath();
        c.arc(x + dx - r * 0.35, y - r * 0.35, r * 0.27, 0, Math.PI * 2);
        c.fill();
      }
  });
  return new THREE.MeshPhysicalMaterial({ map: t, roughness: 0.25, clearcoat: 0.8 });
});

function soapModel(): THREE.Group {
  const blue = gloss(0x2f86f5, 0.25);
  return group(
    mesh(lathe([[0, 0], [0.098, 0], [0.108, 0.012], [0.108, 0.2], [0.095, 0.238], [0.05, 0.27], [0.034, 0.285], [0, 0.285]], 32), gloss(0xff62b6, 0.1, 1)),
    mesh(new Cylinder(0.11, 0.11, 0.12, 32, 1, true), bubbleLabel(), 0, 0.115, 0),
    mesh(new Cylinder(0.038, 0.042, 0.042, 16), blue, 0, 0.3, 0),
    // The pump, with its spout to one side.
    mesh(new Cylinder(0.013, 0.013, 0.03, 8), gloss(0xffffff), 0, 0.332, 0),
    mesh(box(0.12, 0.026, 0.046, 0.012), blue, 0.028, 0.35, 0),
    mesh(new Ball(0.014, 8, 6), gloss(0xff9fd2, 0.05, 1), 0.08, 0.331, 0),
  );
}

const honeyLabel = once(() => {
  const t = canvasTexture(1024, 160, (c) => {
    c.fillStyle = '#fff6dc';
    c.fillRect(0, 0, 1024, 160);
    c.fillStyle = '#ff9d1e';
    c.fillRect(0, 0, 1024, 12);
    c.fillRect(0, 148, 1024, 12);
    // Bees, all the way round.
    for (let i = 0; i <= 4; i++) {
      c.save();
      c.translate(i * 256, 86);
      c.fillStyle = '#bfe6ff';
      for (const side of [-1, 1]) {
        c.beginPath();
        c.ellipse(side * 17, -34, 17, 26, side * 0.5, 0, Math.PI * 2);
        c.fill();
      }
      c.beginPath();
      c.ellipse(0, 0, 56, 36, 0, 0, Math.PI * 2);
      c.fillStyle = '#ffc61a';
      c.fill();
      c.clip();
      c.fillStyle = '#17121f';
      for (const x of [-14, 12]) c.fillRect(x, -40, 14, 80);
      c.fillRect(38, -40, 30, 80);
      c.restore();
    }
  });
  return new THREE.MeshPhysicalMaterial({ map: t, roughness: 0.35, clearcoat: 0.5 });
});

function honeyJarModel(): THREE.Group {
  const honey = gloss(0xf09200, 0.05, 1);
  const lid = gloss(0xffd21f, 0.25);
  const g = group(
    mesh(lathe([[0, 0], [0.11, 0], [0.13, 0.016], [0.137, 0.045], [0.137, 0.132], [0.122, 0.17], [0.098, 0.188], [0, 0.188]], 32), honey),
    mesh(new Cylinder(0.139, 0.139, 0.075, 32, 1, true), honeyLabel(), 0, 0.088, 0),
    mesh(lathe([[0.1, 0.182], [0.112, 0.188], [0.113, 0.226], [0.1, 0.238], [0, 0.24]], 28), lid),
    mesh(new Ball(0.02, 10, 8), gloss(0xe8323c, 0.2, 1), 0, 0.25, 0),
  );
  // Somebody did not wipe the jar.
  for (const [a, long] of [[0.9, 0.05], [1.35, 0.09], [1.75, 0.04], [4.2, 0.07]])
    g.add(mesh(new Pill(0.013, long, 4, 8), gloss(0xffa91c, 0.05, 1), Math.cos(a) * 0.132, 0.17 - long / 2, Math.sin(a) * 0.132));
  return g;
}

/** The washing-up. It stands with its back to the wall on the -x side. */
function sinkModel(b: Body): THREE.Group {
  const steel = metal(0xe3e8ec, 0.28);
  const chrome = metal();
  const coral = gloss(0xf4604c, 0.3, 0.8);
  const w = b.hx * 2;
  const d = b.hy * 2;
  const top = b.h;
  const bw = w * 0.6;
  const bd = d * 0.72;
  const bx = w * 0.09;
  const g = group(
    mesh(box(w, top - 0.12, d, 0.03), steel, 0, (top - 0.12) / 2 + 0.07, 0),
    mesh(new THREE.BoxGeometry(w - 0.06, 0.1, d - 0.06), gloss(0x3a3440, 0.6), 0, 0.05, 0),
    // Four strips of worktop leave a hole for the basin.
    mesh(box(w / 2 + bx - bw / 2 + 0.02, 0.06, d + 0.04, 0.02), coral, (-w / 2 + bx - bw / 2 - 0.02) / 2, top - 0.02, 0),
    mesh(box(w / 2 - bx - bw / 2 + 0.02, 0.06, d + 0.04, 0.02), coral, (w / 2 + bx + bw / 2 + 0.02) / 2, top - 0.02, 0),
    mesh(box(bw + 0.04, 0.06, (d - bd) / 2 + 0.02, 0.02), coral, bx, top - 0.02, (d + bd) / 4 + 0.01),
    mesh(box(bw + 0.04, 0.06, (d - bd) / 2 + 0.02, 0.02), coral, bx, top - 0.02, -(d + bd) / 4 - 0.01),
    // The steel rim, and the water.
    mesh(new THREE.BoxGeometry(bw, 0.01, bd), gloss(0x6fd3f2, 0.08, 1), bx, top - 0.035, 0),
  );
  for (const side of [1, -1]) {
    g.add(
      mesh(box(0.03, 0.03, bd + 0.05, 0.012), chrome, bx + (side * bw) / 2, top + 0.008, 0),
      mesh(box(bw + 0.05, 0.03, 0.03, 0.012), chrome, bx, top + 0.008, (side * bd) / 2),
      // Doors on the front.
      mesh(box(0.02, top - 0.32, d / 2 - 0.07, 0.01), gloss(0xfff1dc, 0.35), w / 2, top / 2 - 0.02, (side * d) / 4),
      mesh(new Pill(0.013, 0.14, 3, 8), chrome, w / 2 + 0.028, top / 2 + 0.12, side * 0.075),
      // Taps: hot and cold.
      mesh(new Cylinder(0.03, 0.036, 0.08, 14), chrome, -w * 0.36, top + 0.05, side * 0.19),
      mesh(box(0.1, 0.028, 0.035, 0.012), gloss(side > 0 ? 0xe8202f : 0x2f86f5), -w * 0.36, top + 0.1, side * 0.19),
    );
  }
  g.add(
    mesh(tube([[-w * 0.36, top, 0], [-w * 0.36, top + 0.27, 0], [-w * 0.22, top + 0.37, 0], [-w * 0.05, top + 0.29, 0], [-w * 0.045, top + 0.2, 0]], 0.028, 26, 10), chrome),
    mesh(new Cylinder(0.045, 0.05, 0.03, 16), chrome, -w * 0.36, top + 0.02, 0),
  );
  // Suds, heaped up at one end, with the washing-up sticking out.
  const tint = [0xffffff, 0xeaf7ff, 0xffe6f4];
  for (let i = 0; i < 34; i++) {
    const a = i * 2.4;
    const k = Math.sqrt(i / 34);
    const r = 0.035 + 0.045 * (1 - k) + 0.012 * (i % 3);
    g.add(mesh(new Ball(r, 9, 6), gloss(tint[i % 3], 0.15, 1), bx + Math.cos(a) * k * (bw / 2 - 0.05), top - 0.01 + (1 - k) * 0.07, Math.sin(a) * k * (bd / 2 - 0.05)));
  }
  for (const [z, lean, rim] of [[-0.2, 0.35, 0], [-0.12, 0.5, 2], [0.24, -0.4, 1]]) {
    const plate = plateModel(RIMS[rim]);
    plate.position.set(bx, top + 0.05, z);
    plate.rotation.x = Math.PI / 2 - lean;
    g.add(plate);
  }
  const sponge = mesh(box(0.09, 0.05, 0.14, 0.015), gloss(0xffd21f, 0.9, 0), w * 0.44, top + 0.035, d * 0.41);
  sponge.rotation.y = 0.4;
  return g.add(sponge);
}

const barber = once(() => {
  const t = canvasTexture(256, 512, (c) => {
    c.fillStyle = '#fff3dc';
    c.fillRect(0, 0, 256, 512);
    for (let i = -1; i < 3; i++) {
      const y = i * 256;
      for (const [from, to, colour] of [[0, 128, '#ef4634'], [168, 208, '#22bfae']] as const) {
        c.fillStyle = colour;
        c.beginPath();
        for (const [px, py] of [[0, y + 256 + from], [256, y + from], [256, y + to], [0, y + 256 + to]]) c.lineTo(px, py);
        c.fill();
      }
    }
  });
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.repeat.set(1, 1.2);
  return new THREE.MeshPhysicalMaterial({ map: t, roughness: 0.25, clearcoat: 0.9 });
});

function columnModel(b: Body): THREE.Group {
  const brass = metal(0xf2b33a, 0.2);
  const r = b.r;
  // Cut short, so that it never hides anyone behind it.
  const h = 1.5;
  return group(
    mesh(new Cylinder(r * 0.8, r * 0.8, h, 28), barber(), 0, h / 2, 0),
    mesh(lathe([[r * 1.12, 0], [r * 1.14, 0.03], [r * 1.05, 0.06], [r * 0.95, 0.075], [r * 0.93, 0.13], [r * 0.82, 0.15]]), brass),
    mesh(lathe([[r * 0.82, h - 0.07], [r * 0.95, h - 0.05], [r, h], [r * 0.95, h + 0.04], [r * 0.6, h + 0.06], [r * 0.45, h + 0.08]]), brass),
    mesh(new Ball(r * 0.76, 24, 16), brass, 0, h + 0.19, 0),
  );
}

/** Cream boards under a steel top. Its long sides get as many panels as fit. */
const counterModel: Builder = (b) => {
  const w = b.hx * 2;
  const d = b.hy * 2;
  const g = group(
    mesh(new THREE.BoxGeometry(w - 0.08, 0.1, d - 0.08), gloss(0x3a3440, 0.6), 0, 0.05, 0),
    mesh(box(w, b.h - 0.14, d, 0.025), gloss(0xffefd2), 0, (b.h - 0.14) / 2 + 0.08, 0),
    mesh(box(w + 0.015, 0.05, d + 0.015, 0.02), gloss(0xf4604c), 0, b.h - 0.09, 0),
    mesh(box(w + 0.08, 0.06, d + 0.08, 0.022), metal(), 0, b.h - 0.03, 0),
  );
  const count = Math.max(1, Math.round(w / 0.6));
  const each = (w - 0.06) / count;
  for (let i = 0; i < count; i++)
    for (const side of [1, -1]) {
      const x = -w / 2 + 0.03 + each * (i + 0.5);
      g.add(mesh(box(each - 0.09, b.h - 0.36, 0.024, 0.012), gloss(0x22bfae), x, b.h / 2 - 0.01, (side * d) / 2));
      g.add(mesh(new Pill(0.013, 0.13, 3, 8).rotateZ(Math.PI / 2), metal(), x, b.h - 0.27, side * (d / 2 + 0.028)));
    }
  return g;
};

export const restaurantProps = {
  counter: counterModel,
  sink: sinkModel,
  column: columnModel,
  table: tableModel,
  chair: chairModel,
  plant: () => plantModel(),
  sign: signModel,
  rug: rugModel,
  plate: (b) => plateModel(RIMS[b.id % RIMS.length]),
  burger: burgerModel,
  cake: cakeModel,
  jelly: jellyModel,
  sock: () => {
    const sock = sockModel();
    sock.scale.setScalar(0.88);
    return group(sock);
  },
  butterDish: butterDishModel,
  soap: soapModel,
  honeyJar: honeyJarModel,
} satisfies Record<string, Builder>;
