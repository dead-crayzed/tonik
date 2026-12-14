import { postgresPoolOptions } from './postgres-options.mjs';
import { escapeLike, toRecord } from '../catalog/query.mjs';

export async function createPostgresRepository(config, providedPool) {
  let pool = providedPool;
  if (!pool) {
    let Pool;
    try {
      ({ Pool } = await import('pg'));
    } catch {
      const error = new Error('Install the PostgreSQL driver: npm install pg@8');
      error.code = 'TONIK_PG_DRIVER_MISSING';
      throw error;
    }
    pool = new Pool(postgresPoolOptions(config));
    // Pool errors may contain credentials/connection details. Keep public logs generic.
    pool.on('error', () => console.error('PostgreSQL: idle connection failed; the pool will reconnect.'));
  }

  function requireImporter() {
    if (config.purpose !== 'importer') throw new Error('Catalog writes require the importer connection');
  }

  return {
    async list({ query = '', mood = 'Все', ids = null, page = 1, pageSize = 24 }) {
      const clauses = [];
      const values = [];
      if (query) {
        values.push(`%${escapeLike(query)}%`);
        clauses.push(`search_key LIKE $${values.length} ESCAPE '\\'`);
      }
      if (mood !== 'Все') {
        values.push(mood);
        clauses.push(`mood = $${values.length}`);
      }
      if (ids) {
        values.push(ids);
        clauses.push(`id = ANY($${values.length}::text[])`);
      }
      const where = clauses.length ? ` WHERE ${clauses.join(' AND ')}` : '';
      const [filtered, all, rows] = await Promise.all([
        pool.query(`SELECT count(*) AS count FROM public.tracks${where}`, values),
        pool.query('SELECT count(*) AS count FROM public.tracks'),
        pool.query(
          `SELECT payload FROM public.tracks${where} ORDER BY id LIMIT $${values.length + 1} OFFSET $${values.length + 2}`,
          [...values, pageSize, (page - 1) * pageSize],
        ),
      ]);
      return {
        items: rows.rows.map((row) => row.payload),
        total: Number(filtered.rows[0].count),
        catalogTotal: Number(all.rows[0].count),
        page,
        pageSize,
      };
    },
    async findBySource(provider, sourceId) {
      const { rows } = await pool.query(
        'SELECT payload FROM public.tracks WHERE source_provider = $1 AND source_id = $2',
        [provider, sourceId],
      );
      return rows[0]?.payload || null;
    },
    async upsert(track) {
      requireImporter();
      const row = toRecord(track);
      await pool.query(
        `INSERT INTO public.tracks(id, source_provider, source_id, search_key, mood, payload)
        VALUES ($1, $2, $3, $4, $5, $6::jsonb) ON CONFLICT(id) DO UPDATE SET
        search_key = EXCLUDED.search_key, mood = EXCLUDED.mood, payload = EXCLUDED.payload`,
        [row.id, row.source_provider, row.source_id, row.search_key, row.mood, JSON.stringify(track)],
      );
    },
    async recordJob(id, status, message = '') {
      requireImporter();
      await pool.query(
        `INSERT INTO public.import_jobs(id, status, message) VALUES ($1, $2, $3)
        ON CONFLICT(id) DO UPDATE SET status = EXCLUDED.status, message = EXCLUDED.message,
        attempts = import_jobs.attempts + CASE WHEN EXCLUDED.status = 'processing' THEN 1 ELSE 0 END,
        updated_at = now()`,
        [id, status, message],
      );
    },
    async health() {
      const { rows } = await pool.query(`SELECT current_database() AS database, current_user AS username,
        current_setting('transaction_read_only') AS read_only,
        (SELECT rolsuper OR rolcreatedb OR rolcreaterole OR rolreplication OR rolbypassrls
         FROM pg_roles WHERE rolname = current_user) AS elevated,
        has_table_privilege(current_user, 'public.tracks', 'SELECT') AS can_read,
        has_table_privilege(current_user, 'public.tracks', 'INSERT') AS can_insert,
        has_table_privilege(current_user, 'public.tracks', 'UPDATE') AS can_update,
        has_table_privilege(current_user, 'public.tracks', 'DELETE,TRUNCATE') AS can_delete,
        has_schema_privilege(current_user, 'public', 'CREATE') AS can_ddl,
        has_table_privilege(current_user, 'public.import_jobs', 'SELECT') AS can_read_jobs,
        has_table_privilege(current_user, 'public.import_jobs', 'INSERT') AS can_insert_jobs,
        has_table_privilege(current_user, 'public.import_jobs', 'UPDATE') AS can_update_jobs,
        has_table_privilege(current_user, 'public.import_jobs', 'DELETE,TRUNCATE') AS can_delete_jobs`);
      const result = rows[0];
      const importer = config.purpose === 'importer';
      if (
        !result ||
        result.elevated ||
        result.can_ddl ||
        result.can_delete ||
        !result.can_read ||
        result.can_delete_jobs ||
        (importer
          ? !result.can_insert ||
            !result.can_update ||
            !result.can_read_jobs ||
            !result.can_insert_jobs ||
            !result.can_update_jobs ||
            result.read_only !== 'off'
          : result.can_insert ||
            result.can_update ||
            result.can_read_jobs ||
            result.can_insert_jobs ||
            result.can_update_jobs ||
            result.read_only !== 'on')
      ) {
        const error = new Error('PostgreSQL connection role does not match the expected privileges');
        error.code = 'TONIK_PG_ROLE_INVALID';
        throw error;
      }
      return { database: result.database, username: result.username, readOnly: result.read_only === 'on' };
    },
    async close() {
      await pool.end();
    },
  };
}
