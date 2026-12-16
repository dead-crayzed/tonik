import { parseCatalogQuery } from './query.ts';
import { visible, fromTracks, columns, hydrate, type TrackRow } from './tracks.ts';
import { count, placeholders } from '../db/application.ts';
import { authorize, fail, found, type Context } from '../http/request.ts';
import type { CatalogPage } from '../../../packages/contracts/index.ts';

// The catalogue, artist pages and queues use exactly the same visibility rule and ordering.
export async function search(ctx: Context): Promise<CatalogPage> {
  const { db, url } = ctx;
  const params = url.searchParams;
  const { query, mood, ids, page, pageSize } = parseCatalogQuery(params);
  const clauses = [visible];
  const args: string[] = [];
  let from = fromTracks;
  let order = 't.imported ASC,t.created DESC,t.id';
  let extra = '';
  if (query) {
    clauses.push("t.search_key LIKE ? ESCAPE '\\'");
    args.push('%' + query.replace(/[\\%_]/g, (c) => '\\' + c) + '%');
  }
  if (mood !== 'Все') {
    clauses.push('t.mood=?');
    args.push(mood);
  }
  if (ids) {
    clauses.push(`t.id IN (${placeholders(ids)})`);
    args.push(...ids);
  }
  const artist = params.get('artist');
  if (artist) {
    clauses.push('a.id=?');
    args.push(artist);
  }
  const scope = ctx.path === '/public' ? 'new' : params.get('scope') || 'all';
  switch (scope) {
    case 'all':
      break;
    case 'new':
      clauses.push('t.imported=0');
      break;
    case 'popular':
      order = 'plays DESC,t.id';
      break;
    case 'favorites':
      from += ' JOIN favorites f ON f.track_id=t.id';
      clauses.push('f.user_id=?');
      args.push(authorize(ctx).id);
      order = 'f.created DESC,t.id';
      break;
    case 'following':
      from += ' JOIN follows f ON f.artist_id=a.id';
      clauses.push('f.user_id=?');
      args.push(authorize(ctx).id);
      break;
    case 'history':
      from += ' JOIN listen_history lh ON lh.track_id=t.id';
      extra = ',lh.played AS "playedAt",lh.progress AS resume';
      clauses.push('lh.user_id=?');
      args.push(authorize(ctx).id);
      order = 'lh.played DESC,t.id';
      break;
    case 'playlist': {
      const playlist = params.get('playlist') ?? '';
      found(await db.get('SELECT id FROM playlists WHERE id=? AND user_id=?', playlist, authorize(ctx).id));
      from += ' JOIN playlist_tracks pt ON pt.track_id=t.id JOIN playlists pl ON pl.id=pt.playlist_id';
      clauses.push('pt.playlist_id=? AND pl.user_id=?');
      args.push(playlist, authorize(ctx).id);
      order = 'pt.position ASC,t.id';
      break;
    }
    case 'mix': {
      const user = authorize(ctx).id;
      // Prefer unheard music. Two points for a saved track, three for a followed artist.
      from += ` LEFT JOIN (
        SELECT x.genre, SUM(COALESCE(h.plays,0) + CASE WHEN fav.track_id IS NULL THEN 0 ELSE 2 END) AS affinity
        FROM tracks x
        LEFT JOIN listen_history h ON h.track_id=x.id AND h.user_id=?
        LEFT JOIN favorites fav ON fav.track_id=x.id AND fav.user_id=?
        WHERE (h.track_id IS NOT NULL OR fav.track_id IS NOT NULL) AND x.state='published' AND x.present=1
        GROUP BY x.genre
      ) taste ON taste.genre=t.genre
      LEFT JOIN follows sub ON sub.artist_id=t.artist_id AND sub.user_id=?
      LEFT JOIN listen_history seen ON seen.track_id=t.id AND seen.user_id=?`;
      args.unshift(user, user, user, user);
      order = `CASE WHEN seen.track_id IS NULL THEN 0 ELSE 1 END,
        (COALESCE(taste.affinity,0)+CASE WHEN sub.artist_id IS NULL THEN 0 ELSE 3 END) DESC,
        plays DESC,t.created DESC,t.id`;
      break;
    }
    default:
      fail('Неизвестная подборка.');
  }
  const where = clauses.join(' AND ');
  const total = await count(db, `SELECT COUNT(*) AS n FROM ${from} WHERE ${where}`, ...args);
  const catalogTotal =
    scope === 'all' && clauses.length === 1
      ? total
      : await count(db, `SELECT COUNT(*) AS n FROM ${fromTracks} WHERE ${visible}`);
  const rows = await db.all<TrackRow>(
    `SELECT ${columns}${extra} FROM ${from} WHERE ${where} ORDER BY ${order} LIMIT ? OFFSET ?`,
    ...args,
    pageSize,
    (page - 1) * pageSize,
  );
  return { items: await hydrate(db, rows), total, catalogTotal, page, pageSize };
}
