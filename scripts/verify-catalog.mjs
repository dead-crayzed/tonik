import sharp from 'sharp';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { tracks } from './demoSource.ts';
import { moods } from '../packages/contracts/index.ts';

assert.ok(tracks.length > 0, 'Catalog must not be empty');
assert.equal(new Set(tracks.map(({ track }) => track.id)).size, tracks.length, 'Track IDs must be unique');
for (const { track, render, seconds } of tracks) {
  assert.ok(track.title && track.author && track.genre, `Missing metadata: ${track.id}`);
  assert.ok(moods.includes(track.mood), `Unknown mood: ${track.id}`);
  const cover = readFileSync(new URL(`../public${track.image}`, import.meta.url), 'utf8');
  assert.equal((await sharp(Buffer.from(cover)).metadata()).format, 'svg', track.id);
  await sharp(Buffer.from(cover)).resize(96).png().toBuffer();
  const audio = await render();
  assert.equal(audio.toString('ascii', 0, 4), 'RIFF', `Invalid WAV: ${track.id}`);
  assert.equal(audio.toString('ascii', 8, 12), 'WAVE', `Invalid WAV format: ${track.id}`);
  const bytesPerSecond = audio.readUInt32LE(28);
  const dataSize = audio.readUInt32LE(40);
  assert.equal(dataSize, audio.length - 44, `Truncated audio: ${track.id}`);
  assert.ok(Math.abs(dataSize / bytesPerSecond - seconds) < 0.001, `Invalid duration: ${track.id}`);
}
console.log(
  `Catalog verified: ${tracks.length} tracks, unique IDs, valid moods, SVG covers and complete WAV files.`,
);
