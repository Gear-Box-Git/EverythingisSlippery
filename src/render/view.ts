import * as THREE from 'three';
import type { Seen } from '../game/registry';
import type { GameMap } from '../maps/map';
import { type Forecast, forecast } from '../sim/predict';
import { Surface, TICK_RATE } from '../sim/tuning';
import { AIR, type Body, type World } from '../sim/world';
import { Character } from './character';
import { Effects } from './effects';
import { LOOKS, OUTFIT_FOR, type Outfit } from './looks';
import { modelFor } from './props';
import { type Room, buildRoom } from './rooms';
import { SlideLine } from './slideLine';
import { SpillView } from './spills';
import { type Box, Stage } from './stage';

const SPILL_COLOUR: Record<number, number> = {
  [Surface.Butter]: 0xffc61a,
  [Surface.Suds]: 0xf6e6ff,
  [Surface.Honey]: 0xe07a00,
};

/** Draws a world. It reads the simulation and never changes it. */
export class GameView {
  readonly stage: Stage;
  private readonly models: (THREE.Object3D | null)[] = [];
  private readonly characters: Character[] = [];
  private readonly lines: SlideLine[] = [];
  private readonly forecasts: (Forecast | null)[] = [];
  /** Puffs and splashes, for a mode to add its own. */
  readonly effects = new Effects();
  private readonly spills: SpillView;
  private before: Seen[] = [];
  private nextForecast = 0;
  private time = 0;
  private blend = 1;
  private readonly room: Room;
  private readonly outfit: Outfit;

  /** `looks` says which of LOOKS each player chose. Left out, player 1 is the first, and so on. */
  constructor(
    canvas: HTMLCanvasElement,
    map: GameMap,
    w: World,
    private readonly looks: readonly number[] = LOOKS.map((_, i) => i),
  ) {
    this.room = buildRoom(map.theme, map.width, map.depth);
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
        if (e.speed > 1.6) this.effects.burst(e.x, e.z + 0.5, e.y, Math.min(9, 2 + e.speed), e.speed * 0.45, 0xffffff, 0.06);
      } else if (e.type === 'shove') {
        this.characters[e.player]?.thrust();
        this.effects.burst(e.x, 0.75, e.y, 3 + e.notch * 2, 1 + e.notch * 0.5, 0xffffff, 0.055);
      } else if (e.type === 'throw' || e.type === 'sock' || e.type === 'whiff') this.characters[e.player]?.thrust();
      else if (e.type === 'flop' || e.type === 'knock') this.characters[e.player]?.jolt(3);
      else if (e.type === 'spray') {
        const p = w.players[e.player];
        const b = w.bodies[p.body];
        const dx = Math.cos(p.facing);
        const dy = Math.sin(p.facing);
        this.effects.foam(b.x + dx * 0.65, b.z + 0.8, b.y + dy * 0.65, dx, dy, 1 / TICK_RATE);
      } else if (e.type === 'spill') this.effects.burst(e.x, 0.15, e.y, 22, 2.4, SPILL_COLOUR[e.surface], 0.09, 3);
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
        const model = modelFor(b);
        this.models[b.id] = model;
        if (model) this.stage.scene.add(model);
      }
      const model = this.models[b.id];
      if (!model) continue;
      model.visible = b.alive;
      const s = at(b);
      model.position.set(s.x, s.z, s.y);
      model.rotation.y = -(b.heldBy >= 0 ? b.angle : s.angle);
      model.userData.animate?.(this.time, dt, Math.hypot(b.vx, b.vy));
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
      const f = this.forecasts[i] ?? null;
      const other = f?.other ? w.bodies[f.other.body] : undefined;
      const o = other ? at(other) : s;
      this.lines[i].update(f, s.x, s.y, o.x, o.y, this.time, active(i) && b.alive);
    });

    this.stage.follow(focus ?? this.everyone(w, at), dt);
    this.spills.update(w.floor);
    this.effects.update(dt);
    this.stage.render();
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
