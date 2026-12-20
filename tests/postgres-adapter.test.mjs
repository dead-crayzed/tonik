import test from 'node:test';
import assert from 'node:assert/strict';
import { createPostgresRepository } from '../apps/api/db/postgres.ts';
import { readConfig } from '../apps/api/config.ts';

const api = { purpose: 'api' };
const importer = { purpose: 'importer' };

function healthRow(writable = false) {
  return {
    database: 'tonik_db',
    username: writable ? 'tonik_db_importer' : 'tonik_db_api',
    read_only: writable ? 'off' : 'on',
    can_read_jobs: writable,
    can_insert_jobs: writable,
    can_update_jobs: writable,
    can_delete_jobs: false,
    elevated: false,
    can_read: true,
    can_insert: writable,
    can_update: writable,
    can_delete: false,
    can_ddl: false,
  };
}

test('PostgreSQL uses separate required URLs for the API and importer', () => {
  const env = {
    DATABASE_DRIVER: 'postgres',
    DATABASE_URL: 'postgresql://api:password@localhost/tonik_db',
    IMPORT_DATABASE_URL: 'postgresql://importer:password@localhost/tonik_db',
  };
  assert.equal(readConfig(env).databaseUrl, env.DATABASE_URL);
  assert.equal(readConfig(env, 'importer').databaseUrl, env.IMPORT_DATABASE_URL);
  assert.throws(() => readConfig({ ...env, IMPORT_DATABASE_URL: '' }, 'importer'));
  assert.throws(() => readConfig({ ...env, DATABASE_URL: 'https://user:secret@example.com/db' }));
});

test('PostgreSQL filters and pagination are parameterized; JSONB and counts become catalog data', async () => {
  const calls = [];
  const track = { id: 'example', title: 'Test' };
  const pool = {
    async query(sql, values = []) {
      calls.push({ sql, values });
      return sql.startsWith('SELECT payload') ? { rows: [{ payload: track }] } : { rows: [{ count: '1' }] };
    },
    async end() {},
  };
  const repository = await createPostgresRepository(api, pool);
  const query = "100%_test' OR 1=1 --";
  const result = await repository.list({ query, mood: 'Для фокуса', ids: [], page: 2, pageSize: 24 });
  assert.deepEqual(result.items, [track]);
  assert.equal(result.total, 1);
  assert.equal(result.catalogTotal, 1);
  const select = calls.find((call) => call.sql.startsWith('SELECT payload'));
  assert.ok(!select.sql.includes(query));
  assert.ok(select.sql.includes('id = ANY($3::text[])'));
  assert.deepEqual(select.values, ["%100\\%\\_test' OR 1=1 --%", 'Для фокуса', [], 24, 24]);
});

test('API repository rejects writes before SQL; importer writes JSONB and job status with placeholders', async () => {
  const calls = [];
  const pool = {
    async query(sql, values) {
      calls.push({ sql, values });
      return { rows: [] };
    },
    async end() {},
  };
  const readOnly = await createPostgresRepository(api, pool);
  await assert.rejects(readOnly.upsert({}), /importer/);
  await assert.rejects(readOnly.recordJob('one', 'processing'), /importer/);
  assert.equal(calls.length, 0);
  const writable = await createPostgresRepository(importer, pool);
  const track = {
    id: 'one',
    title: 'Track',
    author: 'Artist',
    genre: 'Ambient',
    mood: 'Для фокуса',
    source: { provider: 'test', id: 'one' },
  };
  await writable.upsert(track);
  await writable.recordJob('one', 'processing', 'test');
  assert.deepEqual(JSON.parse(calls[0].values[5]), track);
  assert.ok(calls[0].sql.includes('$6::jsonb'));
  assert.deepEqual(calls[1].values, ['one', 'processing', 'test']);
});

test('health verifies restricted API/importer roles and pool shutdown', async () => {
  let row = healthRow();
  let closed = false;
  const pool = {
    async query() {
      return { rows: [row] };
    },
    async end() {
      closed = true;
    },
  };
  const repository = await createPostgresRepository(api, pool);
  assert.equal((await repository.health()).readOnly, true);
  row = { ...row, elevated: true };
  await assert.rejects(repository.health(), (error) => error.code === 'TONIK_PG_ROLE_INVALID');
  row = healthRow(true);
  await assert.rejects(repository.health(), (error) => error.code === 'TONIK_PG_ROLE_INVALID');
  const writable = await createPostgresRepository(importer, pool);
  assert.equal((await writable.health()).readOnly, false);
  await repository.close();
  assert.equal(closed, true);
});
