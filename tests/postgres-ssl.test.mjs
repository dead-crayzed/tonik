import test from 'node:test';
import assert from 'node:assert/strict';
import pg from 'pg';
import { postgresPoolOptions } from '../apps/api/db/postgres-options.ts';
import { connectionDiagnostic } from '../apps/api/db/connection-diagnostic.ts';

function options(host, query = 'sslmode=prefer') {
  return postgresPoolOptions({
    databaseUrl: `postgresql://api:test-password@${host}:5432/tonik_db?${query}`,
    purpose: 'api',
  });
}

test('installed pg client disables TLS for local bootstrap prefer URLs without opening a connection', () => {
  for (const host of ['127.0.0.1', 'localhost', '[::1]']) {
    const config = options(host);
    assert.equal(new URL(config.connectionString).searchParams.get('sslmode'), 'disable');
    assert.equal(new pg.Client(config).connectionParameters.ssl, false);
  }
});

test('remote or explicit TLS settings are preserved, including an overridden remote host', () => {
  const remote = options('db.example.com', 'sslmode=verify-full');
  const remoteClient = new pg.Client(remote);
  assert.notEqual(remoteClient.connectionParameters.ssl, false);
  assert.notEqual(remoteClient.connectionParameters.ssl.rejectUnauthorized, false);
  assert.equal(
    new URL(options('127.0.0.1', 'sslmode=verify-full').connectionString).searchParams.get('sslmode'),
    'verify-full',
  );
  assert.equal(new URL(options('db.example.com').connectionString).searchParams.get('sslmode'), 'prefer');
  assert.equal(
    new URL(options('127.0.0.1', 'sslmode=prefer&host=db.example.com').connectionString).searchParams.get(
      'sslmode',
    ),
    'prefer',
  );
  assert.equal(
    new URL(
      options('127.0.0.1', 'sslmode=prefer&host=localhost&host=db.example.com').connectionString,
    ).searchParams.get('sslmode'),
    'prefer',
  );
  assert.equal(
    new URL(options('127.0.0.1', 'sslmode=prefer&sslmode=verify-full').connectionString).searchParams.getAll(
      'sslmode',
    ).length,
    2,
  );
  assert.equal(
    new URL(options('127.0.0.1', 'sslmode=prefer&sslrootcert=ca.pem').connectionString).searchParams.get(
      'sslmode',
    ),
    'prefer',
  );
});

test('connection diagnostic identifies the actual no-TLS server error without exposing messages', () => {
  const sslError = new Error('The server does not support SSL connections');
  assert.equal(connectionDiagnostic(sslError).code, 'POSTGRES_SSL_UNSUPPORTED');
  const secret = 'postgresql://api:password-secret@host/db';
  for (const error of [
    new Error(secret),
    Object.assign(new Error(secret), { code: '28P01' }),
    Object.assign(new Error(secret), { code: secret }),
  ]) {
    const text = JSON.stringify(connectionDiagnostic(error));
    assert.ok(!text.includes('password-secret'));
    assert.ok(!text.includes(secret));
  }
  assert.equal(connectionDiagnostic({ errors: [{ code: 'ECONNREFUSED' }] }).code, 'ECONNREFUSED');
});
