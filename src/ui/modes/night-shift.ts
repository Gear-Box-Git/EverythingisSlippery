import './night-shift.css';
import * as THREE from 'three';
import type { ModeEntry, ModeShow, Seen, ShowContext } from '../../game/registry';
import { BEAMS, WINDOW } from '../../maps/museum';
import { beamLit, gateChange, nightShift } from '../../modes/night-shift';
import { type NightState, Mood, state, ticks } from '../../modes/night-shift/state';
import { ALARM, GUARD, PULL } from '../../modes/night-shift/tuning';
import { Character } from '../../render/character';
import { Effects } from '../../render/effects';
import { LOOKS } from '../../render/looks';
import { canvasTexture, gloss, mesh, metal } from '../../render/materials';
import { type Body, type Player, Pose, type World } from '../../sim/world';

const PINK = 0xff3d78;
const TEAL = 0x2fe0cf;
const GUARD_LOOK = LOOKS.find((l) => l.name === 'Blue')!;

/** Light that adds to whatever is behind it. */
const glow = (color: number, opacity = 1) =>
  new THREE.MeshBasicMaterial({ color, transparent: true, opacity, blending: THREE.AdditiveBlending, depthWrite: false });

// --- Lasers ----------------------------------------------------------------

class Lasers {
  readonly object = new THREE.Group();
  private readonly rows = BEAMS.map((b) => {
    const heights = b.type === 'high' ? [0.85] : [0.25, 0.55, 0.85];
    const length = b.to - b.from;
    const middle = (b.from + b.to) / 2;
    const core = new THREE.MeshBasicMaterial({ color: 0xffc4d6, transparent: true, depthWrite: false });
    // Plain paint, not added light, or the beams would turn white over the pale tiles.
    const halo = new THREE.MeshBasicMaterial({ color: PINK, transparent: true, depthWrite: false });
    const pool = halo.clone();
    const lens = new THREE.MeshBasicMaterial({ color: PINK });
    const lit = new THREE.Group();
    const all = new THREE.Group();
    for (const h of heights) {
      const ray = (r: number, m: THREE.Material) => {
        const g = new THREE.CylinderGeometry(r, r, length, 8);
        g.rotateX(Math.PI / 2);
        lit.add(mesh(g, m, b.x, h, middle, false));
      };
      ray(0.04, halo);
      ray(0.014, core);
      for (const end of [b.from, b.to]) {
        const inward = end === b.from ? 1 : -1;
        all.add(
          mesh(new THREE.BoxGeometry(0.13, 0.13, 0.09), gloss(0x17121f), b.x, h, end),
          mesh(new THREE.SphereGeometry(0.035, 12, 8), lens, b.x, h, end + inward * 0.05, false),
        );
      }
    }
    const strip = mesh(new THREE.PlaneGeometry(b.type === 'high' ? 0.16 : 0.34, length), pool, b.x, 0.012, middle, false);
    strip.rotation.x = -Math.PI / 2;
    lit.add(strip);
    all.add(lit);
    this.object.add(all);
    return { beam: b, lit, all, core, halo, pool, lens, flash: 0 };
  });

  /** Lights up the beam that somebody has just broken. */
  hit(x: number, y: number): void {
    for (const r of this.rows) if (r.beam.x === x && y >= r.beam.from && y <= r.beam.to) r.flash = 1;
  }

  draw(s: NightState, time: number, dt: number): void {
    for (const r of this.rows) {
      const here = s.t >= ticks(r.beam.start);
      const on = beamLit(s, r.beam);
      const soon = r.beam.type === 'gate' && here && !s.lockdown ? gateChange(s, r.beam) : 9;
      r.flash = Math.max(0, r.flash - dt * 2.5);
      // A gate warms up with a flicker, so nobody is caught without warning.
      const warming = !on && here && soon < 0.8;
      const power = on ? 1 : warming ? 0.12 + 0.16 * (Math.sin(time * 42) > 0 ? 1 : 0) : 0;
      r.lit.visible = power > 0;
      r.core.opacity = power;
      r.halo.opacity = power * (0.6 + 0.08 * Math.sin(time * 7 + r.beam.phase)) + r.flash * 0.6;
      r.pool.opacity = power * 0.3 + r.flash * 0.5;
      r.lens.color.setHex(on ? PINK : warming ? 0xffb21c : here ? 0x3ddc84 : 0x3a3148);
    }
  }
}

