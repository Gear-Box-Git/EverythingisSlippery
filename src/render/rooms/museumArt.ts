/** The museum's collection, painted on one big canvas: old masters, but everybody is a bean. */

type Painting = 'mona' | 'skid' | 'general' | 'pearl' | 'chef' | 'swirl' | 'bowler' | 'gothic' | 'bellhop' | 'pop' | 'wave' | 'supper' | 'touch';
type Plate = `${Painting | 'fossil'}Plaque`;
export type Piece = Painting | Plate | 'exit' | 'sky';

/** The canvas is square. */
export const ART = { size: 2048 };

type Ctx = CanvasRenderingContext2D;
type Point = [number, number];
type Rect = [x: number, y: number, w: number, h: number];

const TITLES: Record<Painting | 'fossil', string> = {
  mona: 'Mona Slipper',
  skid: 'The Skid',
  general: 'General Slidesby',
  pearl: 'Bean with a Pearl',
  chef: 'Self-Portrait, Hungry',
  swirl: 'Night, Freshly Waxed',
  bowler: 'This Is Not a Duck',
  gothic: 'We Just Mopped There',
  bellhop: 'Bellhop, Not Amused',
  pop: 'Four Beans',
  wave: 'The Great Suds',
  supper: 'The Last Slipper',
  touch: 'The Static Shock',
  fossil: 'Sockosaurus Rex',
};

const row = (names: Painting[], y: number, w: number) => names.map((n, i): [Piece, Rect] => [n, [i * w, y, w, 500]]);

/** Where each piece is on the canvas, in pixels. */
export const PIECES = Object.fromEntries([
  ...row(['mona', 'skid', 'general', 'pearl', 'chef'], 0, 400),
  ...row(['swirl', 'bowler', 'gothic', 'bellhop', 'pop'], 500, 400),
  ...row(['wave', 'supper'], 1000, 1000),
  ...Object.keys(TITLES).map((n, i): [string, Rect] => [`${n}Plaque`, [(i % 8) * 252, 1504 + Math.floor(i / 8) * 66, 248, 62]]),
  ['touch', [900, 1640, 1000, 400]],
  ['exit', [0, 1640, 300, 100]],
  ['sky', [400, 1640, 360, 389]],
]) as Record<Piece, Rect>;

export function drawArt(c: Ctx): void {
  for (const [name, paint] of Object.entries({ ...PAINTINGS, exit: exitSign, sky })) {
    const [x, y, w, h] = PIECES[name as Piece];
    c.save();
    c.beginPath();
    c.rect(x, y, w, h);
    c.clip();
    c.translate(x, y);
    paint(c, w, h);
    if (name in PAINTINGS) varnish(c, w, h);
    c.restore();
  }
  for (const [name, title] of Object.entries(TITLES)) plaque(c, PIECES[`${name}Plaque` as Plate], title);
}

// --- Tools ------------------------------------------------------------------

function fill(c: Ctx, w: number, h: number, ...colours: string[]): void {
  const g = c.createLinearGradient(0, 0, 0, h);
  colours.forEach((k, i) => g.addColorStop(colours.length > 1 ? i / (colours.length - 1) : 0, k));
  c.fillStyle = g;
  c.fillRect(0, 0, w, h);
}

/** Old gloss and a soft dark edge, which make a flat drawing look like a painting. */
function varnish(c: Ctx, w: number, h: number): void {
  const edge = c.createRadialGradient(w / 2, h * 0.45, h * 0.35, w / 2, h / 2, Math.max(w, h) * 0.68);
  edge.addColorStop(0, 'rgba(40,10,60,0)');
  edge.addColorStop(1, 'rgba(40,10,60,.34)');
  c.fillStyle = edge;
  c.fillRect(0, 0, w, h);
}

const dot = (c: Ctx, x: number, y: number, r: number, colour: string, ry = r, turn = 0) => {
  c.fillStyle = colour;
  c.beginPath();
  c.ellipse(x, y, r, ry, turn, 0, Math.PI * 2);
  c.fill();
};

function shape(c: Ctx, path: string, colour: string, line?: string, width = 5): void {
  const p = new Path2D(path);
  c.fillStyle = colour;
  c.fill(p);
  if (!line) return;
  c.strokeStyle = line;
  c.lineWidth = width;
  c.lineJoin = 'round';
  c.stroke(p);
}

function stroke(c: Ctx, path: string, colour: string, width: number): void {
  c.strokeStyle = colour;
  c.lineWidth = width;
  c.lineCap = c.lineJoin = 'round';
  c.stroke(new Path2D(path));
}

