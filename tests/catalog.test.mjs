import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { openDatabase } from '../apps/api/db/application.ts';
import { catalogRefresh } from '../apps/api/catalog/sync.ts';
import { createSqliteRepository } from '../apps/api/db/sqlite.ts';
import { parseCatalogQuery } from '../apps/api/catalog/query.ts';
import { createSupabaseRepository } from '../apps/api/db/supabase.ts';
import { readConfig } from '../apps/api/config.ts';

export function makeTrack(id, overrides = {}) {
  return {
    id,
    title: `Track ${id}`,
    author: 'Тестовый автор',
    genre: 'Ambient',
    mood: 'Для фокуса',
    image: '/covers/slow.svg',
    audio: '/media/audio/test/0123456789abcdef-192.mp3',
    kind: 'music',
    duration: 12,
    variants: [{ bitrate: 192, bytes: 123, url: '/media/audio/test/0123456789abcdef-192.mp3' }],
    source: { provider: 'test', id, url: 'https://example.com' },
    license: {
      name: 'CC0 1.0',
      url: 'https://creativecommons.org/publicdomain/zero/1.0/',
      attribution: 'Test',
      changes: '',
      checkedAt: '2026-01-01',
    },
    ...overrides,
  };
}

test('SQLite persists real records, combines filters, paginates and skips empty favorite lists', async () => {
  const directory = await mkdtemp(join(tmpdir(), 'tonik-db-test-'));
  const path = join(directory, 'catalog.sqlite');
  let repository = createSqliteRepository(path);
  try {
    for (let index = 0; index < 30; index++)
      await repository.upsert(makeTrack(`track-${String(index).padStart(2, '0')}`));
    await repository.upsert(makeTrack('special', { title: 'Тёплый вечер 100%_test*', mood: 'Расслабиться' }));
    const first = await repository.list({ page: 1, pageSize: 24 });
    const second = await repository.list({ page: 2, pageSize: 24 });
    assert.equal(first.items.length, 24);
    assert.equal(second.items.length, 7);
    assert.equal(first.total, 31);
    assert.equal(new Set([...first.items, ...second.items].map((track) => track.id)).size, 31);
    assert.equal(
      (
        await repository.list(
          parseCatalogQuery(new URLSearchParams({ query: 'ТЁПЛЫЙ', mood: 'Расслабиться' })),
        )
      ).items[0].id,
      'special',
    );
    assert.equal((await repository.list({ query: '%_test*' })).total, 1);
    assert.equal((await repository.list({ query: "' OR 1=1 --" })).total, 0);
    assert.equal((await repository.list({ ids: [] })).total, 0);
    assert.equal((await repository.list({ ids: ['special'], mood: 'Для фокуса' })).total, 0);
    await repository.upsert(makeTrack('special', { title: 'Updated' }));
    assert.equal((await repository.list({})).total, 31);
    await repository.close();
    repository = createSqliteRepository(path);
    assert.equal((await repository.findBySource('test', 'special')).title, 'Updated');
    await assert.rejects(
      repository.upsert(makeTrack('other', { source: { provider: 'test', id: 'special' } })),
      /UNIQUE/,
    );
  } finally {
    await repository.close();
    await rm(directory, { recursive: true, force: true });
  }
});

test('query parser bounds request cost and rejects invalid inputs', () => {
  for (const query of [
    'page=0',
    'page=-1',
    'page=1.5',
    'pageSize=51',
    'pageSize=0',
    'mood=bad',
    'ids=bad%22id',
    `query=${'a'.repeat(101)}`,
  ]) {
    assert.throws(() => parseCatalogQuery(new URLSearchParams(query)));
  }
  assert.deepEqual(parseCatalogQuery(new URLSearchParams('ids=')).ids, []);
  assert.deepEqual(parseCatalogQuery(new URLSearchParams('ids=one,one,two')).ids, ['one', 'two']);
  assert.throws(() => readConfig({ DATABASE_DRIVER: 'unknown' }));
  assert.throws(() => readConfig({ DATABASE_DRIVER: 'supabase' }));
});

test('Supabase adapter uses bounded server-side filters and secret headers', async () => {
  const calls = [];
  const config = { supabaseUrl: 'https://test.supabase.co', secretKey: 'sb_secret_test' };
  const fetcher = async (url, options) => {
    calls.push({ url: new URL(url), options });
    const countOnly = new URL(url).searchParams.get('limit') === '0';
    return new Response(JSON.stringify(countOnly ? [] : [{ payload: makeTrack('one') }]), {
      headers: { 'Content-Range': countOnly ? '*/31' : '0-0/1' },
    });
  };
  const repository = createSupabaseRepository(config, fetcher);
  const result = await repository.list({
    query: 'ambient',
    mood: 'Для фокуса',
    page: 2,
    pageSize: 24,
    ids: ['one'],
  });
  assert.equal(result.total, 1);
  assert.equal(result.catalogTotal, 31);
  assert.equal(calls[0].url.searchParams.get('offset'), '24');
  assert.equal(calls[0].url.searchParams.get('id'), 'in.(one)');
  assert.equal(calls[0].url.searchParams.get('search_key'), 'like.%ambient%');
  assert.equal(calls[0].options.headers.apikey, config.secretKey);
  assert.ok(!calls[0].url.href.includes(config.secretKey));
  const failing = createSupabaseRepository(
    config,
    async () => new Response('private details', { status: 401 }),
  );
  await assert.rejects(
    failing.health(),
    (error) => !error.message.includes('private') && !error.message.includes(config.secretKey),
  );
});

test('catalogue refresh skips unchanged SQLite data, detects external writes and retries partial imports', async (t) => {
  const dir = await mkdtemp(join(tmpdir(), 'tonik-refresh-'));
  const db = await openDatabase(join(dir, 'app.sqlite'));
  const source = createSqliteRepository(join(dir, 'source.sqlite'));
  const other = createSqliteRepository(join(dir, 'source.sqlite'));
  t.after(async () => {
    await Promise.all([other.close(), source.close(), db.close()]);
    await rm(dir, { recursive: true, force: true });
  });
  let calls = 0;
  let fail = false;
  const refresh = catalogRefresh(db, {
    ...source,
    list: async (q) => {
      calls++;
      const result = await source.list(q);
      if (fail) result.items = [];
      return result;
    },
  });
  await source.upsert(makeTrack('one'));
  await refresh();
  await refresh();
  assert.equal(calls, 1);
  await other.upsert(makeTrack('two'));
  await refresh();
  assert.equal(calls, 2);
  await source.upsert(makeTrack('one', { title: 'Версия два' }));
  fail = true;
  await assert.rejects(refresh, /Incomplete/);
  assert.equal((await db.get("SELECT title FROM tracks WHERE id='one'")).title, 'Track one');
  fail = false;
  await refresh();
  assert.equal((await db.get("SELECT title FROM tracks WHERE id='one'")).title, 'Версия два');
  assert.equal(calls, 4);
});

test('explicit PostgreSQL API and importer configurations stay strict outside dev', () => {
  for (const purpose of ['api', 'importer']) {
    assert.throws(() => readConfig({ DATABASE_DRIVER: 'postgres' }, purpose), {
      code: 'TONIK_DATABASE_URL_MISSING',
    });
    assert.throws(
      () =>
        readConfig(
          { DATABASE_DRIVER: 'postgres', DATABASE_URL: 'invalid', IMPORT_DATABASE_URL: 'invalid' },
          purpose,
        ),
      { code: 'TONIK_DATABASE_URL_INVALID' },
    );
  }
});
