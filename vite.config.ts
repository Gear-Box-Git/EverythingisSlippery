import { createHash } from 'node:crypto';
import { readFileSync, readdirSync } from 'node:fs';
import { type Plugin, defineConfig } from 'vite';

/** Changes with anything that could make two computers disagree about a round. */
function simBuild(): string {
  const hash = createHash('sha256');
  for (const dir of ['src/sim', 'src/maps', 'src/modes']) {
    const files = readdirSync(dir, { recursive: true, withFileTypes: true }).filter((f) => f.isFile());
    for (const path of files.map((f) => `${f.parentPath}/${f.name}`).sort()) hash.update(path).update(readFileSync(path));
  }
  return hash.digest('hex').slice(0, 12);
}

/** Online play works while developing, with no second program to start. */
const rooms: Plugin = {
  name: 'rooms',
  apply: 'serve',
  async configureServer(server) {
    if (!server.httpServer || process.env.VITEST) return;
    const { attachRooms } = (await server.ssrLoadModule('/server/attach.ts')) as typeof import('./server/attach.ts');
    const { stop } = attachRooms(server.httpServer, console.log, true);
    server.httpServer.on('close', stop);
  },
};

// Relative paths, so the build runs from any folder or web address.
export default defineConfig({
  base: './',
  define: { __SIM_BUILD__: JSON.stringify(simBuild()) },
  build: { target: 'es2022', chunkSizeWarningLimit: 1500 },
  plugins: [rooms],
});
