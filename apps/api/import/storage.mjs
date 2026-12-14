import { mkdir, copyFile, readFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { createSupabaseClient } from '../db/supabase.mjs';

export function createMediaStorage(config) {
  const request = config.driver === 'supabase' ? createSupabaseClient(config) : null;
  return {
    async put(file, key) {
      if (!/^audio\/[a-z0-9-]{1,100}\/[a-f0-9]{16}-(128|192)\.mp3$/.test(key))
        throw new Error('Invalid media key');
      if (request) {
        await request(`/storage/v1/object/${config.bucket}/${key}`, {
          method: 'POST',
          headers: {
            'Content-Type': 'audio/mpeg',
            'Cache-Control': 'public, max-age=31536000, immutable',
            'x-upsert': 'true',
          },
          body: await readFile(file),
        });
        return `${config.supabaseUrl}/storage/v1/object/public/${config.bucket}/${key}`;
      }
      const destination = join(config.mediaRoot, key);
      await mkdir(dirname(destination), { recursive: true });
      await copyFile(file, destination);
      return `/media/${key}`;
    },
  };
}
