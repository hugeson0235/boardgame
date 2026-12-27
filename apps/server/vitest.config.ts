import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vitest/config';

const source = (path: string) => fileURLToPath(new URL(`../../packages/${path}`, import.meta.url));

export default defineConfig({
  // Test against workspace sources, so results never depend on stale package builds.
  resolve: {
    alias: {
      '@boardgame/platform-core': source('platform-core/src/index.ts'),
      '@boardgame/game-brass-birmingham': source('game-brass-birmingham/src/index.ts'),
    },
  },
  test: { include: ['test/**/*.test.ts'], testTimeout: 15_000 },
});
