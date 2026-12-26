/** The game server inside the app. Rooms that are on another computer are passed through to it. */
import { EventEmitter } from 'node:events';
import { type IncomingMessage, createServer } from 'node:http';
import { type AddressInfo, connect } from 'node:net';
import type { Duplex } from 'node:stream';
import { attachRooms } from '../server/attach';
import { serveFiles } from '../server/files';
import { cleanCode } from '../src/net/protocol';
import { type Host, answerFor, findRoom } from './network';

/** Settings are kept for each address, so the port should be the same every time. */
const PORT = 8787;
/** Marks a connection that another copy of the game passed on, so it is never passed on again. */
const PASSED = 'x-slippery-passed';

export interface GameServer {
  port: number;
  stop(): void;
}

export async function startServer(folder: string, { port = PORT, askPort = undefined as number | undefined } = {}): Promise<GameServer> {
  const server = createServer(serveFiles(folder));
  const here = new EventEmitter();
  const { rooms, stop } = attachRooms(here);
  const hasRoom = (code: string) => typeof rooms.find(code, performance.now()) !== 'string';

  server.on('upgrade', async (request: IncomingMessage, socket: Duplex, head: Buffer) => {
    socket.on('error', () => socket.destroy());
    const url = new URL(request.url ?? '/', 'http://host');
    if (url.pathname !== '/play') return socket.destroy();
    const typed = url.searchParams.get('code') ?? '';
    const code = cleanCode(typed);
    if (typed !== 'new' && code && !hasRoom(code) && !request.headers[PASSED]) {
      const host = await findRoom(code, askPort);
      if (socket.destroyed) return;
      if (host) return passOn(host, request, socket, head);
    }
    here.emit('upgrade', request, socket, head);
  });

  const listen = (p: number) =>
    new Promise<void>((done, fail) => {
      server.once('error', fail);
      server.listen(p, () => {
        server.off('error', fail);
        done();
      });
    });
  // Something else may have the port. Any other will do for this once.
  await listen(port).catch(() => listen(0));
  const used = (server.address() as AddressInfo).port;
  const quiet = answerFor(hasRoom, used, askPort);
  return {
    port: used,
    stop() {
      quiet();
      stop();
      server.close();
      server.closeAllConnections();
    },
  };
}

function passOn(host: Host, request: IncomingMessage, socket: Duplex, head: Buffer): void {
  const there = connect({ host: host.address, port: host.port, noDelay: true, timeout: 4000 });
  request.socket.setNoDelay(true);
  const end = () => {
    there.destroy();
    socket.destroy();
  };
  there.on('timeout', end).on('error', end).on('close', end);
  socket.on('close', end);
  there.on('connect', () => {
    there.setTimeout(0);
    const { rawHeaders } = request;
    let hello = `GET ${request.url} HTTP/1.1\r\n${PASSED}: 1\r\n`;
    for (let i = 0; i < rawHeaders.length; i += 2) hello += `${rawHeaders[i]}: ${rawHeaders[i + 1]}\r\n`;
    there.write(`${hello}\r\n`);
    there.write(head);
    socket.pipe(there).pipe(socket);
  });
}
