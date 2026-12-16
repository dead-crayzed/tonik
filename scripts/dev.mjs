import '../apps/api/load-env.ts';
import { fork, spawn } from 'node:child_process';
import { existsSync } from 'node:fs';
import { readConfig } from '../apps/api/config.ts';
import { connectionDiagnostic } from '../apps/api/db/connection-diagnostic.ts';

const env = { ...process.env };
if (
  env.DATABASE_DRIVER === 'postgres' &&
  !env.DATABASE_URL?.trim() &&
  !env.IMPORT_DATABASE_URL &&
  !env.APP_DATABASE_URL &&
  env.NODE_ENV !== 'production'
) {
  console.warn(
    'Не задан DATABASE_URL. Для npm run dev используется локальный каталог SQLite. Для PostgreSQL настрой .env.postgres.local.',
  );
  env.DATABASE_DRIVER = 'sqlite';
}

let config;
try {
  config = readConfig(env);
} catch (error) {
  console.error(error.code ? connectionDiagnostic(error).hint : error.message);
  process.exit(1);
}

const children = new Set();
let stopping = false;
function stop(code = 0) {
  if (stopping) return;
  stopping = true;
  for (const child of children) child.kill('SIGTERM');
  process.exitCode = code;
}
function watch(child) {
  children.add(child);
  child.once('error', (err) => {
    console.error('Ошибка запуска', err.code);
    stop(1);
  });
  child.once('exit', (code) => {
    children.delete(child);
    stop(code ?? 1);
  });
}
process.once('SIGINT', () => stop());
process.once('SIGTERM', () => stop());

if (
  config.driver === 'sqlite' &&
  !existsSync(config.databasePath) &&
  !env.APP_DATABASE_URL &&
  env.NODE_ENV !== 'production'
) {
  console.log('Первый запуск. Подготавливаю локальную музыку…');
  const seed = spawn(process.execPath, ['scripts/seed-db.mjs'], { env, stdio: 'inherit' });
  children.add(seed);
  await new Promise((resolve) =>
    seed.once('close', (code) => {
      children.delete(seed);
      if (code && !stopping)
        console.warn(
          'Не удалось заполнить каталог. Проверь ffmpeg и ffprobe, затем выполни npm run db:seed.',
        );
      resolve();
    }),
  );
}
if (!stopping) {
  const api = fork('apps/api/index.ts', [], { env, execArgv: [] });
  watch(api);
  api.once('message', (event) => {
    if (event === 'ready' && !stopping) {
      watch(
        spawn(process.execPath, ['node_modules/vite/bin/vite.js', ...process.argv.slice(2)], {
          env,
          stdio: 'inherit',
        }),
      );
    }
  });
}
