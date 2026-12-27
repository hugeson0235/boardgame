import { existsSync } from 'node:fs';
import { extname, join, resolve } from 'node:path';
import fastifyCookie from '@fastify/cookie';
import fastifyCors from '@fastify/cors';
import fastifyStatic from '@fastify/static';
import type { GameRegistry } from '@boardgame/platform-core';
import Fastify, { type FastifyInstance, type FastifyServerOptions } from 'fastify';
import { ZodError } from 'zod';
import { registerAuthRoutes } from './auth/routes.js';
import { createSessionService } from './auth/session.js';
import { loadConfig, type ServerConfigOverrides } from './config.js';
import type { AppContext } from './context.js';
import { openDatabase } from './db/client.js';
import { createRepositories } from './db/repositories.js';
import { AppError, toErrorBody } from './lib/errors.js';
import { registerMatchRoutes } from './matches/routes.js';
import { RoomManager } from './rooms/manager.js';
import { registerRoomRoutes } from './rooms/routes.js';
import { attachWebSocketServer } from './rooms/ws.js';

declare module 'fastify' {
  interface FastifyInstance {
    ctx: AppContext;
  }
}

export interface BuildAppOptions {
  config?: ServerConfigOverrides;
  registry: GameRegistry;
  /** Shortcut for `config.sqlitePath`; use ':memory:' in tests. */
  sqlitePath?: string;
  /** Used for Google OAuth calls. */
  fetchImpl?: typeof fetch;
  logger?: FastifyServerOptions['logger'];
}

export async function buildApp(options: BuildAppOptions): Promise<FastifyInstance> {
  const config = loadConfig(process.env, {
    ...options.config,
    ...(options.sqlitePath !== undefined ? { sqlitePath: options.sqlitePath } : {}),
  });
  if (config.dbDialect === 'postgres') {
    throw new Error(
      'DB_DIALECT=postgres is not available yet: only the Drizzle schema (db/schema.pg.ts) exists, no driver is bundled. Use DB_DIALECT=sqlite.',
    );
  }

  const app = Fastify({ logger: options.logger ?? false, trustProxy: config.trustProxy });
  if (config.isSessionSecretEphemeral) {
    app.log.warn('SESSION_SECRET is unset or a placeholder; guest identities will not survive a restart');
  }
  const database = openDatabase(config.sqlitePath);
  app.addHook('onClose', async () => database.close());

  const repos = createRepositories(database.db);
  const ctx: AppContext = {
    config,
    registry: options.registry,
    database,
    repos,
    sessions: createSessionService(repos, config),
    rooms: new RoomManager(repos, options.registry, app.log),
    fetchImpl: options.fetchImpl ?? fetch,
  };
  app.decorate('ctx', ctx);

  app.setErrorHandler((err, request, reply) => {
    if (err instanceof AppError) {
      return reply.status(err.statusCode).send(toErrorBody(err.code, err.message));
    }
    if (err instanceof ZodError) {
      const issues = err.issues.map((i) => ({ path: i.path.join('.'), message: i.message }));
      return reply.status(400).send(toErrorBody('VALIDATION_ERROR', 'Invalid request', issues));
    }
    const { statusCode, code, message } = err as { statusCode?: number; code?: string; message: string };
    if (statusCode !== undefined && statusCode < 500) {
      return reply.status(statusCode).send(toErrorBody(code ?? 'BAD_REQUEST', message));
    }
    request.log.error({ err }, 'Request failed');
    return reply.status(500).send(toErrorBody('INTERNAL_ERROR', 'Something went wrong'));
  });

  await app.register(fastifyCookie);
  await app.register(fastifyCors, {
    origin: [config.appOrigin, config.serverOrigin],
    credentials: true,
    methods: ['GET', 'POST', 'PATCH'],
  });

  app.get('/api/health', async () => ({
    ok: true,
    games: options.registry.listMetadata().map((game) => game.id),
  }));
  registerAuthRoutes(app, ctx);
  registerRoomRoutes(app, ctx);
  registerMatchRoutes(app, ctx);
  attachWebSocketServer(app, ctx);

  const webRoot = resolve(config.webDistDir);
  const hasWebClient = existsSync(join(webRoot, 'index.html'));
  if (hasWebClient) await app.register(fastifyStatic, { root: webRoot });
  app.setNotFoundHandler((request, reply) => {
    const path = request.url.split('?')[0]!;
    const isClientRoute =
      request.method === 'GET' && !/^\/(api|ws)(\/|$)/.test(path) && extname(path) === '';
    if (hasWebClient && isClientRoute) return reply.sendFile('index.html');
    return reply.status(404).send(toErrorBody('NOT_FOUND', 'Not found'));
  });

  await repos.deleteExpiredSessions(new Date());
  await ctx.rooms.hydrate();
  return app;
}
