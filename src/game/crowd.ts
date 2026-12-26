import { Button, type Input, type World } from '../sim/world';

/** Keeps the characters busy behind the menus: they wind up, shove, flop and grab at random. */
export class Crowd {
  private readonly plans: { input: Input; left: number }[] = [];

  inputs(w: World): Input[] {
    return w.players.map((p, i) => {
      const plan = (this.plans[i] ??= { input: { x: 0, y: 0, buttons: 0 }, left: Math.random() * 90 });
      if (--plan.left <= 0) {
        const b = w.bodies[p.body];
        // Mostly towards the middle, or they would all end up along the walls.
        const home = Math.atan2(w.floor.depth / 2 - b.y, w.floor.width / 2 - b.x);
        const a = home + (Math.random() - 0.5) * 4.4;
        const luck = Math.random();
        const winding = plan.input.buttons !== Button.Shove && luck < 0.6;
        const buttons = winding ? Button.Shove : luck < 0.68 ? Button.Flop : luck < 0.8 ? Button.Grab : 0;
        plan.input = { x: Math.round(Math.cos(a) * 127), y: Math.round(Math.sin(a) * 127), buttons };
        plan.left = winding ? 12 + Math.random() * 30 : buttons === Button.Flop ? 4 : 30 + Math.random() * 60;
      }
      return plan.input;
    });
  }
}
