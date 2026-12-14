import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, readFile, writeFile, stat, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { downloadInRanges, validateContentRange } from '../apps/api/import/range-download.ts';

const url = 'https://incompetech.com/music/royalty-free/mp3-royaltyfree/Carefree.mp3';
const source = Buffer.from('123456789');

function responder(transform = (value) => value) {
  return async (_url, path, options) => {
    const [start, end] = options.range.split('-').map(Number);
    const actualEnd = Math.min(end, source.length - 1);
    const data = source.subarray(start, actualEnd + 1);
    await writeFile(path, data);
    return transform(
      {
        status: 206,
        headers: new Headers({
          'content-range': `bytes ${start}-${actualEnd}/${source.length}`,
          'content-type': 'audio/mpeg',
          etag: '"original"',
        }),
      },
      options,
    );
  };
}

async function fixture(run) {
  const directory = await mkdtemp(join(tmpdir(), 'tonik-range-test-'));
  try {
    await run(join(directory, 'source.mp3'));
  } finally {
    await rm(directory, { recursive: true, force: true });
  }
}

test('range download assembles exact bytes in order, caps final block and sends If-Range', async () => {
  await fixture(async (path) => {
    const calls = [];
    const progress = [];
    const respond = responder((response, options) => {
      calls.push(options);
      return response;
    });
    await downloadInRanges(url, path, {
      chunkSize: 4,
      requestCurl: respond,
      onBytes: (bytes, total) => progress.push([bytes, total]),
    });
    assert.deepEqual(await readFile(path), source);
    assert.deepEqual(
      calls.map((item) => item.range),
      ['0-3', '4-7', '8-8'],
    );
    assert.equal(calls[0].ifRange, undefined);
    assert.equal(calls[1].ifRange, '"original"');
    assert.deepEqual(progress, [
      [4, 9],
      [8, 9],
      [9, 9],
    ]);
  });
});

test('only a failing block is retried; already downloaded blocks are preserved during the run', async () => {
  await fixture(async (path) => {
    const calls = [];
    const respond = responder();
    let failed = false;
    await downloadInRanges(url, path, {
      chunkSize: 4,
      pause: async () => {},
      requestCurl: async (...args) => {
        const options = args[2];
        calls.push(options.range);
        if (options.range === '4-7' && !failed) {
          failed = true;
          const error = new Error('Temporary failure');
          error.retryable = true;
          throw error;
        }
        return respond(...args);
      },
    });
    assert.deepEqual(await readFile(path), source);
    assert.deepEqual(calls, ['0-3', '4-7', '4-7', '8-8']);
  });
});

test('ignored Range, invalid offsets, changed identity and truncated data never leave a partial source', async () => {
  const transforms = [
    (response) => ({ ...response, status: 200 }),
    (response) => {
      response.headers.set('content-range', 'bytes 4-7/9');
      return response;
    },
    (response, options) => {
      if (options.range !== '0-3') response.headers.set('etag', '"changed"');
      return response;
    },
    (response) => {
      response.headers.set('content-range', 'bytes 0-3/999999999');
      return response;
    },
  ];
  for (const transform of transforms) {
    await fixture(async (path) => {
      await assert.rejects(downloadInRanges(url, path, { chunkSize: 4, requestCurl: responder(transform) }));
      await assert.rejects(stat(path), (error) => error.code === 'ENOENT');
    });
  }
  await fixture(async (path) => {
    await assert.rejects(
      downloadInRanges(url, path, {
        chunkSize: 4,
        requestCurl: async (_url, part) => {
          await writeFile(part, '123');
          return { status: 206, headers: new Headers({ 'content-range': 'bytes 0-3/9' }) };
        },
      }),
    );
    await assert.rejects(stat(path), (error) => error.code === 'ENOENT');
  });
});

test('cancellation between blocks stops requests and removes incomplete output', async () => {
  for (const chunkSize of [4, 64])
    await fixture(async (path) => {
      const controller = new AbortController();
      let calls = 0;
      const respond = responder();
      await assert.rejects(
        downloadInRanges(url, path, {
          chunkSize,
          signal: controller.signal,
          requestCurl: (...args) => {
            calls++;
            return respond(...args);
          },
          onBytes: () => controller.abort(new Error('User cancelled')),
        }),
        /User cancelled/,
      );
      assert.equal(calls, 1);
      await assert.rejects(stat(path), (error) => error.code === 'ENOENT');
    });
});

test('Content-Range validation rejects unknown lengths and unsafe sizes', () => {
  assert.deepEqual(validateContentRange('bytes 0-3/9', 0, 3, 4, 100), { start: 0, end: 3, total: 9 });
  for (const header of [
    null,
    'bytes 0-3/*',
    'bytes 0-4/9',
    'bytes 1-3/9',
    'bytes 0-3/2',
    'bytes 0-3/9007199254740999',
  ]) {
    assert.throws(() => validateContentRange(header, 0, 3, 4, 100));
  }
});
