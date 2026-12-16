import { expect, test } from '@playwright/test';
import AxeBuilder from '@axe-core/playwright';

test('first screen, search, moods, guest likes and browser navigation', async ({ page }) => {
  const calls: string[] = [];
  page.on('request', (r) => {
    if (r.url().includes('/api/tracks?')) calls.push(r.url());
  });
  await page.goto('/');
  const card = page.locator('.track-card').first();
  await expect(card).toBeInViewport();
  await expect(page.locator('.player img')).toBeVisible();
  await expect(page.getByRole('button', { name: 'Войти', exact: true })).toBeEnabled();
  expect(calls).toHaveLength(1);
  expect(
    await page.evaluate(() =>
      performance.getEntriesByType('resource').filter((r) => r.name.includes('.mp3')),
    ),
  ).toEqual([]);
  await expect(page.locator('.sleeve img').first()).toHaveJSProperty('complete', true);
  expect(
    await page
      .locator('.sleeve img')
      .first()
      .evaluate((image) => (image as HTMLImageElement).naturalWidth),
  ).toBeGreaterThan(0);
  await card.getByRole('button', { name: /В избранное/ }).click();
  await page.getByRole('link', { name: /Избранное/ }).click();
  await expect(page.locator('.track-card')).toHaveCount(1);
  await page.reload();
  await expect(page.locator('.track-card')).toHaveCount(1);
  await page.getByRole('link', { name: 'Каталог', exact: true }).click();
  await page.getByRole('searchbox').fill('  BLUE DISTRICT ');
  await expect(page.locator('h1')).toHaveText('Поиск');
  await expect(page.locator('.track-card h3').first()).toHaveText('Ocean Eyes');
  await page.getByRole('link', { name: 'Зарядиться' }).click();
  await expect(page.getByText('Пока здесь тихо')).toBeVisible();
  await page.goBack();
  await expect(page.locator('.track-card h3').first()).toHaveText('Ocean Eyes');
  await page.goBack();
  await expect(page.getByRole('searchbox')).toHaveValue('');
  await page.goBack();
  await expect(page.locator('h1')).toHaveText('Избранное');
});
test('play, seek, change bitrate, preserve progress, cross a queue page and recover after reload', async ({
  page,
}) => {
  await page.goto('/#/catalog');
  const bar = page.locator('.player');
  await page
    .locator('.track-card')
    .nth(11)
    .getByRole('button', { name: /Слушать/ })
    .click();
  await expect(bar.getByLabel('Пауза')).toBeVisible();
  const position = () => page.locator('audio').evaluate((el) => (el as HTMLAudioElement).currentTime);
  await expect.poll(position).toBeGreaterThan(0.25);
  await bar.getByLabel('Пауза').click();
  await bar.getByRole('slider', { name: 'Позиция воспроизведения' }).press('End');
  await bar.getByRole('slider', { name: 'Позиция воспроизведения' }).press('Home');
  await bar.getByRole('slider', { name: 'Позиция воспроизведения' }).press('PageUp');
  await expect.poll(position).toBeGreaterThan(0.9);
  await bar.getByLabel('Качество аудио').selectOption('128');
  await expect(page.locator('audio')).toHaveAttribute('src', /128\.mp3/);
  await expect.poll(position).toBeGreaterThan(0.9);
  await bar.getByLabel('Громкость').press('Home');
  await bar.getByLabel('Следующий трек').click();
  await expect(bar).toContainText('На другом берегу');
  await bar.getByLabel('Очередь воспроизведения').click();
  await expect(page.getByRole('dialog')).toContainText('2 / 2');
  await page.keyboard.press('Escape');
  await page.getByRole('link', { name: 'Открыть', exact: true }).click();
  await expect(bar).toContainText('На другом берегу');
  await expect.poll(position).toBeGreaterThan(0.3);
  await bar.getByLabel('Пауза').click();
  await page.reload();
  await expect(bar).toContainText('На другом берегу');
  await expect(bar.getByLabel('Громкость')).toHaveValue('0');
  await expect(bar.getByLabel('Качество аудио')).toHaveValue('128');
  await expect.poll(position).toBeGreaterThan(0.2);
  await bar.getByLabel('Следующий трек').click();
  await expect(bar).toContainText('Линия света');
});
test('mobile compact and expanded player, artwork fallback', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.route('**/covers/bloom.svg', (route) => route.abort());
  await page.goto('/');
  await expect(page.locator('.now img')).toHaveAttribute('src', /side-b.svg/);
  await page.locator('.player').getByLabel('Развернуть плеер').click();
  const modal = page.getByRole('dialog');
  await modal.getByLabel('Воспроизвести', { exact: true }).click();
  await modal.getByLabel('Случайный порядок').click();
  await expect(modal.getByLabel('Случайный порядок')).toHaveAttribute('aria-pressed', 'true');
  await modal.getByLabel('Повторять трек').click();
  await expect(page.locator('audio')).toHaveJSProperty('loop', true);
  await modal.getByLabel('Закрыть').click();
  await expect(page.locator('.player').getByLabel('Пауза')).toBeVisible();
  await page.getByRole('link', { name: 'Плейлисты' }).click();
  await expect(page.getByText('Твоя библиотека')).toBeVisible();
});
test('main pages have usable landmarks, labels and no horizontal scroll', async ({ page }) => {
  for (const width of [320, 390, 768, 1024, 1440]) {
    await page.setViewportSize({ width, height: 850 });
    for (const view of ['home', 'catalog', 'studio', 'favorites', 'account']) {
      await page.goto('/#/' + view);
      await page.waitForSelector('main h1:visible');
      await page.evaluate(() => document.fonts.ready);
      expect(
        await page.evaluate(() => document.body.scrollWidth <= window.innerWidth),
        width + ' ' + view,
      ).toBeTruthy();
      if (width === 390 || width === 1440) {
        const scan = await new AxeBuilder({ page })
          .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa'])
          .analyze();
        expect
          .soft(
            scan.violations.map((v) => [v.id, v.nodes.map((n) => n.target)]),
            width + ' ' + view,
          )
          .toEqual([]);
      }
    }
  }
});

test('guest recommendations lead to playable popular tracks', async ({ page }) => {
  await page.goto('/');
  await page.locator('.recommendations').scrollIntoViewIfNeeded();
  const block = page.locator('.recommendations');
  await expect(block.getByText('Рекомендуем послушать')).toBeVisible();
  await expect(block.locator('.track-row')).toHaveCount(4);
  await block.getByRole('link', { name: 'Все треки' }).click();
  await expect(page).toHaveURL(/#\/popular/);
});
