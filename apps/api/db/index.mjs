import { createSupabaseRepository } from './supabase.mjs';

export async function createRepository(config) {
  if (config.driver === 'postgres') {
    const { createPostgresRepository } = await import('./postgres.mjs');
    return createPostgresRepository(config);
  }
  if (config.driver === 'supabase') return createSupabaseRepository(config);
  const { createSqliteRepository } = await import('./sqlite.mjs');
  return createSqliteRepository(config.databasePath);
}
