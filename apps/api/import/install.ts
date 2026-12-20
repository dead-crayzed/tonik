import type { ManifestItem } from './manifest.ts';
import type { createRepository } from '../db/index.ts';
import type { createMediaStorage } from './storage.ts';
import type { SourceTrack } from '../catalog/sync.ts';
type InstallOptions = {
  repository: Awaited<ReturnType<typeof createRepository>>;
  storage: ReturnType<typeof createMediaStorage>;
  directory: string;
  download?: typeof downloadAudio;
  prepare?: typeof prepareAudio;
  onProgress?: (stage: string) => void;
};
import { join } from 'node:path';
import { downloadAudio } from './download.ts';
import { prepareAudio } from './audio.ts';

export async function installTrack(
  item: ManifestItem,
  {
    repository,
    storage,
    directory,
    download = downloadAudio,
    prepare = prepareAudio,
    onProgress = () => {},
  }: InstallOptions,
) {
  const existing = await repository.findBySource(item.provider, item.sourceId);
  if (existing) return { status: 'skipped', track: existing };
  await repository.recordJob(item.id, 'processing');
  try {
    const input = join(directory, `${item.id}.source`);
    onProgress('Скачивание исходной записи');
    await download(item.downloadUrl, input);
    onProgress('Проверка аудио и создание MP3 128/192 кбит/с');
    const prepared = await prepare(input, join(directory, item.id));
    const variants = [];
    for (const variant of prepared.variants) {
      onProgress(`Сохранение MP3 ${variant.bitrate} кбит/с`);
      const key = `audio/${item.id}/${prepared.hash.slice(0, 16)}-${variant.bitrate}.mp3`;
      variants.push({
        bitrate: variant.bitrate,
        bytes: variant.bytes,
        url: await storage.put(variant.path, key),
      });
    }
    const track: SourceTrack = {
      id: item.id,
      title: item.title,
      author: item.author,
      genre: item.genre,
      mood: item.mood,
      image: item.image,
      kind: 'music',
      duration: prepared.duration,
      audio: variants.find((variant) => variant.bitrate === 192)!.url,
      variants,
      source: {
        provider: item.provider,
        id: item.sourceId,
        url: item.sourceUrl,
        evidenceUrl: item.evidenceUrl,
        reviewedAt: item.reviewedAt,
        sha256: prepared.hash,
      },
      license: {
        name: item.license,
        url: item.licenseUrl,
        attribution: item.attribution,
        checkedAt: item.reviewedAt,
        changes: 'Техническое преобразование в MP3 128/192 кбит/с; содержание не изменено.',
      },
    };
    // Publish only after every audio variant is stored successfully.
    onProgress('Публикация готового трека в каталоге');
    await repository.upsert(track);
    await repository.recordJob(item.id, 'ready');
    return { status: 'installed', track };
  } catch (error) {
    await repository.recordJob(
      item.id,
      'failed',
      error instanceof Error ? error.message.slice(0, 300) : 'Import failed',
    );
    throw error;
  }
}
