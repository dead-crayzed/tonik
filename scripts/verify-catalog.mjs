import sharp from 'sharp';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { demoTracks as tracks } from '../apps/web/data/demoTracks.ts';
import { moods } from '../apps/web/data/tracks.ts';

assert.ok(tracks.length > 0, 'Catalog must not be empty');
assert.equal(new Set(tracks.map(track => track.id)).size, tracks.length, 'Track IDs must be unique');
for (const track of tracks) {
  assert.ok(track.title && track.author && track.genre, `Missing metadata: ${track.id}`);
  assert.ok(moods.includes(track.mood), `Unknown mood: ${track.id}`);
  const cover = readFileSync(new URL(`../public${track.image}`, import.meta.url), 'utf8');
  assert.equal((await sharp(Buffer.from(cover)).metadata()).format, 'svg', track.id);
  await sharp(Buffer.from(cover)).resize(96).png().toBuffer();
  const audio = readFileSync(new URL(`../public${track.audio}`, import.meta.url));
  assert.equal(audio.toString('ascii', 0, 4), 'RIFF', `Invalid WAV: ${track.id}`);
  assert.equal(audio.toString('ascii', 8, 12), 'WAVE', `Invalid WAV format: ${track.id}`);
  const bytesPerSecond = audio.readUInt32LE(28);
  const dataSize = audio.readUInt32LE(40);
  assert.equal(dataSize, audio.length - 44, `Truncated audio: ${track.id}`);
  assert.equal(dataSize / bytesPerSecond, 12, `Expected a 12-second demo: ${track.id}`);
}
console.log(`Catalog verified: ${tracks.length} tracks, unique IDs, valid moods, SVG covers and complete 12-second WAV files.`);