interface Bean {
  skin: string;
  dark: string;
  /** Which way the eyes look, from -1 to 1. */
  look?: Point;
  mouth?: 'wave' | 'smile' | 'smirk' | 'scream' | 'flat';
  brows?: 'cross' | 'worried' | 'calm' | 'none';
  trousers?: string;
  tie?: string;
  sock?: string;
  /** Where the hands are. Leave out for no arms. */
  hands?: [Point, Point];
  legs?: boolean;
  /** Drawn over the body but under the face. */
  dress?(c: Ctx): void;
}

const INK = '#1a1020';

/** A bean, 190 wide and 280 tall, with its middle at x, y. */
function bean(c: Ctx, x: number, y: number, scale: number, o: Bean): void {
  c.save();
  c.translate(x, y);
  c.scale(scale, scale);
  const { skin, dark, look = [0, 0], hands } = o;
  if (o.legs)
    for (const s of [-1, 1]) {
      stroke(c, `M${s * 42} 110 L${s * 46} 176`, dark, 46);
      stroke(c, `M${s * 42} 110 L${s * 44} 160`, skin, 40);
      for (let i = 0; i < 5; i++) {
        c.fillStyle = i % 2 ? '#fff' : (o.sock ?? '#e8323c');
        c.fillRect(s * 45 - 23, 146 + i * 9, 46, 9);
      }
      dot(c, s * 55, 202, 38, '#fff', 22);
      dot(c, s * 66, 204, 24, o.sock ?? '#e8323c', 18);
    }
  if (hands)
    hands.forEach(([hx, hy], i) => {
      const s = i ? 1 : -1;
      if (Math.abs(hx) > 80) limb(c, s, hx, hy, skin, dark);
    });
  const g = c.createLinearGradient(-95, -60, 95, 60);
  g.addColorStop(0, skin);
  g.addColorStop(0.55, skin);
  g.addColorStop(1, dark);
  const body = new Path2D();
  body.roundRect(-95, -140, 190, 285, 95);
  c.fillStyle = g;
  c.fill(body);
  c.save();
  c.clip(body);
  if (o.trousers) {
    c.fillStyle = o.trousers;
    c.fillRect(-100, 46, 200, 110);
    c.fillStyle = 'rgba(60,30,110,.16)';
    c.fillRect(52, 46, 60, 110);
  }
  o.dress?.(c);
  // A window's worth of shine on the head.
  dot(c, -52, -92, 13, 'rgba(255,255,255,.55)', 27, 0.6);
  c.restore();
  if (o.tie) {
    dot(c, 0, 44, 13, o.tie);
    shape(c, 'M-9 52 L9 52 L17 98 Q0 122 -17 98 Z', o.tie);
  }
  if (hands)
    hands.forEach(([hx, hy], i) => {
      const s = i ? 1 : -1;
      if (Math.abs(hx) <= 80) limb(c, s, hx, hy, skin, dark);
    });
  // The face.
  for (const s of [-1, 1]) {
    dot(c, s * 40 + 2, -44, 38, 'rgba(40,10,50,.28)', 40);
    dot(c, s * 40, -47, 36, '#fff', 38);
    dot(c, s * 40 + look[0] * 13, -45 + look[1] * 13, 20, INK, 22);
    dot(c, s * 40 + look[0] * 13 + 7, -53 + look[1] * 13, 7, '#fff');
    if (o.brows !== 'none') {
      const tilt = { cross: 9, worried: -11, calm: 0 }[o.brows ?? 'cross'];
      stroke(c, `M${s * 18} ${-96 + tilt} Q${s * 40} ${-104} ${s * 66} ${-94 - tilt}`, INK, 12);
    }
  }
  const mouth = o.mouth ?? 'wave';
  if (mouth === 'scream') {
    dot(c, 0, 24, 22, '#5c0d1c', 34);
    dot(c, 0, 42, 14, '#ff7d8a', 11);
  } else {
    const path = { wave: 'M-24 14 Q-12 0 0 12 Q12 24 24 10', smile: 'M-26 6 Q0 32 26 6', smirk: 'M-20 14 Q4 20 26 2', flat: 'M-20 12 L20 12' }[mouth];
    stroke(c, path, INK, 8);
  }
  c.restore();
}

function limb(c: Ctx, s: number, hx: number, hy: number, skin: string, dark: string): void {
  const path = `M${s * 84} 26 Q${s * 128} ${Math.max(60, hy + 10)} ${hx} ${hy}`;
  stroke(c, path, dark, 37);
  stroke(c, path, skin, 31);
  dot(c, hx, hy, 26, dark);
  dot(c, hx - 1, hy - 2, 24, skin);
}

const PINK = { skin: '#ff5a9e', dark: '#d02f78' };
const YELLOW = { skin: '#ffb92a', dark: '#e08a10' };
const GREEN = { skin: '#45c65a', dark: '#22913c' };
const BLUE = { skin: '#3f8ff5', dark: '#2360c4' };
const PURPLE = { skin: '#9063f5', dark: '#6236c8' };
const ORANGE = { skin: '#ff8130', dark: '#d9560f' };

