import type { GameRegistry } from '@boardgame/platform-core';
import type { SessionService } from './auth/session.js';
import type { ServerConfig } from './config.js';
import type { DatabaseHandle } from './db/client.js';
import type { Repositories } from './db/repositories.js';
import type { RoomManager } from './rooms/manager.js';

export interface AppContext {
  config: ServerConfig;
  registry: GameRegistry;
  database: DatabaseHandle;
  repos: Repositories;
  sessions: SessionService;
  rooms: RoomManager;
  fetchImpl: typeof fetch;
}
