import * as THREE from 'three';
import { CLEAR_BUBBLE, NOISE, ballMaterial, squares } from './sprites';

const MAX_BALLS = 700;
const MAX_SPRITES = 600;
const MAX_LINES = 500;
/** People who can see stars at the same time, and the stars that each one gets. */
const DIZZY = 8;
const STARS = 5;
/** A track with a gap longer than this starts a new skid mark. */
const SKID_GAP = 0.12;

/** How a solid ball behaves. */
const Ball = { Drop: 0, Puff: 1, Foam: 2, Crumb: 3 } as const;
/** What a flat sprite shows. */
const Sprite = { Star: 0, Twinkle: 1, Bubble: 2, Sweat: 3, Confetti: 4, Ring: 5, Dizzy: 6 } as const;

const LAYOUT = { aFrom: 4, aSpeed: 4, aTime: 4, aTint: 4 };

/** Where something thrown is after `t` seconds. The graphics card works it out, so nothing is counted each frame. */
const FLIGHT = `
  attribute vec4 aFrom;  // start and size
  attribute vec4 aSpeed; // speed and gravity
  attribute vec4 aTime;  // start time, life, drag, kind
  attribute vec4 aTint;  // colour and seed
  uniform float uTime;
  /** Seconds until it meets the floor. */
  float landing(float y, float v, float g, float rest) {
    if (g <= 0.001) return 1e3;
    float d = v * v + 2.0 * g * max(0.0, y - rest);
    return (v + sqrt(d)) / g;
  }
  float slowed(float t, float drag) { return drag > 0.01 ? (1.0 - exp(-drag * t)) / drag : t; }`;

interface Launch {
  x: number;
  y: number;
  z: number;
  size: number;
  vx: number;
  vy: number;
  vz: number;
  gravity: number;
  delay: number;
  life: number;
  drag: number;
  kind: number;
  seed: number;
}

/** A fixed number of squares. The oldest makes way for the newest. */
class Pool {
  readonly mesh: THREE.Mesh;
  private readonly squares;
  private next = 0;
  private idleAt = -1;

  constructor(
    private readonly max: number,
    layout: Record<string, number>,
    material: THREE.Material,
    private readonly clock: { value: number },
    /** Places at the start that `write` can only reach by number. */
    private readonly kept = 0,
  ) {
    this.squares = squares(max, layout);
    this.mesh = new THREE.Mesh(this.squares.geometry, material);
    this.mesh.frustumCulled = false;
    this.mesh.visible = false;
  }

  /** The array to write one square into, starting at the returned index. */
  get data(): Float32Array {
    return this.squares.data;
  }

  take(life: number, place = -1): number {
    const k = place >= 0 ? place : this.kept + (this.next++ % (this.max - this.kept));
    this.idleAt = Math.max(this.idleAt, this.clock.value + life);
    this.mesh.visible = true;
    this.squares.changed();
    return k * this.squares.stride;
  }

  launch(l: Launch, colour: THREE.Color, place = -1): void {
    const o = this.take(l.delay + l.life, place);
    const d = this.squares.data;
    d[o] = l.x;
    d[o + 1] = l.y;
    d[o + 2] = l.z;
    d[o + 3] = l.size;
    d[o + 4] = l.vx;
    d[o + 5] = l.vy;
    d[o + 6] = l.vz;
    d[o + 7] = l.gravity;
    d[o + 8] = this.clock.value + l.delay;
    d[o + 9] = l.life;
    d[o + 10] = l.drag;
    d[o + 11] = l.kind;
    d[o + 12] = colour.r;
    d[o + 13] = colour.g;
    d[o + 14] = colour.b;
    d[o + 15] = l.seed;
  }

  rest(): void {
    if (this.mesh.visible && this.clock.value > this.idleAt) this.mesh.visible = false;
  }
}

const palette = (...colours: number[]) => colours.map((c) => new THREE.Color(c));
const WHITE = palette(0xffffff, 0xe6f1ff, 0xf4f8ff);
const DUST = palette(0xffffff, 0xf6efe6);
const BUTTER = palette(0xffc21c, 0xffb30a, 0xffd34a);
const HONEY = palette(0xc4620a, 0xa94a04, 0xd97a12);
const WATER = palette(0x2f9df0, 0x58b8ff, 0x1f86e0, 0x8ed2ff);
const CRUMBS = palette(0xd9913f, 0xb96f27, 0xf0b765);
const PARTY = palette(0xff2f6d, 0xffd21f, 0x22bfae, 0x3f93ff, 0x9a6bff, 0x4fcf63, 0xff8a2b, 0xffffff);
const GOLD = palette(0xffe27a, 0xfff6cf, 0xffc933);
const YELLOW = palette(0xffd21f);
const SWEAT = palette(0x8fdcff);
const PAINT = palette(0xffffff);

