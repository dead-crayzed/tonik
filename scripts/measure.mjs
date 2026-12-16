import { chromium } from '@playwright/test';
import { existsSync } from 'node:fs';

const base = new URL(process.argv[2] ?? 'http://127.0.0.1:3001');
if (!['localhost', '127.0.0.1'].includes(base.hostname)) throw new Error('Используй локальную сборку.');
const runs = Number(process.argv[3] ?? 5);
if (!Number.isInteger(runs) || runs < 1 || runs > 50) throw new Error('Нужно от 1 до 50 замеров.');
const executablePath =
  process.env.CHROMIUM_PATH || (existsSync('/usr/bin/chromium') ? '/usr/bin/chromium' : undefined);
const browser = await chromium.launch({ executablePath });
try {
  console.log('Chromium', browser.version(), '·', runs, 'запусков на размер экрана');
  for (const [width, height] of [
    [1440, 900],
    [390, 844],
  ]) {
    const results = [];
    for (let run = 0; run < runs; run++) {
      const page = await browser.newPage({ viewport: { width, height } });
      try {
        // A fresh context and a pre-navigation observer measure both versions with one clock.
        await page.addInitScript(() => {
          window.tonikMeasure = { shift: 0, lcp: 0, firstCardMs: 0 };
          const metrics = window.tonikMeasure;
          const observer = new MutationObserver(() => {
            if (!document.querySelector('.music-card, .track-card')) return;
            metrics.firstCardMs = performance.now();
            observer.disconnect();
          });
          observer.observe(document, { childList: true, subtree: true });
          new PerformanceObserver((list) => {
            for (const e of list.getEntries()) if (!e.hadRecentInput) metrics.shift += e.value;
          }).observe({ type: 'layout-shift', buffered: true });
          new PerformanceObserver((list) => {
            metrics.lcp = list.getEntries().at(-1).startTime;
          }).observe({ type: 'largest-contentful-paint', buffered: true });
        });
        await page.goto(base.href);
        await page.waitForSelector('.music-card, .track-card', { timeout: 10000 });
        await page.evaluate(() => document.fonts.ready);
        await page.waitForLoadState('networkidle');
        results.push(
          await page.evaluate(() => {
            const resources = performance.getEntriesByType('resource');
            const all = [...resources, ...performance.getEntriesByType('navigation')];
            const tracks = resources.filter((r) => r.name.includes('/api/tracks'));
            return {
              ...window.tonikMeasure,
              firstCardPx: document.querySelector('.music-card, .track-card').getBoundingClientRect().top,
              catalogStartMs: tracks[0]?.startTime ?? -1,
              tracksRequests: tracks.length,
              audioRequests: resources.filter(
                (r) => r.initiatorType === 'audio' || /\.mp3(\?|$)/.test(r.name),
              ).length,
              transferredKiB: all.reduce((total, r) => total + r.transferSize, 0) / 1024,
            };
          }),
        );
      } finally {
        await page.close();
      }
    }
    const median = {};
    for (const name of Object.keys(results[0])) {
      const values = results.map((row) => row[name]).sort((a, b) => a - b);
      median[name] = Number(
        ((values[Math.floor(runs / 2)] + values[Math.floor((runs - 1) / 2)]) / 2).toFixed(3),
      );
    }
    console.log(width + '×' + height, JSON.stringify(median));
  }
} finally {
  await browser.close();
}
