import { execFileSync, spawnSync } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import { setTimeout as pause } from 'node:timers/promises';
function docker(...args) {
  return execFileSync('docker', args, { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'], env }).trim();
}
const env = { ...process.env, POSTGRES_PASSWORD: randomBytes(32).toString('hex') };
const id = docker(
  'run',
  '--rm',
  '-d',
  '-e',
  'POSTGRES_PASSWORD',
  '-p',
  '127.0.0.1::5432',
  'postgres:17-alpine',
);
try {
  const port = docker('port', id, '5432/tcp').split(':').at(-1);
  for (let i = 0; i < 60; i++) {
    try {
      docker('exec', id, 'pg_isready', '-U', 'postgres', '-h', '127.0.0.1');
      break;
    } catch {
      if (i === 59) throw new Error('PostgreSQL не готов.');
      await pause(500);
    }
  }
  const url = `postgresql://postgres:${env.POSTGRES_PASSWORD}@127.0.0.1:${port}/postgres`;
  const test = spawnSync(process.execPath, ['--test', 'tests/platform.test.mjs'], {
    stdio: 'inherit',
    env: { ...process.env, TONIK_TEST_DATABASE_URL: url },
  });
  process.exitCode = test.status ?? 1;
} finally {
  docker('stop', '-t', '3', id);
}