/**
 * Puffs, splashes, stars and marks on the floor. Only for looks.
 *
 * Every method takes world coordinates (y is up) and returns at once. Methods
 * with a `dt` are for things that go on: call them every frame for as long as
 * they last, and stop calling to stop them.
 */
export class Effects {
  readonly object = new THREE.Group();
  private readonly clock = { value: 0 };
  private readonly balls: Pool;
  private readonly sprites: Pool;
  private readonly lines: Pool;
  private seed = 1;
  /** Reused for every launch, so that nothing is made while playing. */
  private readonly l: Launch = { x: 0, y: 0, z: 0, size: 0, vx: 0, vy: 0, vz: 0, gravity: 0, delay: 0, life: 1, drag: 0, kind: 0, seed: 0 };
  private readonly colour = new THREE.Color();
  private readonly plain = [new THREE.Color()];
  private readonly tracks = new Map<number, { x: number; z: number; at: number }>();

  constructor() {
    const uniforms = { uTime: this.clock };
    this.balls = new Pool(MAX_BALLS, LAYOUT, ballMaterial({ uniforms, vertex: BALL_PLACE, colour: BALL_COLOUR, roughness: 0.22 }), this.clock);
    this.balls.mesh.receiveShadow = true;
    this.sprites = new Pool(MAX_SPRITES, LAYOUT, spriteMaterial(this.clock), this.clock, DIZZY * STARS);
    this.sprites.mesh.renderOrder = 5;
    this.lines = new Pool(MAX_LINES, { aStart: 4, aEnd: 4, aTime: 4 }, lineMaterial(this.clock), this.clock);
    this.lines.mesh.renderOrder = 1;
    this.object.add(this.balls.mesh, this.lines.mesh, this.sprites.mesh);
  }

  /** A stream of foam from a point, along (dx, dz). */
  jet(x: number, y: number, z: number, dx: number, dz: number, colour: number): void {
    for (let i = 0; i < 2; i++) {
      const k = this.next++ % MAX;
      const s = 4.5 + Math.random() * 2;
      const side = (Math.random() - 0.5) * 1.3;
      this.bits[k] = {
        x,
        y,
        z,
        vx: dx * s - dz * side,
        vy: (Math.random() - 0.35) * 1.1,
        vz: dz * s + dx * side,
        size: 0.13 + Math.random() * 0.12,
        life: 0.35 + Math.random() * 0.2,
        age: 0,
        fall: 0,
      };
      this.object.setColorAt(k, this.colour.set(colour));
    }
    this.object.instanceColor!.needsUpdate = true;
  }

  update(dt: number): void {
    this.clock.value += dt;
    this.balls.rest();
    this.sprites.rest();
    this.lines.rest();
  }

  /** Little balls thrown out in a ring. */
  burst(x: number, y: number, z: number, count: number, speed: number, colour: number, size = 0.07, fall = 2): void {
    this.plain[0].set(colour);
    this.scatter(Ball.Drop, x, y, z, count, speed, this.plain, size, fall * 4, 0.35, 0.35);
  }

  /** A soft cloud, for a push, a landing or a skid. */
  puff(x: number, y: number, z: number, count = 7, size = 0.15, speed = 1.1): void {
    for (let i = 0; i < count; i++) {
      const a = (i / count) * Math.PI * 2 + this.random() * 0.7;
      const s = speed * (0.6 + this.random() * 0.8);
      this.send(this.balls, Ball.Puff, DUST, x, y, z, size * (0.6 + this.random() * 0.8), Math.cos(a) * s, 0.35 * speed * (0.4 + this.random()), Math.sin(a) * s, -0.4, 0.4 + this.random() * 0.3, 4);
    }
  }

  /** Lumps of butter that fly out, land and lie there for a moment. */
  butterSplat(x: number, y: number, z: number, strength = 1): void {
    this.scatter(Ball.Drop, x, y, z, Math.round(16 * strength), 1.6 + strength, BUTTER, 0.085, 10, 0.8, 0.5);
  }