// --- The collection ---------------------------------------------------------

type Paint = (c: Ctx, w: number, h: number) => void;

function mona(c: Ctx, w: number, h: number): void {
  fill(c, w, h, '#9fd0b4', '#e6d58c', '#87924a');
  // Hills, a lake and a winding road.
  shape(c, 'M0 190 L60 130 L110 175 L170 110 L230 180 L300 120 L400 190 L400 320 L0 320 Z', '#6fa39a');
  shape(c, 'M0 250 Q90 200 200 250 T400 230 L400 500 L0 500 Z', '#7b8d44');
  stroke(c, 'M30 330 Q110 300 60 268 Q30 250 80 232', '#e3c983', 13);
  shape(c, 'M300 262 Q350 240 400 258 L400 300 Q340 306 300 262 Z', '#a8dde0');
  // Long hair, in front of nothing and behind everything.
  shape(c, 'M200 66 C62 66 66 230 72 400 L328 400 C334 230 338 66 200 66 Z', '#43220f');
  bean(c, 200, 300, 1.12, { ...YELLOW, look: [0.55, -0.1], mouth: 'smirk', brows: 'none', dress: (d) => {
    shape(d, 'M-110 58 Q0 96 110 58 L110 160 L-110 160 Z', '#4b2b63');
    stroke(d, 'M-100 60 Q0 98 100 60', '#ffc93d', 7);
  }, hands: [[24, 118], [-30, 128]] });
  shape(c, 'M200 118 C150 124 98 150 92 300 C84 200 96 92 200 84 C304 92 316 200 308 300 C302 150 250 124 200 118 Z', '#5e3218');
}

function skid(c: Ctx, w: number, h: number): void {
  fill(c, w, h, '#ff5a1f', '#ffb02e', '#ff7b3a');
  for (let i = 0; i < 9; i++) stroke(c, `M-20 ${20 + i * 24} C90 ${-20 + i * 30} 170 ${70 + i * 17} 260 ${24 + i * 24} S380 ${50 + i * 20} 430 ${10 + i * 26}`, ['#ffd04a', '#e83a1c', '#ff8a2a'][i % 3], 11);
  shape(c, 'M150 260 C230 190 330 250 420 200 L420 420 L150 420 Z', '#2b3f94');
  for (let i = 0; i < 5; i++) stroke(c, `M180 ${290 + i * 24} C250 ${250 + i * 26} 330 ${310 + i * 20} 420 ${256 + i * 28}`, ['#4d6bd0', '#6f58c4'][i % 2], 8);
  // The pier, and two friends who are no help.
  shape(c, 'M-10 250 L420 520 L-10 520 Z', '#a85a2b');
  for (let i = 0; i < 6; i++) stroke(c, `M-10 ${290 + i * 46} L${300 - i * 30} 520`, '#7c3a1c', 5);
  stroke(c, 'M-10 226 L420 470', '#6b2f18', 13);
  for (const [x, col] of [[34, '#22163f'], [70, '#33205c']] as const) {
    c.fillStyle = col;
    c.beginPath();
    c.roundRect(x - 13, 196, 26, 62, 13);
    c.fill();
  }
  bean(c, 218, 322, 1.0, { ...GREEN, look: [0, -0.1], mouth: 'scream', brows: 'worried', hands: [[-78, 26], [78, 26]], trousers: '#2a2148' });
}

function general(c: Ctx, w: number, h: number): void {
  fill(c, w, h, '#50305e', '#9a4a5c', '#e08a54');
  shape(c, 'M0 340 Q110 290 210 336 T400 310 L400 500 L0 500 Z', '#5a3a2a');
  bean(c, 200, 318, 1.16, { ...PINK, look: [0.4, -0.1], brows: 'cross', mouth: 'flat', dress: (d) => {
    shape(d, 'M-110 34 L110 34 L110 160 L-110 160 Z', '#22348f');
    shape(d, 'M-30 34 L30 34 L18 160 L-18 160 Z', '#fff6e0');
    shape(d, 'M-110 28 L-28 34 L-52 74 L-110 60 Z', '#e8323c');
    shape(d, 'M110 28 L28 34 L52 74 L110 60 Z', '#e8323c');
    for (const y of [70, 98, 126]) dot(d, 40, y, 7, '#ffc93d');
    stroke(d, 'M-96 40 L70 150', '#ffc93d', 11);
  }, hands: [[8, 96], [122, 110]] });
  // The hand is in the coat, as is proper.
  shape(c, 'M206 372 L262 372 L268 470 L214 470 Z', '#22348f');
  for (const x of [98, 302]) {
    dot(c, x, 356, 30, '#ffc93d', 14);
    for (let i = -2; i < 3; i++) stroke(c, `M${x + i * 11} 362 L${x + i * 12} 386`, '#e39a1c', 7);
  }
  // A hat of great importance, worn sideways.
  shape(c, 'M58 176 C70 60 150 34 200 34 C250 34 330 60 342 176 C290 142 110 142 58 176 Z', '#1b1636', '#ffc93d', 9);
  for (const [r, k] of [[25, '#e8323c'], [17, '#fff'], [9, '#2f4fe6']] as const) dot(c, 200, 88, r, k);
}

