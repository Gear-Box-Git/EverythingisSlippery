import { atan2, sin } from './math';
import { Surface } from './tuning';

/** Side of one floor cell, in metres. */
export const CELL = 0.125;

/** What covers the floor, cell by cell. Spills stay until something cleans them. */
export class Floor {
  readonly cols: number;
  readonly rows: number;
  /** Goes up whenever the floor changes, so the picture knows when to redraw. */
  version = 0;

  constructor(
    readonly width: number,
    readonly depth: number,
    readonly cells = new Uint8Array(Math.ceil(width / CELL) * Math.ceil(depth / CELL)),
  ) {
    this.cols = Math.ceil(width / CELL);
    this.rows = Math.ceil(depth / CELL);
  }

  clone(): Floor {
    const copy = new Floor(this.width, this.depth, this.cells.slice());
    copy.version = this.version;
    return copy;
  }

  at(x: number, y: number): Surface {
    const c = Math.floor(x / CELL);
    const r = Math.floor(y / CELL);
    if (c < 0 || r < 0 || c >= this.cols || r >= this.rows) return Surface.Wax;
    return this.cells[r * this.cols + c] as Surface;
  }

  /** Paints a round patch. With `onlyWax`, other spills are left alone. */
  paint(x: number, y: number, radius: number, surface: Surface, onlyWax = false): void {
    this.fill(x, y, radius, surface, onlyWax, () => radius);
  }

  /** Mops a round patch back to clean wax. */
  clean(x: number, y: number, radius: number): void {
    this.paint(x, y, radius, Surface.Wax);
  }

  /** Paints an uneven puddle. The same `seed` always gives the same outline. */
  splat(x: number, y: number, radius: number, surface: Surface, seed = 0): void {
    this.fill(x, y, radius * 1.35, surface, false, (dx, dy) => {
      const a = atan2(dy, dx);
      return radius * (1 + 0.16 * sin(3 * a + seed) + 0.1 * sin(5 * a + seed * 2.3));
    });
  }

  private fill(
    x: number,
    y: number,
    reach: number,
    surface: Surface,
    onlyWax: boolean,
    edge: (dx: number, dy: number) => number,
  ): void {
    const c0 = Math.max(0, Math.floor((x - reach) / CELL));
    const c1 = Math.min(this.cols - 1, Math.floor((x + reach) / CELL));
    const r0 = Math.max(0, Math.floor((y - reach) / CELL));
    const r1 = Math.min(this.rows - 1, Math.floor((y + reach) / CELL));
    let changed = false;
    for (let r = r0; r <= r1; r++) {
      for (let c = c0; c <= c1; c++) {
        const i = r * this.cols + c;
        const old = this.cells[i];
        if (old === surface || (onlyWax && old !== Surface.Wax)) continue;
        const dx = (c + 0.5) * CELL - x;
        const dy = (r + 0.5) * CELL - y;
        const e = edge(dx, dy);
        if (dx * dx + dy * dy > e * e) continue;
        this.cells[i] = surface;
        changed = true;
      }
    }
    if (changed) this.version++;
  }
}
