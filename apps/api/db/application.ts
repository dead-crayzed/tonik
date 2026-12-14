import { mkdirSync, readFileSync } from 'node:fs';
import { dirname } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { postgresPoolOptions } from './postgres-options.ts';

type Value = string | number | null;
export interface Query {
  all<T>(sql: string, ...values: Value[]): Promise<T[]>;
  get<T>(sql: string, ...values: Value[]): Promise<T | undefined>;
  run(sql: string, ...values: Value[]): Promise<number>;
}
export interface Database extends Query {
  transaction<T>(fn: (tx: Query) => Promise<T>): Promise<T>;
  close(): Promise<void>;
}

const schema = readFileSync(new URL('../../../database/v2/001.sql', import.meta.url), 'utf8');

// SQLite has one connection. Keep other requests out of a transaction, including across awaits.
function sqlite(path: string): Database {
  mkdirSync(dirname(path), { recursive: true, mode: 0o700 });
  const connection = new DatabaseSync(path);
  connection.exec('PRAGMA journal_mode=WAL; PRAGMA foreign_keys=ON; PRAGMA busy_timeout=5000;');
  connection.exec('BEGIN IMMEDIATE;' + schema + 'COMMIT;');
  let tail = Promise.resolve();
  function serial<T>(fn: () => Promise<T>): Promise<T> {
    const result = tail.then(fn);
    tail = result.then(
      () => {},
      () => {},
    );
    return result;
  }
  const tx: Query = {
    async all<T>(sql: string, ...args: Value[]) {
      return connection.prepare(sql).all(...args) as T[];
    },
    async get<T>(sql: string, ...args: Value[]) {
      return connection.prepare(sql).get(...args) as T | undefined;
    },
    async run(sql, ...args) {
      return Number(connection.prepare(sql).run(...args).changes);
    },
  };
  return {
    all: <T>(sql: string, ...args: Value[]) => serial(() => tx.all<T>(sql, ...args)),
    get: <T>(sql: string, ...args: Value[]) => serial(() => tx.get<T>(sql, ...args)),
    run: (sql, ...args) => serial(() => tx.run(sql, ...args)),
    transaction: (fn) =>
      serial(async () => {
        connection.exec('BEGIN IMMEDIATE');
        try {
          const value = await fn(tx);
          connection.exec('COMMIT');
          return value;
        } catch (error) {
          connection.exec('ROLLBACK');
          throw error;
        }
      }),
    close: () => serial(async () => connection.close()),
  };
}

async function postgres(url: string): Promise<Database> {
  const { Pool, types } = await import('pg');
  const pool = new Pool({
    ...postgresPoolOptions({ databaseUrl: url, purpose: 'app' }),
    options: '-c search_path=tonik_v2 -c statement_timeout=15000',
    types: {
      getTypeParser: (oid, format) =>
        oid === 20 && format !== 'binary' ? Number : types.getTypeParser(oid, format),
    },
  });
  pool.on('error', () => console.error('Прервано соединение с БД приложения.'));
  // Never install app tables in the v1 importer's public schema.
  try {
    const exists = await pool.query("SELECT to_regclass('tonik_v2.migration_log') AS existing");
    if (!exists.rows[0].existing)
      await pool.query('BEGIN;CREATE SCHEMA IF NOT EXISTS tonik_v2;' + schema + 'COMMIT;');
    await pool.query('SELECT id FROM users LIMIT 0');
  } catch (error) {
    await pool.end();
    throw error;
  }
  function queries(client: Pick<typeof pool, 'query'>): Query {
    // SQL in this module's callers uses ? only for positional parameters.
    const execute = (sql: string, args: Value[]) => {
      let count = 0;
      return client.query(
        sql.replaceAll('?', () => '$' + ++count),
        args,
      );
    };
    return {
      async all(sql, ...args) {
        return (await execute(sql, args)).rows;
      },
      async get(sql, ...args) {
        return (await execute(sql, args)).rows[0];
      },
      async run(sql, ...args) {
        return (await execute(sql, args)).rowCount ?? 0;
      },
    };
  }
  return {
    ...queries(pool),
    async transaction(fn) {
      const client = await pool.connect();
      try {
        await client.query('BEGIN');
        // Serialize short read-modify-write operations (limits, ordering and media references).
        await client.query('SELECT pg_advisory_xact_lock(20803172)');
        const value = await fn(queries(client));
        await client.query('COMMIT');
        return value;
      } catch (error) {
        await client.query('ROLLBACK');
        throw error;
      } finally {
        client.release();
      }
    },
    close: () => pool.end(),
  };
}
export async function openDatabase(path: string, url?: string): Promise<Database> {
  return url ? postgres(url) : sqlite(path);
}
export async function count(db: Query, sql: string, ...args: Value[]) {
  return (await db.get<{ n: number }>(sql, ...args))?.n ?? 0;
}
export function placeholders(ids: readonly unknown[]) {
  return ids.map(() => '?').join(',') || 'NULL';
}
