import { DatabaseSync } from 'node:sqlite';
import { randomBytes, randomUUID, scrypt as scryptCallback, timingSafeEqual, createHash } from 'node:crypto';
import { promisify } from 'node:util';
import { mkdirSync } from 'node:fs';
import { mkdir, writeFile, rm, rename } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { RequestError, moods } from './catalog/query.mjs';
import { prepareAudio } from './import/audio.mjs';
import { serveFile } from './media.mjs';
const scrypt = promisify(scryptCallback);
const hash = (value) => createHash('sha256').update(value).digest('hex');
const fail = (message, status = 400) => {
  throw new RequestError(message, status);
};
async function body(request, limit = 16384) {
  if (Number(request.headers['content-length']) > limit) fail('Файл слишком большой.', 413);
  const chunks = [];
  let size = 0;
  for await (const chunk of request) {
    size += chunk.length;
    if (size > limit) fail('Файл слишком большой.', 413);
    chunks.push(Buffer.from(chunk));
  }
  return Buffer.concat(chunks);
}
async function jsonBody(request) {
  try {
    const value = JSON.parse((await body(request)).toString());
    if (!value || typeof value !== 'object' || Array.isArray(value)) fail('Некорректные данные.');
    return value;
  } catch (error) {
    if (error instanceof RequestError) throw error;
    fail('Некорректные данные.');
  }
}
function field(value, name, max, required = true) {
  if (typeof value !== 'string' || value.length > max || (required && !value.trim()))
    fail(`Проверь поле «${name}».`);
  return value.trim();
}
export function createStudio({ databasePath, mediaRoot, secureCookies = false }) {
  mkdirSync(dirname(databasePath), { recursive: true });
  const db = new DatabaseSync(databasePath);
  db.exec(`PRAGMA journal_mode=WAL; PRAGMA foreign_keys=ON; PRAGMA busy_timeout=5000;
    CREATE TABLE IF NOT EXISTS artists(id TEXT PRIMARY KEY, email TEXT UNIQUE NOT NULL, name TEXT NOT NULL, password TEXT NOT NULL);
    CREATE TABLE IF NOT EXISTS sessions(token TEXT PRIMARY KEY, artist TEXT REFERENCES artists(id), expires INTEGER NOT NULL);
    CREATE TABLE IF NOT EXISTS releases(id TEXT PRIMARY KEY, artist TEXT NOT NULL REFERENCES artists(id), payload TEXT NOT NULL, status TEXT NOT NULL DEFAULT 'draft', created INTEGER NOT NULL);
    CREATE INDEX IF NOT EXISTS releases_artist ON releases(artist);`);
  const busy = new Set();
  const limits = new Map();
  function rate(key, max) {
    const now = Date.now();
    for (const [k, v] of limits) if (v.until < now) limits.delete(k);
    const entry = limits.get(key) ?? { count: 0, until: now + 60000 };
    limits.set(key, entry);
    if (++entry.count > max) fail('Слишком много запросов. Попробуй через минуту.', 429);
  }
  function user(request) {
    const token = /(?:^|;\s*)sb_session=([a-f0-9]{64})(?:;|$)/.exec(request.headers.cookie || '')?.[1];
    return token
      ? (db
          .prepare(
            'SELECT a.id, a.name, a.email FROM sessions s JOIN artists a ON a.id=s.artist WHERE s.token=? AND s.expires>?',
          )
          .get(hash(token), Date.now()) ?? null)
      : null;
  }
  function session(response, id) {
    db.prepare('DELETE FROM sessions WHERE expires<?').run(Date.now());
    const token = randomBytes(32).toString('hex');
    db.prepare('INSERT INTO sessions VALUES(?,?,?)').run(hash(token), id, Date.now() + 7 * 86400000);
    response.setHeader(
      'Set-Cookie',
      `sb_session=${token}; HttpOnly; SameSite=Strict; Path=/; Max-Age=604800${secureCookies ? '; Secure' : ''}`,
    );
  }
  function release(row) {
    return { ...JSON.parse(row.payload), status: row.status };
  }
  function save(row, track) {
    db.prepare('UPDATE releases SET payload=?,status=? WHERE id=?').run(
      JSON.stringify(track),
      track.status,
      row.id,
    );
  }
  async function handle(request, response, url, json) {
    if (!url.pathname.startsWith('/api/studio')) return false;
    response.setHeader('Cache-Control', 'no-store');
    const method = request.method;
    const path = url.pathname.slice('/api/studio'.length);
    rate(request.socket?.remoteAddress || 'local', 240);
    if (
      !['GET', 'HEAD'].includes(method) &&
      (request.headers['x-studio-request'] !== '1' || request.headers['sec-fetch-site'] === 'cross-site')
    )
      fail('Запрос отклонён.', 403);
    const current = user(request);
    const send = (data, code = 200) => json(request, response, code, data);
    if (path === '/session' && method === 'GET') {
      send({ user: current });
      return true;
    }
    if ((path === '/register' || path === '/login') && method === 'POST') {
      rate(`auth:${request.socket?.remoteAddress || 'local'}`, 10);
      const data = await jsonBody(request);
      const email = field(data.email, 'Email', 254).toLowerCase();
      if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) fail('Проверь email.');
      if (typeof data.password !== 'string' || data.password.length < 10 || data.password.length > 128)
        fail('Пароль: от 10 до 128 символов.');
      let artist = db.prepare('SELECT * FROM artists WHERE email=?').get(email);
      if (path === '/register') {
        const name = field(data.name, 'Имя артиста', 80);
        if (artist) fail('Этот email уже зарегистрирован.', 409);
        const salt = randomBytes(16).toString('hex');
        const password = `${salt}:${(await scrypt(data.password, salt, 64)).toString('hex')}`;
        artist = { id: randomUUID(), email, name };
        try {
          db.prepare('INSERT INTO artists VALUES(?,?,?,?)').run(artist.id, email, name, password);
        } catch {
          fail('Этот email уже зарегистрирован.', 409);
        }
      } else {
        const [salt, expected] = artist?.password.split(':') || ['invalid-account', '00'.repeat(64)];
        const actual = await scrypt(data.password, salt, 64);
        if (!artist || !timingSafeEqual(actual, Buffer.from(expected, 'hex')))
          fail('Неверный email или пароль.', 401);
      }
      session(response, artist.id);
      send({ user: { id: artist.id, name: artist.name, email } });
      return true;
    }
    if (path === '/logout' && method === 'POST') {
      const token = /sb_session=([a-f0-9]{64})/.exec(request.headers.cookie || '')?.[1];
      if (token) db.prepare('DELETE FROM sessions WHERE token=?').run(hash(token));
      response.setHeader('Set-Cookie', 'sb_session=; HttpOnly; SameSite=Strict; Path=/; Max-Age=0');
      send({ ok: true });
      return true;
    }
    if (path === '/public' && method === 'GET') {
      const items = db
        .prepare("SELECT * FROM releases WHERE status='published' ORDER BY created DESC LIMIT 100")
        .all()
        .map(release);
      send({ items });
      return true;
    }
    const asset = /^\/releases\/([a-f0-9-]{36})\/(128\.mp3|192\.mp3|cover\.png|cover\.jpg)$/.exec(path);
    if (asset && ['GET', 'HEAD'].includes(method)) {
      const row = db.prepare('SELECT * FROM releases WHERE id=?').get(asset[1]);
      if (!row || (row.status !== 'published' && row.artist !== current?.id)) fail('Запись не найдена.', 404);
      if (asset[2].startsWith('cover') && release(row).image.split('?')[0] !== url.pathname) {
        fail('Обложка не найдена.', 404);
      }
      await serveFile(
        request,
        response,
        mediaRoot,
        `${asset[1]}/${asset[2].startsWith('cover') ? '' : 'audio/'}${asset[2]}`,
        false,
        'private, no-store',
      );
      return true;
    }
    if (!current) fail('Войди в кабинет артиста.', 401);
    if (path === '/releases' && method === 'GET') {
      send({
        items: db
          .prepare('SELECT * FROM releases WHERE artist=? ORDER BY created DESC')
          .all(current.id)
          .map(release),
      });
      return true;
    }
    if (path === '/releases' && method === 'POST') {
      if (db.prepare('SELECT count(*) AS n FROM releases WHERE artist=?').get(current.id).n >= 50)
        fail('Лимит альфы: 50 релизов на артиста.');
      const data = await jsonBody(request);
      const id = randomUUID();
      if (db.prepare('SELECT count(*) AS n FROM releases WHERE artist=?').get(current.id).n >= 50)
        fail('Лимит альфы: 50 релизов на артиста.');
      const track = {
        id,
        title: field(data.title, 'Название', 120),
        author: current.name,
        genre: 'Independent',
        mood: 'Помечтать',
        story: '',
        image: '/covers/side-b.svg',
        audio: '',
        variants: [],
        duration: 0,
        kind: 'music',
        status: 'draft',
        rights: false,
        source: { provider: 'artist', id, url: '' },
        license: {
          name: 'Все права сохранены',
          url: '',
          attribution: current.name,
          changes: 'Варианты MP3 128/192 кбит/с',
          checkedAt: '',
        },
      };
      db.prepare('INSERT INTO releases VALUES(?,?,?,?,?)').run(
        id,
        current.id,
        JSON.stringify(track),
        'draft',
        Date.now(),
      );
      send(track, 201);
      return true;
    }
    const match = /^\/releases\/([a-f0-9-]{36})(\/audio|\/cover)?$/.exec(path);
    if (!match) fail('Не найдено.', 404);
    const row = db.prepare('SELECT * FROM releases WHERE id=? AND artist=?').get(match[1], current.id);
    if (!row) fail('Запись не найдена.', 404);
    if (busy.has(row.id)) fail('Аудио обрабатывается. Подожди завершения.', 409);
    let track = release(row);
    if (match[2] === '/cover' && method === 'PUT') {
      busy.add(row.id);
      try {
        const image = await body(request, 5 * 1024 * 1024);
        const format = image.subarray(0, 8).equals(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]))
          ? 'png'
          : image[0] === 255 && image[1] === 216 && image[2] === 255
            ? 'jpg'
            : null;
        if (!format) fail('Выбери обложку PNG или JPEG.', 422);
        const directory = join(mediaRoot, row.id);
        await mkdir(directory, { recursive: true });
        const temporary = join(directory, `cover-${randomUUID()}.tmp`);
        await writeFile(temporary, image);
        await rename(temporary, join(directory, `cover.${format}`));
        track.image = `/api/studio/releases/${row.id}/cover.${format}?v=${hash(image).slice(0, 16)}`;
        save(row, track);
        send(track);
      } finally {
        busy.delete(row.id);
      }
      return true;
    }
    if (match[2] === '/audio' && method === 'PUT') {
      if (track.status !== 'draft') fail('Сначала сними релиз с публикации.', 409);
      if (busy.size >= 2) fail('Обработка занята. Попробуй чуть позже.', 429);
      const format = url.searchParams.get('format');
      if (!['mp3', 'wav', 'flac'].includes(format)) fail('Поддерживаются MP3, WAV и FLAC.');
      busy.add(row.id);
      const work = join(mediaRoot, `tmp-${randomUUID()}`);
      try {
        await mkdir(work, { recursive: true });
        const input = join(work, `source.${format}`);
        await writeFile(input, await body(request, 60 * 1024 * 1024));
        let prepared;
        try {
          prepared = await prepareAudio(input, join(work, 'output'), format);
        } catch {
          fail(
            'Не удалось обработать аудио. Нужен MP3, WAV или FLAC длительностью до 15 минут; на сервере — FFmpeg.',
            422,
          );
        }
        await mkdir(join(mediaRoot, row.id), { recursive: true });
        await rm(join(mediaRoot, row.id, 'audio'), { recursive: true, force: true });
        await rename(join(work, 'output'), join(mediaRoot, row.id, 'audio'));
        track.duration = prepared.duration;
        track.variants = prepared.variants.map((v) => ({
          bitrate: v.bitrate,
          bytes: v.bytes,
          url: `/api/studio/releases/${row.id}/${v.bitrate}.mp3?v=${prepared.hash.slice(0, 16)}`,
        }));
        track.audio = track.variants[1].url;
        save(row, track);
        send(track);
      } finally {
        busy.delete(row.id);
        await rm(work, { recursive: true, force: true });
      }
      return true;
    }
    if (method === 'PATCH' && !match[2]) {
      const data = await jsonBody(request);
      if (busy.has(row.id)) fail('Файл обрабатывается. Подожди завершения.', 409);
      const latest = db.prepare('SELECT * FROM releases WHERE id=? AND artist=?').get(row.id, current.id);
      if (!latest) fail('Запись не найдена.', 404);
      track = release(latest);
      track.title = field(data.title, 'Название', 120);
      track.genre = field(data.genre, 'Жанр', 60);
      track.story = field(data.story, 'История', 3000, false);
      if (!moods.includes(data.mood)) fail('Выбери настроение.');
      if (!['draft', 'published'].includes(data.status)) fail('Некорректный статус.');
      track.mood = data.mood;
      track.rights = data.rights === true;
      if (data.status === 'published' && (!track.audio || !track.rights))
        fail('Для публикации загрузи аудио и подтверди права.');
      track.status = data.status;
      if (track.rights) track.license.checkedAt = new Date().toISOString();
      save(row, track);
      send(track);
      return true;
    }
    if (method === 'DELETE' && !match[2]) {
      db.prepare('DELETE FROM releases WHERE id=?').run(row.id);
      await rm(join(mediaRoot, row.id), { recursive: true, force: true });
      send({ ok: true });
      return true;
    }
    fail('Метод не поддерживается.', 405);
  }
  return { handle, close: () => db.close() };
}
