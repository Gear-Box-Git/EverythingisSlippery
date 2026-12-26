import type { EventEmitter } from 'node:events';
import type { IncomingMessage } from 'node:http';
import { performance } from 'node:perf_hooks';
import type { Duplex } from 'node:stream';
import { WebSocketServer } from 'ws';
import { type Conn } from './room';
import { Rooms, turnAway } from './rooms';

const MAX_CONNECTIONS = 2000;

/** Adds online play at /play to a web server. */
export function attachRooms(server: Pick<EventEmitter, 'on'>, log: (line: string) => void = console.log): { rooms: Rooms; stop(): void } {
  const rooms = new Rooms(300, log);
  const sockets = new WebSocketServer({ noServer: true, maxPayload: 64 * 1024 });
  const now = () => performance.now();

  server.on('upgrade', (request: IncomingMessage, socket: Duplex, head: Buffer) => {
    const url = new URL(request.url ?? '/', 'http://host');
    // Vite's own live reload shares this server while developing.
    if (url.pathname !== '/play') return;
    if (sockets.clients.size >= MAX_CONNECTIONS) {
      socket.destroy();
      return;
    }
    sockets.handleUpgrade(request, socket, head, (ws) => {
      request.socket.setNoDelay(true);
      const conn: Conn = {
        send: (data) => {
          // Someone whose connection is stuck comes back with a new one and gets what they missed.
          if (ws.bufferedAmount > 512 * 1024) ws.terminate();
          else if (ws.readyState === ws.OPEN) ws.send(data);
        },
        close: () => ws.close(),
      };
      const room = rooms.find(url.searchParams.get('code') ?? '', now());
      if (typeof room === 'string') return turnAway(conn, room);
      ws.on('message', (data: Buffer, binary) => room.message(conn, binary ? new Uint8Array(data) : data.toString(), now()));
      ws.on('close', () => room.disconnect(conn, now()));
      ws.on('error', () => ws.terminate());
    });
  });

  let timer: NodeJS.Timeout;
  const loop = () => {
    rooms.tick(now());
    timer = setTimeout(loop, rooms.running ? 4 : 100);
  };
  loop();
  return {
    rooms,
    stop() {
      clearTimeout(timer);
      for (const ws of sockets.clients) ws.terminate();
      sockets.close();
    },
  };
}
