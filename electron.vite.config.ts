import path from 'node:path';
import { defineConfig } from 'electron-vite';
import react from '@vitejs/plugin-react';

export default defineConfig({
  main: {
    build: {
      outDir: 'out/main',
      lib: { entry: path.resolve('electron/main/index.ts') },
      rollupOptions: {
        external: ['better-sqlite3-multiple-ciphers', '@node-rs/argon2'],
      },
    },
  },
  preload: {
    build: {
      outDir: 'out/preload',
      lib: {
        entry: path.resolve('electron/preload/index.ts'),
        formats: ['cjs'],
        fileName: () => 'index.cjs',
      },
    },
  },
  renderer: {
    root: '.',
    build: {
      outDir: 'out/renderer',
      rollupOptions: { input: path.resolve('index.html') },
    },
    resolve: {
      alias: {
        '@': path.resolve('src'),
        '@shared': path.resolve('shared'),
      },
    },
    plugins: [react()],
  },
});
