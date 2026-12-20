import { fileURLToPath } from 'node:url';

// The setup script stores credentials separately. Existing process env has priority.
try {
  process.loadEnvFile(fileURLToPath(new URL('../../.env.postgres.local', import.meta.url)));
} catch (error) {
  if ((error as NodeJS.ErrnoException).code !== 'ENOENT')
    throw new Error('Cannot read .env.postgres.local; check its file permissions', { cause: error });
}