function pearl(c: Ctx, w: number, h: number): void {
  fill(c, w, h, '#101a30', '#0c2430');
  // The tail of the turban hangs down behind.
  shape(c, 'M282 90 C360 130 350 270 330 360 L286 350 C300 270 290 190 250 150 Z', '#ffc93d');
  stroke(c, 'M300 130 C336 190 324 280 310 340', '#d9951c', 7);
  bean(c, 194, 312, 1.18, { ...ORANGE, look: [-0.75, 0], mouth: 'smile', brows: 'none', dress: (d) => {
    shape(d, 'M-110 58 Q0 92 110 58 L110 170 L-110 170 Z', '#a8762a');
    shape(d, 'M-104 54 Q0 92 104 54 L106 74 Q0 112 -106 74 Z', '#fff6e0');
  } });
  shape(c, 'M82 226 C70 110 130 62 204 62 C290 62 316 130 304 220 C262 158 140 160 82 226 Z', '#2f6fe0');
  stroke(c, 'M100 176 C150 112 240 106 298 168', '#7fb0ff', 9);
  stroke(c, 'M128 120 C180 84 240 86 282 122', '#1d4cae', 8);
  dot(c, 262, 84, 30, '#ffc93d', 24, 0.5);
  dot(c, 306, 322, 20, '#dfe6ff', 24);
  dot(c, 299, 312, 7, '#fff', 9);
}

function chef(c: Ctx, w: number, h: number): void {
  fill(c, w, h, '#6fd6cc', '#3fb0ac');
  bean(c, 200, 330, 1.0, { ...PINK, look: [-0.2, 0.3], trousers: '#fff', tie: '#2f4fe6', hands: [[-150, 74], [142, 30]] });
  // The hat, taller than it needs to be, and a fried egg that got away.
  for (const [x, y, r] of [[142, 100, 48], [200, 78, 58], [258, 100, 48], [170, 128, 46], [232, 128, 46]]) dot(c, x + 4, y + 4, r, '#b9d8e4');
  for (const [x, y, r] of [[142, 100, 44], [200, 78, 54], [258, 100, 44], [170, 128, 44], [232, 128, 44]]) dot(c, x, y, r, '#fff');
  shape(c, 'M128 142 L272 142 L266 206 Q200 190 134 206 Z', '#fff', '#c9dce8', 5);
  stroke(c, 'M342 356 L372 286', '#2a2438', 15);
  dot(c, 352, 266, 52, '#2a2438', 17, -0.15);
  dot(c, 330, 190, 36, '#fff', 19, 0.3);
  dot(c, 332, 184, 15, '#ffb71c', 11, 0.3);
}

function swirl(c: Ctx, w: number, h: number): void {
  fill(c, w, h, '#142a8c', '#2b5fd0', '#1c3a8a');
  const whirl = (x: number, y: number, r: number, colours: string[]) => {
    for (let k = 0; k < 5; k++) {
      c.strokeStyle = colours[k % colours.length];
      c.lineWidth = r * 0.13;
      c.lineCap = 'round';
      c.setLineDash([r * 0.4, r * 0.22]);
      c.beginPath();
      c.arc(x, y, r * (0.28 + k * 0.19), k * 0.9, k * 0.9 + 5.6);
      c.stroke();
    }
    c.setLineDash([]);
  };
  for (let i = 0; i < 8; i++) stroke(c, `M-10 ${70 + i * 40} C90 ${20 + i * 44} 150 ${130 + i * 34} 250 ${70 + i * 40} S380 ${110 + i * 34} 420 ${60 + i * 42}`, ['#5f9af0', '#1d3fa8', '#8fc4f7'][i % 3], 9);
  whirl(92, 118, 84, ['#bfe0ff', '#5f9af0', '#f4f0c0']);
  whirl(330, 84, 62, ['#ffe27a', '#ffc33d', '#fff6c8']);
  dot(c, 330, 84, 20, '#ffd84a');
  for (const [x, y] of [[196, 40], [36, 258], [366, 234]]) whirl(x, y, 28, ['#ffe27a', '#fff6c8']);
  bean(c, 200, 350, 1.04, { ...GREEN, look: [0.3, 0], brows: 'worried', trousers: '#2f6f8e', hands: [[-60, 112], [60, 112]] });
  // A straw hat, and a bandage from an earlier slip.
  shape(c, 'M92 302 C96 220 140 198 200 198 L200 218 C140 224 118 252 112 306 Z', '#fff6ea');
  dot(c, 200, 228, 142, '#d9951c', 32);
  dot(c, 200, 222, 140, '#ffcf4a', 28);
  shape(c, 'M118 216 C122 140 160 124 200 124 C240 124 278 140 282 216 C240 232 160 232 118 216 Z', '#ffd75e');
  shape(c, 'M118 200 Q200 226 282 200 L282 216 Q200 240 118 216 Z', '#e8323c');
  for (let i = 0; i < 7; i++) stroke(c, `M${134 + i * 22} 190 L${146 + i * 18} 144`, '#e0a52a', 4);
}

