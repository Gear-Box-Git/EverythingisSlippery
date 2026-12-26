import WebSocket from 'ws';
import { afterEach, expect, it } from 'vitest';
import { PROTOCOL } from '../src/net/protocol';
import { type GameServer, startServer } from '../desktop/server';

const ASK = 28788;
const HELLO = { t: 'hello', protocol: PROTOCOL, build: 'test', seats: [{ name: 'Ada' }] };
const running: { stop(): void }[] = [];
afterEach(() => running.splice(0).forEach((s) => s.stop()));

const start = async (): Promise<GameServer> => {
  const s = await startServer('public', { port: 0, askPort: ASK });
  running.push(s);
  return s;
};
/** Connects and gives the first message. */
const enter = (server: GameServer, code: string): Promise<string> =>
  new Promise((done, fail) => {
    const ws = new WebSocket(`ws://localhost:${server.port}/play?code=${code}`);
    running.push({ stop: () => ws.terminate() });
    ws.once('error', fail);
    ws.on('open', () => ws.send(JSON.stringify(HELLO)));
    ws.once('message', (data) => done(data.toString()));
  });

it('joins a room on another computer with only its code', async () => {
  const [host, guest] = [await start(), await start()];
  const { code } = JSON.parse(await enter(host, 'new'));
  const welcome = JSON.parse(await enter(guest, code));
  expect(welcome).toMatchObject({ t: 'welcome', code, member: 2 });
});

it('says so when nobody at home has the room', async () => {
  const server = await start();
  expect(JSON.parse(await enter(server, 'BCDF'))).toEqual({ t: 'refused', why: 'no-room' });
});

it('hands out the game', async () => {
  const server = await start();
  const reply = await fetch(`http://localhost:${server.port}/audio/`);
  expect(reply.status).toBe(404);
  expect((await fetch(`http://localhost:${server.port}/%2e%2e%2fpackage.json`)).status).not.toBe(200);
});
