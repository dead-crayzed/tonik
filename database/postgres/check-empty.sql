\getenv database_name TONIK_DB_NAME
-- Refuse existing user objects, schemas, routines, types and extra extensions.
-- Only a fresh database owned by the session admin may be initialized this way.
SELECT current_database() = :'database_name'
  AND (SELECT pg_get_userbyid(datdba) = current_user AND shobj_description(oid, 'pg_database') IS NULL
       FROM pg_database WHERE datname = current_database())
  AND NOT EXISTS (SELECT FROM pg_namespace WHERE nspname <> 'public' AND nspname <> 'information_schema' AND nspname !~ '^pg_')
  AND NOT EXISTS (SELECT FROM pg_class c JOIN pg_namespace n ON n.oid = c.relnamespace WHERE n.nspname <> 'information_schema' AND n.nspname !~ '^pg_')
  AND NOT EXISTS (SELECT FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace WHERE n.nspname <> 'information_schema' AND n.nspname !~ '^pg_')
  AND NOT EXISTS (SELECT FROM pg_type t JOIN pg_namespace n ON n.oid = t.typnamespace WHERE n.nspname <> 'information_schema' AND n.nspname !~ '^pg_')
  AND NOT EXISTS (SELECT FROM pg_extension WHERE extname <> 'plpgsql') AS safe_to_initialize \gset
\if :safe_to_initialize
\else
  DO $tonik$ BEGIN RAISE EXCEPTION 'Existing database is not empty or is not owned by the administrator. Nothing was removed.'; END; $tonik$;
\endif