function bowler(c: Ctx, w: number, h: number): void {
  fill(c, w, h, '#8fc6ea', '#d8ecf2', '#9cc3cf');
  for (const [x, y, s] of [[70, 90, 1], [330, 130, 1.1], [60, 250, 0.8]]) for (const [dx, r] of [[-30, 20], [0, 30], [32, 22]]) dot(c, x + dx * s, y - (r - 20) * 0.5, r * s, '#fff', r * s * 0.72);
  shape(c, 'M0 352 L400 352 L400 500 L0 500 Z', '#a9998c');
  stroke(c, 'M0 352 L400 352', '#7d6d64', 9);
  bean(c, 200, 318, 1.12, { ...BLUE, look: [0, 0.9], brows: 'worried', mouth: 'flat', dress: (d) => {
    shape(d, 'M-110 30 L110 30 L110 170 L-110 170 Z', '#2a2438');
    shape(d, 'M-34 30 L34 30 L0 112 Z', '#fff');
  }, tie: '#e8323c' });
  shape(c, 'M116 184 C112 82 150 58 200 58 C250 58 288 82 284 184 Z', '#2a2438');
  shape(c, 'M116 160 L284 160 L284 184 L116 184 Z', '#120d1c');
  dot(c, 200, 186, 122, '#2a2438', 17);
  // A rubber duck hangs in front of the face, and nobody says a word.
  dot(c, 214, 338, 60, '#ffc21c', 40);
  shape(c, 'M262 322 Q300 300 292 340 Q276 364 250 358 Z', '#ffc21c');
  dot(c, 172, 292, 37, '#ffcf3a');
  shape(c, 'M142 288 Q104 286 112 304 Q128 316 148 308 Z', '#ff6a1f');
  dot(c, 164, 283, 7, INK);
  dot(c, 228, 334, 30, '#e8a010', 19, 0.2);
}

function gothic(c: Ctx, w: number, h: number): void {
  fill(c, w, h, '#a8dcee', '#e2f1da');
  shape(c, 'M50 260 L50 150 L200 20 L350 150 L350 260 Z', '#fff8ea', '#c9b99a', 6);
  for (let x = 74; x < 350; x += 24) stroke(c, `M${x} ${Math.max(48, 150 - Math.min(x - 50, 350 - x) * 0.8)} L${x} 260`, '#e4d8bf', 4);
  shape(c, 'M172 150 L172 100 Q200 58 228 100 L228 150 Z', '#46507c', '#c9b99a', 7);
  for (const x of [20, 380]) dot(c, x, 200, 66, '#5fae4e', 80);
  bean(c, 112, 366, 0.92, { ...YELLOW, look: [0.5, 0], brows: 'none', mouth: 'flat', dress: (d) => {
    shape(d, 'M-110 36 L110 36 L110 160 L-110 160 Z', '#5a2f3a');
    shape(d, 'M-70 34 Q0 66 70 34 L58 58 Q0 86 -58 58 Z', '#fff');
    for (let i = 0; i < 9; i++) dot(d, -80 + (i % 5) * 40, 96 + (i % 2) * 28, 5, '#fff');
  } });
  shape(c, 'M34 330 C26 220 80 214 112 214 C144 214 198 220 190 330 C182 262 146 256 112 256 C78 256 42 262 34 330 Z', '#c4742c');
  dot(c, 112, 210, 22, '#c4742c');
  bean(c, 282, 350, 1.0, { ...PURPLE, look: [0, 0], brows: 'cross', mouth: 'flat', dress: (d) => {
    shape(d, 'M-110 36 L110 36 L110 160 L-110 160 Z', '#1f2a44');
    shape(d, 'M-32 34 L32 34 L32 160 L-32 160 Z', '#fff');
    shape(d, 'M-32 84 L32 84 L32 160 L-32 160 Z', '#4a78c8');
  } });
  for (const x of [242, 322]) {
    c.strokeStyle = '#3a2a1c';
    c.lineWidth = 6;
    c.beginPath();
    c.arc(x, 303, 40, 0, 7);
    c.stroke();
  }
  // No fork: this is a household that mops.
  stroke(c, 'M202 520 L202 262', '#8a4a22', 14);
  shape(c, 'M178 252 L226 252 L222 274 L182 274 Z', '#e8323c');
  for (let i = -3; i < 4; i++) stroke(c, `M${202 + i * 7} 252 Q${202 + i * 15} 220 ${202 + i * 13} ${188 + Math.abs(i) * 7}`, i % 2 ? '#fff' : '#e4dcc8', 12);
  dot(c, 206, 424, 27, PURPLE.dark);
  dot(c, 205, 422, 24, PURPLE.skin);
}

