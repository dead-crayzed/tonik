import { z } from 'zod';
import { artist, authorize, fail, input, text, type Context } from '../http/request.ts';
import { getArtist, keyFor } from '../catalog/tracks.ts';
import { uploadImage } from '../services/uploads.ts';

const profile = z.object({
  name: text(80),
  bio: z.string().trim().max(1800).default(''),
  genres: z.string().trim().max(120).default(''),
});
export async function artists(ctx: Context) {
  const { db, path, method, send } = ctx;
  const publicPage = /^\/artists\/([a-z0-9-]+)$/.exec(path);
  if (publicPage && method === 'GET') return send(await getArtist(db, publicPage[1]!));
  const user = authorize(ctx);
  if (path === '/profile' && method === 'POST') {
    const { name, bio, genres } = await input(ctx, profile);
    await db.transaction(async (tx) => {
      if (user.artistId) fail('Профиль уже создан.', 409);
      const created = await tx.run(
        'INSERT INTO artists(id,owner_id,name,bio,genres) VALUES(?,?,?,?,?) ON CONFLICT DO NOTHING',
        user.id,
        user.id,
        name,
        bio,
        genres,
      );
      if (!created) fail('Профиль уже создан.', 409);
      await tx.run("UPDATE users SET role='artist' WHERE id=? AND role='listener'", user.id);
    });
    return send(await getArtist(db, user.id), 201);
  }
  const owner = artist(ctx);
  if (path === '/profile' && method === 'PATCH') {
    const { name, bio, genres } = await input(ctx, profile);
    await db.transaction(async (tx) => {
      await tx.run('UPDATE artists SET name=?,bio=?,genres=? WHERE id=?', name, bio, genres, owner);
      const tracks = await tx.all<{ id: string; title: string; genre: string; credits: string }>(
        'SELECT id,title,genre,credits FROM tracks WHERE artist_id=?',
        owner,
      );
      for (const track of tracks) {
        const credits = JSON.parse(track.credits);
        credits.license.attribution = name;
        await tx.run(
          'UPDATE tracks SET search_key=?,credits=? WHERE id=?',
          keyFor(track.title, name, track.genre),
          JSON.stringify(credits),
          track.id,
        );
      }
    });
  } else if (method === 'PUT' && (path === '/profile/avatar' || path === '/profile/banner')) {
    await uploadImage(ctx, 'artists', owner, path === '/profile/avatar' ? 'avatar' : 'banner');
  } else fail('Профиль не найден.', 404);
  send(await getArtist(db, owner));
}
