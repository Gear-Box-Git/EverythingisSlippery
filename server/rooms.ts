import { type RefusalCode, cleanCode, randomCode } from '../src/net/protocol';
import { type Conn, Room } from './room';

/** Every room on one server. */
export class Rooms {
  private readonly rooms = new Map<string, Room>();
  private swept = 0;

  constructor(
    private readonly most = 1000,
    private readonly log: (line: string) => void = () => {},
  ) {}

  get size(): number {
    return this.rooms.size;
  }
  /** True when `tick` has to be called about 60 times a second. */
  get running(): boolean {
    for (const r of this.rooms.values()) if (r.running) return true;
    return false;
  }

  /** The room for a new connection: `new` makes one. */
  find(code: string, now: number): Room | RefusalCode {
    if (code !== 'new') return this.rooms.get(cleanCode(code) ?? '') ?? 'no-room';
    if (this.rooms.size >= this.most) return 'busy';
    let fresh = randomCode();
    while (this.rooms.has(fresh)) fresh = randomCode();
    const room = new Room(fresh, now, this.log);
    this.rooms.set(fresh, room);
    return room;
  }

  tick(now: number): void {
    for (const r of this.rooms.values()) {
      try {
        r.tick(now);
      } catch (e) {
        this.log(`room ${r.code}: ${e}`);
      }
    }
    if (now - this.swept < 5000) return;
    this.swept = now;
    for (const [code, r] of this.rooms) if (r.finished(now)) this.rooms.delete(code);
  }
}

/** A connection that hasn't said hello by now never will. */
export const HELLO_MS = 10_000;

export function turnAway(conn: Conn, why: RefusalCode): void {
  conn.send(JSON.stringify({ t: 'refused', why }));
  conn.close();
}
