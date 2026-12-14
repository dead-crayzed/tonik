import type { IncomingMessage, ServerResponse } from 'node:http';
import { createReadStream } from 'node:fs';
import { realpath, stat } from 'node:fs/promises';
import { resolve, relative, extname } from 'node:path';
import { pipeline } from 'node:stream/promises';
import { RequestError } from './catalog/query.ts';

export function parseRange(header: string | undefined, size: number) {
  if (!header) return null;
  const match = /^bytes=(\d*)-(\d*)$/.exec(header);
  if (!match || (!match[1] && !match[2]) || size === 0) throw new RequestError('Invalid byte range', 416);
  let start, end;
  if (!match[1]) {
    const suffix = Number(match[2]);
    if (!Number.isSafeInteger(suffix) || suffix <= 0) throw new RequestError('Invalid byte range', 416);
    start = Math.max(0, size - suffix);
    end = size - 1;
  } else {
    start = Number(match[1]);
    end = match[2] ? Math.min(Number(match[2]), size - 1) : size - 1;
  }
  if (!Number.isSafeInteger(start) || !Number.isSafeInteger(end) || start > end || start >= size) {
    throw new RequestError('Invalid byte range', 416);
  }
  return { start, end };
}

const contentTypes: Record<string, string> = {
  '.woff2': 'font/woff2',
  '.wav': 'audio/wav',
  '.mp3': 'audio/mpeg',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.webp': 'image/webp',
  '.js': 'text/javascript',
  '.css': 'text/css',
  '.html': 'text/html',
  '.ico': 'image/x-icon',
};

export async function serveFile(
  request: IncomingMessage,
  response: ServerResponse,
  root: string,
  key: string,
  immutable = false,
  cacheControl?: string,
) {
  const path = resolve(root, key);
  const rel = relative(resolve(root), path);
  if (
    rel.startsWith('..') ||
    rel.startsWith('/') ||
    rel.split(/[\\/]/).some((part) => part.startsWith('.'))
  ) {
    throw new RequestError('Not found', 404);
  }
  let info;
  let actual: string;
  try {
    actual = await realpath(path);
    const actualRoot = await realpath(root);
    if (relative(actualRoot, actual).startsWith('..')) throw new RequestError('Not found', 404);
    info = await stat(actual);
  } catch (error) {
    if (['ENOENT', 'ENOTDIR'].includes((error as NodeJS.ErrnoException).code ?? ''))
      throw new RequestError('Not found', 404);
    throw error;
  }
  if (!info.isFile()) throw new RequestError('Not found', 404);
  let encoded = '';
  const ext = extname(key);
  if (['.js', '.css', '.html', '.svg'].includes(ext) && !request.headers.range) {
    response.setHeader('Vary', 'Accept-Encoding');
    const accepted = (request.headers['accept-encoding'] || '')
      .split(',')
      .map((v) => v.trim().split(';q='))
      .filter((v) => Number(v[1] ?? 1) > 0)
      .map((v) => v[0]);
    for (const [codec, suffix] of [
      ['br', '.br'],
      ['gzip', '.gz'],
    ] as const) {
      if (!accepted.includes(codec)) continue;
      try {
        const compressed = await stat(actual + suffix);
        if (!compressed.isFile() || compressed.mtimeMs < info.mtimeMs) continue;
        actual += suffix;
        info = compressed;
        encoded = codec;
        response.setHeader('Content-Encoding', codec);
        break;
      } catch {
        /* A development build may have no compressed variant. */
      }
    }
  }
  const etag = `"${encoded}${info.size.toString(16)}-${Math.floor(info.mtimeMs).toString(16)}"`;
  response.setHeader('ETag', etag);
  response.setHeader('Accept-Ranges', 'bytes');
  response.setHeader(
    'Cache-Control',
    cacheControl || (immutable ? 'public, max-age=31536000, immutable' : 'no-cache'),
  );
  response.setHeader('Content-Type', contentTypes[extname(key)] || 'application/octet-stream');
  if (request.headers['if-none-match'] === etag) {
    response.writeHead(304);
    response.end();
    return;
  }
  let range;
  try {
    range = parseRange(
      !request.headers['if-range'] || request.headers['if-range'] === etag
        ? request.headers.range
        : undefined,
      info.size,
    );
  } catch (error) {
    response.setHeader('Content-Range', `bytes */${info.size}`);
    throw error;
  }
  const start = range?.start ?? 0;
  const end = range?.end ?? info.size - 1;
  response.setHeader('Content-Length', Math.max(0, end - start + 1));
  if (range) response.setHeader('Content-Range', `bytes ${start}-${end}/${info.size}`);
  response.writeHead(range ? 206 : 200);
  if (request.method === 'HEAD' || info.size === 0) {
    response.end();
    return;
  }
  await pipeline(createReadStream(actual, { start, end }), response);
}
