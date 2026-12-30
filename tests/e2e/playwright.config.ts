import { availableParallelism } from 'node:os';
import { fileURLToPath } from 'node:url';
import { defineConfig } from '@playwright/test';

const baseURL = 'http://127.0.0.1:4173';

export default defineConfig({
  testDir: '.',
  outputDir: '../../test-results/playwright',
  timeout: 60_000,
  expect: { timeout: 10_000 },
  fullyParallel: true,
  workers: Math.min(4, Math.ceil(availableParallelism() / 2)),
  retries: 0,
  globalSetup: './audit-manifest.ts',
  // The audit is the longest test by far. Listed first, it does not hold up the end of the run.
  projects: [
    // Each of its tests lays out a whole game by hand and takes up to thirty pictures.
    { name: 'visual-audit', testMatch: 'visual-audit.spec.ts', timeout: 150_000 },
    { name: 'chromium', testIgnore: 'visual-audit.spec.ts' },
  ],
  use: {
    browserName: 'chromium',
    baseURL,
    viewport: { width: 1440, height: 900 },
    actionTimeout: 10_000,
    screenshot: 'only-on-failure',
    trace: 'retain-on-failure',
  },
  webServer: {
    cwd: fileURLToPath(new URL('../../', import.meta.url)),
    command: 'node tests/e2e/serve.mjs',
    url: `${baseURL}/api/health`,
    reuseExistingServer: false,
    env: {
      HOST: '127.0.0.1',
      PORT: '4173',
      APP_ORIGIN: baseURL,
      SERVER_ORIGIN: baseURL,
      SESSION_SECRET: 'e2e-test-secret-0123456789',
      DB_DIALECT: 'sqlite',
      GOOGLE_CLIENT_ID: '',
      GOOGLE_CLIENT_SECRET: '',
      GOOGLE_CALLBACK_URL: '',
    },
  },
});
