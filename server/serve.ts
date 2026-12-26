import { createReadStream, existsSync, statSync } from 'node:fs';
import { type IncomingMessage, type ServerResponse, createServer } from 'node:http';
import type { AddressInfo } from 'node:net';
import { networkInterfaces } from 'node:os';
import { extname, join, normalize, resolve, sep } from 'node:path';
import { attachRooms } from './attach';
import type { Rooms } from './rooms';

const TYPES: Record<string, string> = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.webp': 'image/webp',
  '.woff2': 'font/woff2',
  '.woff': 'font/woff',
  '.mp3': 'audio/mpeg',
  '.ogg': 'audio/ogg',
  '.wav': 'audio/wav',
  '.glb': 'model/gltf-binary',
};

/** Hands out the built game. */
export function serveFiles(folder: string): (request: IncomingMessage, response: ServerResponse) => void {
  const root = resolve(folder);
  return (request, response) => {
    let path: string;
    try {
      path = decodeURIComponent(new URL(request.url ?? '/', 'http://host').pathname);
    } catch {
      response.writeHead(400).end();
      return;
    }
    let file = normalize(join(root, path));
    if (file !== root && !file.startsWith(root + sep)) {
      response.writeHead(403).end();
      return;
    }
    if (existsSync(file) && statSync(file).isDirectory()) file = join(file, 'index.html');
    if (!existsSync(file)) {
      response.writeHead(404).end('Not found');
      return;
    }
    response.writeHead(200, {
      'Content-Type': TYPES[extname(file)] ?? 'application/octet-stream',
      // Files in assets/ have a fingerprint in their name, so they never change.
      'Cache-Control': path.startsWith('/assets/') ? 'public, max-age=31536000, immutable' : 'no-cache',
    });
    if (request.method === 'HEAD') response.end();
    else createReadStream(file).pipe(response);
  };
}

export interface Served {
  port: number;
  rooms: Rooms;
  /** What people on the same network can open to join, best first. */
  addresses: string[];
  stop(): void;
}

/** This computer's addresses on the home network. */
export function homeAddresses(port: number): string[] {
  const found: { address: string; rank: number }[] = [];
  for (const [name, list] of Object.entries(networkInterfaces())) {
    for (const a of list ?? []) {
      if (a.family !== 'IPv4' || a.internal || a.address.startsWith('169.254.')) continue;
      // Home routers give out 192.168 addresses. Virtual machines and VPNs have others that lead nowhere.
      const virtual = /docker|veth|br-|vEthernet|virtual|vmnet|tun|tap|tailscale|zerotier|wsl/i.test(name);
      found.push({ address: a.address, rank: (virtual ? 10 : 0) + (a.address.startsWith('192.168.') ? 0 : a.address.startsWith('10.') ? 1 : 2) });
    }
  }
  return found.sort((a, b) => a.rank - b.rank).map((f) => `http://${f.address}:${port}`);
}

/**
 * The whole game in one program: it hands out the page and runs the rooms, for this
 * computer and any other on the same network. Rejects when the port is taken.
 */
export function serveGame({ port = 8787, folder = 'dist' } = {}): Promise<Served> {
  const files = serveFiles(folder);
  const server = createServer((request, response) => {
    if (request.url === '/where') {
      response.writeHead(200, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' }).end(JSON.stringify(homeAddresses(port)));
    } else files(request, response);
  });
  const { rooms, stop } = attachRooms(server);
  return new Promise((done, fail) => {
    server.once('error', fail);
    server.listen(port, () => {
      // Port 0 asks for any free one.
      port = (server.address() as AddressInfo).port;
      done({
        port,
        rooms,
        addresses: homeAddresses(port),
        stop() {
          stop();
          server.close();
        },
      });
    });
  });
}