// --- The way out -----------------------------------------------------------

function buildWindow(): { object: THREE.Group; blow(time: number): void } {
  const object = new THREE.Group();
  const middle = (WINDOW.from + WINDOW.to) / 2;
  const wide = WINDOW.to - WINDOW.from;
  const white = gloss(0xffffff, 0.4);
  const sky = canvasTexture(512, 512, (c) => {
    const g = c.createLinearGradient(0, 0, 0, 512);
    g.addColorStop(0, '#1b1c6b');
    g.addColorStop(1, '#7a5be0');
    c.fillStyle = g;
    c.fillRect(0, 0, 512, 512);
    c.fillStyle = '#fff4c9';
    c.beginPath();
    c.arc(340, 150, 62, 0, 7);
    c.fill();
    for (let i = 0; i < 26; i++) c.fillRect((i * 197) % 512, (i * 83) % 330, 5, 5);
    c.fillStyle = '#2a1d63';
    for (let i = 0; i < 9; i++) c.fillRect(i * 60 - 8, 390 - ((i * 71) % 90), 54, 300);
    c.fillStyle = '#ffd21f';
    for (let i = 0; i < 16; i++) c.fillRect(((i * 113) % 500) + 4, 420 + ((i * 37) % 80), 9, 11);
  });
  const frame = new THREE.Group();
  const pane = mesh(new THREE.PlaneGeometry(wide - 0.2, 1.75), new THREE.MeshBasicMaterial({ map: sky }), 0, 1.3, 0.03, false);
  frame.add(
    pane,
    mesh(new THREE.BoxGeometry(wide, 0.12, 0.12), white, 0, 2.22, 0.04),
    mesh(new THREE.BoxGeometry(wide + 0.2, 0.1, 0.34), white, 0, 0.4, 0.12),
    mesh(new THREE.BoxGeometry(0.12, 1.85, 0.12), white, -wide / 2 + 0.06, 1.3, 0.04),
    mesh(new THREE.BoxGeometry(0.12, 1.85, 0.12), white, wide / 2 - 0.06, 1.3, 0.04),
  );
  // The rope they climbed in by.
  const rope = new THREE.CatmullRomCurve3(
    [[0.7, 0.42, 0.3], [0.72, 0.2, 0.36], [0.62, 0.05, 0.5], [0.3, 0.04, 0.62], [0.45, 0.04, 0.85], [0.75, 0.04, 0.72]].map(
      ([x, y, z]) => new THREE.Vector3(x, y, z),
    ),
  );
  frame.add(mesh(new THREE.TubeGeometry(rope, 48, 0.03, 8), gloss(0xf2c98a, 0.8, 0)));
  frame.add(mesh(new THREE.TorusGeometry(0.07, 0.022, 8, 20), metal(0xf2b33a, 0.2), 0.7, 0.45, 0.26));

  const cloth = new THREE.MeshStandardMaterial({ color: PINK, roughness: 0.8, side: THREE.DoubleSide });
  const curtains = [-1, 1].map((side) => {
    const g = new THREE.PlaneGeometry(0.5, 1.95, 14, 14);
    g.translate(0, -0.975, 0);
    const m = mesh(g, cloth, side * (wide / 2 + 0.02), 2.32, 0.14);
    frame.add(m);
    return { g, rest: g.attributes.position.array.slice(), side };
  });
  frame.add(mesh(new THREE.CylinderGeometry(0.03, 0.03, wide + 0.7, 12).rotateZ(Math.PI / 2), metal(0xf2b33a, 0.2), 0, 2.34, 0.14));
  frame.position.set(0.02, 0, middle);
  frame.rotation.y = Math.PI / 2;
  object.add(frame);

  const mat = canvasTexture(512, 724, (c) => {
    c.strokeStyle = c.fillStyle = '#ffd21f';
    c.lineWidth = 20;
    c.setLineDash([46, 28]);
    c.strokeRect(16, 16, 480, 692);
    c.setLineDash([]);
    c.beginPath();
    for (const [x, y] of [[90, 362], [250, 222], [250, 312], [420, 312], [420, 412], [250, 412], [250, 502]]) c.lineTo(x, y);
    c.fill();
  });
  const paint = new THREE.MeshBasicMaterial({ map: mat, transparent: true, opacity: 0.85, depthWrite: false });
  const floor = mesh(new THREE.PlaneGeometry(WINDOW.depth, wide), paint, WINDOW.depth / 2, 0.008, middle, false);
  floor.rotation.x = -Math.PI / 2;
  floor.renderOrder = -1;
  object.add(floor);

  return {
    object,
    blow(time) {
      paint.opacity = 0.7 + 0.2 * Math.sin(time * 3);
      for (const { g, rest, side } of curtains) {
        const p = g.attributes.position;
        for (let i = 0; i < p.count; i++) {
          const x = rest[i * 3];
          const down = -rest[i * 3 + 1] / 1.95;
          p.setZ(i, 0.05 * Math.sin(x * 40) + down * down * (0.16 + 0.1 * Math.sin(time * 2.1 + x * 5 + side)));
          p.setX(i, x * (1 - down * 0.15) + side * down * 0.06);
        }
        p.needsUpdate = true;
        g.computeVertexNormals();
      }
    },
  };
}

