import { mkdir, writeFile } from 'node:fs/promises';
import { sandbox } from '../../scripts/sandbox.mjs';

await sandbox(Number(process.env.TONIK_E2E_PORT || 32781), async ({ env }) => {
  await mkdir('test-results', { recursive: true });
  await writeFile('test-results/e2e-db-path', env.APP_DATABASE_PATH);
});
