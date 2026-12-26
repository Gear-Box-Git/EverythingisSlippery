/** `npm start`: host the game from this computer. */
import { serveGame } from './serve';

const wanted = Number(process.env.PORT ?? 8787);
try {
  const { port, addresses } = await serveGame({ port: wanted, folder: process.env.GAME_FOLDER });
  console.log(`
  Everything Is Slippery is running.

  On this computer, open   http://localhost:${port}
${addresses.length ? `  On another computer      ${addresses.slice(0, 3).join('\n                           ')}` : '  This computer is not on a network, so nobody else can join.'}

  Both have to be on the same home network. If the other computer can't open it,
  let Node through this computer's firewall. Press Ctrl+C to stop.
`);
} catch (e) {
  if ((e as NodeJS.ErrnoException).code !== 'EADDRINUSE') throw e;
  console.error(`Something is already using port ${wanted}. The game may be running in another window. Or try PORT=8788.`);
  process.exit(1);
}
