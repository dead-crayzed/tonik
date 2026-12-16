import { brotliCompress, gzip } from 'node:zlib';
import { promisify } from 'node:util';
import { readdir, readFile, writeFile, rm } from 'node:fs/promises';
import { join } from 'node:path';

// WAV fixtures are for the seed script. Only stream the encoded variants.
await rm('dist/audio', { recursive: true, force: true });
for (const name of await readdir('dist', { recursive: true })) {
  if (!/\.(js|css|html|svg)$/.test(name)) continue;
  const file = join('dist', name);
  const data = await readFile(file);
  if (data.length < 512) continue;
  await Promise.all([
    writeFile(file + '.br', await promisify(brotliCompress)(data)),
    writeFile(file + '.gz', await promisify(gzip)(data)),
  ]);
}
