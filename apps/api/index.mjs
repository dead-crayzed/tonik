import './load-env.mjs';
import { resolve } from 'node:path';
import { createStudio } from './studio.mjs';
import { createServer } from 'node:http';
import { readConfig } from './config.mjs';
import { createRepository } from './db/index.mjs';
import { connectionDiagnostic } from './db/connection-diagnostic.mjs';
import { createHandler } from './app.mjs';

const config = readConfig();
const repository = await createRepository(config);
try {
  await repository.health();
} catch (error) {
  await repository.close();
  const { code, hint } = connectionDiagnostic(error);
  console.error(`Каталог недоступен (${code}). ${hint}`);
  process.exit(1);
}
const studio = createStudio({
  databasePath: resolve(process.env.STUDIO_DATABASE_PATH || '.data/studio.sqlite'),
  mediaRoot: resolve(process.env.STUDIO_MEDIA_ROOT || '.data/studio-media'),
  secureCookies: process.env.STUDIO_SECURE_COOKIES === 'true',
});
const server = createServer(createHandler({ repository, mediaRoot: config.mediaRoot, studio }));
server.requestTimeout = 240000;
server.headersTimeout = 10000;
server.keepAliveTimeout = 5000;
server.on('error', async (error) => {
  studio.close();
  console.error(`API could not start (${error.code || 'unknown error'}).`);
  await repository.close();
  process.exitCode = 1;
});
server.listen(config.port, config.host, () => console.log(`tonik API: http://${config.host}:${config.port}`));
for (const signal of ['SIGTERM', 'SIGINT']) {
  process.once(signal, () => {
    server.close(async () => {
      studio.close();
      await repository.close();
      process.exit(0);
    });
    setTimeout(() => process.exit(1), 5000).unref();
  });
}
