import test from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createServer } from 'node:http';
import { once } from 'node:events';
import sharp from 'sharp';
import { openDatabase } from '../apps/api/db/application.ts';
import { syncCatalog } from '../apps/api/catalog/sync.ts';
import { createHandler } from '../apps/api/app.ts';

function sample(i) {
  const id = 'demo-' + String(i).padStart(3, '0');
  return {
    id,
    title: 'Весна ' + i,
    author: 'Артист ' + i,
    genre: 'Indie',
    mood: 'Помечтать',
    image: '/covers/bloom.svg',
    kind: 'demo',
    source: { provider: 'test', id, url: '' },
    license: { name: 'demo' },
    duration: 30,
    variants: [{ url: '/media/audio/test/0000000000000000-128.mp3', bitrate: 128, bytes: 123 }],
  };
}

async function fixture(t) {
  const root = await mkdtemp(join(tmpdir(), 'tonik-v2-'));
  // Keep fixtures independent, even when running against the same ephemeral PostgreSQL server.
  const pg = process.env.TONIK_TEST_DATABASE_URL;
  let url;
  if (pg) {
    const { Client } = await import('pg');
    const client = new Client({ connectionString: pg });
    await client.connect();
    const name = 'fixture_' + randomUUID().replaceAll('-', '');
    try {
      await client.query('CREATE DATABASE ' + name);
    } finally {
      await client.end();
    }
    url = new URL('/' + name, pg).href;
  }
  const db = await openDatabase(join(root, 'db.sqlite'), url);
  const source = {
    async list() {
      return { total: 3, items: [sample(1), sample(2), sample(3)] };
    },
    async health() {},
  };
  await syncCatalog(db, source);
  const server = createServer(
    createHandler({ database: db, repository: source, appMedia: root, mediaRoot: root, secure: true }),
  );
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  t.after(async () => {
    server.close();
    await once(server, 'close');
    await db.close();
    await rm(root, { recursive: true, force: true });
  });
  function client() {
    let cookie = '';
    return async (path, method = 'GET', data, status = 200) => {
      const res = await fetch('http://127.0.0.1:' + server.address().port + '/api/' + path, {
        headers: { cookie, 'x-studio-request': '1' },
        method,
        body: data === undefined ? undefined : Buffer.isBuffer(data) ? data : JSON.stringify(data),
      });
      if (res.headers.has('set-cookie')) {
        const value = res.headers.get('set-cookie');
        assert.match(value, /HttpOnly; SameSite=Strict;.* Secure/);
        cookie = value.split(';')[0];
      }
      assert.equal(res.headers.get('x-frame-options'), 'DENY');
      const body =
        method === 'HEAD'
          ? null
          : res.headers.get('content-type').includes('json')
            ? await res.json()
            : Buffer.from(await res.arrayBuffer());
      assert.equal(res.status, status, `${method} ${path} -> ${res.status} ${body?.error || ''}`);
      return body;
    };
  }
  return { db, client };
}
const account = (role) => ({
  name: 'Лето',
  password: 'good-password-123',
  email: randomUUID() + '@example.org',
  role,
});
test('library, search, profile, visibility, moderation and safe file replacement over real HTTP', async (t) => {
  const { db, client } = await fixture(t);
  const guest = client(),
    reader = client(),
    artist = client(),
    admin = client();
  await guest('library', 'GET', undefined, 401);
  await guest('register', 'POST', account('admin'), 400);
  const listener = account('listener');
  const { user } = await reader('register', 'POST', listener);
  assert.equal(user.artistId, null);
  await reader('releases', 'POST', { title: '123' }, 403);
  await reader('admin', 'GET', undefined, 403);
  await reader('favorites', 'PUT', { ids: ['demo-001', 'demo-002', 'unknown'] });
  assert.equal((await reader('library')).favorites.length, 2);
  assert.equal((await reader('tracks?scope=favorites&query=ВЕСНА')).total, 2);
  assert.equal((await reader('tracks?scope=favorites&query=%25')).total, 0);
  await reader('favorites/demo-001', 'DELETE');
  const list = (await reader('playlists', 'POST', { title: 'Моя волна' }, 201)).playlists[0];
  const route = 'playlists/' + list.id;
  await reader(route + '/tracks/demo-001', 'PUT');
  await reader(route + '/tracks/demo-002', 'PUT');
  await reader(route + '/tracks/demo-002', 'PUT');
  await reader(route, 'PATCH', { ids: ['demo-001', 'demo-001'] }, 409);
  await reader(route, 'PATCH', { ids: ['demo-002', 'demo-001'], title: 'Дорога' });
  assert.deepEqual(
    (await reader('tracks?scope=playlist&playlist=' + list.id)).items.map((t) => t.id),
    ['demo-002', 'demo-001'],
  );
  await reader(route + '/tracks/demo-001', 'DELETE');
  const img = await sharp({ create: { width: 450, height: 350, channels: 3, background: '#ff0011' } })
    .png()
    .toBuffer();
  const image = (await reader(route + '/cover', 'PUT', img)).playlists[0].image.slice(5);
  const resized = await reader(image + '&size=96');
  assert.equal((await sharp(resized).metadata()).width, 96);
  await guest(image, 'GET', undefined, 404);
  await reader('history/demo-002', 'PUT', { play: true, progress: 6 });
  await reader('history/demo-002', 'PUT', { play: false, progress: 16 });
  assert.equal((await reader('tracks?scope=history')).items[0].resume, 16);
  assert.equal((await reader('tracks?scope=mix')).items.length, 3);
  assert.equal((await guest('tracks?scope=popular')).items[0].id, 'demo-002');
  await reader('logout', 'POST', {});
  await reader('library', 'GET', undefined, 401);
  await reader('login', 'POST', listener);
  assert.deepEqual((await reader('library')).playlists[0].ids, ['demo-002']);
  const { user: owner } = await artist('register', 'POST', account('artist'));
  await artist(route, 'DELETE', undefined, 404);
  await artist('tracks?scope=playlist&playlist=' + list.id, 'GET', undefined, 404);
  await artist(image, 'GET', undefined, 404);
  const profile = await artist('profile/avatar', 'PUT', img);
  await guest(profile.avatar.slice(5));
  await reader('follows/' + owner.id, 'PUT');
  assert.equal((await guest('artists/' + owner.id)).followers, 1);
  await artist('follows/' + owner.id, 'PUT', {}, 400);
  assert.equal((await reader('library')).following[0].avatar, profile.avatar);
  const draft = await artist('releases', 'POST', { title: 'Ветер' }, 201);
  const path = 'releases/' + draft.id;
  const wav = await readFile('public/audio/bloom.wav');
  const v1 = await artist(path + '/audio?format=wav', 'PUT', wav);
  await artist(path + '/audio?format=wav', 'PUT', Buffer.from('broken'), 422);
  await artist(v1.audio.slice(5), 'HEAD');
  const v2 = await artist(path + '/audio?format=wav', 'PUT', wav);
  await artist(v1.audio.slice(5), 'HEAD', undefined, 404);
  await artist(path, 'PATCH', { ...v2, rights: true, status: 'published' });
  await artist('profile', 'PATCH', { name: 'Север', bio: 'Живой звук', genres: 'Indie' });
  assert.equal((await guest('tracks?query=СЕВЕР')).items[0].author, 'Север');
  assert.equal((await guest('tracks?artist=' + owner.id)).total, 1);
  assert.equal((await reader('tracks?scope=following')).items[0].id, draft.id);
  assert.equal((await reader('tracks?scope=mix')).items[0].id, draft.id);
  await reader('history/' + draft.id, 'PUT', { play: true, progress: 6 });
  await reader('favorites/' + draft.id, 'PUT');
  assert.notEqual((await reader('tracks?scope=mix')).items[0].id, draft.id);
  assert.equal((await reader('tracks?scope=mix&query=СЕВЕР')).items[0].id, draft.id);
  const stats = await artist('releases');
  assert.equal(stats.items[0].plays, 1);
  assert.equal(stats.items[0].listeners, 1);
  assert.equal(stats.items[0].saves, 1);
  await reader('reports', 'POST', { track: draft.id, message: 'Проверить права' }, 201);
  const manager = (await admin('register', 'POST', account('listener'))).user;
  await db.run("UPDATE users SET role='admin' WHERE id=?", manager.id);
  assert.equal((await admin('admin')).reports[0].trackId, draft.id);
  const moderate = (action, target) => admin('admin', 'POST', { action, target, reason: 'Проверка' });
  await moderate('remove', draft.id);
  await guest(v2.audio.slice(5), 'HEAD', undefined, 404);
  assert.equal((await reader('tracks?scope=following')).total, 0);
  await artist(path, 'PATCH', { ...v2, rights: true, status: 'published' }, 409);
  await moderate('restore', draft.id);
  assert.equal((await artist('releases')).items[0].status, 'draft');
  await moderate('block', owner.id);
  assert.equal((await artist('session')).user, null);
  assert.deepEqual((await reader('library')).following, []);
  await moderate('unblock', owner.id);
  assert.ok((await admin('admin')).logs.length >= 4);
  await reader('history', 'DELETE');
  assert.equal((await reader('tracks?scope=history')).total, 0);
  await reader(route, 'DELETE');
  assert.equal((await reader('library')).playlists.length, 0);
  await reader('profile', 'POST', { name: 'Квартет' }, 201);
  assert.equal((await reader('session')).user.artistId, user.id);
  assert.equal((await reader('releases')).items.length, 0);
});
test('catalogue addresses releases beyond the old 100 item window and does not leak drafts', async (t) => {
  const { db, client } = await fixture(t);
  const request = client();
  const id = randomUUID();
  await db.run('INSERT INTO artists(id,name) VALUES(?,?)', id, 'Some artist');
  await db.transaction(async (tx) => {
    for (let i = 0; i < 105; i++)
      await tx.run(
        `INSERT INTO tracks(id,artist_id,title,genre,mood,search_key,image,kind,credits,state,created)
      VALUES(?,?,?,'Indie','Помечтать',?,'','music','{}',?,?)`,
        randomUUID(),
        id,
        'track-' + i,
        'track-' + i,
        i === 104 ? 'draft' : 'published',
        i,
      );
  });
  assert.equal((await request('tracks?query=track-0')).total, 1);
  assert.equal((await request('tracks?query=track-104')).total, 0);
  const result = await request('tracks?scope=new&pageSize=50&page=3');
  assert.equal(result.total, 104);
  assert.equal(result.items.length, 4);
  assert.equal(result.items.at(-1).title, 'track-0');
});
