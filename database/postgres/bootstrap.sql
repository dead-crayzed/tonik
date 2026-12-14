\getenv adopt_empty TONIK_ADOPT_EMPTY
\getenv database_name TONIK_DB_NAME
\getenv owner_role TONIK_OWNER_ROLE
\getenv api_role TONIK_API_ROLE
\getenv importer_role TONIK_IMPORTER_ROLE
\getenv api_password TONIK_API_PASSWORD
\getenv importer_password TONIK_IMPORTER_PASSWORD

-- The Python wrapper checks existing object markers before this file runs.
-- A session lock serializes creation (CREATE DATABASE cannot run in a transaction).
SELECT pg_advisory_lock(724110923);
BEGIN;
SET LOCAL password_encryption = 'scram-sha-256';
SELECT format('CREATE ROLE %I NOLOGIN NOSUPERUSER NOCREATEDB NOCREATEROLE NOREPLICATION NOBYPASSRLS', :'owner_role')
WHERE NOT EXISTS (SELECT FROM pg_roles WHERE rolname = :'owner_role') \gexec
SELECT format('COMMENT ON ROLE %I IS %L', :'owner_role', 'tonik-bootstrap:' || :'database_name' || ':owner') \gexec
SELECT format('CREATE ROLE %I LOGIN NOSUPERUSER NOCREATEDB NOCREATEROLE NOREPLICATION NOBYPASSRLS CONNECTION LIMIT 10 PASSWORD %L', :'api_role', :'api_password')
WHERE NOT EXISTS (SELECT FROM pg_roles WHERE rolname = :'api_role') \gexec
SELECT format('COMMENT ON ROLE %I IS %L', :'api_role', 'tonik-bootstrap:' || :'database_name' || ':api') \gexec
SELECT format('CREATE ROLE %I LOGIN NOSUPERUSER NOCREATEDB NOCREATEROLE NOREPLICATION NOBYPASSRLS CONNECTION LIMIT 2 PASSWORD %L', :'importer_role', :'importer_password')
WHERE NOT EXISTS (SELECT FROM pg_roles WHERE rolname = :'importer_role') \gexec
SELECT format('COMMENT ON ROLE %I IS %L', :'importer_role', 'tonik-bootstrap:' || :'database_name' || ':importer') \gexec
COMMIT;
\if :adopt_empty
  \echo 'Existing database will be checked and initialized in the next transaction.'
\else
SELECT format('CREATE DATABASE %I OWNER %I TEMPLATE template0 ENCODING %L', :'database_name', :'owner_role', 'UTF8')
WHERE NOT EXISTS (SELECT FROM pg_database WHERE datname = :'database_name') \gexec
SELECT format('COMMENT ON DATABASE %I IS %L', :'database_name', 'tonik-bootstrap:' || :'database_name') \gexec
\endif
SELECT pg_advisory_unlock(724110923);
