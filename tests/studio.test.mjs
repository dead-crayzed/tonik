import test from 'node:test';
import assert from 'node:assert/strict';
import { Readable, Writable } from 'node:stream';
import { mkdtemp, rm, readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { openDatabase } from '../apps/api/db/application.ts';
import sharp from 'sharp';
import { createHandler } from '../apps/api/app.ts';
class Response extends Writable {
  headers = new Map();
  chunks = [];
  headersSent = false;
  setHeader(k, v) {
    this.headers.set(k.toLowerCase(), String(v));
  }
  writeHead(status) {
    this.status = status;
    this.headersSent = true;
  }
  _write(chunk, encoding, done) {
    this.chunks.push(Buffer.from(chunk));
    done();
  }
  get data() {
    return JSON.parse(Buffer.concat(this.chunks).toString());
  }
}
async function request(handler, path, method = 'GET', data, cookie = '', extra = {}) {
  const request = Readable.from(
    data === undefined ? [] : [Buffer.isBuffer(data) ? data : Buffer.from(JSON.stringify(data))],
  );
  Object.assign(request, {
    url: `/api/studio${path}`,
    method,
    headers: { cookie, 'x-studio-request': '1', ...extra },
    socket: { remoteAddress: 'test' },
  });
  const response = new Response();
  await handler(request, response);
  return response;
}
test('artist lifecycle: sessions, ownership, private audio, publish, edit, unpublish and delete', async () => {
  const directory = await mkdtemp(join(tmpdir(), 'side-b-studio-'));
  const options = { databasePath: join(directory, 'studio.sqlite'), mediaRoot: join(directory, 'media') };
  let studio = await openDatabase(options.databasePath);
  const makeHandler = () =>
    createHandler({ database: studio, appMedia: options.mediaRoot, repository: {}, mediaRoot: directory });
  let handler = makeHandler();
  try {
    const registered = await request(handler, '/register', 'POST', {
      email: 'artist@example.test',
      name: 'Artist',
      password: 'good-password-123',
    });
    assert.equal(registered.status, 200);
    assert.ok(!JSON.stringify(registered.data).includes('password'));
    const cookie = registered.headers.get('set-cookie').split(';')[0];
    const other = await request(handler, '/register', 'POST', {
      email: 'other@example.test',
      name: 'Other',
      password: 'good-password-123',
    });
    const otherCookie = other.headers.get('set-cookie').split(';')[0];
    assert.equal(
      (await request(handler, '/login', 'POST', { email: 'artist@example.test', password: 'wrong-password' }))
        .status,
      401,
    );
    assert.equal((await request(handler, '/releases', 'POST', { title: 'Private' })).status, 401);
    assert.equal(
      (await request(handler, '/releases', 'POST', { title: 'Private' }, cookie, { 'x-studio-request': '' }))
        .status,
      403,
    );
    assert.equal(
      (
        await request(handler, '/releases', 'POST', { title: 'Private' }, cookie, {
          'sec-fetch-site': 'cross-site',
        })
      ).status,
      403,
    );
    let track = (await request(handler, '/releases', 'POST', { title: 'Private' }, cookie)).data;
    const path = `/releases/${track.id}`;
    assert.equal((await request(handler, path, 'PATCH', track, otherCookie)).status, 404);
    assert.equal((await request(handler, path, 'DELETE', undefined, otherCookie)).status, 404);
    assert.equal(
      (await request(handler, path, 'PATCH', { ...track, status: 'published', rights: true }, cookie)).status,
      400,
    );
    assert.equal(
      (await request(handler, `${path}/audio?format=mp3`, 'PUT', Buffer.from('not audio'), cookie)).status,
      422,
    );
    assert.equal((await request(handler, '/public')).data.items.length, 0);
    const wav = await readFile(new URL('../public/audio/midnight.wav', import.meta.url));
    const uploaded = await request(handler, `${path}/audio?format=wav`, 'PUT', wav, cookie);
    assert.equal(uploaded.status, 200);
    track = uploaded.data;
    assert.equal(track.variants.length, 2);
    assert.ok(track.duration > 0);
    assert.equal((await request(handler, `${path}/192.mp3`)).status, 404);
    assert.equal((await request(handler, `${path}/192.mp3`, 'GET', undefined, otherCookie)).status, 404);
    const preview = await request(handler, `${path}/192.mp3`, 'GET', undefined, cookie, {
      range: 'bytes=0-10',
    });
    assert.equal(preview.status, 206);
    assert.equal(Buffer.concat(preview.chunks).length, 11);
    assert.equal(preview.headers.get('cache-control'), 'private, no-store');
    assert.equal(
      (await request(handler, `${path}/cover`, 'PUT', Buffer.from('<svg></svg>'), cookie)).status,
      422,
    );
    const broken = Buffer.from([255, 216, 255, 217]);
    assert.equal((await request(handler, `${path}/cover`, 'PUT', broken, cookie)).status, 422);
    const picture = sharp({ create: { width: 12, height: 12, channels: 3, background: '#ffaa33' } });
    const jpeg = await picture.jpeg().toBuffer();
    const first = await request(handler, `${path}/cover`, 'PUT', jpeg, cookie);
    assert.equal(first.status, 200);
    const oldImage = first.data.image.slice(11);
    assert.equal((await request(handler, oldImage, 'HEAD', undefined, cookie)).status, 200);
    const png = await picture.png().toBuffer();
    const cover = await request(handler, `${path}/cover`, 'PUT', png, cookie);
    assert.equal(cover.status, 200);
    track = cover.data;
    assert.equal((await request(handler, `${path}/cover.webp`)).status, 404);
    track = (
      await request(
        handler,
        path,
        'PATCH',
        { ...track, title: 'Released', story: 'A real story', status: 'published', rights: true },
        cookie,
      )
    ).data;
    const published = (await request(handler, '/public')).data.items;
    assert.equal(published.length, 1);
    assert.equal(published[0].title, 'Released');
    assert.equal((await request(handler, `${path}/192.mp3`, 'HEAD')).status, 200);
    assert.equal((await request(handler, `${path}/cover.webp`, 'HEAD')).status, 200);
    assert.equal((await request(handler, oldImage, 'HEAD')).status, 404);
    assert.equal((await request(handler, `${path}/audio?format=wav`, 'PUT', wav, cookie)).status, 409);
    // Both sessions and releases persist across a server restart.
    await studio.close();
    studio = await openDatabase(options.databasePath);
    handler = makeHandler();
    assert.equal((await request(handler, '/session', 'GET', undefined, cookie)).data.user.name, 'Artist');
    assert.equal((await request(handler, '/releases', 'GET', undefined, cookie)).data.items.length, 1);
    assert.equal((await request(handler, path, 'PATCH', { ...track, status: 'draft' }, cookie)).status, 200);
    assert.equal((await request(handler, '/public')).data.items.length, 0);
    assert.equal((await request(handler, `${path}/192.mp3`, 'HEAD')).status, 404);
    assert.equal((await request(handler, path, 'DELETE', undefined, cookie)).status, 200);
    assert.equal((await request(handler, `${path}/192.mp3`, 'HEAD', undefined, cookie)).status, 404);
    assert.equal((await request(handler, '/logout', 'POST', {}, cookie)).status, 200);
    assert.equal((await request(handler, '/session', 'GET', undefined, cookie)).data.user, null);
  } finally {
    await studio.close();
    await rm(directory, { recursive: true, force: true });
  }
});
