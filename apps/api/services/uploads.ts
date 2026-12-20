import { randomUUID } from 'node:crypto';
import { mkdir, open, rename, rm } from 'node:fs/promises';
import { join } from 'node:path';
import sharp from 'sharp';
import { limits } from '../../../packages/contracts/index.ts';
import { prepareAudio } from '../import/audio.ts';
import { authorize, artist, fail, found, type Context } from '../http/request.ts';
import { storageUsed, release, setVariants } from '../catalog/tracks.ts';
import type { Query } from '../db/application.ts';

export const imageSizes = [96, 400, 800, 1200] as const;
const processing = new Set<string>();
type Entity = 'artists' | 'playlists' | 'tracks';
type Field = 'image' | 'avatar' | 'banner';
export function mediaId(url: string) {
  return /[?&]v=([a-f0-9-]{36})(?:&|$)/.exec(url)?.[1] ?? null;
}
export async function dropMedia(ctx: Context, id: string) {
  // Only generated version IDs may become filesystem paths.
  if (!/^[a-f0-9-]{36}$/.test(id)) return;
  try {
    await rm(join(ctx.mediaRoot, id), { recursive: true, force: true });
    await ctx.db.run('DELETE FROM media WHERE id=?', id);
  } catch {
    console.error('Не удалось удалить прежнюю версию медиа.', id);
  }
}
async function receive(ctx: Context, path: string, limit: number) {
  if (Number(ctx.request.headers['content-length']) > limit) fail('Файл слишком большой.', 413);
  const file = await open(path, 'wx', 0o600);
  let bytes = 0;
  try {
    for await (const data of ctx.request) {
      const chunk = Buffer.from(data);
      bytes += chunk.length;
      if (bytes > limit) fail('Файл слишком большой.', 413);
      await file.writeFile(chunk);
    }
    if (!bytes) fail('Файл пуст.', 422);
  } finally {
    await file.close();
  }
}
export async function convertImage(input: string, output: string, banner = false) {
  const options = { limitInputPixels: limits.imagePixels, failOn: 'warning' as const };
  const metadata = await sharp(input, options).metadata();
  if (!['jpeg', 'png', 'webp'].includes(metadata.format) || (metadata.pages ?? 1) > 1)
    fail('Ожидается статическое изображение.', 422);
  await mkdir(output, { recursive: true });
  let bytes = 0;
  for (const width of imageSizes) {
    const result = await sharp(input, options)
      .rotate()
      .resize(width, banner ? Math.ceil(width / 3) : width, { fit: 'cover' })
      .webp({ quality: 84 })
      .toFile(join(output, `${width}.webp`));
    bytes += result.size;
  }
  return bytes;
}
async function version(
  ctx: Context,
  key: string,
  processFile: (
    input: string,
    directory: string,
    id: string,
  ) => Promise<{ bytes: number; commit: (tx: Query) => Promise<string | null> }>,
) {
  const owner = authorize(ctx).id;
  if (processing.has(key) || processing.size >= 2) fail('Идёт обработка. Повтори чуть позже.', 409);
  processing.add(key);
  const id = randomUUID();
  const temp = join(ctx.mediaRoot, 'tmp-' + id);
  const folder = join(ctx.mediaRoot, id);
  let committed = false;
  try {
    await mkdir(temp, { recursive: true, mode: 0o700 });
    const output = join(temp, 'output');
    const result = await processFile(join(temp, 'source'), output, id);
    // Neither the old database reference nor the files change until the new directory is complete.
    await rename(output, folder);
    const previous = await ctx.db.transaction(async (tx) => {
      const old = await result.commit(tx);
      if (old) await tx.run('DELETE FROM media WHERE id=?', old);
      if ((await storageUsed(tx, owner)) + result.bytes > limits.storageBytes)
        fail('Недостаточно места. Лимит аккаунта — 512 МБ.', 409);
      await tx.run(
        'INSERT INTO media(id,owner_id,bytes,created) VALUES(?,?,?,?)',
        id,
        owner,
        result.bytes,
        Date.now(),
      );
      return old;
    });
    committed = true;
    if (previous) await dropMedia(ctx, previous);
  } finally {
    processing.delete(key);
    if (!committed) await rm(folder, { recursive: true, force: true });
    await rm(temp, { recursive: true, force: true });
  }
}
export async function uploadAudio(ctx: Context, trackId: string) {
  const artistId = artist(ctx);
  const format = ctx.url.searchParams.get('format') ?? '';
  if (!['mp3', 'wav', 'flac'].includes(format)) fail('Поддерживаются MP3, WAV и FLAC.');
  const check = async (db: Query) => {
    const track = await release(db, artistId, trackId);
    if (track.status !== 'draft') fail('Для замены аудио нужен черновик.', 409);
    return track;
  };
  await check(ctx.db);
  await version(ctx, trackId, async (source, output, id) => {
    await receive(ctx, source, limits.audioBytes);
    const audio = await prepareAudio(source, output, format).catch(() =>
      fail('Не удалось прочитать аудио. Проверь формат и длительность до 15 минут.', 422),
    );
    const variants = audio.variants.map(({ bitrate, bytes }) => ({
      bitrate,
      bytes,
      url: `/api/studio/releases/${trackId}/${bitrate}.mp3?v=${id}`,
    }));
    return {
      bytes: variants.reduce((sum, v) => sum + v.bytes, 0),
      async commit(tx) {
        const old = await check(tx);
        await setVariants(tx, trackId, variants);
        // A new recording requires a fresh rights confirmation.
        await tx.run('UPDATE tracks SET duration=?,rights=0 WHERE id=?', audio.duration, trackId);
        return mediaId(old.audio);
      },
    };
  });
}
export async function uploadImage(ctx: Context, entity: Entity, key: string, field: Field) {
  const owner = entity === 'tracks' ? artist(ctx) : authorize(ctx).id;
  const relation = { tracks: 'artist_id', artists: 'owner_id', playlists: 'user_id' }[entity];
  const check = async (db: Query) =>
    found(
      await db.get<{ image: string }>(
        `SELECT ${field} AS image FROM ${entity} WHERE id=? AND ${relation}=?${entity === 'tracks' ? " AND state<>'blocked'" : ''}`,
        key,
        owner,
      ),
    );
  await check(ctx.db);
  await version(ctx, key, async (source, output, id) => {
    await receive(ctx, source, limits.coverBytes);
    const bytes = await convertImage(source, output, field === 'banner').catch(() =>
      fail('Выбери корректное изображение JPEG, PNG или WebP до 25 Мп.', 422),
    );
    const path = entity === 'tracks' ? 'releases' : entity;
    const url = `/api/studio/${path}/${key}/${field === 'image' ? 'cover' : field}.webp?v=${id}`;
    return {
      bytes,
      async commit(tx) {
        const old = await check(tx);
        await tx.run(`UPDATE ${entity} SET ${field}=? WHERE id=?`, url, key);
        return mediaId(old.image);
      },
    };
  });
}
