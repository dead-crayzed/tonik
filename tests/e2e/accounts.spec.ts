import { readFileSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { expect, test, type Page } from '@playwright/test';
import sharp from 'sharp';

const password = 'test-only-' + randomUUID();
const address = () => randomUUID() + '@example.test';
async function picture() {
  return {
    name: 'album.png',
    mimeType: 'image/png',
    buffer: await sharp({ create: { width: 64, height: 64, channels: 3, background: '#343eff' } })
      .png()
      .toBuffer(),
  };
}
async function enter(page: Page, email: string, register = true, artist = false) {
  const main = page.locator('main');
  if (!artist) {
    await page.goto('/#/account');
    if (register) await main.getByRole('button', { name: 'Регистрация' }).click();
  }
  if (register) await main.getByLabel('Имя или псевдоним').fill(artist ? 'Артист Волна' : 'Кира');
  await main.getByLabel('Электронная почта').fill(email);
  await main.getByLabel('Пароль').fill(password);
  await main.getByRole('button', { name: register ? 'Создать аккаунт' : 'Войти в аккаунт' }).click();
  await expect(page.locator('.account-link')).toBeVisible();
}
test('guest import, persistent playlists, history, ownership and logout', async ({ page, browser }) => {
  const email = address();
  await page.goto('/');
  await page
    .locator('.track-card')
    .first()
    .getByRole('button', { name: /В избранное/ })
    .click();
  await enter(page, email);
  await page.getByRole('button', { name: 'Перенести в аккаунт' }).click();
  await expect(page.locator('.side-links')).toContainText('Избранное1');
  await page.getByRole('link', { name: 'Каталог', exact: true }).click();
  const main = page.locator('main');
  await main.getByRole('button', { name: 'В плейлист: In Bloom' }).click();
  const modal = page.getByRole('dialog');
  await modal.getByText('Новый плейлист').click();
  await modal.getByLabel('Название плейлиста').fill('Домой');
  await modal.getByLabel('Обложка плейлиста').setInputFiles(await picture());
  await modal.getByRole('button', { name: 'Создать плейлист' }).click();
  await expect(modal).not.toBeVisible();
  await main.getByRole('button', { name: 'В плейлист: Golden Hour' }).click();
  await modal.getByText('Домой').click();
  await page.locator('.sidebar').getByText('Домой').click();
  await expect(main.locator('.track-row')).toHaveCount(2);
  await main.getByLabel('Выше: Golden Hour').click();
  await expect(main.locator('.track-row').first()).toContainText('Golden Hour');
  await main.getByRole('button', { name: 'Изменить' }).click();
  await modal.getByLabel('Название плейлиста').fill('Домой пешком');
  await modal.getByText('Сохранить').click();
  await page.reload();
  await expect(main.locator('h1')).toHaveText('Домой пешком');
  await main.getByRole('button', { name: 'Слушать', exact: true }).click();
  await expect(page.locator('.now')).toContainText('Golden Hour');
  const remote = await browser.newPage();
  await remote.goto(new URL('/#/account', page.url()).href);
  await enter(remote, email, false);
  await expect(remote.locator('.sidebar')).toContainText('Домой пешком');
  await expect(remote.locator('.side-links')).toContainText('Избранное1');
  await remote.close();
  await expect
    .poll(() => page.locator('audio').evaluate((audio) => (audio as HTMLAudioElement).currentTime), {
      timeout: 10000,
    })
    .toBeGreaterThan(5.4);
  await page.locator('.player').getByLabel('Пауза').click();
  await page.getByRole('link', { name: 'История' }).click();
  await expect(main.locator('.track-row')).toContainText('Golden Hour');
  await page.locator('.sidebar').getByText('Домой пешком').click();
  await main.getByLabel('Убрать: In Bloom').click();
  await expect(main.locator('.track-row')).toHaveCount(1);
  await main.getByRole('button', { name: 'Изменить' }).click();
  await modal.getByText('Удалить плейлист').click();
  await modal.getByText('Удалить навсегда').click();
  await expect(main.getByText('Музыка для любого повода')).toBeVisible();
  await page.locator('.account-link').click();
  await main.getByText('Выйти из аккаунта').click();
  await page.locator('.side-links').getByRole('link', { name: 'Избранное' }).click();
  await expect(main.getByText('Пока здесь тихо')).toBeVisible();
});

test('artist signup and publication, editing without losing draft, following and moderation', async ({
  page,
  browser,
}) => {
  await page.goto('/#studio');
  const main = page.locator('main');
  await enter(page, address(), true, true);
  await main.getByRole('button', { name: 'Профиль', exact: true }).click();
  await main.getByLabel('Об артисте').fill('Создаю музыку в Саратове.');
  await main.getByLabel('Жанры').fill('Ambient');
  await main.getByLabel('Аватар').setInputFiles(await picture());
  await main.getByRole('button', { name: 'Сохранить профиль' }).click();
  await main.getByLabel('Новый релиз').fill('Первый снег');
  await main.getByRole('button', { name: 'Создать черновик' }).click();
  await main.getByLabel('История трека').fill('Мелодия зимы');
  await page.getByRole('link', { name: 'Каталог', exact: true }).click();
  await page.locator('header').getByText('Студия').click();
  await expect(main.getByLabel('История трека')).toHaveValue('Мелодия зимы');
  await main.getByLabel('Загрузить обложку').setInputFiles(await picture());
  await expect(main.getByLabel('Загрузить аудио')).toBeEnabled();
  await main.getByLabel('Загрузить аудио').setInputFiles('public/audio/slow.wav');
  await main.getByRole('button', { name: /Прослушать/ }).click();
  await expect(page.locator('.now')).toContainText('Первый снег');
  await main.getByRole('checkbox').check();
  await main.getByRole('button', { name: 'Опубликовать' }).click();
  await expect(main.getByRole('button', { name: 'Снять с публикации' })).toBeVisible();
  await main.getByText('Моя страница').click();
  await expect(main).toContainText('Создаю музыку в Саратове.');
  const url = page.url();
  const listener = await browser.newPage();
  const moderator = address();
  await listener.goto(url);
  await enter(listener, moderator);
  await listener.goto(url);
  await listener.getByRole('button', { name: 'Подписаться' }).click();
  await expect(listener.getByRole('button', { name: 'Отписаться' })).toBeVisible();
  await listener.getByRole('button', { name: 'О треке Первый снег' }).click();
  await listener.getByText('Пожаловаться').click();
  await listener.getByLabel('Причина жалобы').fill('Тестовая заявка');
  await listener.getByText('Отправить жалобу').click();
  await expect(listener.getByRole('dialog')).not.toBeVisible();
  const dbPath = readFileSync('test-results/e2e-db-path', 'utf8');
  execFileSync(process.execPath, ['scripts/admin.ts', moderator], {
    env: { ...process.env, APP_DATABASE_PATH: dbPath, APP_DATABASE_URL: '' },
  });
  await listener.reload();
  await enter(listener, moderator, false);
  await listener.locator('main').getByText('Модерация').click();
  await listener.locator('main section').first().getByRole('button', { name: 'Снять с публикации' }).click();
  await listener.getByLabel('Причина', { exact: true }).fill('Проверка прав');
  await listener.getByText('Подтвердить').click();
  await expect(listener.locator('main')).toContainText('Проверка прав');
  await page.reload();
  await expect(main).toContainText('Релизов пока нет');
  await listener.getByRole('button', { name: 'Разрешить публикацию' }).click();
  await listener.getByLabel('Причина', { exact: true }).fill('Разрешено');
  await listener.getByText('Подтвердить').click();
  await expect(listener.getByRole('dialog')).not.toBeVisible();
  await listener.close();
  await page.goto('/#/studio');
  await main.getByRole('button', { name: /Первый снег/ }).click();
  await main.getByRole('button', { name: 'Удалить релиз' }).click();
  await page.getByRole('dialog').getByText('Удалить навсегда').click();
  await expect(main.locator('.release-row')).toHaveCount(0);
});
