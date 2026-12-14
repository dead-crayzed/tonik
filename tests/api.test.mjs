import test from 'node:test';
import assert from 'node:assert/strict';
import { Writable } from 'node:stream';
import { mkdtemp, mkdir, writeFile, rm } from 'node:fs/promises';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { createHandler } from '../apps/api/app.ts';
import { parseRange } from '../apps/api/media.ts';

class ResponseRecorder extends Writable {
  headers = new Map();
  headersSent = false;
  chunks = [];
  setHeader(name, value) {
    this.headers.set(name.toLowerCase(), String(value));
  }
  getHeader(name) {
    return this.headers.get(name.toLowerCase());
  }
  writeHead(status) {
    this.statusCode = status;
    this.headersSent = true;
  }
  _write(chunk, _encoding, done) {
    this.chunks.push(Buffer.from(chunk));
    done();
  }
  get body() {
    return Buffer.concat(this.chunks);
  }
}
async function request(handler, url, headers = {}, method = 'GET') {
  const response = new ResponseRecorder();
  await handler({ url, method, headers, socket: { remoteAddress: 'test' } }, response);
  return response;
}

test('byte ranges support open ends and suffixes; malformed/unsatisfiable ranges are rejected', () => {
  assert.deepEqual(parseRange('bytes=0-2', 10), { start: 0, end: 2 });
  assert.deepEqual(parseRange('bytes=5-', 10), { start: 5, end: 9 });
  assert.deepEqual(parseRange('bytes=-3', 10), { start: 7, end: 9 });
  assert.deepEqual(parseRange('bytes=0-100', 10), { start: 0, end: 9 });
  for (const header of [
    'bytes=10-',
    'bytes=4-2',
    'bytes=-0',
    'bytes=-',
    'bytes=0-1,3-4',
    'items=0-2',
    'bytes=9007199254740993-',
  ]) {
    assert.throws(
      () => parseRange(header, 10),
      (error) => error.status === 416,
    );
  }
});

test('HTTP handler serves partial media, HEAD, ETag and bounded catalog requests without network sockets', async () => {
  const directory = await mkdtemp(join(tmpdir(), 'tonik-api-test-'));
  const key = 'audio/test/0123456789abcdef-192.mp3';
  await mkdir(join(directory, 'audio/test'), { recursive: true });
  await writeFile(join(directory, key), '0123456789');
  const repository = {
    async health() {},
    async list(options) {
      return { items: [], total: 0, catalogTotal: 0, ...options };
    },
  };
  const handler = createHandler({ repository, mediaRoot: directory });
  try {
    const partial = await request(handler, `/media/${key}`, { range: 'bytes=2-5' });
    assert.equal(partial.statusCode, 206);
    assert.equal(partial.body.toString(), '2345');
    assert.equal(partial.getHeader('content-range'), 'bytes 2-5/10');
    assert.equal(partial.getHeader('content-type'), 'audio/mpeg');
    const head = await request(handler, `/media/${key}`, {}, 'HEAD');
    assert.equal(head.statusCode, 200);
    assert.equal(head.body.length, 0);
    assert.equal(head.getHeader('content-length'), '10');
    const unchanged = await request(handler, `/media/${key}`, { 'if-none-match': head.getHeader('etag') });
    assert.equal(unchanged.statusCode, 304);
    const invalid = await request(handler, `/media/${key}`, { range: 'bytes=10-' });
    assert.equal(invalid.statusCode, 416);
    assert.equal(invalid.getHeader('content-range'), 'bytes */10');
    assert.equal((await request(handler, '/media/%2e%2e/.env')).statusCode, 404);
    assert.equal((await request(handler, '/api/tracks?pageSize=10000')).statusCode, 400);
    assert.equal((await request(handler, '/api/tracks', {}, 'POST')).statusCode, 405);
    assert.equal((await request(handler, '/api/missing')).statusCode, 404);
    const catalog = await request(handler, '/api/tracks?query=AMBIENT&pageSize=12');
    assert.equal(JSON.parse(catalog.body).query, 'ambient');
    assert.equal(JSON.parse(catalog.body).pageSize, 12);
    assert.equal((await request(handler, '/api/health')).statusCode, 200);
    const broken = createHandler({
      repository: {
        async health() {
          throw new Error('private database credentials');
        },
      },
      mediaRoot: directory,
    });
    const unavailable = await request(broken, '/api/health');
    assert.equal(unavailable.statusCode, 503);
    assert.ok(!unavailable.body.toString().includes('credentials'));
  } finally {
    await rm(directory, { recursive: true, force: true });
  }
});
