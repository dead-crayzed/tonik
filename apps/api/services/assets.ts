import { fromTracks, visible } from '../catalog/tracks.ts';
import { fail, found, type Context } from '../http/request.ts';
import { serveFile } from '../media.ts';
import { imageSizes, mediaId } from './uploads.ts';

async function lookup(ctx: Context, entity: string, key: string, file: string) {
  const { db, user } = ctx;
  if (entity === 'artists' && (file === 'avatar.webp' || file === 'banner.webp')) {
    const field = file === 'avatar.webp' ? 'avatar' : 'banner';
    return db.get<{ url: string }>(
      `SELECT a.${field} AS url FROM artists a JOIN users u ON u.id=a.owner_id WHERE a.id=? AND u.blocked=0`,
      key,
    );
  }
  if (entity === 'playlists' && file === 'cover.webp' && user) {
    return db.get<{ url: string }>(
      'SELECT image AS url FROM playlists WHERE id=? AND user_id=?',
      key,
      user.id,
    );
  }
  if (entity !== 'releases') return;
  const access = `t.id=? AND t.imported=0 AND ((${visible}) OR a.owner_id=?)`;
  if (file === 'cover.webp')
    return db.get<{ url: string }>(
      `SELECT t.image AS url FROM ${fromTracks} WHERE ${access}`,
      key,
      user?.id ?? null,
    );
  if (['128.mp3', '192.mp3'].includes(file))
    return db.get<{ url: string }>(
      `SELECT v.url FROM ${fromTracks}
    JOIN audio_variants v ON v.track_id=t.id WHERE ${access} AND v.bitrate=?`,
      key,
      user?.id ?? null,
      Number(file.split('.')[0]),
    );
  return undefined;
}

export async function serveAsset(ctx: Context) {
  const match = /^\/(artists|playlists|releases)\/([a-z0-9-]+)\/([a-z0-9]+\.(?:webp|mp3))$/.exec(ctx.path);
  if (!match) return false;
  const file = match[3]!;
  const item = found(await lookup(ctx, match[1]!, match[2]!, file));
  const id = found(mediaId(item.url));
  const version = ctx.url.searchParams.get('v');
  if (version !== null && id !== version) fail('Эта версия уже недоступна.', 404);
  const size = Number(ctx.url.searchParams.get('size') || 400);
  if (!imageSizes.some((width) => width === size)) fail('Недопустимое разрешение.');
  await serveFile(
    ctx.request,
    ctx.response,
    ctx.mediaRoot,
    `${id}/${file.endsWith('.webp') ? size + '.webp' : file}`,
    false,
    'private, no-store',
  );
  return true;
}
