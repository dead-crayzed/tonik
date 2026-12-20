import { moods, type Filters, type Scope, type CatalogPage } from '../../../../packages/contracts/index.ts';
import { stored } from '../../shared/storage';
import { api, catalogUrl, ApiError } from '../../shared/api';
import { single } from './queue';

const scopes: Scope[] = ['all', 'playlist', 'new', 'popular', 'favorites', 'following', 'history', 'mix'];
const identifier = (s: unknown): s is string => typeof s === 'string' && /^[a-z0-9-]{1,100}$/.test(s);

// A bookmark cannot supply an audio URL. Re-resolve IDs against today's public catalogue.
function parseFilters(filters: unknown): Filters | undefined {
  if (!filters || typeof filters !== 'object') return;
  const { page, pageSize, scope, artist, mood, playlist } = filters as Record<string, unknown>;
  if (
    typeof page !== 'number' ||
    !Number.isInteger(page) ||
    page < 1 ||
    page > 100000 ||
    typeof pageSize !== 'number' ||
    !Number.isInteger(pageSize) ||
    pageSize < 1 ||
    pageSize > 50
  )
    return;
  return {
    page,
    pageSize,
    scope: scopes.find((s) => s === scope),
    mood: moods.find((m) => m === mood),
    artist: identifier(artist) ? artist : undefined,
    playlist: identifier(playlist) ? playlist : undefined,
  };
}
export function bookmark(key: string) {
  const value = stored(key);
  if (!value || typeof value !== 'object' || !('id' in value) || !identifier(value.id)) return null;
  const time = 'position' in value ? Number(value.position) : 0;
  const filters = 'filters' in value ? parseFilters(value.filters) : undefined;
  return { id: value.id, time: Number.isFinite(time) && time > 0 ? time : 0, filters };
}
export async function restore(key: string, loggedIn: boolean, signal: AbortSignal) {
  const saved = bookmark(key);
  if (!saved && !loggedIn) return null;
  const load = (filters: Filters) => api<CatalogPage>(catalogUrl(filters), 'GET', undefined, signal);
  // A private collection can move, change order or disappear while the player is closed.
  const filters = saved?.filters;
  if (filters && (loggedIn || !filters.scope || ['all', 'new', 'popular'].includes(filters.scope))) {
    try {
      const page = await load(filters);
      const track = page.items.find((t) => t.id === saved.id);
      if (track) return { track, queue: { ...page, filters }, time: saved.time };
    } catch (e) {
      if (!(e instanceof ApiError && e.status === 404)) throw e;
    }
  }
  const page = await load(saved ? { ids: [saved.id] } : { scope: 'history', pageSize: 1 });
  const track = page.items[0];
  return track ? { track, queue: single(track), time: saved?.time ?? track.resume ?? 0 } : null;
}
