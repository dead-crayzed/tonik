\getenv database_name TONIK_DB_NAME
\getenv owner_role TONIK_OWNER_ROLE
BEGIN;
SELECT pg_advisory_xact_lock(724110924);
\ir check-empty.sql
SELECT format('ALTER DATABASE %I OWNER TO %I', :'database_name', :'owner_role') \gexec
SELECT format('COMMENT ON DATABASE %I IS %L', :'database_name', 'tonik-bootstrap:' || :'database_name') \gexec
COMMIT;
