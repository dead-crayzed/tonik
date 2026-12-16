import { randomBytes } from 'node:crypto';
import { execFileSync } from 'node:child_process';
import sharp from 'sharp';
import { sandbox } from './sandbox.mjs';
import { synthesize, sessions } from './demoMusic.ts';

function client(url) {
  let cookie = '';
  return async function request(path, body, method = 'POST') {
    const response = await fetch(url + '/api/' + path, {
      method,
      headers: { 'X-Studio-Request': '1', cookie },
      body: Buffer.isBuffer(body) ? body : JSON.stringify(body),
    });
    if (response.headers.has('set-cookie')) cookie = response.headers.get('set-cookie').split(';')[0];
    const payload = await response.json();
    if (!response.ok) throw new Error('Не удалось подготовить демо. ' + payload.error);
    return payload;
  };
}
const png = (name) =>
  sharp('public/covers/' + name + '.svg')
    .resize(800)
    .png()
    .toBuffer();

await sandbox(
  Number(process.env.TONIK_DEMO_PORT || 3030),
  async ({ url, env }) => {
    const password = randomBytes(12).toString('base64url');
    const listener = client(url),
      artist = client(url),
      moderator = client(url);
    const { user } = await artist('register', {
      name: 'Контур',
      role: 'artist',
      email: 'artist@example.test',
      password,
    });
    await artist(
      'profile',
      {
        name: 'Контур',
        genres: 'House, Electronica',
        bio: 'Электронный дуэт из Саратова. Записываем ритм города между последним трамваем и первым светом на Волге.',
      },
      'PATCH',
    );
    await artist('profile/avatar', await png('v2-04'), 'PUT');
    await artist('profile/banner', await png('v2-05'), 'PUT');
    const release = await artist('releases', { title: 'Вторая сторона' });
    const path = 'releases/' + release.id;
    await artist(path + '/cover', await png('v2-02'), 'PUT');
    const sound = synthesize({
      ...sessions[1],
      bpm: 120,
      root: 48,
      melody: [0, 7, 12, 7, 15, 14, 7, 3],
      chords: [0, 10, 7, 5],
    });
    await artist(path + '/audio?format=wav', sound, 'PUT');
    await artist(
      path,
      {
        title: release.title,
        genre: 'House',
        mood: 'Зарядиться',
        story: 'Восемь тактов для вечернего танцпола. Учебный релиз Tonik.',
        status: 'published',
        rights: true,
      },
      'PATCH',
    );
    await artist('releases', { title: 'Переулки' });
    await artist('logout', {});

    await listener('register', { name: 'Саша', role: 'listener', email: 'listener@example.test', password });
    await listener('favorites', { ids: [release.id, 'v2-07', 'bloom', 'v2-03'] }, 'PUT');
    await listener('follows/' + user.artistId, {}, 'PUT');
    const {
      playlists: [list],
    } = await listener('playlists', { title: 'По дороге домой' });
    for (const id of ['v2-07', release.id, 'ocean', 'v2-06']) {
      await listener('playlists/' + list.id + '/tracks/' + id, {}, 'PUT');
      await listener('history/' + id, { progress: 7, play: true }, 'PUT');
    }
    await listener('playlists/' + list.id + '/cover', await png('v2-07'), 'PUT');
    await listener('reports', {
      track: release.id,
      message: 'Учебная жалоба. Прошу проверить права на запись.',
    });
    await listener('logout', {});

    await moderator('register', {
      name: 'Модератор',
      role: 'listener',
      email: 'admin@example.test',
      password,
    });
    execFileSync(process.execPath, ['scripts/admin.ts', 'admin@example.test'], { env });
    console.log(
      [
        'Демонстрация Tonik v2 · ' + url,
        'Слушатель   listener@example.test',
        'Артист      artist@example.test',
        'Модератор   admin@example.test',
        'Временный пароль для всех трёх ролей — ' + password,
        'Только учебные данные. Ctrl+C остановит сервер и удалит временную базу и файлы.',
      ].join('\n'),
    );
  },
  process.argv.includes('--container') ? '0.0.0.0' : '127.0.0.1',
);
