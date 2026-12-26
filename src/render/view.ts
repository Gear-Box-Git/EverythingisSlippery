import * as THREE from 'three';
import type { Seen } from '../game/registry';
import type { GameMap, Theme } from '../maps/map';
import type { Kind } from '../sim/kinds';
import { surfaceUnder } from '../sim/moves';
import { type Forecast, forecast } from '../sim/predict';
import { DT, Surface } from '../sim/tuning';
import { AIR, type Body, type Player, Pose, type World } from '../sim/world';
import { Character } from './character';
import { Effects } from './effects';
import { LOOKS, OUTFIT_FOR, type Outfit } from './looks';
import { modelFor } from './props';
import { type Room, buildRoom } from './rooms';
import { SlideLine } from './slideLine';
import { SpillView } from './spills';
import { type Box, Stage } from './stage';

/** What breaks into crumbs when it lands hard. */
const CRUMBLY: Partial<Record<Kind, number>> = { burger: 0xe8963a, cake: 0xffa3c4, jelly: 0xe0123f, bread: 0xe2a45a, cereal: 0xf5b83d };

/** Draws a world. It reads the simulation and never changes it. */
export class GameView {
  readonly stage: Stage;
  private readonly models: (THREE.Object3D | null)[] = [];
  readonly characters: Character[] = [];
  private readonly lines: SlideLine[] = [];
  private readonly forecasts: (Forecast | null)[] = [];
  /** Puffs and splashes, for a mode to add its own. */
  readonly effects = new Effects();
  private readonly spills: SpillView;
  private before: Seen[] = [];
  private nextForecast = 0;
  private time = 0;
  private blend = 1;
  readonly room: Room;
  private readonly outfit: Outfit;
  private readonly theme: Theme;

  /** `looks` says which of LOOKS each player chose. Left out, player 1 is the first, and so on. */
  constructor(
    canvas: HTMLCanvasElement,
    map: GameMap,
    w: World,
    private readonly looks: readonly number[] = LOOKS.map((_, i) => i),
  ) {
    this.room = buildRoom(map.theme, map.width, map.depth);
    this.theme = map.theme;
    this.outfit = OUTFIT_FOR[map.theme];
    this.stage = new Stage(canvas, map.width, map.depth, this.room.light);
    this.spills = new SpillView(w.floor);
    this.stage.scene.background = new THREE.Color(this.room.background);
    this.stage.scene.add(this.room.object, this.spills.object, this.effects.object);
    this.remember(w);
  }

  /** The model of a body, once it has been drawn, for a mode that dresses it up. */
  modelOf(b: Body): THREE.Object3D | null {
    return this.models[b.id] ?? null;
  }

  /** Call just before each tick, so that drawing can blend between ticks. */
  remember(w: World): void {
    this.before = w.bodies.map(({ x, y, z, angle }) => ({ x, y, z, angle }));
  }

  /** Where a body is drawn: between where it was a tick ago and where it is now. */
  readonly seen = (b: Body): Seen => {
    const o = this.before[b.id] ?? b;
    const k = this.blend;
    return {
      x: o.x + (b.x - o.x) * k,
      y: o.y + (b.y - o.y) * k,
      z: o.z + (b.z - o.z) * k,
      angle: o.angle + (b.angle - o.angle) * k,
    };
  };

  /** Sets the blend before anything asks for `seen`. */
  blendTo(blend: number): void {
    this.blend = blend;
  }

  /** Call after each tick. */
  react(w: World): void {
    const who = (body: number) => w.players.findIndex((p) => p.body === body);
    for (const e of w.events) {
      if (e.type === 'bump') {
        for (const id of [e.a, e.b]) this.characters[who(id)]?.jolt(e.speed);
        if (e.speed > 3) this.effects.impact(e.x, e.z + 0.6, e.y, Math.min(1.6, e.speed / 4));
        else if (e.speed > 1.6) this.effects.puff(e.x, e.z + 0.5, e.y, 3 + Math.round(e.speed), 0.1);
      } else if (e.type === 'shove') {
        this.characters[e.player]?.thrust();
        this.effects.burst(e.x, 0.75, e.y, 3 + e.notch * 2, 1 + e.notch * 0.5, 0xffffff, 0.055);
      } else if (e.type === 'throw' || e.type === 'sock' || e.type === 'whiff') this.characters[e.player]?.thrust();
      else if (e.type === 'flop' || e.type === 'knock') this.characters[e.player]?.jolt(3);
      else if (e.type === 'climb') this.characters[e.player]?.hop();
      else if (e.type === 'land') {
        const b = w.bodies[e.body];
        const colour = CRUMBLY[b.kind];
        if (e.speed > 2 && colour !== undefined) this.effects.crumbs(b.x, b.z + 0.05, b.y, 8, colour);
        else if (e.speed > 2.5) this.effects.puff(b.x, b.z + 0.05, b.y, 4, 0.08);
      } else if (e.type === 'spray') {
        const p = w.players[e.player];
        const b = w.bodies[p.body];
        const dx = Math.cos(p.facing);
        const dy = Math.sin(p.facing);
        this.effects.foam(b.x + dx * 0.65, b.z + 0.8, b.y + dy * 0.65, dx, dy, DT);
      } else if (e.type === 'spill') {
        if (e.surface === Surface.Butter) this.effects.butterSplat(e.x, 0.1, e.y);
        else if (e.surface === Surface.Honey) this.effects.honeySplat(e.x, 0.1, e.y);
        else this.effects.bubbles(e.x, 0.2, e.y, 16, e.radius * 0.7);
      }
    }
  }

