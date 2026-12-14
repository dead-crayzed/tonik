import { resolve } from 'node:path';

export type Config = ReturnType<typeof readConfig>;
export function readConfig(env = process.env, purpose = 'api') {
  const driver = env.DATABASE_DRIVER || 'sqlite';
  if (!['sqlite', 'supabase', 'postgres'].includes(driver))
    throw new Error('DATABASE_DRIVER must be sqlite, supabase or postgres');
  const port = Number(env.API_PORT || 3001);
  if (!Number.isInteger(port) || port < 1 || port > 65535) throw new Error('Invalid API_PORT');
  const config = {
    driver,
    purpose,
    databaseUrl: purpose === 'importer' ? env.IMPORT_DATABASE_URL || '' : env.DATABASE_URL || '',
    port,
    host: env.API_HOST || '127.0.0.1',
    databasePath: resolve(env.SQLITE_PATH || '.data/tonik.sqlite'),
    mediaRoot: resolve(env.MEDIA_ROOT || '.data/media'),
    supabaseUrl: (env.SUPABASE_URL || '').replace(/\/$/, ''),
    secretKey: env.SUPABASE_SECRET_KEY || '',
    bucket: env.SUPABASE_AUDIO_BUCKET || 'tonik-audio',
  };
  if (!['api', 'importer'].includes(purpose)) throw new Error('Unknown database connection purpose');
  if (driver === 'postgres') {
    let url;
    try {
      url = new URL(config.databaseUrl);
    } catch {
      const error: Error & { code?: string } = new Error('PostgreSQL connection URL is missing or malformed');
      error.code = config.databaseUrl ? 'TONIK_DATABASE_URL_INVALID' : 'TONIK_DATABASE_URL_MISSING';
      throw error;
    }
    if (
      !['postgres:', 'postgresql:'].includes(url.protocol) ||
      !url.hostname ||
      !url.username ||
      !url.password ||
      url.pathname === '/'
    ) {
      const error: Error & { code?: string } = new Error('Invalid PostgreSQL connection URL');
      error.code = 'TONIK_DATABASE_URL_INVALID';
      throw error;
    }
  }
  if (driver === 'supabase') {
    if (!config.secretKey || !/^https:\/\/[a-z0-9-]+\.supabase\.co$/.test(config.supabaseUrl)) {
      throw new Error('Set SUPABASE_URL and SUPABASE_SECRET_KEY in server .env; see docs/DATABASE_GUIDE.md');
    }
    if (!/^[a-z0-9-]+$/.test(config.bucket)) throw new Error('Invalid SUPABASE_AUDIO_BUCKET');
  }
  return config;
}
