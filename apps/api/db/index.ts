import type { Config } from '../config.ts';
import { createSupabaseRepository } from './supabase.ts';

export async function createRepository(config: Config) {
  if (config.driver === 'postgres') {
    const { createPostgresRepository } = await import('./postgres.ts');
    return createPostgresRepository(config);
  }
  if (config.driver === 'supabase') return createSupabaseRepository(config);
  const { createSqliteRepository } = await import('./sqlite.ts');
  return createSqliteRepository(config.databasePath);
}
