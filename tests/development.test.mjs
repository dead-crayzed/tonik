import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createServer } from 'node:net';
import test from 'node:test';
import { setTimeout as pause } from 'node:timers/promises';
import { createSqliteRepository } from '../apps/api/db/sqlite.ts';

async function freePort() {
  const socket = createServer();
  socket.listen(0, '127.0.0.1');
  await once(socket, 'listening');
  const port = socket.address().port;
  socket.close();
  await once(socket, 'close');
  return port;
}

test('dev starts API before Vite when a local PostgreSQL configuration has no URLs', async (t) => {
  const root = await mkdtemp(join(tmpdir(), 'tonik-dev-'));
  const apiPort = await freePort(),
    uiPort = await freePort();
  const sqlite = join(root, 'catalog.sqlite');
  await createSqliteRepository(sqlite).close();
  const child = spawn(
    process.execPath,
    ['scripts/dev.mjs', '--host', '127.0.0.1', '--port', String(uiPort), '--strictPort'],
    {
      env: {
        ...process.env,
        NODE_ENV: 'development',
        DATABASE_DRIVER: 'postgres',
        DATABASE_URL: '',
        IMPORT_DATABASE_URL: '',
        APP_DATABASE_URL: '',
        API_HOST: '127.0.0.1',
        API_PORT: String(apiPort),
        SQLITE_PATH: sqlite,
        MEDIA_ROOT: join(root, 'media'),
        APP_DATABASE_PATH: join(root, 'app.sqlite'),
        SKIP_LEGACY_MIGRATION: 'true',
      },
    },
  );
  let log = '';
  for (const stream of [child.stdout, child.stderr])
    stream.on('data', (chunk) => {
      log += chunk;
    });
  const closed = once(child, 'close');
  t.after(async () => {
    child.kill('SIGTERM');
    await closed;
    await rm(root, { recursive: true, force: true });
  });
  for (let i = 0; i < 200 && child.exitCode === null; i++) {
    if (log.includes('Local:')) break;
    await pause(100);
  }
  assert.match(log, /SQLite/);
  assert.ok(
    log.includes('Local:') &&
      log.indexOf('tonik v2:') >= 0 &&
      log.indexOf('tonik v2:') < log.indexOf('Local:'),
    log,
  );
  const health = await fetch('http://127.0.0.1:' + uiPort + '/api/health');
  assert.deepEqual(await health.json(), { status: 'ok' });
});