  /** Slow, heavy drops of honey. */
  honeySplat(x: number, y: number, z: number, strength = 1): void {
    this.scatter(Ball.Drop, x, y, z, Math.round(12 * strength), 1.1 + strength * 0.7, HONEY, 0.095, 8, 1.1, 0.6);
  }

  /** Drops that fall off something sticky or buttery. Call it while it drips. */
  drip(x: number, y: number, z: number, honey: boolean, dt: number): void {
    for (let i = this.howMany(9, dt); i > 0; i--)
      this.send(this.balls, Ball.Drop, honey ? HONEY : BUTTER, x + this.spread(0.12), y, z + this.spread(0.12), 0.04 + this.random() * 0.03, 0, -0.1, 0, 9, 1, 0);
  }

  /** Clear bubbles that float up and pop. */
  bubbles(x: number, y: number, z: number, count = 8, spread = 0.4): void {
    for (let i = 0; i < count; i++)
      this.send(
        this.sprites, Sprite.Bubble, WHITE,
        x + this.spread(spread), y + this.random() * 0.2, z + this.spread(spread),
        0.075 + 0.12 * this.random() ** 2, this.spread(0.5), 0.5 + this.random() * 0.6, this.spread(0.4), 0, 1.6 + this.random() * 1.8, 0.5, this.random() * 0.4,
      );
  }

  /** A few bubbles at a time, behind someone sliding through suds. */
  bubbleTrail(x: number, y: number, z: number, dt: number): void {
    const n = this.howMany(9, dt);
    if (n) this.bubbles(x, y, z, n, 0.3);
  }

  /** White dashes in the air behind something fast. `vx` and `vz` are its speed. */
  streaks(x: number, y: number, z: number, vx: number, vz: number, dt: number): void {
    const v = Math.hypot(vx, vz);
    if (v < 0.5) return;
    for (let i = this.howMany(16, dt); i > 0; i--) {
      const side = this.spread(0.34);
      const back = 0.3 + this.random() * 0.25;
      const px = x - (vx / v) * back - (vz / v) * side;
      const pz = z - (vz / v) * back + (vx / v) * side;
      const long = Math.min(1.5, 0.22 * v) * (0.6 + 0.6 * this.random());
      const h = y + 0.06 + this.random() * 0.75;
      this.line(px, h, pz, px - (vx / v) * long, h, pz - (vz / v) * long, 0.02 + 0.012 * this.random(), 0.26, 0.9, 1);
    }
  }

  /**
   * Thin white marks on the floor that fade. Call it every frame while `track`
   * (any number, such as the id of a foot or a wheel) scrapes along.
   */
  skid(track: number, x: number, z: number, strength = 1): void {
    const now = this.clock.value;
    let t = this.tracks.get(track);
    if (!t) this.tracks.set(track, (t = { x, z, at: -1 }));
    if (now - t.at > SKID_GAP) {
      t.x = x;
      t.z = z;
      t.at = now;
      return;
    }
    t.at = now;
    // Short pieces would use up the pool, and a jump is not a slide.
    const d = Math.hypot(x - t.x, z - t.z);
    if (d < 0.1) return;
    if (d < 1.5) this.line(t.x, 0.018, t.z, x, 0.018, z, 0.018, 1.8, 0.75 * Math.min(1, strength), 0);
    t.x = x;
    t.z = z;
  }

  /** Stars and a ring where two things hit each other. `strength` 1 is a good knock. */
  impact(x: number, y: number, z: number, strength = 1): void {
    this.send(this.sprites, Sprite.Ring, PAINT, x, y, z, 0.3 + 0.3 * strength, 0, 0, 0, 0, 0.28, 0);
    const n = Math.round(4 + 3 * Math.min(2, strength));
    for (let i = 0; i < n; i++) {
      const a = (i / n) * Math.PI * 2 + this.random() * 0.5;
      const s = (1.6 + this.random()) * (0.7 + 0.5 * strength);
      this.send(this.sprites, Sprite.Star, YELLOW, x, y, z, 0.14 + 0.08 * this.random(), Math.cos(a) * s, 0.8 + Math.abs(Math.sin(a * 1.7)) * 1.6, Math.sin(a) * s * 0.7, 3, 0.5 + 0.2 * this.random(), 3);
    }
  }

