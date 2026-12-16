import '../../apps/api/load-env.ts';
import { readFile } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import { join } from 'node:path';
import tracks from '../../catalog/tracks.json' with { type: 'json' };
import { readConfig } from '../../apps/api/config.ts';
import { createRepository } from '../../apps/api/db/index.ts';
import { createMediaStorage } from '../../apps/api/import/storage.ts';

const config = readConfig(process.env, 'importer');
const repository = await createRepository(config);
const storage = createMediaStorage(config);

try {
  // Preserve the original source key so existing playlists keep their references.
  const provider = 'tonik-demo';
  for (const { url, ...track } of tracks) {
    const current = await repository.findBySource(provider, track.id);
    if (current?.source.url === url) continue;
    const variants = [];
    for (const bitrate of [128, 192]) {
      const file = join('catalog', track.id + '-' + bitrate + '.mp3');
      const bytes = await readFile(file);
      const hash = createHash('sha256').update(bytes).digest('hex').slice(0, 16);
      const key = `audio/${track.id}/${hash}-${bitrate}.mp3`;
      variants.push({ bitrate, bytes: bytes.length, url: await storage.put(file, key) });
    }
    await repository.upsert({
      ...track,
      image: '/covers/' + track.id + '.svg',
      kind: 'music',
      duration: 45,
      audio: variants.find((item) => item.bitrate === 192).url,
      variants,
      source: { provider, id: track.id, url },
      license: {
        name: 'CC BY 4.0',
        url: 'https://creativecommons.org/licenses/by/4.0/',
        attribution: `${track.title} — ${track.author}`,
        changes: 'Фрагмент 00:06–00:51 с плавным началом и концом, MP3 128/192 кбит/с.',
        checkedAt: new Date().toISOString(),
      },
    });
    console.log(`Installed: ${track.title}`);
  }
} finally {
  await repository.close();
}
