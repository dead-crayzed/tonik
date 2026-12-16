import { createHash } from 'node:crypto';
import type { Track } from '../../../packages/contracts/index.ts';
import type { Database } from '../db/application.ts';
import { keyFor, setVariants } from './tracks.ts';

export type SourceTrack = Omit<Track, 'artistId' | 'plays' | 'story'>;
type Source = {
  version?(): string;
  list(options: { page: number; pageSize: number }): Promise<{ items: SourceTrack[]; total: number }>;
};
function digest(content: string) {
  return createHash('sha256').update(content).digest('hex');
}

// Polling an unchanged SQLite source should never scan or hash the catalogue.
export function catalogRefresh(db: Database, source: Source) {
  let indexed: string | undefined;
  return async () => {
    const revision = source.version?.();
    if (revision !== undefined && revision === indexed) return;
    await syncCatalog(db, source);
    indexed = revision;
  };
}

// The importer retains its restricted database roles. Materialize metadata only,
// so filters and pagination can use one indexed query across all sources.
export async function syncCatalog(db: Database, source: Source) {
  const revision = source.version?.();
  const current = await db.all<{ id: string; fingerprint: string; present: number }>(
    'SELECT id,fingerprint,present FROM tracks WHERE imported=1',
  );
  const known = new Map(current.map((row) => [row.id, row]));
  const changed: { track: SourceTrack; hash: string }[] = [];
  const ids = new Set<string>();
  let expected: number | undefined;
  for (let page = 1; ; page++) {
    const { items, total } = await source.list({ page, pageSize: 250 });
    expected ??= total;
    if (total !== expected) throw new Error('Catalogue changed during import. Retry.');
    for (const track of items) {
      if (ids.has(track.id) || !/^[a-z0-9-]{1,100}$/.test(track.id))
        throw new Error('Inconsistent catalogue identifiers');
      ids.add(track.id);
      const hash = digest(JSON.stringify(track));
      const prior = known.get(track.id);
      if (!prior?.present || prior.fingerprint !== hash) changed.push({ track, hash });
    }
    if (ids.size === total) break;
    if (!items.length || ids.size > total)
      throw new Error('Incomplete catalogue. Keeping the previous index.');
  }
  if (source.version?.() !== revision) throw new Error('Catalogue changed during import. Retry.');
  const gone = current.filter((item) => item.present && !ids.has(item.id));
  if (!changed.length && !gone.length) return;
  await db.transaction(async (tx) => {
    for (const { id } of gone) await tx.run('UPDATE tracks SET present=0 WHERE id=? AND imported=1', id);
    for (const { track: t, hash } of changed) {
      const artistId = 'external-' + digest(t.source.provider + '|' + t.author).slice(0, 24);
      await tx.run(
        'INSERT INTO artists(id,name,genres,avatar,banner) VALUES(?,?,?,?,?) ON CONFLICT(id) DO NOTHING',
        artistId,
        t.author,
        t.genre,
        t.image,
        t.image,
      );
      const written = await tx.run(
        `INSERT INTO tracks(id,artist_id,title,genre,mood,search_key,image,duration,kind,credits,state,rights,created,imported,fingerprint)
        VALUES(?,?,?,?,?,?,?,?,?,?,'published',1,0,1,?)
        ON CONFLICT(id) DO UPDATE SET artist_id=excluded.artist_id,title=excluded.title,genre=excluded.genre,mood=excluded.mood,
        search_key=excluded.search_key,image=excluded.image,duration=excluded.duration,kind=excluded.kind,
        credits=excluded.credits,present=1,fingerprint=excluded.fingerprint WHERE tracks.imported=1`,
        t.id,
        artistId,
        t.title,
        t.genre,
        t.mood,
        keyFor(t.title, t.author, t.genre),
        t.image,
        t.duration,
        t.kind,
        JSON.stringify({ license: t.license, source: t.source }),
        hash,
      );
      if (!written) throw new Error('Imported track conflicts with a release');
      await setVariants(tx, t.id, t.variants);
    }
  });
}
