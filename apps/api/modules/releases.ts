import { randomUUID } from 'node:crypto';
import { z } from 'zod';
import { limits, moods, type Credits } from '../../../packages/contracts/index.ts';
import { artist, authorize, input, fail, methodNotAllowed, text, type Context } from '../http/request.ts';
import { count } from '../db/application.ts';
import { releases, release, storageUsed, getArtist, keyFor } from '../catalog/tracks.ts';
import { uploadAudio, uploadImage, mediaId, dropMedia } from '../services/uploads.ts';

const fields = z.object({
  title: text(120),
  genre: text(60),
  story: z.string().trim().max(3000).default(''),
  mood: z.enum(moods).exclude(['Все']),
  status: z.enum(['draft', 'published']),
  rights: z.boolean(),
});
async function create(ctx: Context, owner: string) {
  const { title } = await input(ctx, z.object({ title: text(120) }));
  const id = randomUUID();
  await ctx.db.transaction(async (tx) => {
    if ((await count(tx, 'SELECT COUNT(*) AS n FROM tracks WHERE artist_id=?', owner)) >= limits.releases)
      fail(`Доступно до ${limits.releases} релизов на артиста.`, 409);
    const { name } = await getArtist(tx, owner);
    const credits: Credits = {
      source: { provider: 'artist', id, url: '' },
      license: {
        name: 'Все права сохранены',
        url: '',
        attribution: name,
        changes: 'Варианты MP3 128/192 кбит/с',
        checkedAt: '',
      },
    };
    await tx.run(
      `INSERT INTO tracks(id,artist_id,title,genre,mood,search_key,image,kind,credits,state,created)
      VALUES(?,?,?,'Independent','Помечтать',?,'/covers/side-b.svg','music',?,'draft',?)`,
      id,
      owner,
      title,
      keyFor(title, name, 'Independent'),
      JSON.stringify(credits),
      Date.now(),
    );
  });
  ctx.send(await release(ctx.db, owner, id), 201);
}
async function update(ctx: Context, owner: string, id: string) {
  const data = await input(ctx, fields);
  await ctx.db.transaction(async (tx) => {
    const current = await release(tx, owner, id);
    if (current.status === 'blocked') fail('Релиз снят модератором.', 409);
    if (data.status === 'published' && (!current.audio || !data.rights))
      fail('Загрузи аудио и подтверди права.');
    const { source, license } = current;
    license.checkedAt = data.rights ? new Date().toISOString() : '';
    await tx.run(
      `UPDATE tracks SET title=?,genre=?,story=?,mood=?,state=?,rights=?,credits=?,search_key=? WHERE id=?`,
      data.title,
      data.genre,
      data.story,
      data.mood,
      data.status,
      Number(data.rights),
      JSON.stringify({ source, license }),
      keyFor(data.title, current.author, data.genre),
      id,
    );
  });
}
export async function studio(ctx: Context) {
  const owner = artist(ctx);
  const { db, method, path, send } = ctx;
  if (path === '/releases') {
    if (method === 'POST') return create(ctx, owner);
    if (method !== 'GET') methodNotAllowed();
    return send({
      items: await releases(db, owner),
      artist: await getArtist(db, owner),
      bytes: await storageUsed(db, authorize(ctx).id),
    });
  }
  const match = /^\/releases\/([a-f0-9-]{36})(?:\/(audio|cover))?$/.exec(path);
  if (!match) fail('Запись не найдена.', 404);
  const id = match[1]!;
  if (match[2] === 'audio' && method === 'PUT') await uploadAudio(ctx, id);
  else if (match[2] === 'cover' && method === 'PUT') await uploadImage(ctx, 'tracks', id, 'image');
  else if (!match[2] && method === 'PATCH') await update(ctx, owner, id);
  else if (!match[2] && method === 'DELETE') {
    const old = await db.transaction(async (tx) => {
      const track = await release(tx, owner, id);
      await tx.run('DELETE FROM tracks WHERE id=? AND artist_id=?', id, owner);
      return track;
    });
    for (const url of [old.audio, old.image]) {
      const version = mediaId(url);
      if (version) await dropMedia(ctx, version);
    }
    return send({ ok: true });
  } else methodNotAllowed();
  send(await release(db, owner, id));
}
