import { mkdtemp, rm, access } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { execFileSync } from 'node:child_process';
import { once } from 'node:events';
import { createServer } from 'node:http';
import { createSqliteRepository } from '../apps/api/db/sqlite.ts';
import { openDatabase } from '../apps/api/db/application.ts';
import { syncCatalog } from '../apps/api/catalog/sync.ts';
import { createHandler } from '../apps/api/app.ts';

// One disposable SQLite environment for the classroom demo and browser tests.
// In particular never read an application's APP_DATABASE_URL or migrate its v1 studio.
export async function sandbox(port, prepare, host = '127.0.0.1') {
  await access('dist/index.html').catch(() => {
    throw new Error('Сначала выполни npm run build.');
  });
  const root = await mkdtemp(join(tmpdir(), 'tonik-sandbox-'));
  const env = {
    ...process.env,
    APP_DATABASE_URL: '',
    DATABASE_DRIVER: 'sqlite',
    SQLITE_PATH: join(root, 'catalog.sqlite'),
    MEDIA_ROOT: join(root, 'media'),
    APP_DATABASE_PATH: join(root, 'app.sqlite'),
    APP_MEDIA_ROOT: join(root, 'studio'),
  };
  let repository, database, server;
  const shutdown = () => {
    server?.close();
    server?.closeAllConnections();
  };
  try {
    execFileSync(process.execPath, ['scripts/catalog/seed-db.mjs'], { env });
    repository = createSqliteRepository(env.SQLITE_PATH);
    database = await openDatabase(env.APP_DATABASE_PATH);
    await syncCatalog(database, repository);
    server = createServer(
      createHandler({
        repository,
        database,
        mediaRoot: env.MEDIA_ROOT,
        appMedia: env.APP_MEDIA_ROOT,
        sessionName: 'tonik_sandbox',
      }),
    );
    server.listen(port, host);
    await once(server, 'listening');
    const closed = once(server, 'close');
    process.once('SIGINT', shutdown);
    process.once('SIGTERM', shutdown);
    await prepare({ env, url: 'http://127.0.0.1:' + server.address().port });
    await closed;
  } finally {
    process.off('SIGINT', shutdown);
    process.off('SIGTERM', shutdown);
    if (server?.listening) shutdown();
    await database?.close();
    await repository?.close();
    await rm(root, { recursive: true, force: true });
  }
}