// --- The guard -------------------------------------------------------------

function badge(text: string, back: string, ink: string): THREE.Sprite {
  const art = canvasTexture(128, 128, (c) => {
    c.fillStyle = '#17121f';
    c.beginPath();
    c.arc(64, 64, 60, 0, 7);
    c.fill();
    c.fillStyle = back;
    c.beginPath();
    c.arc(64, 64, 50, 0, 7);
    c.fill();
    c.fillStyle = ink;
    c.font = '72px "Bowlby One", Impact, sans-serif';
    c.textAlign = 'center';
    c.textBaseline = 'middle';
    c.fillText(text, 64, 69);
  });
  const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: art, depthTest: false }));
  s.scale.setScalar(0.5);
  s.renderOrder = 5;
  s.visible = false;
  return s;
}

class Guard {
  readonly object = new THREE.Group();
  private readonly body = new Character(GUARD_LOOK, 'guard');
  private readonly beam = glow(0xffe08a, 0.2);
  private readonly fans: THREE.Mesh[];
  private readonly asleep = badge('z', '#fff', '#17121f');
  private readonly spotted = badge('!', '#ff2f6d', '#fff');

  constructor() {
    // The light on the floor is exactly as far and as wide as he can see.
    this.fans = GUARD.sight.map((far, i) => {
      const half = Math.acos(GUARD.cone[i]);
      const g = new THREE.CircleGeometry(far, 48, -half, half * 2);
      const fade = new Float32Array(g.attributes.position.count * 3).fill(0.12);
      fade.fill(1, 0, 3);
      g.setAttribute('color', new THREE.BufferAttribute(fade, 3));
      g.rotateX(-Math.PI / 2);
      const m = mesh(g, this.beam, 0, 0.02, 0, false);
      this.object.add(m);
      return m;
    });
    this.beam.vertexColors = true;
    this.object.add(this.body.object, this.asleep, this.spotted);
  }

