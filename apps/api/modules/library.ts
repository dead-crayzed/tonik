import { randomUUID } from 'node:crypto';
import { z } from 'zod';
import { limits, type Library, type Playlist } from '../../../packages/contracts/index.ts';
import { count, placeholders, type Query } from '../db/application.ts';
import { authorize, fail, found, id, input, text, methodNotAllowed, type Context } from '../http/request.ts';
import { fromTracks, visible, requirePublished, getArtist } from '../catalog/tracks.ts';
import { dropMedia, mediaId, uploadImage } from '../services/uploads.ts';

export async function readLibrary(db: Query, user: string): Promise<Library> {
  const favorites = await db.all<{ id: string }>(
    `SELECT t.id FROM ${fromTracks} JOIN favorites f ON f.track_id=t.id
    WHERE f.user_id=? AND ${visible} ORDER BY f.created DESC,t.id`,
    user,
  );
  const following = await db.all<Library['following'][number]>(
    `SELECT a.id,a.name,a.avatar,a.genres FROM follows f JOIN artists a ON f.artist_id=a.id
    LEFT JOIN users u ON u.id=a.owner_id WHERE f.user_id=? AND COALESCE(u.blocked,0)=0 ORDER BY a.name,a.id`,
    user,
  );
  const lists = await db.all<Omit<Playlist, 'ids'>>(
    'SELECT id,title,image FROM playlists WHERE user_id=? ORDER BY created DESC,id',
    user,
  );
  const entries = await db.all<{ list: string; id: string }>(
    `SELECT pt.playlist_id AS list,t.id FROM ${fromTracks}
    JOIN playlist_tracks pt ON pt.track_id=t.id JOIN playlists p ON p.id=pt.playlist_id
    WHERE p.user_id=? AND ${visible} ORDER BY pt.position`,
    user,
  );
  const byList = new Map(lists.map((list) => [list.id, [] as string[]]));
  for (const entry of entries) byList.get(entry.list)?.push(entry.id);
  const playlists = lists.map((list) => ({ ...list, ids: byList.get(list.id)! }));
  return { favorites: favorites.map((f) => f.id), following, playlists };
}

async function changeFavorites(ctx: Context, user: string, track?: string) {
  if (track && ctx.method === 'DELETE') {
    await ctx.db.run('DELETE FROM favorites WHERE user_id=? AND track_id=?', user, track);
    return;
  }
  if (ctx.method !== 'PUT') methodNotAllowed();
  const ids = track
    ? [track]
    : (await input(ctx, z.object({ ids: z.array(id).max(limits.guestFavorites) }))).ids;
  await ctx.db.transaction(async (tx) => {
    if (track) await requirePublished(tx, track);
    const available = await tx.all<{ id: string }>(
      `SELECT t.id FROM ${fromTracks} WHERE t.id IN (${placeholders(ids)}) AND ${visible}`,
      ...ids,
    );
    for (const item of available)
      await tx.run(
        'INSERT INTO favorites(user_id,track_id,created) VALUES(?,?,?) ON CONFLICT DO NOTHING',
        user,
        item.id,
        Date.now(),
      );
    if ((await count(tx, 'SELECT COUNT(*) AS n FROM favorites WHERE user_id=?', user)) > limits.favorites)
      fail(`В избранном можно сохранить до ${limits.favorites} треков.`, 409);
  });
}

async function changePlaylist(ctx: Context, user: string, list?: string, track?: string) {
  const { db, method } = ctx;
  if (!list) {
    if (method !== 'POST') methodNotAllowed();
    const { title } = await input(ctx, z.object({ title: text(100) }));
    await db.transaction(async (tx) => {
      if ((await count(tx, 'SELECT COUNT(*) AS n FROM playlists WHERE user_id=?', user)) >= limits.playlists)
        fail(`Можно создать до ${limits.playlists} плейлистов.`, 409);
      await tx.run(
        'INSERT INTO playlists(id,user_id,title,created) VALUES(?,?,?,?)',
        randomUUID(),
        user,
        title,
        Date.now(),
      );
    });
    return;
  }
  const data =
    method === 'PATCH'
      ? await input(
          ctx,
          z.object({ title: text(100).optional(), ids: z.array(id).max(limits.playlistTracks).optional() }),
        )
      : null;
  const removed = await db.transaction(async (tx) => {
    const playlist = found(
      await tx.get<{ image: string }>('SELECT image FROM playlists WHERE id=? AND user_id=?', list, user),
    );
    if (track) {
      if (method === 'DELETE')
        await tx.run('DELETE FROM playlist_tracks WHERE playlist_id=? AND track_id=?', list, track);
      else if (method === 'PUT') {
        await requirePublished(tx, track);
        const pos = await count(
          tx,
          'SELECT COALESCE(MAX(position),-1)+1 AS n FROM playlist_tracks WHERE playlist_id=?',
          list,
        );
        await tx.run(
          'INSERT INTO playlist_tracks(playlist_id,track_id,position) VALUES(?,?,?) ON CONFLICT DO NOTHING',
          list,
          track,
          pos,
        );
        if (
          (await count(tx, 'SELECT COUNT(*) AS n FROM playlist_tracks WHERE playlist_id=?', list)) >
          limits.playlistTracks
        )
          fail(`Лимит плейлиста — ${limits.playlistTracks} треков.`, 409);
      } else methodNotAllowed();
    } else if (method === 'DELETE') {
      await tx.run('DELETE FROM playlists WHERE id=?', list);
      return mediaId(playlist.image);
    } else if (data) {
      if (data.title) await tx.run('UPDATE playlists SET title=? WHERE id=?', data.title, list);
      if (data.ids) {
        // Reorder visible tracks only. A withdrawn track retains its place until republished.
        const entries = await tx.all<{ id: string; position: number }>(
          `SELECT t.id,p.position FROM ${fromTracks} JOIN playlist_tracks p ON p.track_id=t.id
          WHERE p.playlist_id=? AND ${visible} ORDER BY p.position`,
          list,
        );
        const allowed = new Set(entries.map((e) => e.id));
        if (data.ids.length !== allowed.size || data.ids.some((key) => !allowed.delete(key)))
          fail('Состав плейлиста изменился. Обнови страницу.', 409);
        for (const entry of entries)
          await tx.run('DELETE FROM playlist_tracks WHERE playlist_id=? AND track_id=?', list, entry.id);
        for (const [i, entry] of entries.entries())
          await tx.run(
            'INSERT INTO playlist_tracks(playlist_id,track_id,position) VALUES(?,?,?)',
            list,
            data.ids[i]!,
            entry.position,
          );
      }
    } else methodNotAllowed();
    return null;
  });
  if (removed) await dropMedia(ctx, removed);
}