function bellhop(c: Ctx, w: number, h: number): void {
  fill(c, w, h, '#ffa06a', '#ff8a5c');
  bean(c, 200, 284, 0.96, { ...YELLOW, look: [0.1, 0], trousers: '#fff', tie: '#2f4fe6', sock: '#e8323c', legs: true, hands: [[-150, 66], [150, 66]] });
  shape(c, 'M138 158 L262 158 L252 98 Q200 84 148 98 Z', '#e8323c');
  shape(c, 'M136 146 L264 146 L264 166 Q200 178 136 166 Z', '#ffc93d');
  dot(c, 200, 90, 11, '#ffc93d');
}

function pop(c: Ctx, w: number, h: number): void {
  const looks = [
    ['#ffd21f', PINK.skin, PINK.dark, '#2f4fe6'],
    ['#ff4fa0', GREEN.skin, GREEN.dark, '#ffd21f'],
    ['#25c9c0', ORANGE.skin, ORANGE.dark, '#ff4fa0'],
    ['#6a3cf0', YELLOW.skin, YELLOW.dark, '#25c9c0'],
  ];
  looks.forEach(([back, skin, dark, hair], i) => {
    c.save();
    c.beginPath();
    c.rect((i % 2) * (w / 2), Math.floor(i / 2) * (h / 2), w / 2, h / 2);
    c.clip();
    c.translate((i % 2) * (w / 2), Math.floor(i / 2) * (h / 2));
    c.fillStyle = back;
    c.fillRect(0, 0, w / 2, h / 2);
    bean(c, 100, 170, 0.84, { skin, dark, look: [[-1, 0], [1, 0], [0, -1], [0, 1]][i] as Point, mouth: (['smile', 'wave', 'scream', 'smirk'] as const)[i], brows: 'worried', tie: hair });
    for (let k = -3; k < 4; k++) stroke(c, `M${100 + k * 12} 62 L${100 + k * 21} ${26 + Math.abs(k) * 6}`, hair, 14);
    c.restore();
  });
}

function wave(c: Ctx, w: number, h: number): void {
  fill(c, w, h, '#f6dcae', '#fbeccc', '#f3cf9a');
  shape(c, 'M560 330 L690 212 L820 330 Z', '#7f8fd8');
  shape(c, 'M648 250 L690 212 L732 250 L708 244 L690 260 L670 244 Z', '#fff');
  shape(c, 'M-10 520 L-10 250 C70 70 260 -20 430 70 C530 122 540 210 484 246 C486 190 430 150 372 178 C290 218 330 380 520 400 C700 420 820 330 1010 380 L1010 520 Z', '#2456b8');
  for (const [dy, k] of [[34, '#6fa8ee'], [72, '#173c8c'], [108, '#8fc4f7']] as const)
    stroke(c, `M-10 ${290 + dy} C80 ${130 + dy} 210 ${50 + dy * 0.8} ${330 - dy * 0.4} ${110 + dy * 0.7} C250 ${200 + dy * 0.5} 270 ${400 + dy * 0.3} 520 ${424 + dy * 0.4} C700 ${440 + dy * 0.3} 820 ${360 + dy} 1010 ${404 + dy}`, k, 13);
  // The crest is all soap.
  for (let i = 0; i < 26; i++) {
    const a = -2.75 + (i / 25) * 3.6;
    const x = 388 + Math.cos(a) * (138 + (i % 3) * 14);
    const y = 170 + Math.sin(a) * (104 + (i % 3) * 12);
    dot(c, x + 2, y + 3, 19 + (i % 4) * 4, '#a9c6f2');
    dot(c, x, y, 17 + (i % 4) * 4, '#fff');
  }
  for (let i = 0; i < 12; i++) {
    const [x, y, r] = [470 + ((i * 83) % 330), 60 + ((i * 47) % 150), 7 + (i % 4) * 4];
    c.strokeStyle = '#fff';
    c.lineWidth = 4;
    c.beginPath();
    c.arc(x, y, r, 0, 7);
    c.stroke();
    dot(c, x - r * 0.3, y - r * 0.3, r * 0.25, '#fff');
  }
  // Out in front of it, a surfer on a bar of soap.
  c.save();
  c.translate(700, 372);
  c.rotate(-0.13);
  c.fillStyle = '#d63f8c';
  c.beginPath();
  c.roundRect(-128, 22, 256, 48, 24);
  c.fill();
  c.fillStyle = '#ff8cc6';
  c.beginPath();
  c.roundRect(-128, 14, 256, 42, 21);
  c.fill();
  bean(c, 0, -104, 0.62, { ...ORANGE, look: [-0.8, -0.2], brows: 'worried', mouth: 'scream', trousers: '#fff', tie: '#2f4fe6', sock: '#2f4fe6', legs: true, hands: [[-160, -30], [160, -50]] });
  c.restore();
  shape(c, 'M880 40 L950 40 L950 150 L880 150 Z', '#e8323c');
  stroke(c, 'M902 62 L904 104 Q908 126 932 124', '#fff', 15);
}

