import assert from 'node:assert/strict';
import test from 'node:test';
import { spawnSync } from 'node:child_process';
import { mkdtemp, writeFile, rm, symlink } from 'node:fs/promises';
import { createServer } from 'node:http';
import { once } from 'node:events';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { brotliCompressSync } from 'node:zlib';
import { createHandler } from '../apps/api/app.ts';
import { openDatabase } from '../apps/api/db/application.ts';
import { limiter } from '../apps/api/http/request.ts';

test('production startup requires secure cookies before opening any database', () => {
  const run = spawnSync(process.execPath, ['apps/api/index.ts'], {
    timeout: 5000,
    encoding: 'utf8',
    env: {
      ...process.env,
      DATABASE_DRIVER: 'sqlite',
      NODE_ENV: 'production',
      STUDIO_SECURE_COOKIES: 'false',
      APP_DATABASE_URL: '',
    },
  });
  assert.equal(run.status, 1);
  assert.match(run.stderr, /STUDIO_SECURE_COOKIES=true/);
});

test('rate limits isolate clients and return a finite retry time', () => {
  const limit = limiter(2);
  const headers = new Map();
  const response = { setHeader: (key, value) => headers.set(key, value) };
  limit('one', response);
  limit('one', response);
  assert.throws(() => limit('one', response), { status: 429 });
  assert.ok(headers.get('Retry-After') > 0 && headers.get('Retry-After') <= 60);
  limit('two', response);
});

test('browser API enforces request origin, JSON limit, compression and cache boundaries', async (t) => {
  const dir = await mkdtemp(join(tmpdir(), 'tonik-sec-'));
  const html = '<!doctype html><title>Test page</title>';
  await writeFile(join(dir, 'index.html'), html);
  await writeFile(join(dir, 'index.html.br'), brotliCompressSync(html));
  await writeFile(join(dir, '.hidden'), 'private');
  await symlink(join(dir, '.hidden'), join(dir, 'alias.html'));
  const db = await openDatabase(join(dir, 'app.sqlite'));
  const server = createServer(
    createHandler({
      database: db,
      repository: { async health() {} },
      mediaRoot: dir,
      frontendRoot: dir,
      secure: true,
    }),
  );
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  t.after(async () => {
    server.close();
    await once(server, 'close');
    await db.close();
    await rm(dir, { recursive: true, force: true });
  });
  const request = (path, options) => fetch('http://127.0.0.1:' + server.address().port + path, options);
  const head = await request('/', { headers: { 'Accept-Encoding': 'br, gzip' } });
  assert.equal(head.headers.get('content-encoding'), 'br');
  assert.match(head.headers.get('content-security-policy'), /frame-ancestors 'none'/);
  assert.match(head.headers.get('strict-transport-security'), /max-age=/);
  assert.equal(head.headers.get('x-content-type-options'), 'nosniff');
  assert.equal(await head.text(), html);
  const raw = await request('/', { headers: { 'Accept-Encoding': 'br;q=0' } });
  assert.equal(raw.headers.get('content-encoding'), null);
  assert.notEqual(raw.headers.get('etag'), head.headers.get('etag'));
  assert.equal((await request('/.hidden')).status, 404);
  assert.equal((await request('/alias.html')).status, 404);
  assert.equal((await request('/api/login', { method: 'POST', body: '{}' })).status, 403);
  const headers = { 'X-Studio-Request': '1' };
  const denied = await request('/api/register', {
    method: 'POST',
    headers: { ...headers, 'Sec-Fetch-Site': 'cross-site' },
    body: '{}',
  });
  assert.equal(denied.status, 403);
  assert.match(denied.headers.get('cache-control'), /no-store/);
  const oversize = await request('/api/register', { method: 'POST', headers, body: 'a'.repeat(50000) });
  assert.equal(oversize.status, 413);
  const invalid = await request('/api/register', { method: 'POST', headers, body: '{"name":' });
  assert.equal(invalid.status, 400);
  assert.equal((await request('/api/session')).headers.get('cache-control'), 'private, no-store');
});
