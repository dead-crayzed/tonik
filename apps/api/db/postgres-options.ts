// pg 8 treats sslmode=prefer as mandatory verified TLS; unlike libpq it does
// not fall back when a server responds that it does not support TLS.
export function postgresPoolOptions(config: { databaseUrl: string; purpose: string }) {
  const url = new URL(config.databaseUrl);
  const host = (url.searchParams.getAll('host').at(-1) || url.hostname).replace(/^\[|\]$/g, '').toLowerCase();
  const loopback = ['127.0.0.1', 'localhost', '::1'].includes(host);
  const explicitTls = ['ssl', 'sslcert', 'sslkey', 'sslrootcert', 'sslcrl', 'sslnegotiation'].some((name) =>
    url.searchParams.has(name),
  );

  // The bootstrap's default prefer URL is also consumed by psql. Keep that file
  // unchanged and adapt only pg's options for local, non-TLS Docker development.
  if (
    loopback &&
    url.searchParams.getAll('sslmode').length === 1 &&
    url.searchParams.get('sslmode') === 'prefer' &&
    !explicitTls
  ) {
    url.searchParams.set('sslmode', 'disable');
  }
  return {
    connectionString: url.href,
    max: config.purpose === 'importer' ? 1 : 8,
    connectionTimeoutMillis: 5000,
    idleTimeoutMillis: 30000,
    allowExitOnIdle: true,
  };
}
