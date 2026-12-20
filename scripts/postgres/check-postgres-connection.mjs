import '../../apps/api/load-env.ts';
import { readConfig } from '../../apps/api/config.ts';
import { createRepository } from '../../apps/api/db/index.ts';
import { connectionDiagnostic } from '../../apps/api/db/connection-diagnostic.ts';

for (const purpose of ['api', 'importer']) {
  let repository;
  try {
    const config = readConfig(process.env, purpose);
    if (config.driver !== 'postgres') throw new Error('Choose DATABASE_DRIVER=postgres');
    repository = await createRepository(config);
    const health = await repository.health();
    const page = await repository.list({ page: 1, pageSize: 1 });
    console.log(
      `OK: ${purpose}; БД ${health.database}; роль ${health.username}; readOnly=${health.readOnly}; треков: ${page.catalogTotal}`,
    );
  } catch (error) {
    const { code, hint } = connectionDiagnostic(error);
    console.error(`Ошибка подключения ${purpose} (${code}). ${hint}`);
    process.exitCode = 1;
  } finally {
    if (repository) await repository.close();
  }
}
