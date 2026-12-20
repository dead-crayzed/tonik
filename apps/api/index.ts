import './load-env.ts';
import { resolve } from 'node:path';
import { createServer } from 'node:http';
import { readConfig } from './config.ts';
import { createRepository } from './db/index.ts';
import { connectionDiagnostic } from './db/connection-diagnostic.ts';
import { openDatabase } from './db/application.ts';
import { migrateLegacy } from './db/migrate.ts';
import { catalogRefresh } from './catalog/sync.ts';
import { createHandler } from './app.ts';

const env = process.env;
const config = readConfig();
const secure = env.STUDIO_SECURE_COOKIES === 'true';
if (env.NODE_ENV === 'production' && !secure)
  throw new Error('Production требует HTTPS и STUDIO_SECURE_COOKIES=true');
const databasePath = resolve(env.APP_DATABASE_PATH || '.data/tonik-v2.sqlite');
const appMedia = resolve(env.APP_MEDIA_ROOT || '.data/media-v2');
const legacyPath = resolve(env.STUDIO_DATABASE_PATH || '.data/studio.sqlite');
const legacyMedia = resolve(env.STUDIO_MEDIA_ROOT || '.data/studio-media');
if (databasePath === legacyPath || databasePath === config.databasePath)
  throw new Error('Для APP_DATABASE_PATH нужен отдельный файл.');
const repository = await createRepository(config);
const database = await openDatabase(databasePath, env.APP_DATABASE_URL);
const sync = catalogRefresh(database, repository);
try {
  await repository.health();
  if (env.SKIP_LEGACY_MIGRATION !== 'true')
    await migrateLegacy(database, { legacyPath, legacyMedia, appMedia });
  await sync();
} catch (error) {
  await Promise.all([repository.close(), database.close()]);
  const { code, hint } = connectionDiagnostic(error);
  console.error(`Запуск не удался (${code}). Проверь хранилище и данные v1. ${hint}`);
  process.exit(1);
}
const server = createServer(
  createHandler({
    repository,
    mediaRoot: config.mediaRoot,
    database,
    appMedia,
    secure,
    storageOrigin: config.driver === 'supabase' ? config.supabaseUrl : '',
  }),
);
server.requestTimeout = 240000;
server.headersTimeout = 10000;
server.keepAliveTimeout = 5000;

let refreshing: Promise<void> | undefined;
const interval = setInterval(
  () => {
    if (refreshing) return;
    refreshing = sync()
      .catch(() => console.error('Синхронизация каталога отложена. Сохранён предыдущий индекс.'))
      .finally(() => {
        refreshing = undefined;
      });
  },
  config.driver === 'sqlite' ? 10000 : 60000,
);
async function close() {
  clearInterval(interval);
  await refreshing;
  await Promise.all([repository.close(), database.close()]);
}
server.on('error', async (error) => {
  await close();
  console.error(`API не запущен (${(error as NodeJS.ErrnoException).code ?? 'unknown'}).`);
  process.exitCode = 1;
});
server.listen(config.port, config.host, () => {
  console.log(`tonik v2: http://${config.host}:${config.port} · каталог ${config.driver}`);
  process.send?.('ready');
});
for (const signal of ['SIGTERM', 'SIGINT']) {
  process.once(signal, () => {
    server.close(async () => {
      await close();
      process.exit(0);
    });
    setTimeout(() => process.exit(1), 5000).unref();
  });
}