  /** Stars that circle a head. Call it every frame with the middle of the circle. `who` is the player, from 0 to 7. */
  dizzy(who: number, x: number, y: number, z: number): void {
    const l = this.l;
    for (let i = 0; i < STARS; i++) {
      // Each call keeps them for a tenth of a second, so they go away by themselves.
      Object.assign(l, REST);
      l.x = x;
      l.y = y;
      l.z = z;
      l.size = 0.14;
      l.life = 0.1;
      l.kind = Sprite.Dizzy;
      l.seed = i / STARS;
      this.sprites.launch(l, YELLOW[0], (who % DIZZY) * STARS + i);
    }
  }

  /** Drops of sweat that jump off a worried head. */
  sweat(x: number, y: number, z: number, count = 3): void {
    for (let i = 0; i < count; i++) {
      const side = i % 2 ? 1 : -1;
      this.send(this.sprites, Sprite.Sweat, SWEAT, x + side * 0.24, y + this.random() * 0.1, z, 0.075 + this.random() * 0.03, side * (0.9 + this.random() * 0.6), 1.3 + this.random() * 0.7, this.spread(0.5), 5, 0.55 + this.random() * 0.15, 0, i * 0.05);
    }
  }

  /** Bits of food or pottery. */
  crumbs(x: number, y: number, z: number, count = 12, colour?: number): void {
    if (colour !== undefined) this.plain[0].set(colour);
    this.scatter(Ball.Crumb, x, y, z, count, 1.7, colour === undefined ? CRUMBS : this.plain, 0.058, 10, 0.9, 0.6);
  }

  /** A big splash of water, for someone who lands in the fountain. */
  splash(x: number, y: number, z: number, strength = 1): void {
    const n = Math.round(34 * strength);
    for (let i = 0; i < n; i++) {
      const a = (i / n) * Math.PI * 2 * 3 + this.random();
      const high = i / n;
      const s = (1.9 - 1.2 * high) * (0.6 + this.random() * 0.6) * Math.sqrt(strength);
      this.send(this.balls, Ball.Drop, WATER, x + Math.cos(a) * 0.2, y, z + Math.sin(a) * 0.2, 0.05 + 0.07 * this.random() ** 2, Math.cos(a) * s, (2 + 2.6 * high) * (0.7 + 0.4 * this.random()) * Math.sqrt(strength), Math.sin(a) * s, 9, 0.95 + this.random() * 0.4, 0);
    }
    this.scatter(Ball.Puff, x, y + 0.1, z, 8, 1.1, WHITE, 0.14, -0.4, 0.45, 0.25);
  }

  /** The steady spray of the fountain, from the top at x, y, z. */
  droplets(x: number, y: number, z: number, dt: number): void {
    for (let i = this.howMany(26, dt); i > 0; i--) {
      const a = this.random() * Math.PI * 2;
      const s = 0.7 + this.random() * 0.5;
      this.send(this.balls, Ball.Drop, WATER, x, y, z, 0.022 + this.random() * 0.026, Math.cos(a) * s, 1.2 + this.random() * 0.7, Math.sin(a) * s, 7, 0.8, 0);
    }
  }

  /** The jet of an extinguisher from its nozzle, in the direction `dirX`, `dirZ`. */
  foam(x: number, y: number, z: number, dirX: number, dirZ: number, dt: number): void {
    const d = Math.hypot(dirX, dirZ) || 1;
    for (let i = this.howMany(120, dt); i > 0; i--) {
      const v = 6.2 + this.random() * 1.6;
      const side = this.spread(0.9);
      this.send(this.balls, Ball.Foam, WHITE, x, y, z, 0.14 + 0.15 * this.random(), (dirX / d) * v - (dirZ / d) * side, this.spread(0.7) + 0.1, (dirZ / d) * v + (dirX / d) * side, 0.15, 0.75 + this.random() * 0.35, 2.3);
    }
  }

  /** Twinkles round something precious, such as the golden duck. */
  sparkle(x: number, y: number, z: number, radius: number, dt: number): void {
    for (let i = this.howMany(6, dt); i > 0; i--) this.twinkle(x, y, z, radius, 0.18 + this.random() * 0.14, 0, 0);
  }

  /** A pop of twinkles for something picked up or delivered. */
  pickup(x: number, y: number, z: number): void {
    this.send(this.sprites, Sprite.Ring, GOLD, x, y, z, 0.5, 0, 0, 0, 0, 0.35, 0);
    for (let i = 0; i < 12; i++) this.twinkle(x, y, z, 0.12, 0.17 + this.random() * 0.12, 2.4, this.random() * 0.08);
  }

