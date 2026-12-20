import test from 'node:test';
import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import { mkdtemp, rm, mkdir, writeFile, readFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { randomUUID } from 'node:crypto';
import { join } from 'node:path';
import { openDatabase } from '../apps/api/db/application.ts';
import { migrateLegacy } from '../apps/api/db/migrate.ts';
import { release } from '../apps/api/catalog/tracks.ts';
import { mediaId } from '../apps/api/services/uploads.ts';
import sharp from 'sharp';

test('v1 migration rolls back on missing media, preserves data and is safe to repeat', async (t) => {
  const dir = await mkdtemp(join(tmpdir(), 'tonik-v1-'));
  const opts = {
    legacyPath: join(dir, 'studio.sqlite'),
    legacyMedia: join(dir, 'studio-media'),
    appMedia: join(dir, 'v2'),
  };
  const db = await openDatabase(join(dir, 'v2.sqlite'));
  t.after(async () => {
    await db.close();
    await rm(dir, { recursive: true, force: true });
  });
  const source = new DatabaseSync(opts.legacyPath);
  source.exec(
    'CREATE TABLE artists(id,email,name,password);CREATE TABLE releases(id,artist,payload,status,created);',
  );
  const user = randomUUID(),
    id = randomUUID();
  source.prepare('INSERT INTO artists VALUES(?,?,?,?)').run(user, 'v1@example.org', 'Artist', 'hash-v1');
  const old = {
    id,
    title: 'Song',
    author: 'Artist',
    genre: 'Indie',
    mood: 'Помечтать',
    story: 'Hello',
    image: '/api/studio/releases/' + id + '/cover.jpg?v=abc',
    audio: '/api/studio/releases/' + id + '/192.mp3',
    duration: 60,
    license: { name: 'Test' },
    source: { id },
    rights: true,
  };
  source
    .prepare('INSERT INTO releases VALUES(?,?,?,?,?)')
    .run(id, user, JSON.stringify(old), 'published', 42);
  source.close();
  const audio = join(opts.legacyMedia, id, 'audio');
  await mkdir(audio, { recursive: true });
  await sharp({ create: { width: 120, height: 120, channels: 3, background: '#2088af' } })
    .jpeg()
    .toFile(join(opts.legacyMedia, id, 'cover.jpg'));
  await writeFile(join(audio, '128.mp3'), 'old-128');
  await assert.rejects(migrateLegacy(db, opts), { code: 'ENOENT' });
  assert.equal((await db.get('SELECT count(*) AS n FROM users')).n, 0);
  await writeFile(join(audio, '192.mp3'), 'old-192');
  await migrateLegacy(db, opts);
  await migrateLegacy(db, opts);
  assert.equal((await db.get('SELECT password FROM users')).password, 'hash-v1');
  const migrated = await release(db, user, id);
  assert.equal(migrated.status, 'published');
  assert.equal(migrated.title, old.title);
  assert.equal(migrated.variants.length, 2);
  assert.match(migrated.image, /cover\.webp/);
  const file = join(opts.appMedia, mediaId(migrated.audio), '192.mp3');
  assert.equal(await readFile(file, 'utf8'), 'old-192');
  await rm(file);
  assert.equal(await readFile(join(audio, '192.mp3'), 'utf8'), 'old-192');
});
