\getenv database_name TONIK_DB_NAME
\getenv owner_role TONIK_OWNER_ROLE
\getenv api_role TONIK_API_ROLE
\getenv importer_role TONIK_IMPORTER_ROLE
\getenv migration_checksum TONIK_MIGRATION_CHECKSUM
BEGIN;
SELECT pg_advisory_xact_lock(724110924);
SELECT format('REVOKE ALL ON DATABASE %I FROM PUBLIC', :'database_name') \gexec
SELECT format('GRANT CONNECT ON DATABASE %I TO %I, %I', :'database_name', :'api_role', :'importer_role') \gexec
SELECT format('ALTER SCHEMA public OWNER TO %I', :'owner_role') \gexec
REVOKE ALL ON SCHEMA public FROM PUBLIC;
SELECT format('GRANT USAGE ON SCHEMA public TO %I, %I', :'api_role', :'importer_role') \gexec
SELECT format('ALTER ROLE %I IN DATABASE %I SET search_path = public, pg_catalog', :'api_role', :'database_name') \gexec
SELECT format('ALTER ROLE %I IN DATABASE %I SET search_path = public, pg_catalog', :'importer_role', :'database_name') \gexec
SELECT format('ALTER ROLE %I IN DATABASE %I SET statement_timeout = %L', :'api_role', :'database_name', '5s') \gexec
SELECT format('ALTER ROLE %I IN DATABASE %I SET default_transaction_read_only = on', :'api_role', :'database_name') \gexec
SELECT format('ALTER ROLE %I IN DATABASE %I SET statement_timeout = %L', :'importer_role', :'database_name', '30s') \gexec
SELECT format('ALTER ROLE %I IN DATABASE %I SET lock_timeout = %L', :'api_role', :'database_name', '2s') \gexec
SELECT format('ALTER ROLE %I IN DATABASE %I SET lock_timeout = %L', :'importer_role', :'database_name', '5s') \gexec
SELECT format('ALTER ROLE %I IN DATABASE %I SET idle_in_transaction_session_timeout = %L', :'api_role', :'database_name', '15s') \gexec
SELECT format('ALTER ROLE %I IN DATABASE %I SET idle_in_transaction_session_timeout = %L', :'importer_role', :'database_name', '30s') \gexec
SET LOCAL ROLE :"owner_role";
ALTER DEFAULT PRIVILEGES IN SCHEMA public REVOKE ALL ON TABLES FROM PUBLIC;
ALTER DEFAULT PRIVILEGES REVOKE EXECUTE ON FUNCTIONS FROM PUBLIC;
CREATE TABLE IF NOT EXISTS public.schema_migrations (
  version integer PRIMARY KEY,
  name text NOT NULL,
  checksum text NOT NULL CHECK (checksum ~ '^[a-f0-9]{64}$'),
  applied_at timestamptz NOT NULL DEFAULT now()
);
SELECT EXISTS (SELECT FROM public.schema_migrations WHERE version = 1) AS already_applied \gset
\if :already_applied
  SELECT checksum = :'migration_checksum' AS checksum_matches FROM public.schema_migrations WHERE version = 1 \gset
  \if :checksum_matches
    \echo 'Migration 001 is already applied; data preserved.'
  \else
    \echo 'ERROR: applied migration 001 was changed. Restore it and create a new migration.'
    DO $tonik$ BEGIN RAISE EXCEPTION 'Tonik migration validation failed; transaction aborted'; END; $tonik$;
  \endif
\else
  \ir migrations/001_catalog.sql
  INSERT INTO public.schema_migrations(version, name, checksum) VALUES (1, 'catalog', :'migration_checksum');
\endif
-- Explicit grants avoid accidentally exposing future private user tables.
REVOKE ALL ON public.tracks, public.import_jobs, public.schema_migrations FROM PUBLIC;
GRANT SELECT ON public.tracks TO :"api_role";
GRANT SELECT, INSERT, UPDATE ON public.tracks, public.import_jobs TO :"importer_role";
COMMIT;