  /** `blend` runs from 0 (the tick before) to 1 (this tick). `active` says which players get a line. `focus` is a mode's own camera box. */
  draw(w: World, blend: number, dt: number, active: (player: number) => boolean, focus?: Box): void {
    this.time += dt;
    this.room.update?.(this.time, dt);
    this.blend = blend;
    const at = this.seen;

    for (const b of w.bodies) {
      if (this.models[b.id] === undefined) {
        const model = modelFor(b, this.theme);
        this.models[b.id] = model;
        if (model) this.stage.scene.add(model);
      }
      const model = this.models[b.id];
      if (!model) continue;
      model.visible = b.alive;
      const s = at(b);
      model.position.set(s.x, s.z, s.y);
      model.rotation.y = -(b.heldBy >= 0 ? b.angle : s.angle);
      // A chair with someone on it keeps its back behind them.
      const free = !(b.kind === 'officeChair' && w.players.some((p) => p.riding === b.id));
      model.userData.animate?.(this.time, dt, free ? Math.hypot(b.vx, b.vy) : 0);
      // Things in the air tumble a little, and land flat.
      const tip = b.support === AIR && b.heldBy < 0 && b.z > 0.12 ? Math.sin(this.time * 9 + b.id) * 0.5 : 0;
      model.rotation.x += (tip - model.rotation.x) * Math.min(1, dt * 14);
    }

    // The line is a look-ahead, so it stays true between refreshes. One player per frame is enough.
    if (w.players.length) {
      const i = this.nextForecast++ % w.players.length;
      this.refreshForecast(w, i, active(i));
    }

    w.players.forEach((p, i) => {
      if (!this.characters[i]) {
        const look = LOOKS[(this.looks[i] ?? i) % LOOKS.length];
        this.characters[i] = new Character(look, this.outfit);
        this.lines[i] = new SlideLine(look.colour);
        this.stage.scene.add(this.characters[i].object, this.lines[i].object);
      }
      const b = w.bodies[p.body];
      const s = at(b);
      this.characters[i].object.visible = b.alive;
      this.characters[i].setGrippySock(p.grippy > 0);
      this.characters[i].update(w, p, b, s.x, s.y, s.z, p.facing, dt, this.time);
      if (b.alive) this.trail(w, p, b, i, s, dt);
      const f = this.forecasts[i] ?? null;
      const other = f?.other ? w.bodies[f.other.body] : undefined;
      const o = other ? at(other) : s;
      this.lines[i].update(f, s.x, s.y, o.x, o.y, this.time, active(i) && b.alive);
    });

    this.stage.follow(focus ?? this.everyone(w, at), dt);
    this.spills.update(w.floor, this.time);
    this.effects.update(dt);
    this.stage.render();
  }

  /** What a player leaves behind: skid marks, streaks of air, drips and bubbles, and stars when they are dizzy. */
  private trail(w: World, p: Player, b: Body, i: number, s: Seen, dt: number): void {
    if (dt <= 0) return;
    const speed = Math.hypot(b.vx, b.vy);
    if (p.pose === Pose.Tumble) this.effects.dizzy(i, s.x, s.z + 0.85, s.y);
    if (speed > 3) this.effects.streaks(s.x, s.z, s.y, b.vx, b.vy, dt);
    if (p.riding >= 0) return;
    const under = surfaceUnder(w, b);
    if (under === Surface.Suds && speed > 0.6) this.effects.bubbleTrail(s.x, s.z + 0.2, s.y, dt);
    if (p.butter > 0 && speed > 0.6) this.effects.drip(s.x, s.z + 0.1, s.y, false, dt);
    if (under !== Surface.Wax || speed < 2.2 || p.pose !== Pose.Up) return;
    // One mark for each foot.
    for (const side of [-1, 1]) {
      const k = (side * 0.16) / speed;
      this.effects.skid(i * 2 + (side + 1) / 2, s.x - b.vy * k, s.y + b.vx * k, Math.min(1, (speed - 1.8) / 2));
    }
  }

  /** A box round every living player, with room to see where they are heading. */
  private everyone(w: World, at: (b: Body) => Seen): Box {
    const box = { x0: Infinity, y0: Infinity, x1: -Infinity, y1: -Infinity };
    for (const p of w.players) {
      const b = w.bodies[p.body];
      if (!b.alive) continue;
      const s = at(b);
      for (const [x, y] of [
        [s.x, s.y],
        [s.x + b.vx * 0.8, s.y + b.vy * 0.8],
      ]) {
        box.x0 = Math.min(box.x0, x - 2.2);
        box.x1 = Math.max(box.x1, x + 2.2);
        box.y0 = Math.min(box.y0, y - 1.8);
        box.y1 = Math.max(box.y1, y + 1.8);
      }
    }
    return box.x0 < box.x1 ? box : { x0: 0, y0: 0, x1: w.floor.width, y1: w.floor.depth };
  }

  private refreshForecast(w: World, i: number, wanted: boolean): void {
    const p = w.players[i];
    const b = w.bodies[p.body];
    const worthIt = wanted && b.alive && (p.charge >= 0 || Math.hypot(b.vx, b.vy) > 0.5);
    this.forecasts[i] = worthIt ? forecast(w, i) : null;
  }

  dispose(): void {
    this.stage.dispose();
  }
}
