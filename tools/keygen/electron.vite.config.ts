import path from 'node:path';
import { defineConfig } from 'electron-vite';

/**
 * Standalone key generator. Builds into tools/keygen/out so the main app's
 * `out/` directory is untouched; electron-builder reads the same config.
 */
export default defineConfig({
  main: {
    build: {
      outDir: path.resolve('tools/keygen/out/main'),
      lib: { entry: path.resolve('tools/keygen/main.ts') },
      rollupOptions: {
        external: ['better-sqlite3-multiple-ciphers'],
      },
    },
  },
  preload: {
    build: {
      outDir: path.resolve('tools/keygen/out/preload'),
      lib: {
        entry: path.resolve('tools/keygen/preload.ts'),
        formats: ['cjs'],
        fileName: () => 'index.cjs',
      },
    },
  },
  renderer: {
    root: path.resolve('tools/keygen/renderer'),
    build: {
      outDir: path.resolve('tools/keygen/out/renderer'),
      emptyOutDir: true,
      rollupOptions: { input: path.resolve('tools/keygen/renderer/index.html') },
    },
  },
});
