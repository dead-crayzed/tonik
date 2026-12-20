\getenv owner_role TONIK_OWNER_ROLE
\getenv api_role TONIK_API_ROLE
\getenv importer_role TONIK_IMPORTER_ROLE
\getenv verify_id TONIK_VERIFY_ID
BEGIN;
-- Exercise real DML under the importer role. Everything is rolled back.
SET LOCAL ROLE :"importer_role";
INSERT INTO public.tracks(id, source_provider, source_id, search_key, mood, payload)
VALUES (:'verify_id', 'tonik-verification', :'verify_id', 'тестовый трек', 'Для фокуса',
jsonb_build_object('id', :'verify_id', 'title', 'Тестовый трек', 'author', 'Tonik', 'mood', 'Для фокуса',
  'kind', 'demo', 'source', jsonb_build_object('provider', 'tonik-verification', 'id', :'verify_id'),
  'variants', '[]'::jsonb, 'license', '{}'::jsonb));
UPDATE public.tracks SET search_key = 'проверка кириллицы' WHERE id = :'verify_id';
INSERT INTO public.import_jobs(id, status) VALUES (:'verify_id', 'processing');
UPDATE public.import_jobs SET status = 'ready' WHERE id = :'verify_id';
SET LOCAL ROLE :"api_role";
SELECT count(*) = 1 AS read_ok FROM public.tracks WHERE id = :'verify_id' AND search_key = 'проверка кириллицы' \gset
SELECT has_table_privilege(current_user, 'public.tracks', 'SELECT')
  AND NOT has_table_privilege(current_user, 'public.tracks', 'INSERT,UPDATE,DELETE,TRUNCATE')
  AND NOT has_table_privilege(current_user, 'public.import_jobs', 'SELECT,INSERT,UPDATE,DELETE')
  AND NOT has_table_privilege(current_user, 'public.schema_migrations', 'INSERT,UPDATE,DELETE')
  AND NOT has_schema_privilege(current_user, 'public', 'CREATE') AS api_rights_ok \gset
\if :read_ok
\else
  \echo 'ERROR: importer write / API read verification failed.'
  DO $tonik$ BEGIN RAISE EXCEPTION 'Tonik database verification failed; transaction aborted'; END; $tonik$;
\endif
\if :api_rights_ok
\else
  \echo 'ERROR: API permissions are broader than expected.'
  DO $tonik$ BEGIN RAISE EXCEPTION 'Tonik database verification failed; transaction aborted'; END; $tonik$;
\endif
SET LOCAL ROLE :"importer_role";
SELECT NOT has_table_privilege(current_user, 'public.tracks', 'DELETE,TRUNCATE')
  AND NOT has_schema_privilege(current_user, 'public', 'CREATE')
  AND NOT has_table_privilege(current_user, 'public.schema_migrations', 'INSERT,UPDATE,DELETE') AS importer_rights_ok \gset
\if :importer_rights_ok
\else
  \echo 'ERROR: importer permissions are broader than expected.'
  DO $tonik$ BEGIN RAISE EXCEPTION 'Tonik database verification failed; transaction aborted'; END; $tonik$;
\endif
ROLLBACK;
SELECT version, name, applied_at FROM public.schema_migrations ORDER BY version;
SELECT count(*) AS installed_tracks FROM public.tracks;
\echo 'OK: tables, UTF-8 data, importer DML and API permissions verified. Test rows rolled back.'