  /** Paper from a popper: it shoots up, flutters down and lies on the floor. */
  confetti(x: number, y: number, z: number, count = 90): void {
    for (let i = 0; i < count; i++) {
      const a = this.random() * Math.PI * 2;
      const s = this.random() * 2.6;
      this.send(this.sprites, Sprite.Confetti, PARTY, x, y, z, 0.05 + this.random() * 0.025, Math.cos(a) * s, 4 + this.random() * 4.5, Math.sin(a) * s, 2.2, 4 + this.random() * 1.5, 1.8);
    }
  }

  /** Paper that keeps falling over the whole room while the winner dances. */
  confettiRain(width: number, depth: number, dt: number): void {
    for (let i = this.howMany(60, dt); i > 0; i--)
      this.send(this.sprites, Sprite.Confetti, PARTY, this.random() * width, 4 + this.random(), this.random() * depth, 0.055 + this.random() * 0.025, this.spread(0.6), -0.4, this.spread(0.6), 1.6, 5.5, 1.8);
  }

  private twinkle(x: number, y: number, z: number, radius: number, size: number, speed: number, delay: number): void {
    const a = this.random() * Math.PI * 2;
    const up = this.random() * 2 - 1;
    const flat = Math.sqrt(1 - up * up);
    const dx = Math.cos(a) * flat;
    const dz = Math.sin(a) * flat;
    this.send(this.sprites, Sprite.Twinkle, GOLD, x + dx * radius, y + up * radius, z + dz * radius, size, dx * speed, up * speed + speed * 0.3, dz * speed, 0, 0.45 + this.random() * 0.3, 3, delay);
  }

  private scatter(kind: number, x: number, y: number, z: number, count: number, speed: number, colours: THREE.Color[], size: number, gravity: number, life: number, more: number): void {
    for (let i = 0; i < count; i++) {
      const a = this.random() * Math.PI * 2;
      const s = speed * (0.4 + this.random() * 0.8);
      this.send(this.balls, kind, colours, x, y, z, size * (0.5 + this.random()), Math.cos(a) * s, (0.4 + this.random()) * speed * 0.9, Math.sin(a) * s, gravity, life + this.random() * more, 0);
    }
  }

  private send(pool: Pool, kind: number, colours: THREE.Color[], x: number, y: number, z: number, size: number, vx: number, vy: number, vz: number, gravity: number, life: number, drag: number, delay = 0): void {
    const l = this.l;
    l.x = x;
    l.y = y;
    l.z = z;
    l.size = size;
    l.vx = vx;
    l.vy = vy;
    l.vz = vz;
    l.gravity = gravity;
    l.delay = delay;
    l.life = life;
    l.drag = drag;
    l.kind = kind;
    l.seed = this.random();
    pool.launch(l, this.colour.copy(colours[Math.floor(this.random() * colours.length)]));
  }

  private line(x0: number, y0: number, z0: number, x1: number, y1: number, z1: number, width: number, life: number, strength: number, taper: number): void {
    const o = this.lines.take(life);
    const d = this.lines.data;
    d[o] = x0;
    d[o + 1] = y0;
    d[o + 2] = z0;
    d[o + 3] = width;
    d[o + 4] = x1;
    d[o + 5] = y1;
    d[o + 6] = z1;
    d[o + 7] = strength;
    d[o + 8] = this.clock.value;
    d[o + 9] = life;
    d[o + 10] = taper;
    d[o + 11] = this.random();
  }

  /** How many to send now to get `rate` each second. */
  private howMany(rate: number, dt: number): number {
    return Math.floor(rate * dt + this.random());
  }

  private spread(by: number): number {
    return (this.random() * 2 - 1) * by;
  }

