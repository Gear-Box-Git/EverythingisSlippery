/** Finds rooms on the home network, so that a code is all that anyone has to type. */
import { createSocket } from 'node:dgram';
import { networkInterfaces } from 'node:os';

/** Where every copy of the game listens for others asking after a room. */
const ASK_PORT = 8788;
const GAME = 'everything-is-slippery';

export interface Host {
  address: string;
  port: number;
}

/** Answers other computers that ask for a room which is on this one. */
export function answerFor(hasRoom: (code: string) => boolean, gamePort: number, askPort = ASK_PORT): () => void {
  const socket = createSocket({ type: 'udp4', reuseAddr: true });
  // Without this port the game still works. Others just can't find rooms here by code.
  socket.on('error', (e) => console.warn(`Can't answer other computers: ${e.message}`));
  socket.on('message', (data, from) => {
    const code = read(data)?.code;
    if (typeof code !== 'string' || !hasRoom(code)) return;
    socket.send(JSON.stringify({ game: GAME, code, port: gamePort }), from.port, from.address);
  });
  socket.bind(askPort);
  return () => socket.close();
}

/** Asks every computer on the home network who has this room. Null when nobody answers. */
export function findRoom(code: string, askPort = ASK_PORT, patienceMs = 1500): Promise<Host | null> {
  return new Promise((done) => {
    const socket = createSocket('udp4');
    const timers: NodeJS.Timeout[] = [];
    const finish = (host: Host | null) => {
      timers.forEach(clearTimeout);
      socket.close();
      done(host);
    };
    socket.once('error', () => finish(null));
    socket.on('message', (data, from) => {
      const reply = read(data);
      const port = Number(reply?.port);
      if (reply?.code === code && port > 0 && port < 65536) finish({ address: from.address, port });
    });
    socket.bind(0, () => {
      socket.setBroadcast(true);
      const question = JSON.stringify({ game: GAME, code });
      // A lost packet is common on Wi-Fi, so ask a few times. One network failing must not stop the others.
      const ask = () => {
        for (const to of broadcasts()) socket.send(question, askPort, to, () => {});
      };
      ask();
      timers.push(setTimeout(ask, 250), setTimeout(ask, 700), setTimeout(() => finish(null), patienceMs));
    });
  });
}

function read(data: Buffer): { code?: unknown; port?: unknown } | null {
  try {
    const message = JSON.parse(data.toString()) as { game?: unknown; code?: unknown; port?: unknown } | null;
    return message?.game === GAME ? message : null;
  } catch {
    return null;
  }
}

function homeAddresses() {
  return Object.values(networkInterfaces())
    .flatMap((list) => list ?? [])
    .filter((a) => a.family === 'IPv4' && !a.internal);
}

/** The "everyone" address of each network. Windows sends 255.255.255.255 to only one of them. */
function broadcasts(): string[] {
  const each = homeAddresses().map(({ address, netmask }) => {
    const mask = netmask.split('.').map(Number);
    return address
      .split('.')
      .map((part, i) => (Number(part) & mask[i]) | (~mask[i] & 255))
      .join('.');
  });
  return [...new Set([...each, '255.255.255.255'])];
}

/** This computer's address for the others, or null when it is on no network. */
export function homeAddress(): Promise<string | null> {
  const known = homeAddresses().map((a) => a.address);
  return new Promise((done) => {
    // Connecting a UDP socket sends nothing. It only picks the network card in use, which
    // skips the ones that virtual machines add. The address is one reserved for examples.
    const socket = createSocket('udp4');
    const finish = (address: string | null) => {
      socket.close();
      done(address && known.includes(address) ? address : (known.find((a) => a.startsWith('192.168.')) ?? known[0] ?? null));
    };
    socket.once('error', () => finish(null));
    socket.connect(9, '192.0.2.1', () => finish(socket.address().address));
  });
}
