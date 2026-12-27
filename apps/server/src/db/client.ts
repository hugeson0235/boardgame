import { mkdirSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import type { DatabaseSync, SQLInputValue } from 'node:sqlite';
import { drizzle, type SqliteRemoteDatabase } from 'drizzle-orm/sqlite-proxy';
import { migrate } from './migrate.js';
import * as schema from './schema.js';

export type Db = SqliteRemoteDatabase<typeof schema>;

export interface DatabaseHandle {
  /**
   * Drizzle over the built-in SQLite driver. Use `db.batch([...])` for atomic writes: it runs in one
   * synchronous BEGIN/COMMIT. Do NOT use `db.transaction()`; its awaits would let statements from
   * other requests slip into the open transaction on this shared connection.
   */
  db: Db;
  sqlite: DatabaseSync;
  close(): void;
}

type Method = 'run' | 'all' | 'values' | 'get';

export function openDatabase(path: string): DatabaseHandle {
  if (path !== ':memory:') mkdirSync(dirname(resolve(path)), { recursive: true });

  // getBuiltinModule because bundlers/test runners strip the `node:` prefix, and `sqlite` only
  // exists with it.
  const { DatabaseSync } = process.getBuiltinModule('node:sqlite');
  const sqlite = new DatabaseSync(path);
  sqlite.exec('PRAGMA journal_mode = WAL; PRAGMA foreign_keys = ON; PRAGMA busy_timeout = 5000;');
  migrate(sqlite);

  const execute = (sql: string, params: unknown[], method: Method, inBatch: boolean): { rows: any } => {
    const statement = sqlite.prepare(sql);
    const values = params as SQLInputValue[];
    if (method === 'run') {
      statement.run(...values);
      return { rows: [] };
    }
    statement.setReturnArrays(true);
    if (method === 'get') {
      const row = statement.get(...values);
      return { rows: inBatch ? (row === undefined ? [] : [row]) : row };
    }
    return { rows: statement.all(...values) };
  };

  const db = drizzle(
    async (sql, params, method) => execute(sql, params, method, false),
    async (queries) => {
      sqlite.exec('BEGIN IMMEDIATE');
      try {
        const results = queries.map((q) => execute(q.sql, q.params, q.method, true));
        sqlite.exec('COMMIT');
        return results;
      } catch (err) {
        sqlite.exec('ROLLBACK');
        throw err;
      }
    },
    { schema },
  );

  return { db, sqlite, close: () => sqlite.close() };
}
