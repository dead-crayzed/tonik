import type { SourceTrack } from '../catalog/sync.ts';
import type { ListOptions } from '../catalog/query.ts';
import { DatabaseSync } from 'node:sqlite';
import { mkdirSync, readFileSync } from 'node:fs';
import { dirname } from 'node:path';
import { escapeLike, toRecord } from '../catalog/query.ts';

export function createSqliteRepository(path: string) {
  if (path !== ':memory:') mkdirSync(dirname(path), { recursive: true });
  const db = new DatabaseSync(path);
  db.exec('PRAGMA journal_mode = WAL; PRAGMA busy_timeout = 5000;');
  db.exec(readFileSync(new URL('../../../database/sqlite.sql', import.meta.url), 'utf8'));
  const readVersion = db.prepare('PRAGMA data_version');
  const readChanges = db.prepare('SELECT total_changes() AS total');
  return {
    version() {
      return String(readVersion.get()!.data_version) + ':' + String(readChanges.get()!.total);
    },
    async list({ query = '', mood = 'Все', ids = null, page = 1, pageSize = 24 }: ListOptions) {
      const clauses = [];
      const values: string[] = [];
      if (query) {
        clauses.push("search_key LIKE ? ESCAPE '\\'");
        values.push(`%${escapeLike(query)}%`);
      }
      if (mood !== 'Все') {
        clauses.push('mood = ?');
        values.push(mood);
      }
      if (ids) {
        clauses.push(ids.length ? `id IN (${ids.map(() => '?').join(',')})` : '0 = 1');
        values.push(...ids);
      }
      const where = clauses.length ? ` WHERE ${clauses.join(' AND ')}` : '';
      const total = db.prepare(`SELECT count(*) AS count FROM tracks${where}`).get(...values)!.count;
      const catalogTotal = db.prepare('SELECT count(*) AS count FROM tracks').get()!.count;
      const rows = db
        .prepare(`SELECT payload FROM tracks${where} ORDER BY id LIMIT ? OFFSET ?`)
        .all(...values, pageSize, (page - 1) * pageSize);
      return {
        items: rows.map((row) => JSON.parse(String(row.payload)) as SourceTrack),
        total: Number(total),
        catalogTotal: Number(catalogTotal),
        page,
        pageSize,
      };
    },
    async findBySource(provider: string, sourceId: string) {
      const row = db
        .prepare('SELECT payload FROM tracks WHERE source_provider = ? AND source_id = ?')
        .get(provider, sourceId);
      return row ? (JSON.parse(String(row.payload)) as SourceTrack) : null;
    },
    async upsert(track: SourceTrack) {
      const row = toRecord(track);
      db.prepare(
        `INSERT INTO tracks(id, source_provider, source_id, search_key, mood, payload)
        VALUES (?, ?, ?, ?, ?, ?) ON CONFLICT(id) DO UPDATE SET
        search_key = excluded.search_key, mood = excluded.mood, payload = excluded.payload`,
      ).run(row.id, row.source_provider, row.source_id, row.search_key, row.mood, JSON.stringify(track));
    },
    async recordJob(id: string, status: string, message = '') {
      db.prepare(
        `INSERT INTO import_jobs(id, status, message) VALUES (?, ?, ?)
        ON CONFLICT(id) DO UPDATE SET status = excluded.status, message = excluded.message,
        attempts = import_jobs.attempts + CASE WHEN excluded.status = 'processing' THEN 1 ELSE 0 END,
        updated_at = CURRENT_TIMESTAMP`,
      ).run(id, status, message);
    },
    async health() {
      db.prepare('SELECT 1').get();
    },
    async close() {
      db.close();
    },
  };
}
