import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    globalSetup: './test/global-setup.ts',
    setupFiles: './test/setup.ts',
    // Each worker gets its own database, so test files can run in parallel.
    pool: 'forks',
    poolOptions: { forks: { minForks: 1, maxForks: 4 } },
    testTimeout: 20_000,
    hookTimeout: 30_000,
  },
});
