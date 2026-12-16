import '../../apps/api/load-env.ts';
import { mkdir, mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { parseArgs } from 'node:util';
import { readConfig } from '../../apps/api/config.ts';
import { createRepository } from '../../apps/api/db/index.ts';
import { connectionDiagnostic } from '../../apps/api/db/connection-diagnostic.ts';
import { createMediaStorage } from '../../apps/api/import/storage.ts';
import { checkAudioTools } from '../../apps/api/import/audio.ts';
import { validateManifest } from '../../apps/api/import/manifest.ts';
import { downloadAudio } from '../../apps/api/import/download.ts';
import { checkCurl } from '../../apps/api/import/curl.ts';
import { acquireImportLock } from '../../apps/api/import/lock.ts';
import { installTrack } from '../../apps/api/import/install.ts';

async function main() {
  const { values, positionals } = parseArgs({
    options: {
      'dry-run': { type: 'boolean' },
      help: { type: 'boolean', short: 'h' },
      downloader: { type: 'string', default: process.env.TRACKS_DOWNLOADER || 'fetch' },
    },
    allowPositionals: true,
  });
  if (values.help) {
    console.log(
      'Установка настоящих треков из проверенного списка.\n\nnpm run tracks:import -- --dry-run\nnpm run tracks:import\nnpm run tracks:import -- --downloader=curl\nnpm run tracks:import -- --downloader=curl-range\nnpm run tracks:diagnose\nnpm run tracks:import -- scripts/catalog/manifests/my-tracks.json\n\nНужны FFmpeg/ffprobe и доступ к источнику музыки. Запускай без sudo.',
    );
    return;
  }
  if (!['fetch', 'curl', 'curl-range'].includes(values.downloader))
    throw new Error('Выбери --downloader=fetch, curl или curl-range');
  if (positionals.length > 1 || (positionals[0] && !positionals[0].endsWith('.json'))) {
    throw new Error(
      'Укажи один JSON manifest или используй список по умолчанию. Справка: npm run tracks:import -- --help',
    );
  }
  const manifest = resolve(positionals[0] || 'scripts/catalog/manifests/starter-tracks.json');
  const entries = validateManifest(JSON.parse(await readFile(manifest, 'utf8')));
  console.log(`Проверено записей: ${entries.length}.`);
  for (const item of entries) console.log(`  ${item.title} — ${item.author} · ${item.license}`);
  if (values['dry-run']) {
    console.log('Список корректен. Скачивание и запись в БД не выполнялись.');
    return;
  }
  try {
    await checkAudioTools();
  } catch {
    throw new Error('Нужны ffmpeg и ffprobe с MP3-кодеком libmp3lame. На Arch Linux: sudo pacman -S ffmpeg');
  }
  if (values.downloader.startsWith('curl')) await checkCurl();
  console.log(
    `Загрузчик: ${values.downloader}${values.downloader.startsWith('curl') ? ' (IPv4, HTTP/1.1)' : ''}.`,
  );
  const config = readConfig(process.env, 'importer');
  console.log(`Режим БД: ${config.driver}; подключение импортёра…`);
  const controller = new AbortController();
  const cancel = () => {
    controller.abort(new Error('Импорт отменён пользователем'));
  };
  process.once('SIGINT', cancel);
  process.once('SIGTERM', cancel);
  let repository;
  let temporary;
  let lock;
  const lockPath = resolve('.data/import.lock');
  try {
    repository = await createRepository(config);
    try {
      await repository.health();
    } catch (error) {
      const diagnostic = connectionDiagnostic(error);
      throw new Error(`Проверка БД не прошла (${diagnostic.code}). ${diagnostic.hint}`, { cause: error });
    }
    await mkdir(dirname(lockPath), { recursive: true });
    lock = await acquireImportLock(lockPath);
    const storage = createMediaStorage(config);
    temporary = await mkdtemp(join(tmpdir(), 'tonik-import-'));
    const summary = { installed: 0, skipped: 0, failed: 0 };
    for (const [index, item] of entries.entries()) {
      controller.signal.throwIfAborted();
      console.log(`\n[${index + 1}/${entries.length}] ${item.title}`);
      let lastReportedPercent = -1;
      try {
        const result = await installTrack(item, {
          repository,
          storage,
          directory: temporary,
          download: (url, path) =>
            downloadAudio(url, path, {
              transport: values.downloader,
              signal: controller.signal,
              onBytes: (bytes, total) => {
                const percent = total ? Math.floor((bytes / total) * 100) : null;
                if (
                  percent !== null &&
                  lastReportedPercent >= 0 &&
                  percent < lastReportedPercent + 5 &&
                  percent !== 100
                )
                  return;
                if (percent !== null) lastReportedPercent = percent;
                console.log(
                  `  Получено ${(bytes / 1000000).toFixed(2)} МБ${total ? ` из ${(total / 1000000).toFixed(2)} МБ (${percent}%)` : ''}.`,
                );
              },
              onRetry: (number) =>
                console.log(
                  `  Повтор ${values.downloader === 'curl-range' ? 'блока' : 'скачивания'} ${number}/3…`,
                ),
            }),
          onProgress: (stage) => console.log(`  ${stage}…`),
        });
        summary[result.status]++;
        if (result.status === 'skipped') {
          console.log('  Уже установлен: пропущен без повторного скачивания.');
        } else {
          const megabytes = result.track.variants.reduce((sum, variant) => sum + variant.bytes, 0) / 1000000;
          console.log(
            `  Установлен: ${Math.round(result.track.duration)} сек., оба качества ${megabytes.toFixed(2)} МБ.`,
          );
        }
      } catch (error) {
        if (controller.signal.aborted) throw controller.signal.reason;
        summary.failed++;
        console.error(`  Ошибка: ${error.message}`);
        process.exitCode = 1;
      }
    }
    console.log(
      `\nИтого: установлено ${summary.installed}, уже было ${summary.skipped}, ошибок ${summary.failed}.`,
    );
    const page = await repository.list({ page: 1, pageSize: 1 });
    console.log(`Треков в выбранной БД: ${page.catalogTotal}.`);
    if (summary.installed || summary.skipped)
      console.log('Обнови страницу Tonik или нажми «Обновить каталог». Перезапуск сервера не нужен.');
    if (summary.failed)
      console.log('Повтори команду после исправления ошибки: установленные записи будут пропущены.');
  } finally {
    process.removeListener('SIGINT', cancel);
    process.removeListener('SIGTERM', cancel);
    try {
      if (repository) await repository.close();
    } finally {
      try {
        if (temporary) await rm(temporary, { recursive: true, force: true });
      } finally {
        if (lock) {
          await lock.close();
          await rm(lockPath, { force: true });
        }
      }
    }
  }
}

try {
  await main();
} catch (error) {
  console.error(`Установка не завершена: ${error.message}`);
  process.exitCode = 1;
}
