import { createReadStream } from 'node:fs';
import { realpath, stat } from 'node:fs/promises';
import { resolve, relative, extname } from 'node:path';
import { pipeline } from 'node:stream/promises';
import { RequestError } from './catalog/query.mjs';

export function parseRange(header, size) {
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

const contentTypes = {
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

export async function serveFile(request, response, root, key, immutable = false, cacheControl) {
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
  try {
    const actual = await realpath(path);
    const actualRoot = await realpath(root);
    if (relative(actualRoot, actual).startsWith('..')) throw new RequestError('Not found', 404);
    info = await stat(actual);
  } catch (error) {
    if (error.code === 'ENOENT' || error.code === 'ENOTDIR') throw new RequestError('Not found', 404);
    throw error;
  }
  if (!info.isFile()) throw new RequestError('Not found', 404);
  const etag = `"${info.size.toString(16)}-${Math.floor(info.mtimeMs).toString(16)}"`;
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
      !request.headers['if-range'] || request.headers['if-range'] === etag ? request.headers.range : null,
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
  await pipeline(createReadStream(path, { start, end }), response);
}
