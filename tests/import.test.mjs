import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import { tmpdir } from 'node:os';
import { validateManifest } from '../apps/api/import/manifest.ts';
import { validateSourceUrl, downloadAudio } from '../apps/api/import/download.ts';
import { parseCurlHeaders } from '../apps/api/import/curl.ts';
import { installTrack } from '../apps/api/import/install.ts';
import { prepareAudio, checkAudioTools } from '../apps/api/import/audio.ts';
import { createSqliteRepository } from '../apps/api/db/sqlite.ts';
import { createMediaStorage } from '../apps/api/import/storage.ts';

const entries = JSON.parse(
  await readFile(new URL('../scripts/catalog/manifests/starter-tracks.json', import.meta.url), 'utf8'),
);

test('manifest accepts reviewed sources, rejects missing approval, licenses and duplicate sources', () => {
  assert.equal(validateManifest(entries).length, 2);
  for (const change of [
    { approved: false },
    { license: 'CC BY-NC' },
    { sourceUrl: 'http://127.0.0.1/admin' },
    { reviewedAt: '2999-01-01' },
  ]) {
    assert.throws(() => validateManifest([{ ...entries[0], ...change }]));
  }
  assert.throws(() => validateManifest([entries[0], entries[0]]));
  assert.throws(() => validateSourceUrl('https://incompetech.com.evil.example/track.mp3'));
  assert.throws(() => validateSourceUrl('https://user:password@incompetech.com/track.mp3'));
});

test('downloader checks redirects and streamed size, not only Content-Length', async () => {
  const directory = await mkdtemp(join(tmpdir(), 'tonik-download-test-'));
  try {
    const destination = join(directory, 'download');
    const url = entries[0].downloadUrl;
    await assert.rejects(
      downloadAudio(url, destination, {
        fetcher: async () =>
          new Response(null, { status: 302, headers: { Location: 'http://127.0.0.1/private' } }),
      }),
      /approved/,
    );
    await assert.rejects(
      downloadAudio(url, destination, {
        maximumBytes: 3,
        fetcher: async () => new Response(new Uint8Array([1, 2, 3, 4])),
      }),
      /limit/,
    );
    await assert.rejects(
      downloadAudio(url, destination, {
        fetcher: async () => new Response('<html>error</html>', { headers: { 'Content-Type': 'text/html' } }),
      }),
      /not audio/,
    );
    await downloadAudio(url, destination, { fetcher: async () => new Response(new Uint8Array([1, 2, 3])) });
    assert.deepEqual([...(await readFile(destination))], [1, 2, 3]);
  } finally {
    await rm(directory, { recursive: true, force: true });
  }
});

test('FFmpeg creates two real MP3 variants and importer publishes only complete tracks, without duplicates', async () => {
  const directory = await mkdtemp(join(tmpdir(), 'tonik-install-test-'));
  const repository = createSqliteRepository(':memory:');
  const storage = createMediaStorage({ driver: 'sqlite', mediaRoot: join(directory, 'media') });
  try {
    await checkAudioTools();
    const audio = await prepareAudio(resolve('catalog/slow.wav'), join(directory, 'prepared'));
    assert.equal(audio.duration, 12);
    assert.deepEqual(
      audio.variants.map((item) => item.bitrate),
      [128, 192],
    );
    assert.ok(audio.variants[1].bytes > audio.variants[0].bytes);
    let downloads = 0;
    const dependencies = {
      repository,
      storage,
      directory,
      download: async () => {
        downloads++;
      },
      prepare: async () => audio,
    };
    const stages = [];
    const result = await installTrack(entries[0], {
      ...dependencies,
      onProgress: (stage) => stages.push(stage),
    });
    assert.ok(stages[0].includes('Скачивание'));
    assert.ok(stages.at(-1).includes('Публикация'));
    assert.equal(result.status, 'installed');
    assert.equal(result.track.kind, 'music');
    assert.equal(result.track.license.name, 'CC BY 4.0');
    assert.equal(result.track.source.sha256.length, 64);
    for (const variant of result.track.variants) {
      assert.equal(
        (await readFile(join(directory, 'media', variant.url.slice('/media/'.length)))).length,
        variant.bytes,
      );
    }
    assert.equal((await installTrack(entries[0], dependencies)).status, 'skipped');
    assert.equal(downloads, 1);
    await assert.rejects(
      installTrack(entries[1], {
        ...dependencies,
        storage: {
          async put() {
            throw new Error('Storage is full');
          },
        },
      }),
      /Storage is full/,
    );
    assert.equal(await repository.findBySource(entries[1].provider, entries[1].sourceId), null);
    assert.equal((await repository.list({})).total, 1);
  } finally {
    await repository.close();
    await rm(directory, { recursive: true, force: true });
  }
});

test('curl header parsing uses the origin response after proxy CONNECT', async () => {
  const response = parseCurlHeaders(
    'HTTP/1.1 200 Connection established\r\n\r\nHTTP/2 302 Found\r\nLocation: https://www.incompetech.com/file.mp3\r\nContent-Type: text/html\r\n\r\n',
  );
  assert.equal(response.status, 302);
  assert.equal(response.headers.get('location'), 'https://www.incompetech.com/file.mp3');
  assert.throws(() => parseCurlHeaders('invalid headers'));
});

test('curl transport validates redirects and file size just like fetch', async () => {
  const directory = await mkdtemp(join(tmpdir(), 'tonik-curl-test-'));
  const destination = join(directory, 'audio');
  const response = (status, values) => ({
    status,
    ok: status >= 200 && status < 300,
    headers: new Headers(values),
  });
  try {
    let requests = 0;
    await assert.rejects(
      downloadAudio(entries[0].downloadUrl, destination, {
        transport: 'curl',
        requestCurl: async () => {
          requests++;
          return response(302, { location: 'https://unapproved.example/track.mp3' });
        },
      }),
      /approved/,
    );
    assert.equal(requests, 1);
    await assert.rejects(
      downloadAudio(entries[0].downloadUrl, destination, {
        transport: 'curl',
        maximumBytes: 3,
        requestCurl: async () => {
          await writeFile(destination, new Uint8Array([1, 2, 3, 4]));
          return response(200, { 'content-type': 'audio/mpeg' });
        },
      }),
      /limit/,
    );
    await downloadAudio(entries[0].downloadUrl, destination, {
      transport: 'curl',
      requestCurl: async () => {
        await writeFile(destination, new Uint8Array([1, 2, 3]));
        return response(200, { 'content-type': 'audio/mpeg' });
      },
    });
    assert.equal((await readFile(destination)).length, 3);
  } finally {
    await rm(directory, { recursive: true, force: true });
  }
});
