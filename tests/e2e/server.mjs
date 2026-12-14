import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { spawn, execFileSync } from 'node:child_process';
import { once } from 'node:events';
import { createSqliteRepository } from '../../apps/api/db/sqlite.ts';

const temp = await mkdtemp(join(tmpdir(), 'tonik-browser-'));
try {
  const env = {
    ...process.env,
    NODE_ENV: 'test',
    API_PORT: process.env.TONIK_E2E_PORT || '32781',
    API_HOST: '127.0.0.1',
    APP_DATABASE_URL: '',
    APP_DATABASE_PATH: join(temp, 'v2.sqlite'),
    APP_MEDIA_ROOT: join(temp, 'v2-media'),
    SKIP_LEGACY_MIGRATION: 'true',
    SQLITE_PATH: join(temp, 'catalog.sqlite'),
    MEDIA_ROOT: join(temp, 'media'),
    DATABASE_DRIVER: 'sqlite',
    STUDIO_SECURE_COOKIES: 'false',
  };
  execFileSync(process.execPath, ['scripts/seed-db.mjs'], { env });
  const source = createSqliteRepository(env.SQLITE_PATH);
  const { items } = await source.list({});
  for (let i = 1; i <= 8; i++) {
    const id = 'test-' + i;
    const base = items[i % items.length];
    await source.upsert({ ...base, id, title: 'Тестовый трек ' + i, source: { ...base.source, id } });
  }
  await source.close();
  await mkdir('test-results', { recursive: true });
  await writeFile('test-results/e2e-db-path', env.APP_DATABASE_PATH);
  const server = spawn(process.execPath, ['apps/api/index.ts'], { env, stdio: 'inherit' });
  for (const signal of ['SIGINT', 'SIGTERM']) process.once(signal, () => server.kill('SIGTERM'));
  const [code] = await once(server, 'exit');
  process.exitCode = code ?? 1;
} finally {
  await rm(temp, { recursive: true, force: true });
}
