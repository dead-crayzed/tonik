import type { IncomingMessage, ServerResponse } from 'node:http';
import { resolve } from 'node:path';
import { parseCatalogQuery, RequestError } from './catalog/query.ts';
import { search } from './catalog/search.ts';
import { fromTracks, visible } from './catalog/tracks.ts';
import type { Database } from './db/application.ts';
import { serveFile } from './media.ts';
import { auth, currentUser } from './modules/auth.ts';
import { artists } from './modules/artists.ts';
import { library } from './modules/library.ts';
import { admin, report } from './modules/admin.ts';
import { studio } from './modules/releases.ts';
import { serveAsset } from './services/assets.ts';
import { fail, limiter, methodNotAllowed, type Context } from './http/request.ts';

type Options = {
  repository: {
    health(): Promise<unknown>;
    list(options: ReturnType<typeof parseCatalogQuery>): Promise<unknown>;
  };
  mediaRoot: string;
  frontendRoot?: string;
  database?: Database;
  appMedia?: string;
  secure?: boolean;
  sessionName?: Context['sessionName'];
  storageOrigin?: string;
};
const read = (method: string) => method === 'GET' || method === 'HEAD';

async function route(ctx: Context) {
  const { path, method } = ctx;
  if (read(method) && (await serveAsset(ctx))) return;
  if (['/login', '/logout', '/session', '/register'].includes(path)) return auth(ctx);
  if (path === '/public' || path === '/tracks') {
    if (!read(method)) methodNotAllowed();
    return ctx.send(await search(ctx));
  }
  if (path === '/admin') return admin(ctx);
  if (path === '/reports') return report(ctx);
  if (path.startsWith('/releases')) return studio(ctx);
  if (path.startsWith('/artists/') || path.startsWith('/profile')) return artists(ctx);
  if (/^\/(library|favorites|history|playlists|follows)(\/|$)/.test(path)) return library(ctx);
  fail('Раздел не найден.', 404);
}

export function createHandler({
  repository,
  mediaRoot,
  frontendRoot = resolve('dist'),
  database: db,
  appMedia = resolve('.data/media-v2'),
  secure = false,
  sessionName = 'sb_session',
  storageOrigin = '',
}: Options) {
  const limit = limiter(360);
  const assets = limiter(1800);
  const csp = `default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; media-src 'self' ${storageOrigin}; img-src 'self' data: blob:; base-uri 'none'; object-src 'none'; frame-ancestors 'none'; form-action 'self'`;
  return async function handle(request: IncomingMessage, response: ServerResponse) {
    response.setHeader('X-Content-Type-Options', 'nosniff');
    response.setHeader('Content-Security-Policy', csp);
    response.setHeader('X-Frame-Options', 'DENY');
    response.setHeader('Referrer-Policy', 'no-referrer');
    response.setHeader('Cross-Origin-Resource-Policy', 'same-origin');
    response.setHeader('Permissions-Policy', 'camera=(), microphone=(), geolocation=()');
    if (secure) response.setHeader('Strict-Transport-Security', 'max-age=31536000');
    const method = request.method ?? 'GET';
    const send = (data: unknown, status = 200) => {
      const body = JSON.stringify(data);
      response.setHeader('Content-Type', 'application/json; charset=utf-8');
      response.setHeader('Content-Length', Buffer.byteLength(body));
      response.writeHead(status);
      response.end(method === 'HEAD' ? undefined : body);
    };
    try {
      if ((request.url ?? '').length > 14000) fail('Слишком длинный адрес.', 414);
      const url = new URL(request.url ?? '/', 'http://localhost');
      const name = url.pathname;
      if (name.startsWith('/api/')) {
        response.setHeader('Cache-Control', 'private, no-store');
        const media = /\.(webp|mp3)$/.test(name);
        (media ? assets : limit)(request.socket.remoteAddress ?? 'local', response);
        if (name === '/api/health') {
          if (!read(method)) methodNotAllowed();
          await repository.health();
          await db?.get('SELECT 1');
          return send({ status: 'ok' });
        }
        if (!db) {
          if (!read(method)) methodNotAllowed();
          if (name === '/api/tracks') return send(await repository.list(parseCatalogQuery(url.searchParams)));
          fail('Не найдено.', 404);
        }
        if (
          !read(method) &&
          (request.headers['x-studio-request'] !== '1' || request.headers['sec-fetch-site'] === 'cross-site')
        )
          fail('Запрос отклонён.', 403);
        const path = name.startsWith('/api/studio/') ? name.slice(11) : name.slice(4);
        const user = await currentUser(db, request, sessionName);
        await route({
          db,
          request,
          response,
          url,
          path,
          method,
          user,
          send,
          mediaRoot: appMedia,
          secure,
          sessionName,
        });
        return;
      }
      if (!read(method)) methodNotAllowed();
      if (name.startsWith('/media/')) {
        const key = decodeURIComponent(name.slice(7));
        if (!/^audio\/[a-z0-9-]{1,100}\/[a-f0-9]{16}-(128|192)\.mp3$/.test(key)) fail('Не найдено.', 404);
        if (
          db &&
          !(await db.get(
            `SELECT t.id FROM ${fromTracks} JOIN audio_variants v ON v.track_id=t.id WHERE v.url=? AND ${visible}`,
            name,
          ))
        )
          fail('Не найдено.', 404);
        await serveFile(request, response, mediaRoot, key, true, db ? 'private, no-cache' : undefined);
      } else {
        let key = decodeURIComponent(name).replace(/^\/+/, '');
        if (!key || !key.includes('.')) key = 'index.html';
        if (/\.(br|gz)$/.test(key)) fail('Не найдено.', 404);
        await serveFile(request, response, frontendRoot, key, key.startsWith('assets/'));
      }
    } catch (error) {
      if (response.headersSent || response.destroyed) return;
      response.setHeader('Cache-Control', 'no-store');
      if (error instanceof RequestError) return send({ error: error.message }, error.status);
      if (error instanceof URIError) return send({ error: 'Некорректный адрес.' }, 400);
      // Never log credentials, request bodies, query strings or raw database errors.
      console.error(
        JSON.stringify({
          event: 'request_failed',
          method,
          category: (request.url || '/').startsWith('/api/') ? 'api' : 'media',
          time: Date.now(),
        }),
      );
      send({ error: 'Сервис временно недоступен. Повтори попытку.' }, 503);
    }
  };
}