  /** The same row of numbers every time, so that pictures can be compared. */
  private random(): number {
    this.seed = (this.seed + 0x6d2b79f5) | 0;
    let t = Math.imul(this.seed ^ (this.seed >>> 15), 1 | this.seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  }
}

const REST: Partial<Launch> = { vx: 0, vy: 0, vz: 0, gravity: 0, delay: 0, drag: 0 };

const BALL_PLACE = `
  ${FLIGHT}
  void place(out vec3 centre, out vec2 size, out vec2 along) {
    float age = uTime - aTime.x;
    float k = age / aTime.y;
    float kind = aTime.w;
    float r = aFrom.w;
    float rest = r * 0.45;
    float hit = landing(aFrom.y, aSpeed.y, aSpeed.w, rest);
    float t = clamp(age, 0.0, kind > 0.5 && kind < 2.5 ? 1e3 : hit);
    float go = slowed(t, aTime.z);
    centre = aFrom.xyz + aSpeed.xyz * go - vec3(0.0, 0.5 * aSpeed.w * t * t, 0.0);
    centre.y = max(centre.y, rest);
    vec3 v = aSpeed.xyz * exp(-aTime.z * t) - vec3(0.0, aSpeed.w * t, 0.0);
    vec2 s = (viewMatrix * vec4(v, 0.0)).xy;
    float fast = length(s);
    along = vec2(1.0, 0.0);
    size = vec2(r);
    if (kind < 0.5) {
      // Long while it flies, a flat blob where it lands.
      if (age < hit) {
        along = fast > 0.01 ? s / fast : along;
        size *= vec2(1.0 + min(0.7, fast * 0.12), 1.0 - min(0.25, fast * 0.04));
      } else {
        float landed = smoothstep(0.0, 0.08, age - hit);
        size *= mix(vec2(1.0), vec2(1.45, 0.62), landed);
      }
      size *= 1.0 - smoothstep(0.75, 1.0, k);
    } else if (kind < 1.5) {
      size *= smoothstep(-0.15, 0.3, k) * (1.0 - smoothstep(0.45, 1.0, k));
    } else if (kind < 2.5) {
      // Foam starts as thin as the nozzle and swells into big round clouds.
      size *= (0.2 + 0.85 * smoothstep(0.0, 0.6, k)) * (1.0 - smoothstep(0.72, 1.0, k));
    } else {
      along = normalize(vec2(cos(aTint.w * 40.0 + t * 9.0), sin(aTint.w * 40.0 + t * 9.0)));
      size *= vec2(1.2, 0.8) * (1.0 - smoothstep(0.8, 1.0, k));
    }
    if (age < 0.0 || k >= 1.0) size = vec2(0.0);
    vTint = aTint.rgb;
    vSeed = kind;
  }`;

const BALL_COLOUR = `
  float cloud = step(0.5, vSeed) * step(vSeed, 2.5);
  float rim = 1.0 - ball.z;
  diffuseColor.rgb = vTint * mix(1.0 - 0.25 * rim, 0.86, cloud);
  // Clouds are lit through, with a cool shadow below. Drops get one hard bright spot.
  totalEmissiveRadiance += cloud * mix(vec3(0.02, 0.04, 0.10), vec3(0.16), smoothstep(-0.7, 0.5, ball.y));
  diffuseColor.rgb *= mix(vec3(1.0), vec3(0.90, 0.97, 1.08), cloud);
  totalEmissiveRadiance += (1.0 - cloud) * step(vSeed, 0.5) * vec3(0.8) * smoothstep(0.90, 0.96, dot(ball, normalize(vec3(-0.4, 0.55, 0.73))));`;

function spriteMaterial(clock: THREE.IUniform<number>): THREE.Material {
  return new THREE.ShaderMaterial({
    uniforms: { uTime: clock },
    transparent: true,
    depthWrite: false,
    premultipliedAlpha: true,
    side: THREE.DoubleSide,
    vertexShader: `
      ${FLIGHT}
      ${NOISE}
      varying vec2 vDisc;
      varying vec3 vTint;
      varying float vKind, vAge, vSeed, vLight;
      void main() {
        float age = uTime - aTime.x;
        float k = age / aTime.y;
        float kind = aTime.w;
        float seed = aTint.w;
        float hit = kind > 3.5 && kind < 4.5 ? 1e3 : landing(aFrom.y, aSpeed.y, aSpeed.w, 0.03);
        float t = clamp(age, 0.0, hit);
        vec3 p = aFrom.xyz + aSpeed.xyz * slowed(t, aTime.z) - vec3(0.0, 0.5 * aSpeed.w * t * t, 0.0);
        float size = aFrom.w;
        vec2 corner = position.xy;
        vDisc = corner;
        vTint = aTint.rgb;
        vKind = kind;
        vAge = k;
        vSeed = seed;
        vLight = 1.0;
        float turn = 0.0;
        vec4 mv;
        if (kind > 3.5 && kind < 4.5) {
          // Paper falls at a steady speed, swaying, and then lies flat.
          float up = max(0.0, aSpeed.y) * slowed(t, 1.8);
          float sink = aSpeed.w * 0.5 * (t - slowed(t, 1.8)) - min(0.0, aSpeed.y) * t;
          float y = aFrom.y + up - sink;
          bool down = y < 0.03;
          float spin = down ? 0.0 : 1.0;
          float s = seed * 40.0;
          p = aFrom.xyz + vec3(aSpeed.x, 0.0, aSpeed.z) * slowed(t, 1.0);
          p += vec3(sin(t * 2.6 + s), 0.0, cos(t * 2.1 + s)) * 0.12;
          p.y = max(0.028 + seed * 0.01, y);
          float a = (t * (5.0 + 4.0 * seed) + s) * spin;
          float b = s + t * 2.0 * spin;
          vec3 side = vec3(cos(b), 0.0, sin(b));
          vec3 lengthways = vec3(-sin(b) * cos(a), sin(a), cos(b) * cos(a));
          vec3 n = cross(side, lengthways);
          vLight = 0.78 + 0.27 * abs(n.y);
          size *= 1.0 - smoothstep(0.88, 1.0, k);
          mv = viewMatrix * vec4(p + (side * corner.x * 0.62 + lengthways * corner.y) * size, 1.0);
        } else {
          if (kind < 0.5) {
            size *= smoothstep(-0.2, 0.15, k) * (1.0 - smoothstep(0.55, 1.0, k));
            turn = seed * 6.0 + age * (seed > 0.5 ? 6.0 : -6.0);
          } else if (kind < 1.5) {
            size *= sin(clamp(k, 0.0, 1.0) * 3.14159);
            turn = age * 1.2;
          } else if (kind < 2.5) {
            p += vec3(sin(age * 2.3 + seed * 30.0), 0.0, cos(age * 1.9 + seed * 20.0)) * 0.08;
            size *= smoothstep(0.0, 0.1, k) * (1.0 + 0.4 * smoothstep(0.95, 1.0, k));
          } else if (kind < 3.5) {
            vec2 s = (viewMatrix * vec4(aSpeed.xyz - vec3(0.0, aSpeed.w * t, 0.0), 0.0)).xy;
            turn = atan(s.y, s.x) - 1.5708;
            size *= smoothstep(-0.1, 0.12, k) * (1.0 - smoothstep(0.75, 1.0, k));
          } else if (kind < 5.5) {
            size *= 0.25 + 0.75 * sqrt(clamp(k, 0.0, 1.0));
          } else {
            float a = seed * 6.28318 + uTime * 3.6;
            p += vec3(cos(a) * 0.36, 0.03 * sin(a * 2.0), sin(a) * 0.36);
            size *= 0.85 + 0.2 * sin(a);
            turn = sin(uTime * 4.0 + seed * 9.0) * 0.5;
          }
          mv = viewMatrix * vec4(p, 1.0);
          mv.xy += mat2(cos(turn), sin(turn), -sin(turn), cos(turn)) * corner * size;
        }
        gl_Position = age < 0.0 || k >= 1.0 ? vec4(2.0, 2.0, 2.0, 1.0) : projectionMatrix * mv;
      }`,
    fragmentShader: `
      varying vec2 vDisc;
      varying vec3 vTint;
      varying float vKind, vAge, vSeed, vLight;
      ${NOISE}
      ${CLEAR_BUBBLE}
      /** The distance to a fat star with round points. */
      float star(vec2 p) {
        const float part = 6.28318 / 5.0;
        float a = atan(p.x, p.y);
        a = abs(mod(a + part * 0.5, part) - part * 0.5);
        vec2 q = length(p) * vec2(sin(a), cos(a));
        vec2 tip = vec2(0.0, 0.80);
        vec2 dip = vec2(sin(part * 0.5), cos(part * 0.5)) * 0.44;
        vec2 e = dip - tip;
        vec2 w = q - tip;
        vec2 b = w - e * clamp(dot(w, e) / dot(e, e), 0.0, 1.0);
        return length(b) * sign(w.x * -e.y + w.y * e.x) - 0.10;
      }
      vec4 solid(vec3 colour, float d) {
        float a = 1.0 - smoothstep(-fwidth(d), 0.0, d);
        return vec4(colour * a, a);
      }
      void main() {
        vec2 p = vDisc;
        vec4 c;
        if (vKind < 0.5 || vKind > 5.5) {
          float d = star(p);
          vec3 colour = mix(vec3(1.0, 0.42, 0.0), vTint, smoothstep(-0.04, -0.12, d));
          colour = mix(colour, vec3(1.0, 0.93, 0.55), smoothstep(0.42, 0.0, length(p - vec2(-0.12, 0.16))) * 0.9);
          c = solid(colour, d);
        } else if (vKind < 1.5) {
          vec2 q = abs(p);
          float rays = smoothstep(1.15, 0.35, sqrt(q.x) + sqrt(q.y));
          rays *= rays;
          float heart = smoothstep(0.45, 0.0, length(p));
          float a = min(1.0, rays + heart * 0.2);
          c = vec4(mix(vTint, vec3(1.0), rays) * a, a * 0.6);
        } else if (vKind < 2.5) {
          c = clearBubble(p, vSeed) * (1.0 - smoothstep(0.95, 1.0, vAge));
        } else if (vKind < 3.5) {
          // A drop with its point towards where it goes away from.
          vec2 q = p * vec2(1.0, -1.0);
          float w = mix(1.0, 0.0, smoothstep(-0.1, 0.95, -q.y));
          float d = q.y > -0.1 ? length(vec2(q.x, max(0.0, q.y + 0.1) * 0.75)) - 0.6 : abs(q.x) - 0.6 * w;
          vec3 colour = mix(vec3(0.16, 0.55, 0.95), vTint, smoothstep(-0.02, -0.2, d));
          colour = mix(colour, vec3(1.0), smoothstep(0.17, 0.09, length(q - vec2(-0.2, 0.1))));
          c = solid(colour, d);
        } else if (vKind < 4.5) {
          c = vec4(vTint * vLight, 1.0);
        } else {
          float d = length(p);
          float wide = 0.42 * (1.0 - vAge);
          float a = smoothstep(1.0, 0.97, d) * smoothstep(1.0 - wide - 0.05, 1.0 - wide + 0.02, d) * (1.0 - vAge * vAge);
          c = vec4(mix(vTint, vec3(1.0), 0.5) * a, a);
        }
        if (c.a < 0.004) discard;
        // The colours are already multiplied by the opacity, and the screen wants that done after the curve.
        gl_FragColor = vec4(c.rgb / c.a, 1.0);
        #include <colorspace_fragment>
        gl_FragColor = vec4(gl_FragColor.rgb * c.a, c.a);
      }`,
  });
}

/** Flat lines between two points: marks on the floor lie down, streaks in the air face the camera. */
function lineMaterial(clock: THREE.IUniform<number>): THREE.Material {
  return new THREE.ShaderMaterial({
    uniforms: { uTime: clock },
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
    vertexShader: `
      attribute vec4 aStart; // first point and half width
      attribute vec4 aEnd;   // last point and strength
      attribute vec4 aTime;  // start time, life, 1 for a streak, seed
      uniform float uTime;
      varying vec2 vLine;
      varying float vStrength, vTaper;
      void main() {
        float k = (uTime - aTime.x) / aTime.y;
        vTaper = aTime.z;
        vStrength = aEnd.w * (vTaper > 0.5 ? 1.0 - k * k : 1.0 - smoothstep(0.25, 1.0, k));
        // The front of a streak catches up with its tail.
        vec3 from = mix(aStart.xyz, aEnd.xyz, vTaper * k * 0.6);
        vec3 along = aEnd.xyz - from;
        vLine = position.xy;
        vec3 p = mix(from, aEnd.xyz, position.x * 0.5 + 0.5);
        vec3 look = vTaper > 0.5 ? cameraPosition - p : vec3(0.0, 1.0, 0.0);
        p += normalize(cross(along, look) + vec3(1e-5)) * position.y * aStart.w;
        gl_Position = k < 0.0 || k >= 1.0 ? vec4(2.0, 2.0, 2.0, 1.0) : projectionMatrix * viewMatrix * vec4(p, 1.0);
      }`,
    fragmentShader: `
      varying vec2 vLine;
      varying float vStrength, vTaper;
      void main() {
        float x = vLine.x * 0.5 + 0.5;
        float wide = mix(1.0, smoothstep(0.0, 0.12, x) * (1.0 - x * 0.8) * step(x, 0.995), vTaper);
        float soft = fwidth(vLine.y);
        float a = 1.0 - smoothstep(wide - soft, wide + 0.01, abs(vLine.y));
        gl_FragColor = vec4(vec3(1.0), a * vStrength);
        #include <colorspace_fragment>
      }`,
  });
}
