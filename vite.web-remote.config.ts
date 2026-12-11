/** Builds the script that lets the desktop UI run in a browser. */
import { resolve } from 'node:path';

import { defineConfig } from 'vite';

export default defineConfig({
  publicDir: false,
  define: {
    // The two Node globals the preload reads.
    'process.platform': JSON.stringify('linux'),
    'process.arch': JSON.stringify('x64'),
  },
  resolve: {
    alias: {
      electron: resolve(__dirname, 'src/features/web-remote/preload/electronShim.ts'),
      '@features': resolve(__dirname, 'src/features'),
      '@preload': resolve(__dirname, 'src/preload'),
      '@shared': resolve(__dirname, 'src/shared'),
      '@main': resolve(__dirname, 'src/main'),
    },
  },
  build: {
    outDir: 'out/renderer',
    emptyOutDir: false,
    // Vite's default targets are older than the syntax the preload uses.
    target: 'es2022',
    lib: {
      entry: resolve(__dirname, 'src/features/web-remote/preload/browserBridge.ts'),
      formats: ['iife'],
      name: 'agentTeamsWebRemote',
      fileName: () => 'web-remote-bridge.js',
    },
  },
});