  draw(w: World, s: NightState, b: Body, at: Seen, dt: number, time: number): void {
    const pose =
      s.mood === Mood.Dive ? Pose.Flop : s.mood === Mood.Down ? Pose.Tumble : s.mood === Mood.GetUp ? Pose.GettingUp : Pose.Up;
    const actor: Player = {
      ...w.players[0],
      body: b.id,
      facing: s.guardFacing,
      charge: s.mood === Mood.Windup ? s.moodTicks : -1,
      pose,
      poseTicks: s.moodTicks,
      carrying: -1,
      gripping: -1,
      socks: 2,
      butter: s.guardButter,
    };
    this.body.update(w, actor, b, at.x, at.y, at.z, s.guardFacing, dt, time);
    const up = s.mood === Mood.Patrol || s.mood === Mood.Chase || s.mood === Mood.Windup;
    const hunting = s.prey >= 0;
    this.fans.forEach((f, i) => {
      f.visible = up && i === s.stage;
      f.position.set(at.x, 0.02, at.y);
      f.rotation.y = -s.guardFacing;
    });
    this.beam.color.setHex(hunting ? PINK : 0xffe08a);
    this.beam.opacity = hunting ? 0.34 + 0.08 * Math.sin(time * 14) : 0.24;
    this.asleep.visible = up && s.stage === 0 && !hunting;
    this.spotted.visible = up && hunting;
    for (const m of [this.asleep, this.spotted]) m.position.set(at.x, 1.72 + 0.05 * Math.sin(time * 4), at.y);
    this.spotted.scale.setScalar(s.mood === Mood.Windup ? 0.72 : 0.5);
  }
}

// --- The chain -------------------------------------------------------------

function ring(inner: number, outer: number, color: number): THREE.Mesh<THREE.RingGeometry, THREE.MeshBasicMaterial> {
  const g = new THREE.RingGeometry(inner, outer, 56);
  g.rotateX(-Math.PI / 2);
  const m = new THREE.Mesh(g, new THREE.MeshBasicMaterial({ color, transparent: true, depthWrite: false }));
  m.position.y = 0.016;
  return m;
}

class ChainMarks {
  readonly object = new THREE.Group();
  private readonly feet: THREE.Mesh[] = [];
  private readonly column = ring(0.5, 0.6, TEAL);
  private readonly reach = ring(PULL.reach - 0.05, PULL.reach, 0xffffff);
  private readonly progress = new THREE.Mesh(
    new THREE.BufferGeometry(),
    new THREE.MeshBasicMaterial({ color: TEAL, transparent: true, depthWrite: false, side: THREE.DoubleSide }),
  );
  private shown = -1;

  constructor() {
    this.object.add(this.column, this.reach, this.progress);
  }

  draw(w: World, s: NightState, seen: (b: Body) => Seen, time: number): void {
    const duck = w.bodies[s.duck];
    w.players.forEach((p, i) => {
      const m = (this.feet[i] ??= this.object.add(ring(0.42, 0.5, TEAL)).children.at(-1) as THREE.Mesh);
      m.visible = s.chain[i] > 0;
      const at = seen(w.bodies[p.body]);
      m.position.set(at.x, 0.016, at.y);
    });

    // Points out the column to start from: the one nearest the duck.
    let start: Body | null = null;
    if (s.mounted)
      for (const b of w.bodies) {
        if (b.kind !== 'pillar' || !b.alive) continue;
        if (!start || Math.hypot(b.x - duck.x, b.y - duck.y) < Math.hypot(start.x - duck.x, start.y - duck.y)) start = b;
      }
    this.column.visible = !!start;
    if (start) {
      this.column.position.set(start.x, 0.016, start.y);
      this.column.scale.setScalar(s.links ? 1 : 1.06 + 0.1 * Math.sin(time * 5));
    }

    this.reach.visible = s.mounted > 0;
    this.reach.position.set(duck.x, 0.016, duck.y);
    this.reach.material.opacity = 0.45 + 0.15 * Math.sin(time * 4);
    const done = s.mounted ? Math.min(1, s.pull / ticks(PULL.seconds)) : 0;
    this.progress.visible = done > 0;
    this.progress.position.set(duck.x, 0.02, duck.y);
    const step = Math.ceil(done * 40);
    if (done > 0 && step !== this.shown) {
      this.shown = step;
      this.progress.geometry.dispose();
      const g = new THREE.RingGeometry(PULL.reach - 0.17, PULL.reach + 0.01, 56, 1, Math.PI / 2, -(step / 40) * Math.PI * 2);
      this.progress.geometry = g.rotateX(-Math.PI / 2);
    }
  }
}

