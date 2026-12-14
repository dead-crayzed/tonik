import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, readFile, writeFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { acquireImportLock } from '../apps/api/import/lock.ts';
import { downloadAudio } from '../apps/api/import/download.ts';

const url = 'https://incompetech.com/music/royalty-free/mp3-royaltyfree/Carefree.mp3';

test('active import lock is preserved; a confirmed dead PID can be recovered', async () => {
  const directory = await mkdtemp(join(tmpdir(), 'tonik-lock-test-'));
  const path = join(directory, 'import.lock');
  let lock;
  try {
    lock = await acquireImportLock(path);
    assert.equal(await readFile(path, 'utf8'), String(process.pid));
    await assert.rejects(acquireImportLock(path), /ещё работает/);
    assert.equal(await readFile(path, 'utf8'), String(process.pid));
    await lock.close();
    lock = null;
    await writeFile(path, '2147483647');
    lock = await acquireImportLock(path);
    assert.equal(await readFile(path, 'utf8'), String(process.pid));
  } finally {
    if (lock) await lock.close();
    await rm(directory, { recursive: true, force: true });
  }
});

test('malformed lock is not deleted', async () => {
  const directory = await mkdtemp(join(tmpdir(), 'tonik-lock-test-'));
  const path = join(directory, 'import.lock');
  try {
    await writeFile(path, 'invalid');
    await assert.rejects(acquireImportLock(path), /Некорректный/);
    assert.equal(await readFile(path, 'utf8'), 'invalid');
  } finally {
    await rm(directory, { recursive: true, force: true });
  }
});

test('cancelled fetch and curl requests do not start retries', async () => {
  for (const transport of ['fetch', 'curl']) {
    const controller = new AbortController();
    let retries = 0;
    const cancel = async () => {
      controller.abort(new Error('Cancelled by test'));
      throw controller.signal.reason;
    };
    await assert.rejects(
      downloadAudio(url, '/unused', {
        transport,
        signal: controller.signal,
        fetcher: cancel,
        requestCurl: cancel,
        onRetry: () => {
          retries++;
        },
      }),
      /Cancelled by test/,
    );
    assert.equal(retries, 0);
  }
});
