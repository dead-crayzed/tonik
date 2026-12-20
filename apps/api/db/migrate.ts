import { existsSync } from 'node:fs';
import { mkdir, copyFile, rm, stat } from 'node:fs/promises';
import { join } from 'node:path';
import { randomUUID } from 'node:crypto';
import { DatabaseSync } from 'node:sqlite';
import type { Release } from '../../../packages/contracts/index.ts';
import type { Database, Query } from './application.ts';
import { keyFor, setVariants } from '../catalog/tracks.ts';
import { convertImage } from '../services/uploads.ts';

type OldUser = { id: string; email: string; name: string; password: string };
type OldRow = { id: string; artist: string; payload: string; status: string; created: number };
type Options = { legacyPath: string; legacyMedia: string; appMedia: string };
async function register(tx: Query, owner: string, version: string, bytes: number) {
  await tx.run(
    'INSERT INTO media(id,owner_id,bytes,created) VALUES(?,?,?,?)',
    version,
    owner,
    bytes,
    Date.now(),
  );
}

// Run once on a separate DB. Keep every v1 file and credential intact. Do not copy active sessions.
export async function migrateLegacy(db: Database, { legacyPath, legacyMedia, appMedia }: Options) {
  const done = "SELECT name FROM migration_log WHERE name='studio-v1'";
  if (!existsSync(legacyPath) || (await db.get(done))) return;
  const legacy = new DatabaseSync(legacyPath, { readOnly: true });
  const written: string[] = [];
  try {
    legacy.exec('BEGIN');
    const users = legacy.prepare('SELECT id,email,name,password FROM artists').all() as OldUser[];
    const rows = legacy.prepare('SELECT id,artist,payload,status,created FROM releases').all() as OldRow[];
    legacy.exec('COMMIT');
    await db.transaction(async (tx) => {
      if (await tx.get(done)) return;
      const now = Date.now();
      for (const user of users) {
        await tx.run(
          "INSERT INTO users(id,email,name,password,role,created) VALUES(?,?,?,?,'artist',?)",
          user.id,
          user.email,
          user.name,
          user.password,
          now,
        );
        await tx.run('INSERT INTO artists(id,owner_id,name) VALUES(?,?,?)', user.id, user.id, user.name);
      }
      for (const row of rows) {
        const track = JSON.parse(row.payload) as Release;
        if (!/^[a-f0-9-]{36}$/.test(row.id) || row.id !== track.id) throw new Error('Invalid v1 identifier');
        let image = '/covers/side-b.svg';
        const ext = /\/cover\.(jpg|png)(?:\?|$)/.exec(track.image)?.[1];
        if (ext) {
          const version = randomUUID();
          const folder = join(appMedia, version);
          written.push(folder);
          try {
            const bytes = await convertImage(join(legacyMedia, row.id, 'cover.' + ext), folder);
            await register(tx, row.artist, version, bytes);
            image = `/api/studio/releases/${row.id}/cover.webp?v=${version}`;
          } catch (error) {
            if ((error as NodeJS.ErrnoException).code) throw error;
            await rm(folder, { recursive: true, force: true });
            console.warn('Повреждённая обложка v1 заменена резервной:', row.id);
          }
        }
        await tx.run(
          `INSERT INTO tracks(id,artist_id,title,genre,mood,search_key,story,image,duration,kind,credits,state,rights,created)
          VALUES(?,?,?,?,?,?,?,?,?,'music',?,?,?,?)`,
          row.id,
          row.artist,
          track.title,
          track.genre,
          track.mood,
          keyFor(track.title, track.author, track.genre),
          track.story,
          image,
          track.duration,
          JSON.stringify({ source: track.source, license: track.license }),
          row.status,
          Number(track.rights),
          row.created,
        );
        if (track.audio) {
          const version = randomUUID();
          const folder = join(appMedia, version);
          written.push(folder);
          await mkdir(folder, { recursive: true, mode: 0o700 });
          const variants = [];
          for (const bitrate of [128, 192]) {
            const file = bitrate + '.mp3';
            const path = join(folder, file);
            await copyFile(join(legacyMedia, row.id, 'audio', file), path);
            variants.push({
              bitrate,
              bytes: (await stat(path)).size,
              url: `/api/studio/releases/${row.id}/${file}?v=${version}`,
            });
          }
          await register(
            tx,
            row.artist,
            version,
            variants.reduce((n, v) => n + v.bytes, 0),
          );
          await setVariants(tx, row.id, variants);
        }
      }
      await tx.run("INSERT INTO migration_log(name,created) VALUES('studio-v1',?)", now);
    });
  } catch (error) {
    await Promise.all(written.map((dir) => rm(dir, { recursive: true, force: true })));
    throw error;
  } finally {
    legacy.close();
  }
}