function supper(c: Ctx, w: number, h: number): void {
  fill(c, w, h, '#6a4a7c', '#b0785c');
  shape(c, 'M0 0 L230 70 L770 70 L1000 0 L1000 330 L0 330 Z', '#8a5a6a');
  shape(c, 'M230 70 L770 70 L770 330 L230 330 Z', '#a5706c');
  for (const x of [300, 450, 600]) shape(c, `M${x} 100 L${x + 100} 100 L${x + 100} 240 L${x} 240 Z`, '#a9dcf2', '#5a3448', 9);
  const guests: [Bean, number][] = [
    [{ ...GREEN, look: [1, 0], brows: 'worried', mouth: 'scream', hands: [[-96, 60], [128, -30]] }, 90],
    [{ ...PINK, look: [1, 0.2], brows: 'cross', mouth: 'flat' }, 235],
    [{ ...BLUE, look: [1, 0.3], brows: 'worried', mouth: 'wave' }, 368],
    [{ ...PURPLE, look: [-1, 0.3], brows: 'worried', mouth: 'wave' }, 632],
    [{ ...ORANGE, look: [-1, 0.2], brows: 'cross', mouth: 'smile' }, 765],
    [{ ...GREEN, look: [-1, 0], brows: 'worried', mouth: 'scream', hands: [[-128, -30], [96, 60]] }, 910],
  ];
  guests.forEach(([o, x], i) => bean(c, x, 256 + (i % 2) * 14, 0.66, { ...o, trousers: ['#e8323c', '#2f4fe6', '#ffc93d'][i % 3] }));
  bean(c, 500, 236, 0.78, { ...YELLOW, look: [0, 0.7], brows: 'calm', mouth: 'smile', trousers: '#e8323c', hands: [[-140, 90], [140, 90]] });
  shape(c, 'M20 330 L980 330 L1000 400 L0 400 Z', '#fffaf0');
  shape(c, 'M0 400 L1000 400 L1000 500 L0 500 Z', '#e2d6ea');
  for (let x = 40; x < 1000; x += 70) stroke(c, `M${x} 408 L${x - 6} 500`, '#c9b8da', 8);
  // One slipper on the best plate. Everybody else came in socks.
  dot(c, 500, 372, 92, '#c9d6f0', 23);
  dot(c, 500, 366, 84, '#fff', 18);
  shape(c, 'M432 366 Q430 322 482 328 Q560 336 574 356 Q580 372 556 372 L440 372 Z', '#ff5a9e');
  dot(c, 462, 336, 27, '#7a1f4c', 9, 0.1);
  dot(c, 540, 336, 17, '#fff');
  for (const [x, k] of [[120, '#ffcf33'], [260, '#e8963a'], [380, '#e0123f'], [640, '#ffcf33'], [760, '#e0123f'], [890, '#e8963a']] as const) {
    dot(c, x, 368, 38, '#cfd9f0', 11);
    c.fillStyle = k;
    c.beginPath();
    c.roundRect(x - 20, 344, 40, 23, 8);
    c.fill();
  }
}

