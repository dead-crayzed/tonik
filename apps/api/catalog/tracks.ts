import type { AudioVariant, Track, Release, Credits, Artist } from '../../../packages/contracts/index.ts';
import { count, placeholders, type Query } from '../db/application.ts';
import { found } from '../http/request.ts';

export const visible = "t.state='published' AND t.present=1 AND COALESCE(u.blocked,0)=0";
export const fromTracks = 'tracks t JOIN artists a ON a.id=t.artist_id LEFT JOIN users u ON u.id=a.owner_id';
export const plays =
  'CAST(COALESCE((SELECT SUM(h.plays) FROM listen_history h WHERE h.track_id=t.id),0) AS INTEGER)';
export const columns = `t.id,t.artist_id AS "artistId",t.title,a.name AS author,t.genre,t.mood,t.story,t.image,t.duration,
  t.credits,t.kind,${plays} AS plays`;
export const keyFor = (title: string, name: string, genre: string) =>
  `${title} ${name} ${genre}`.toLocaleLowerCase('ru');
export type TrackRow = Omit<Track, 'variants' | 'audio' | 'source' | 'license'> & { credits: string };
type VariantRow = AudioVariant & { track_id: string };

export async function hydrate(db: Query, rows: TrackRow[]): Promise<Track[]> {
  if (!rows.length) return [];
  const variants = await db.all<VariantRow>(
    `SELECT * FROM audio_variants WHERE track_id IN (${placeholders(rows)}) ORDER BY bitrate`,
    ...rows.map((r) => r.id),
  );
  const byId = new Map<string, AudioVariant[]>();
  for (const { track_id, ...variant } of variants) {
    const list = byId.get(track_id) ?? [];
    list.push(variant);
    byId.set(track_id, list);
  }
  return rows.map(({ credits, ...row }) => {
    const versions = byId.get(row.id) ?? [];
    const { source, license } = JSON.parse(credits) as Credits;
    return { ...row, source, license, variants: versions, audio: versions.at(-1)?.url ?? '' };
  });
}
export async function setVariants(tx: Query, id: string, versions: AudioVariant[]) {
  await tx.run('DELETE FROM audio_variants WHERE track_id=?', id);
  for (const { url, bytes, bitrate } of versions)
    await tx.run(
      'INSERT INTO audio_variants(track_id,bitrate,url,bytes) VALUES(?,?,?,?)',
      id,
      bitrate,
      url,
      bytes,
    );
}
export async function releases(db: Query, artist: string, id?: string): Promise<Release[]> {
  const rows = await db.all<
    TrackRow & { state: Release['status']; rights: number; reason: string; listeners: number; saves: number }
  >(
    `SELECT ${columns},t.state,t.rights,t.reason,
    (SELECT COUNT(*) FROM listen_history WHERE track_id=t.id) AS listeners,
    (SELECT COUNT(*) FROM favorites WHERE track_id=t.id) AS saves
    FROM ${fromTracks} WHERE t.artist_id=? ${id ? 'AND t.id=?' : ''} ORDER BY t.created DESC,t.id`,
    artist,
    ...(id ? [id] : []),
  );
  const tracks = await hydrate(
    db,
    rows.map(({ state, rights, ...row }) => ({ ...row, status: state, rights: !!rights })),
  );
  return tracks as Release[];
}
export async function release(db: Query, artist: string, id: string) {
  return found((await releases(db, artist, id))[0]);
}
export async function requirePublished(db: Query, id: string) {
  found(await db.get(`SELECT t.id FROM ${fromTracks} WHERE t.id=? AND ${visible}`, id));
}
export async function getArtist(db: Query, id: string): Promise<Artist> {
  const row = found(
    await db.get<Omit<Artist, 'tracks' | 'plays'>>(
      `SELECT a.id,a.name,a.bio,a.genres,a.avatar,a.banner,
    (SELECT COUNT(*) FROM follows WHERE artist_id=a.id) AS followers FROM artists a LEFT JOIN users u ON u.id=a.owner_id
    WHERE a.id=? AND COALESCE(u.blocked,0)=0`,
      id,
    ),
  );
  const stats = await db.get<{ tracks: number; plays: number }>(
    `SELECT COUNT(*) AS tracks,CAST(COALESCE(SUM(${plays}),0) AS INTEGER) AS plays FROM ${fromTracks} WHERE ${visible} AND a.id=?`,
    id,
  );
  return { ...row, tracks: stats?.tracks ?? 0, plays: stats?.plays ?? 0 };
}
export async function storageUsed(db: Query, user: string) {
  return count(db, 'SELECT COALESCE(SUM(bytes),0) AS n FROM media WHERE owner_id=?', user);
}
