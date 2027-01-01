import { fileURLToPath } from 'node:url';
import react from '@vitejs/plugin-react';
import { defineConfig } from 'vitest/config';

export default defineConfig({
  plugins: [react()],
  server: {
    port: 5173,
    proxy: {
      '/api': process.env.API_URL ?? 'http://localhost:4000',
      '/socket.io': { target: process.env.API_URL ?? 'http://localhost:4000', ws: true },
    },
  },
  test: {
    environment: 'jsdom', setupFiles: './src/test/setup.ts', css: false, testTimeout: 20_000,
    alias: { 'socket.io-client': fileURLToPath(new URL('./src/test/fake-socket.ts', import.meta.url)) },
    poolOptions: { forks: { minForks: 1, maxForks: 3 } },
  },
});
