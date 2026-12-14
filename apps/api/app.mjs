import { resolve } from 'node:path';
import { parseCatalogQuery, RequestError } from './catalog/query.mjs';
import { serveFile } from './media.mjs';

export function createHandler({ repository, mediaRoot, frontendRoot = resolve('dist'), studio }) {
  const clients = new Map();
  function json(request, response, status, value) {
    const body = JSON.stringify(value);
    response.setHeader('Content-Type', 'application/json; charset=utf-8');
    response.setHeader('Content-Length', Buffer.byteLength(body));
    response.writeHead(status);
    response.end(request.method === 'HEAD' ? undefined : body);
  }
  return async function handle(request, response) {
    response.setHeader('X-Content-Type-Options', 'nosniff');
    try {
      if (
        studio &&
        (await studio.handle(request, response, new URL(request.url || '/', 'http://localhost'), json))
      )
        return;
      if (request.method !== 'GET' && request.method !== 'HEAD') {
        response.setHeader('Allow', 'GET, HEAD');
        throw new RequestError('Method not allowed', 405);
      }
      if ((request.url || '').length > 14000) throw new RequestError('URL too long', 414);
      const url = new URL(request.url, 'http://localhost');
      if (url.pathname.startsWith('/api/')) {
        const now = Date.now();
        const address = request.socket?.remoteAddress || 'local';
        if (clients.size > 10000)
          for (const [key, entry] of clients) if (entry.until < now) clients.delete(key);
        const entry = clients.get(address);
        if (!entry || entry.until < now) clients.set(address, { until: now + 60000, count: 1 });
        else if (++entry.count > 120) {
          response.setHeader('Retry-After', '60');
          throw new RequestError('Too many requests', 429);
        }
      }
      if (url.pathname === '/api/health') {
        await repository.health();
        json(request, response, 200, { status: 'ok' });
      } else if (url.pathname === '/api/tracks') {
        const result = await repository.list(parseCatalogQuery(url.searchParams));
        response.setHeader('Cache-Control', 'public, max-age=10');
        json(request, response, 200, result);
      } else if (url.pathname.startsWith('/api/')) {
        throw new RequestError('Not found', 404);
      } else if (url.pathname.startsWith('/media/')) {
        const key = decodeURIComponent(url.pathname.slice('/media/'.length));
        if (!/^audio\/[a-z0-9-]{1,100}\/[a-f0-9]{16}-(128|192)\.mp3$/.test(key))
          throw new RequestError('Not found', 404);
        await serveFile(request, response, mediaRoot, key, true);
      } else {
        let key = decodeURIComponent(url.pathname).replace(/^\/+/, '');
        if (!key || !key.includes('.')) key = 'index.html';
        await serveFile(request, response, frontendRoot, key, key.startsWith('assets/'));
      }
    } catch (error) {
      if (response.headersSent || response.destroyed) return;
      if (error.status === 416) {
        response.setHeader('Accept-Ranges', 'bytes');
      }
      response.setHeader('Cache-Control', 'no-store');
      const status = error instanceof RequestError ? error.status : error instanceof URIError ? 400 : 503;
      json(request, response, status, {
        error: status === 503 ? 'Каталог временно недоступен. Проверь запуск БД и сервера.' : error.message,
      });
    }
  };
}
