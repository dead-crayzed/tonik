import type { Config } from '../config.ts';
import type { SourceTrack } from '../catalog/sync.ts';
import type { ListOptions } from '../catalog/query.ts';
import { escapeLike, toRecord } from '../catalog/query.ts';

export function createSupabaseClient(config: Config, fetcher = fetch) {
  return async function request(path: string, options: RequestInit = {}) {
    const response = await fetcher(`${config.supabaseUrl}${path}`, {
      ...options,
      headers: { apikey: config.secretKey, ...options.headers },
      signal: AbortSignal.timeout(30000),
    });
    // Do not expose response bodies/credentials in public errors or importer logs.
    if (!response.ok) throw new Error(`Supabase request failed (HTTP ${response.status})`);
    return response;
  };
}

export function createSupabaseRepository(config: Config, fetcher?: typeof fetch) {
  const request = createSupabaseClient(config, fetcher);
  const table = '/rest/v1/tracks';
  async function read(params: URLSearchParams) {
    return request(`${table}?${params}`, { headers: { Prefer: 'count=exact' } });
  }
  function count(response: Response) {
    const total = response.headers.get('content-range')?.split('/')[1];
    if (!total || total === '*') throw new Error('Supabase did not return catalog count');
    return Number(total);
  }
  return {
    async list({ query = '', mood = 'Все', ids = null, page = 1, pageSize = 24 }: ListOptions) {
      const params = new URLSearchParams({
        select: 'payload',
        order: 'id.asc',
        limit: String(pageSize),
        offset: String((page - 1) * pageSize),
      });
      if (query) params.set('search_key', `like.%${escapeLike(query)}%`);
      if (mood !== 'Все') params.set('mood', `eq.${mood}`);
      if (ids) params.set('id', ids.length ? `in.(${ids.join(',')})` : 'eq.__empty__');
      const [response, all] = await Promise.all([
        read(params),
        read(new URLSearchParams({ select: 'id', limit: '0' })),
      ]);
      return {
        items: ((await response.json()) as { payload: SourceTrack }[]).map(
          (row: { payload: SourceTrack }) => row.payload,
        ),
        total: count(response),
        catalogTotal: count(all),
        page,
        pageSize,
      };
    },
    async findBySource(provider: string, sourceId: string) {
      const params = new URLSearchParams({
        select: 'payload',
        source_provider: `eq.${provider}`,
        source_id: `eq.${sourceId}`,
        limit: '1',
      });
      const rows = (await (await read(params)).json()) as { payload: SourceTrack }[];
      return rows[0]?.payload || null;
    },
    async upsert(track: SourceTrack) {
      await request(`${table}?on_conflict=id`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Prefer: 'resolution=merge-duplicates' },
        body: JSON.stringify(toRecord(track)),
      });
    },
    async recordJob(id: string, status: string, message = '') {
      // The CLI is single-worker. Attempts are local-run diagnostics, not a distributed lock.
      await request('/rest/v1/import_jobs?on_conflict=id', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Prefer: 'resolution=merge-duplicates' },
        body: JSON.stringify({ id, status, message, updated_at: new Date().toISOString() }),
      });
    },
    async health() {
      await read(new URLSearchParams({ select: 'id', limit: '0' }));
    },
    async close() {},
  };
}
