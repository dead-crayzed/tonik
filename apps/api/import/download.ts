import type { DownloadOptions } from './range-download.ts';
import { createWriteStream } from 'node:fs';
import { stat } from 'node:fs/promises';
import { curlRequest } from './curl.ts';
import { Readable, Transform } from 'node:stream';
import { pipeline } from 'node:stream/promises';
import { setTimeout as delay } from 'node:timers/promises';

import { validateSourceUrl } from './source-url.ts';
import { downloadInRanges } from './range-download.ts';
export { validateSourceUrl } from './source-url.ts';

export async function downloadAudio(
  value: string,
  destination: string,
  {
    fetcher = fetch,
    maximumBytes = 30 * 1024 * 1024,
    transport = 'fetch',
    requestCurl = curlRequest,
    onRetry = () => {},
    signal: externalSignal,
    onBytes = () => {},
  }: DownloadOptions & { transport?: string; fetcher?: typeof fetch } = {},
) {
  if (!['fetch', 'curl', 'curl-range'].includes(transport)) throw new Error('Unknown downloader');
  if (transport === 'curl-range')
    return downloadInRanges(value, destination, {
      maximumBytes,
      requestCurl,
      signal: externalSignal,
      onBytes,
      onRetry,
    });
  const original = validateSourceUrl(value);
  for (let attempt = 0; attempt < 3; attempt++) {
    externalSignal?.throwIfAborted();
    try {
      let url = original;
      let response:
        (Pick<Response, 'ok' | 'headers' | 'status'> & Partial<Pick<Response, 'body'>>) | undefined;
      const signal = AbortSignal.any([
        AbortSignal.timeout(60000),
        ...(externalSignal ? [externalSignal] : []),
      ]);
      const deadline = Date.now() + 60000;
      for (let redirect = 0; redirect <= 4; redirect++) {
        response =
          transport === 'curl'
            ? await requestCurl(url, destination, {
                maximumBytes,
                timeoutMs: Math.max(1, deadline - Date.now()),
                signal: externalSignal,
                onBytes,
              })
            : await fetcher(url, {
                redirect: 'manual',
                signal,
                headers: { 'User-Agent': 'TonikMusicImporter/1.0' },
              });
        if ([301, 302, 303, 307, 308].includes(response.status)) {
          const location = response.headers.get('location');
          await response.body?.cancel();
          if (!location || redirect === 4) throw new Error('Too many or invalid redirects');
          url = validateSourceUrl(new URL(location, url).href);
          continue;
        }
        break;
      }
      if (!response) throw new Error('Empty response');
      if (!response.ok) {
        await response.body?.cancel();
        const error: Error & { retryable?: boolean } = new Error(
          `Audio source returned HTTP ${response.status}`,
        );
        error.retryable = response.status === 429 || response.status >= 500;
        throw error;
      }
      const length = Number(response.headers.get('content-length') || 0);
      const contentType = response.headers.get('content-type') || '';
      if (length > maximumBytes || /text\/|application\/(json|xml)/i.test(contentType)) {
        await response.body?.cancel();
        throw new Error('Source is not audio or exceeds the download limit');
      }
      if (transport === 'curl') {
        const bytes = (await stat(destination)).size;
        if (!bytes || bytes > maximumBytes) throw new Error('Audio is empty or exceeds the download limit');
        return;
      }
      if (!response.body) throw new Error('Empty audio response');
      let received = 0;
      const limiter = new Transform({
        transform(chunk, _encoding, callback) {
          received += chunk.length;
          callback(received > maximumBytes ? new Error('Audio exceeds the download limit') : null, chunk);
        },
      });
      await pipeline(Readable.fromWeb(response.body), limiter, createWriteStream(destination), { signal });
      if (!received) throw new Error('Empty audio file');
      return;
    } catch (caught) {
      if (!(caught instanceof Error)) throw caught;
      const error = caught as Error & { retryable?: boolean; cause?: NodeJS.ErrnoException };
      if (externalSignal?.aborted) throw externalSignal.reason;
      const retryable =
        error.retryable || error instanceof TypeError || ['TimeoutError', 'AbortError'].includes(error.name);
      if (!retryable || attempt === 2) {
        // Keep diagnostics useful without persisting URLs with tokens or response bodies.
        const reason = ['TimeoutError', 'AbortError'].includes(error.name)
          ? 'Истёк таймаут скачивания. Проверь источник: npm run tracks:diagnose'
          : error instanceof TypeError
            ? `Сетевая ошибка (${error.cause?.code || 'network'}). Проверь источник: npm run tracks:diagnose`
            : error.message;
        throw new Error(reason, { cause: caught });
      }
      onRetry(attempt + 2);
      await delay(500 * 2 ** attempt, undefined, { signal: externalSignal });
    }
  }
}