// --- Cards -----------------------------------------------------------------

const MOODS = ['quiet', 'stirring', 'awake'];

/** What the team should do next, and whether it is done with Grab. */
function advice(w: World, s: NightState): [string, boolean] {
  if (s.lockdown) return ['Lockdown! Get away from the guard', false];
  if (s.duckWait) return ['Got it! The next duck is on its way', false];
  if (!s.mounted) {
    const held = w.players.some((p) => p.carrying === s.duck);
    return held ? ['Let go and run for the window!', false] : ['Pick up the duck!', true];
  }
  if (s.pull > 0) return ['Hold tight, then stretch', true];
  if (w.players.some((p) => w.bodies[p.gripping]?.id === s.places[s.place])) return ['It won’t budge. Make a chain from a column', true];
  if (s.links === 0) return ['One thief: hold the ringed column', true];
  return s.links < s.need ? ['Now hold on to each other', true] : ['Stretch for the duck', true];
}

const NEWS: Record<string, string> = {
  'ns-sandwich': 'The guard dropped his sandwich, butter side down',
  'ns-gates': 'Every laser gate is on now',
  'ns-polisher': 'Runaway floor polisher!',
  'ns-lockdown': 'Lockdown! The duck is back on its plinth',
  'ns-returned': 'The guard put the duck back',
  'ns-snap': 'Somebody let go!',
  'ns-smash': 'Smash! That was worth 150',
};

class Cards {
  private readonly part: (name: string) => HTMLElement;
  private news = '';
  private newsFor = 0;
  private readonly shown = new Map<string, string>();

  constructor(
    root: HTMLElement,
    private readonly grab: string,
  ) {
    root.innerHTML = `
      <div class="ns-siren" data-ns="siren"></div>
      <div class="ns-left">
        <div class="card ns-card"><span class="big">Chain</span> <span data-ns="chain"></span><div class="ns-bar"><i data-ns="chainBar"></i></div></div>
        <div class="card ns-loot"><span class="big">Loot</span> <span data-ns="loot"></span> <span class="ns-stars" data-ns="stars"></span></div>
      </div>
      <div class="ns-right">
        <div class="card ns-card"><span class="big">Alarm</span> <span data-ns="alarm"></span><div class="ns-bar"><i data-ns="alarmBar"></i></div></div>
      </div>
      <div class="card yellow ns-hint" data-ns="hint" role="status"></div>`;
    this.part = (name) => root.querySelector<HTMLElement>(`[data-ns=${name}]`)!;
  }

  tell(text: string): void {
    this.news = text;
    this.newsFor = 2.6;
  }

  private set(name: string, value: string, how: (el: HTMLElement) => void): void {
    if (this.shown.get(name) === value) return;
    this.shown.set(name, value);
    how(this.part(name));
  }

  draw(w: World, s: NightState, dt: number, time: number): void {
    const text = (name: string, value: string) => this.set(name, value, (el) => (el.textContent = value));
    const bar = (name: string, share: number) => {
      const value = `${Math.round(Math.min(1, share) * 100)}%`;
      this.set(name, value, (el) => (el.style.width = value));
    };
    text('chain', `${s.links} of ${s.need}`);
    bar('chainBar', s.links / s.need);
    text('alarm', s.lockdown ? 'lockdown!' : MOODS[s.stage]);
    bar('alarmBar', s.lockdown ? 1 : s.alarm / ALARM.full);
    text('loot', `${s.loot}`);
    text('stars', '★'.repeat(s.stars) + '☆'.repeat(3 - s.stars));

    this.newsFor -= dt;
    this.part('hint').hidden = s.over > 0;
    const [tip, usesGrab] = advice(w, s);
    const isNews = this.newsFor > 0;
    this.set('hint', isNews ? `!${this.news}` : tip, (el) => {
      el.classList.toggle('ns-news', isNews);
      el.replaceChildren();
      if (!isNews && usesGrab) {
        const key = document.createElement('kbd');
        key.textContent = this.grab;
        el.append(key);
      }
      el.append(isNews ? this.news : tip);
    });
    this.part('siren').style.opacity = s.lockdown ? String(0.55 + 0.35 * Math.sin(time * 7)) : '0';
  }
}

