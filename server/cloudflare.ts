/**
 * The same rooms on Cloudflare. Each room is one Durable Object, which runs near
 * the person who started it. The page in dist/ is served by Cloudflare itself.
 */
import { CODE_LENGTH, cleanCode, randomCode } from '../src/net/protocol';
import { type Conn, Room } from './room';
import { HELLO_MS, turnAway } from './rooms';

// Only what is used here, because Cloudflare's own types clash with the browser's.
interface CfSocket extends WebSocket {
  accept(): void;
}
declare const WebSocketPair: new () => { 0: WebSocket; 1: CfSocket };
interface Env {
  ROOMS: { idFromName(name: string): unknown; get(id: unknown): { fetch(url: string, init: RequestInit | Request): Promise<Response> } };
}

const TAKEN = 409;

export default {
  async fetch(request: Request, env: Env): Promise<Response> {
    const url = new URL(request.url);
    if (url.pathname !== '/play') return new Response('Not found', { status: 404 });
    if (request.headers.get('Upgrade') !== 'websocket') return new Response('This address is for the game', { status: 426 });
    const open = (code: string, fresh: boolean) =>
      env.ROOMS.get(env.ROOMS.idFromName(code)).fetch(`https://room/?code=${code}${fresh ? '&new' : ''}`, request);
    const wanted = url.searchParams.get('code') ?? '';
    // A code that can't exist still gets a proper answer through the socket.
    if (wanted !== 'new') return open(cleanCode(wanted) ?? 'X'.repeat(CODE_LENGTH + 1), false);
    for (let i = 0; i < 10; i++) {
      const response = await open(randomCode(), true);
      if (response.status !== TAKEN) return response;
    }
    return new Response('Busy', { status: 503 });
  },
};

export class RoomObject {
  private room: Room | null = null;

  async fetch(request: Request): Promise<Response> {
    const url = new URL(request.url);
    if (url.searchParams.has('new')) {
      if (this.room) return new Response('Taken', { status: TAKEN });
      this.room = new Room(url.searchParams.get('code')!, Date.now(), console.log);
      this.loop();
    }
    const pair = new WebSocketPair();
    const socket = pair[1];
    socket.accept();
    socket.binaryType = 'arraybuffer';
    const conn: Conn = {
      send: (data) => {
        try {
          socket.send(data as string | Uint8Array<ArrayBuffer>);
        } catch {
          // It closed a moment ago, and the close event tidies up.
        }
      },
      close: () => socket.close(1000),
    };
    const { room } = this;
    if (!room) turnAway(conn, 'no-room');
    else {
      setTimeout(() => room.knows(conn) || conn.close(), HELLO_MS);
      socket.addEventListener('message', (e) => room.message(conn, typeof e.data === 'string' ? e.data : new Uint8Array(e.data as ArrayBuffer), Date.now()));
      socket.addEventListener('close', () => {
        room.disconnect(conn, Date.now());
        socket.close(1000);
      });
      socket.addEventListener('error', () => room.disconnect(conn, Date.now()));
    }
    return new Response(null, { status: 101, webSocket: pair[0] } as ResponseInit);
  }

  private loop(): void {
    const room = this.room!;
    const now = Date.now();
    room.tick(now);
    // Stopping the timer lets Cloudflare put an empty room away.
    if (room.finished(now)) this.room = null;
    else setTimeout(() => this.loop(), room.running ? 5 : 250);
  }
}
