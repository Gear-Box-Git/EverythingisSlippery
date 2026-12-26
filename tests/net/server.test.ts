import { type Server, createServer } from 'node:http';
import { type AddressInfo, type Socket, connect } from 'node:net';
import { afterEach, beforeEach, expect, it } from 'vitest';
import { attachRooms } from '../../server/attach';

let server: Server;
let stop: () => void;
beforeEach(async () => {
  server = createServer();
  stop = attachRooms(server, () => {}).stop;
  await new Promise<void>((r) => server.listen(0, '127.0.0.1', r));
});
afterEach(() => {
  stop();
  server.close();
});

const open = (path: string, then: (s: Socket) => void, extra: number[] = []) =>
  new Promise<void>((done) => {
    const s = connect((server.address() as AddressInfo).port, '127.0.0.1');
    s.on('error', () => {});
    s.on('close', () => done());
    const head = `GET ${path} HTTP/1.1\r\nHost: x\r\nUpgrade: websocket\r\nConnection: Upgrade\r\nSec-WebSocket-Key: dGhlIHNhbXBsZSBub25jZQ==\r\nSec-WebSocket-Version: 13\r\n\r\n`;
    s.write(Buffer.concat([Buffer.from(head), Buffer.from(extra)]));
    setTimeout(() => then(s), 100);
  });

// An error that nobody catches fails the whole run, as it would stop the whole server.
it.each([
  ['an address that isn’t one', '//', []],
  ['the wrong address', '/other', []],
  ['a wrong code and a broken frame', '/play?code=BCDF', [0xff, 0xff, 0, 0]],
  ['a new room and a broken frame', '/play?code=new', [0xff, 0xff, 0, 0]],
] as [string, string, number[]][])('survives %s', async (_, path, extra) => {
  await open(path, (s) => s.resetAndDestroy(), extra);
  await new Promise<void>((done) => {
    const ws = new WebSocket(`ws://127.0.0.1:${(server.address() as AddressInfo).port}/play?code=new`);
    ws.onopen = () => ws.send(JSON.stringify({ t: 'hello', protocol: 1, build: 'x', seats: [1] }));
    ws.onmessage = (e) => {
      expect(String(e.data)).toContain('welcome');
      ws.onmessage = null;
      ws.close();
      done();
    };
  });
});