// --- All together ----------------------------------------------------------

function show({ view, root, controls }: ShowContext): ModeShow {
  const scene = view.stage.scene;
  const lasers = new Lasers();
  const way = buildWindow();
  const guard = new Guard();
  const chain = new ChainMarks();
  const effects = new Effects();
  const siren = new THREE.PointLight(PINK, 0, 30, 1);
  siren.position.set(nightShift.map.width / 2, 4, nightShift.map.depth / 2);
  const parts = [lasers.object, way.object, guard.object, chain.object, effects.object, siren];
  scene.add(...parts);

  // Everyone may be on different controls. Then the move is named instead of the key.
  const grabs = new Set(controls.map((c) => c.grab));
  const cards = new Cards(root, grabs.size === 1 ? [...grabs][0] : 'Grab');
  let time = 0;
  const duckAt = new THREE.Vector3();

  /** The last thief in the chain stretches for the duck, a little before it is really within reach. */
  const stretch = (w: World, s: NightState, seen: (b: Body) => Seen): void => {
    const duck = w.bodies[s.duck];
    const d = seen(duck);
    duckAt.set(d.x, d.z + 0.25, d.y);
    const last = s.links > 0 ? s.chain.indexOf(s.links) : -1;
    view.characters.forEach((c, i) => {
      const b = w.bodies[w.players[i].body];
      const near = i === last && Math.hypot(b.x - duck.x, b.y - duck.y) < PULL.reach + 0.6;
      c.reachFor = s.mounted && !s.over && (i === s.puller || near) ? duckAt : null;
    });
  };

  return {
    react(w) {
      for (const e of w.events) {
        if (e.type !== 'cue') continue;
        if (NEWS[e.cue]) cards.tell(NEWS[e.cue]);
        const burst = (z: number, n: number, speed: number, colour: number, size = 0.07) => effects.burst(e.x, z, e.y, n, speed, colour, size);
        if (e.cue === 'ns-laser') {
          lasers.hit(e.x, e.y);
          burst(0.85, 12, 2.4, PINK);
        } else if (e.cue === 'ns-link') burst(0.7, 6, 1.2, TEAL);
        else if (e.cue === 'ns-loose' || e.cue === 'ns-duck') effects.pickup(e.x, 1.2, e.y);
        else if (e.cue === 'ns-snap') burst(0.8, 14, 2.6, 0xffffff);
        else if (e.cue === 'ns-smash') effects.crumbs(e.x, 0.3, e.y, 26, 0xf4f0ff);
        else if (e.cue === 'ns-caught' || e.cue === 'ns-guard-down') effects.impact(e.x, 0.8, e.y);
        else if (e.cue === 'ns-loot') {
          effects.confetti(e.x, 0.9, e.y, 50);
          const what = e.value === 500 ? 'The golden duck is out' : e.value === 200 ? 'A bust is out' : 'A vase is out';
          cards.tell(`${what}! +${e.value}`);
        } else if (e.cue === 'ns-sock') cards.tell('Bad night? One of you found the grippy sock');
      }
    },
    draw(w, dt, seen) {
      time += dt;
      const s = state(w);
      lasers.draw(s, time, dt);
      way.blow(time);
      stretch(w, s, seen);
      const g = w.bodies[s.guard];
      guard.draw(w, s, g, seen(g), dt, time);
      chain.draw(w, s, seen, time);
      const duck = w.bodies[s.duck];
      if (duck.alive) {
        const d = seen(duck);
        effects.sparkle(d.x, d.z + 0.3, d.y, 0.4, dt);
      }
      effects.update(dt);
      siren.intensity = s.lockdown ? 26 + 22 * Math.sin(time * 7) : 0;
      cards.draw(w, s, dt, time);
    },
    dispose() {
      scene.remove(...parts);
      root.replaceChildren();
    },
  };
}

export default { mode: nightShift, show } satisfies ModeEntry;