async function history(ctx: Context, user: string, track?: string) {
  if (ctx.method === 'DELETE') {
    await ctx.db.run(
      'DELETE FROM listen_history WHERE user_id=?' + (track ? ' AND track_id=?' : ''),
      user,
      ...(track ? [track] : []),
    );
  } else if (track && ctx.method === 'PUT') {
    const { progress, play } = await input(
      ctx,
      z.object({
        progress: z
          .number()
          .min(0)
          .max(limits.audioSeconds + 1),
        play: z.boolean(),
      }),
    );
    await ctx.db.transaction(async (tx) => {
      const { duration } = found(
        await tx.get<{ duration: number }>(
          `SELECT t.duration FROM ${fromTracks} WHERE t.id=? AND ${visible}`,
          track,
        ),
      );
      const position = progress >= duration - 0.5 ? 0 : progress;
      const now = Date.now();
      if (play) {
        await tx.run(
          `INSERT INTO listen_history(user_id,track_id,played,progress) VALUES(?,?,?,?)
          ON CONFLICT(user_id,track_id) DO UPDATE SET
            plays=listen_history.plays+CASE WHEN listen_history.played<? THEN 1 ELSE 0 END,
            played=excluded.played,progress=excluded.progress`,
          user,
          track,
          now,
          position,
          now - 10000,
        );
      } else
        await tx.run(
          'UPDATE listen_history SET progress=? WHERE user_id=? AND track_id=?',
          position,
          user,
          track,
        );
    });
  } else methodNotAllowed();
  ctx.send({ ok: true });
}
export async function library(ctx: Context) {
  const user = authorize(ctx).id;
  const { path, method, db, send } = ctx;
  const fav = /^\/favorites(?:\/([a-z0-9-]+))?$/.exec(path);
  const follow = /^\/follows\/([a-z0-9-]+)$/.exec(path);
  const listened = /^\/history(?:\/([a-z0-9-]+))?$/.exec(path);
  const list = /^\/playlists(?:\/([a-z0-9-]+)(?:\/tracks\/([a-z0-9-]+))?)?$/.exec(path);
  const cover = /^\/playlists\/([a-z0-9-]+)\/cover$/.exec(path);
  if (listened) return history(ctx, user, listened[1]);
  if (fav) await changeFavorites(ctx, user, fav[1]);
  else if (list) await changePlaylist(ctx, user, list[1], list[2]);
  else if (cover && method === 'PUT') await uploadImage(ctx, 'playlists', cover[1]!, 'image');
  else if (follow) {
    if (method === 'PUT') {
      const artistId = follow[1]!;
      if (artistId === ctx.user?.artistId) fail('Нельзя подписаться на себя.');
      await db.transaction(async (tx) => {
        await getArtist(tx, artistId);
        await tx.run(
          'INSERT INTO follows(user_id,artist_id) VALUES(?,?) ON CONFLICT DO NOTHING',
          user,
          artistId,
        );
        if ((await count(tx, 'SELECT COUNT(*) AS n FROM follows WHERE user_id=?', user)) > limits.follows)
          fail(`Доступно до ${limits.follows} подписок.`, 409);
      });
    } else if (method === 'DELETE')
      await db.run('DELETE FROM follows WHERE user_id=? AND artist_id=?', user, follow[1]!);
    else methodNotAllowed();
  } else if (path !== '/library' || method !== 'GET') fail('Раздел не найден.', 404);
  send(await readLibrary(db, user), method === 'POST' ? 201 : 200);
}
