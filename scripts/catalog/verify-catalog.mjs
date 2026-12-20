import { execFileSync } from 'node:child_process';
import sharp from 'sharp';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import tracks from '../../catalog/tracks.json' with { type: 'json' };
import { moods } from '../../packages/contracts/index.ts';

assert.ok(tracks.length > 0, 'Catalog must not be empty');
assert.equal(new Set(tracks.map((track) => track.id)).size, tracks.length, 'Track IDs must be unique');
for (const track of tracks) {
  assert.ok(track.title && track.author && track.genre, `Missing metadata: ${track.id}`);
  assert.ok(moods.includes(track.mood), `Unknown mood: ${track.id}`);
  const cover = readFileSync(new URL(`../../public/covers/${track.id}.svg`, import.meta.url), 'utf8');
  assert.equal((await sharp(Buffer.from(cover)).metadata()).format, 'svg', track.id);
  await sharp(Buffer.from(cover)).resize(96).png().toBuffer();

  for (const bitrate of [128, 192]) {
    const duration = Number(
      execFileSync('ffprobe', [
        '-v',
        'error',
        '-show_entries',
        'format=duration',
        '-of',
        'csv=p=0',
        'catalog/' + track.id + '-' + bitrate + '.mp3',
      ]),
    );
    assert.ok(Math.abs(duration - 45) < 0.1, track.id);
  }
  assert.equal(new URL(track.url).protocol, 'https:');
}
console.log('Verified tracks:', tracks.length);
