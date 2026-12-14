export type DownloadOptions = {
  maximumBytes?: number;
  chunkSize?: number;
  requestCurl?: typeof curlRequest;
  signal?: AbortSignal;
  onBytes?: (bytes: number, total?: number) => void;
  onRetry?: (attempt: number) => void;
  pause?: typeof delay;
};
import { mkdtemp, open, readFile, rm, stat } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { setTimeout as delay } from 'node:timers/promises';
import { curlRequest } from './curl.ts';
import { validateSourceUrl } from './source-url.ts';

export function validateContentRange(
  header: string | null,
  offset: number,
  requestedEnd: number,
  bytes: number,
  maximumBytes: number,
) {
  const match = /^bytes (\d+)-(\d+)\/(\d+)$/.exec(header || '');
  if (!match) throw new Error('Источник не вернул корректный Content-Range. Частичный файл не опубликован.');
  const [start, end, total] = match.slice(1).map(Number) as [number, number, number];
  if (
    ![start, end, total].every(Number.isSafeInteger) ||
    start !== offset ||
    end < start ||
    end > requestedEnd ||
    end >= total ||
    total > maximumBytes ||
    total <= 0 ||
    bytes !== end - start + 1
  ) {
    throw new Error(
      'Диапазон, размер блока или общий размер файла не совпадают. Частичный файл не опубликован.',
    );
  }
  return { start, end, total };
}

export async function downloadInRanges(
  value: string,
  destination: string,
  {
    maximumBytes = 30 * 1024 * 1024,
    chunkSize = 65536,
    requestCurl = curlRequest,
    signal,
    onBytes = () => {},
    onRetry = () => {},
    pause = delay,
  }: DownloadOptions = {},
) {
  let url = validateSourceUrl(value);
  if (!Number.isSafeInteger(maximumBytes) || maximumBytes < 1)
    throw new Error('Invalid maximum download size');
  if (!Number.isSafeInteger(chunkSize) || chunkSize < 1 || chunkSize > 1024 * 1024)
    throw new Error('Invalid range chunk size');
  signal?.throwIfAborted();
  const temporary = await mkdtemp(join(tmpdir(), 'tonik-ranges-'));
  const part = join(temporary, 'chunk');
  let output;
  let complete = false;
  let offset = 0;
  let total: number | null = null;
  let identity: { etag: string | null; modified: string | null; ifRange?: string } | null = null;
  try {
    output = await open(destination, 'w');
    while (total === null || offset < total) {
      signal?.throwIfAborted();
      const end = Math.min(offset + chunkSize - 1, (total ?? maximumBytes) - 1);
      let response;
      for (let attempt = 0; attempt < 3; attempt++) {
        try {
          const deadline = Date.now() + 20000;
          for (let redirect = 0; redirect <= 4; redirect++) {
            response = await requestCurl(url, part, {
              maximumBytes: chunkSize,
              timeoutMs: Math.max(1, deadline - Date.now()),
              signal,
              range: `${offset}-${end}`,
              ifRange: identity?.ifRange,
            });
            if (![301, 302, 303, 307, 308].includes(response.status)) break;
            const location = response.headers.get('location');
            if (!location || redirect === 4) throw new Error('Too many or invalid redirects');
            url = validateSourceUrl(new URL(location, url).href);
          }
          if (!response) throw new Error('Empty curl response');
          if (response.status !== 206) {
            const error: Error & { retryable?: boolean } = new Error(
              `Для загрузки по частям нужен HTTP 206, получен HTTP ${response.status}. Файл не будет собран из неподтверждённых частей.`,
            );
            error.retryable = response.status >= 500;
            throw error;
          }
          break;
        } catch (error) {
          if (signal?.aborted) throw signal.reason;
          if (!(error as { retryable?: boolean }).retryable || attempt === 2) throw error;
          onRetry(attempt + 2);
          await pause(500 * 2 ** attempt, undefined, { signal });
        }
      }
      if (!response) throw new Error('Empty curl response');
      const type = response.headers.get('content-type') || '';
      if (/text\/|application\/(json|xml)/i.test(type))
        throw new Error('Источник вернул текст вместо аудиоблока.');
      const bytes = (await stat(part)).size;
      const block = validateContentRange(
        response.headers.get('content-range'),
        offset,
        end,
        bytes,
        maximumBytes,
      );
      if (total !== null && total !== block.total)
        throw new Error('Размер исходника изменился во время скачивания.');
      const etag = response.headers.get('etag');
      const modified = response.headers.get('last-modified');
      if (
        identity &&
        ((identity.etag && identity.etag !== etag) || (identity.modified && identity.modified !== modified))
      ) {
        throw new Error('Версия исходника изменилась во время скачивания.');
      }
      if (!identity) {
        identity = {
          etag,
          modified,
          ifRange:
            etag && !etag.startsWith('W/')
              ? etag
              : modified && Number.isFinite(Date.parse(modified))
                ? modified
                : undefined,
        };
      }
      total = block.total;
      const buffer = await readFile(part);
      if (buffer.length !== bytes) throw new Error('Размер временного блока изменился.');
      let written = 0;
      while (written < buffer.length) {
        const result = await output.write(buffer, written, buffer.length - written, offset + written);
        if (!result.bytesWritten) throw new Error('Не удалось записать блок на диск.');
        written += result.bytesWritten;
      }
      offset = block.end + 1;
      onBytes(offset, total);
      await rm(part, { force: true });
    }
    signal?.throwIfAborted();
    await output.sync();
    signal?.throwIfAborted();
    complete = true;
  } finally {
    try {
      if (output) await output.close();
    } finally {
      try {
        await rm(temporary, { recursive: true, force: true });
      } finally {
        if (!complete) await rm(destination, { force: true });
      }
    }
  }
}
