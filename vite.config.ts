import { defineConfig } from 'vite';

// Relative paths, so the build runs from any folder or web address.
export default defineConfig({ base: './', build: { target: 'es2022', chunkSizeWarningLimit: 1500 } });
