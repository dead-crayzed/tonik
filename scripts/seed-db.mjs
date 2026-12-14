import '../apps/api/load-env.ts';
import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { tracks } from './demoSource.ts';
import { readConfig } from '../apps/api/config.ts';
import { createRepository } from '../apps/api/db/index.ts';
import { prepareAudio } from '../apps/api/import/audio.ts';
import { createMediaStorage } from '../apps/api/import/storage.ts';

const config = readConfig(process.env, 'importer');
const repository = await createRepository(config);
const storage = createMediaStorage(config);
const temporary = await mkdtemp(join(tmpdir(), 'tonik-seed-'));
try {
  for (const { track: demo, render } of tracks) {
    if (await repository.findBySource('tonik-demo', demo.id)) {
      console.log(`Already installed: ${demo.title}`);
      continue;
    }
    const source = join(temporary, demo.id + '.wav');
    await writeFile(source, await render());
    const prepared = await prepareAudio(source, join(temporary, demo.id), 'wav');
    const variants = [];
    for (const variant of prepared.variants) {
      const key = `audio/${demo.id}/${prepared.hash.slice(0, 16)}-${variant.bitrate}.mp3`;
      variants.push({
        bitrate: variant.bitrate,
        bytes: variant.bytes,
        url: await storage.put(variant.path, key),
      });
    }
    await repository.upsert({
      ...demo,
      kind: 'demo',
      duration: prepared.duration,
      audio: variants.find((item) => item.bitrate === 192).url,
      variants,
      source: { provider: 'tonik-demo', id: demo.id, url: '' },
      license: {
        name: 'Локальное демо Tonik',
        url: '',
        attribution: 'Синтезированный учебный фрагмент Tonik; исполнитель вымышлен.',
        changes: 'WAV преобразован в MP3 128/192 кбит/с.',
        checkedAt: new Date().toISOString(),
      },
    });
    console.log(`Installed demo: ${demo.title}`);
  }
} finally {
  await rm(temporary, { recursive: true, force: true });
  await repository.close();
}
