import { getTableColumns, getTableName, is, Table } from 'drizzle-orm';
import { describe, expect, it } from 'vitest';
import { openDatabase } from '../src/db/client.js';
import { migrate } from '../src/db/migrate.js';
import * as pg from '../src/db/schema.pg.js';
import * as sqlite from '../src/db/schema.js';

type Shape = Record<string, Record<string, boolean>>;

/** table -> column -> required */
const shapeOf = (schema: object): Shape =>
  Object.fromEntries(
    Object.values(schema)
      .filter((value): value is Table => is(value, Table))
      .map((table) => [
        getTableName(table),
        Object.fromEntries(Object.values(getTableColumns(table)).map((c) => [c.name, c.notNull])),
      ]),
  );

describe('schema', () => {
  it('is identical in the SQLite schema, the PostgreSQL schema and the startup DDL', () => {
    const expected = shapeOf(sqlite);
    expect(Object.keys(expected)).toHaveLength(8);
    expect(shapeOf(pg)).toEqual(expected);

    const handle = openDatabase(':memory:');
    migrate(handle.sqlite); // a second run must be harmless
    const actual = Object.fromEntries(
      Object.keys(expected).map((table) => [
        table,
        Object.fromEntries(
          handle.sqlite
            .prepare(`PRAGMA table_info(${table})`)
            .all()
            .map((c) => [c.name, Boolean(c.notnull || c.pk)]),
        ),
      ]),
    );
    handle.close();
    expect(actual).toEqual(expected);
  });
});
