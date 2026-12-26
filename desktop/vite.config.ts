import { defineConfig } from 'vite';

/** Packs the app's own program, with everything it needs, into one file. */
export default defineConfig({
  publicDir: false,
  ssr: { noExternal: true, external: ['electron'], target: 'node' },
  build: {
    ssr: 'desktop/main.ts',
    outDir: 'dist-desktop',
    target: 'node22',
    // ws looks for these two only to go faster.
    rolldownOptions: { external: ['electron', 'bufferutil', 'utf-8-validate'] },
  },
});
