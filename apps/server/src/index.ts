import { existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { buildApp } from './app.js';
import { createDefaultRegistry } from './registry.js';

// npm runs workspace scripts from apps/server, while .env lives at the repository root.
const envFile = fileURLToPath(new URL('../../../.env', import.meta.url));
if (existsSync(envFile)) process.loadEnvFile(envFile);

const app = await buildApp({ registry: createDefaultRegistry(), logger: true });

for (const signal of ['SIGINT', 'SIGTERM'] as const) {
  process.once(signal, () => {
    app.close().then(
      () => process.exit(0),
      (err) => {
        app.log.error({ err }, 'Shutdown failed');
        process.exit(1);
      },
    );
  });
}

await app.listen({ port: app.ctx.config.port, host: app.ctx.config.host });