function touch(c: Ctx, w: number, h: number): void {
  fill(c, w, h, '#f7dcc0', '#cfe0ee', '#a9c4dc');
  for (let i = 0; i < 9; i++) dot(c, 560 + i * 58, 330 - (i % 3) * 34, 74, i % 2 ? '#fff4ea' : '#f0cdbc', 52);
  shape(c, 'M0 220 Q170 200 330 300 Q420 350 440 400 L0 400 Z', '#6fae5a');
  shape(c, 'M0 270 Q150 250 290 340 L330 400 L0 400 Z', '#4c8f4a');
  // The cloak that the older bean flies in.
  shape(c, 'M640 90 C740 -10 960 10 985 160 C1000 320 850 390 730 340 C640 300 590 180 640 90 Z', '#d63a5c');
  shape(c, 'M680 110 C760 40 920 50 945 160 C950 270 850 340 750 300 C680 270 650 180 680 110 Z', '#a8264a');
  c.save();
  c.translate(210, 226);
  c.rotate(-0.5);
  bean(c, 0, 0, 0.92, { ...GREEN, look: [0.9, 0.3], brows: 'calm', mouth: 'smile', trousers: '#fff' });
  c.restore();
  c.save();
  c.translate(806, 186);
  c.rotate(0.42);
  bean(c, 0, 0, 0.92, { ...PINK, look: [-0.9, 0.2], brows: 'cross', mouth: 'flat', trousers: '#fff', dress: (d) => {
    shape(d, 'M-84 -4 Q-80 96 0 126 Q80 96 84 -4 Q40 34 0 6 Q-40 34 -84 -4 Z', '#fff');
  } });
  stroke(c, 'M-24 26 Q0 36 24 26', INK, 7);
  c.restore();
  // Two hands, nearly there, and the spark that socks on carpet will give you.
  const arm = (path: string, x: number, y: number, k: { skin: string; dark: string }) => {
    stroke(c, path, k.dark, 40);
    stroke(c, path, k.skin, 34);
    dot(c, x, y, 30, k.dark);
    dot(c, x, y - 2, 28, k.skin);
  };
  arm('M290 210 Q370 230 440 178', 440, 178, GREEN);
  arm('M716 176 Q640 210 562 170', 562, 170, PINK);
  shape(c, 'M494 108 L522 108 L508 148 L532 148 L488 222 L496 170 L474 170 Z', '#ffe14a', '#ff8a1c', 6);
  for (const [a, b] of [['M476 96 L464 72', 'M528 96 L542 70'], ['M470 226 L456 250', 'M532 226 L546 250']]) for (const p of [a, b]) stroke(c, p, '#fff', 8);
}

const PAINTINGS: Record<Painting, Paint> = { mona, skid, general, pearl, chef, swirl, bowler, gothic, bellhop, pop, wave, supper, touch };

// --- Everything that isn't a painting ---------------------------------------

function plaque(c: Ctx, [x, y, w, h]: Rect, title: string): void {
  c.fillStyle = '#ffcf57';
  c.fillRect(x, y, w, h);
  c.strokeStyle = '#a8701a';
  c.lineWidth = 4;
  c.strokeRect(x + 5, y + 5, w - 10, h - 10);
  c.fillStyle = '#3a1c3c';
  c.textAlign = 'center';
  c.font = '700 25px Figtree, Arial, sans-serif';
  c.fillText(title, x + w / 2, y + 40, w - 26);
}

function exitSign(c: Ctx, w: number, h: number): void {
  fill(c, w, h, '#0fd27c', '#08b066');
  c.fillStyle = '#fff';
  c.textAlign = 'center';
  c.font = '900 62px "Bowlby One", "Arial Black", Arial, sans-serif';
  c.fillText('EXIT', 178, 73, 190);
  // A bean leaves in a hurry.
  c.save();
  c.translate(46, 44);
  c.rotate(0.3);
  c.beginPath();
  c.roundRect(-15, -27, 30, 50, 15);
  c.fill();
  c.restore();
  stroke(c, 'M42 62 L56 78 L70 76 M36 62 L24 80 L12 78 M54 42 L70 34 M36 40 L22 50', '#fff', 8);
  dot(c, 53, 32, 4.5, '#0b8f56');
}

function sky(c: Ctx, w: number, h: number): void {
  fill(c, w, h, '#1c2a9c', '#4a5fe0', '#a48cf5');
  const moon: Point = [232, 116];
  const g = c.createRadialGradient(...moon, 20, ...moon, 170);
  g.addColorStop(0, 'rgba(255,250,225,.95)');
  g.addColorStop(0.32, 'rgba(210,215,255,.5)');
  g.addColorStop(1, 'rgba(160,170,255,0)');
  c.fillStyle = g;
  c.fillRect(0, 0, w, h);
  dot(c, ...moon, 52, '#fffbe6');
  for (const [x, y, r] of [[-16, -12, 11], [14, 12, 14], [18, -20, 7], [-14, 22, 7]]) dot(c, moon[0] + x, moon[1] + y, r, '#e9e0c4');
  for (let i = 0; i < 26; i++) dot(c, (i * 97) % w, (i * 61) % 250, 1.6 + (i % 3) * 1.1, '#fff');
  // Roofs of a town asleep.
  shape(c, `M0 389 L0 300 L40 270 L80 300 L80 320 L120 320 L120 262 L150 236 L180 262 L180 330 L230 330 L230 290 L300 290 L300 316 L330 296 L360 316 L360 389 Z`, '#20186e');
  for (const [x, y] of [[34, 312], [142, 274], [142, 304], [250, 308], [276, 308], [328, 330]]) {
    c.fillStyle = '#ffd35a';
    c.fillRect(x, y, 13, 16);
  }
}
