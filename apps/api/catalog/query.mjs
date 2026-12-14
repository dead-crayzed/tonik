export const moods = ['Для фокуса', 'Расслабиться', 'Зарядиться', 'Помечтать'];
export class RequestError extends Error {
  constructor(message, status = 400) {
    super(message);
    this.status = status;
  }
}

export function parseCatalogQuery(params) {
  function integer(name, fallback, maximum) {
    const raw = params.get(name);
    if (raw === null) return fallback;
    if (!/^[1-9]\d*$/.test(raw)) throw new RequestError(`Invalid ${name}`);
    const value = Number(raw);
    if (!Number.isSafeInteger(value) || value > maximum) throw new RequestError(`Invalid ${name}`);
    return value;
  }
  const query = (params.get('query') || '').trim().toLocaleLowerCase('ru');
  if (query.length > 100) throw new RequestError('Search is limited to 100 characters');
  const mood = params.get('mood') || 'Все';
  if (mood !== 'Все' && !moods.includes(mood)) throw new RequestError('Unknown mood');
  const rawIds = params.get('ids');
  const ids = rawIds === null ? null : [...new Set(rawIds.split(',').filter(Boolean))];
  if (ids && (ids.length > 100 || ids.some((id) => !/^[a-z0-9-]{1,100}$/.test(id)))) {
    throw new RequestError('Invalid track IDs (maximum 100)');
  }
  return { query, mood, ids, page: integer('page', 1, 100000), pageSize: integer('pageSize', 24, 50) };
}

export function escapeLike(value) {
  return value.replace(/[\\%_*]/g, (character) => `\\${character}`);
}

export function toRecord(track) {
  return {
    id: track.id,
    source_provider: track.source.provider,
    source_id: track.source.id,
    search_key: `${track.title} ${track.author} ${track.genre}`.toLocaleLowerCase('ru'),
    mood: track.mood,
    payload: track,
  };
}
