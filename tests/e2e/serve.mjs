import { existsSync, rmSync } from 'node:fs';

if (!existsSync('apps/server/dist/index.js') || !existsSync('apps/web/dist/index.html')) {
  throw new Error('Run npm.cmd run build before running the Playwright suite.');
}

// Only clean the isolated test database, even if the caller has a custom SQLITE_PATH.
process.env.SQLITE_PATH = './test-results/e2e.db';
for (const suffix of ['', '-wal', '-shm', '-journal']) {
  rmSync(process.env.SQLITE_PATH + suffix, { force: true });
}
await import('../../apps/server/dist/index.js');
