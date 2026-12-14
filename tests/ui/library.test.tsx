import { afterEach, expect, it, vi } from 'vitest';
import { cleanup, render, screen, fireEvent } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { href, parseRoute } from '../../apps/web/app/router';
import { catalogUrl, imagePath } from '../../apps/web/shared/api';
import { Cover } from '../../apps/web/shared/ui';
import { timeLabel, guestIds, countLabel } from '../../apps/web/shared/storage';
import { bookmark } from '../../apps/web/features/player/useProgress';
import { targetIndex } from '../../apps/web/features/player/queue';
import { useResource } from '../../apps/web/shared/useResource';
import Search from '../../apps/web/features/search/Search';
import type { Track } from '../../packages/contracts/index.ts';
afterEach(() => {
  cleanup();
  localStorage.clear();
  vi.unstubAllGlobals();
  history.replaceState(null, '', '/');
});

it('retains unicode searches, moods and page across browser history', () => {
  const filters = { query: 'Жара #1 / 50% ? + &', mood: 'Помечтать' as const, number: 4 };
  expect(parseRoute(href('catalog', filters))).toMatchObject(filters);
  expect(parseRoute('#studio').page).toBe('studio');
  expect(parseRoute('#/artist/../../../?page=-1')).toMatchObject({ page: 'artist', number: 1, id: '' });
});
it('constrains corrupted guest data and isolates bookmarks', () => {
  localStorage.setItem('tonik-favorites', 'bad json');
  expect(guestIds()).toEqual([]);
  localStorage.setItem(
    'tonik-favorites',
    JSON.stringify([
      null,
      undefined,
      1,
      'abc',
      'abc',
      '??',
      ...Array.from({ length: 150 }, (_, i) => String(i)),
    ]),
  );
  expect(guestIds()).toHaveLength(100);
  expect(guestIds().slice(0, 2)).toEqual(['abc', '0']);
  localStorage.setItem('tonik-last-test', JSON.stringify({ id: 'abc', position: -1 }));
  expect(bookmark('tonik-last-test')).toEqual({ id: 'abc', time: 0 });
  expect(bookmark('tonik-last-other')).toBeNull();
});
it('keeps empty favorites distinct from no filter', () => {
  expect(catalogUrl({ ids: [] })).toContain('ids=');
  expect(catalogUrl({})).not.toContain('ids=');
  expect(catalogUrl({ mood: 'Все', query: '%_' })).toBe('/tracks?query=%25_');
});
it('wraps between pages and does not repeat a track when shuffling', () => {
  const queue = { items: [{ id: 'a' }, { id: 'b' }] as Track[], total: 5, pageSize: 2, page: 2 };
  expect(targetIndex(queue, 'b', 1, false)).toBe(4);
  expect(targetIndex(queue, 'a', -1, false)).toBe(1);
  expect(targetIndex({ ...queue, page: 1 }, 'a', -1, false)).toBe(4);
  vi.spyOn(Math, 'random').mockReturnValue(0.99);
  expect(targetIndex(queue, 'a', 1, true)).not.toBe(2);
});
it('formats duration and Russian counts', () => {
  expect(timeLabel(65.5)).toBe('1:05');
  expect(timeLabel(Number.NaN)).toBe('0:00');
  expect([1, 4, 11, 21, 23].map((n) => countLabel(n))).toEqual([
    '1 трек',
    '4 трека',
    '11 треков',
    '21 трек',
    '23 трека',
  ]);
});
it('requests the right thumbnail and handles missing covers', () => {
  const url = '/api/studio/releases/example/cover.webp?v=1';
  expect(imagePath(url, 96)).toBe(url + '&size=96');
  render(<Cover alt="Обложка" src={url} />);
  const img = screen.getByRole('img');
  fireEvent.error(img);
  expect(img.getAttribute('src')).toBe('/covers/side-b.svg');
});
it('typing is debounced, Enter submits immediately and reset clears', async () => {
  const user = userEvent.setup();
  render(<Search />);
  await user.type(screen.getByRole('searchbox'), 'Инди');
  expect(location.hash).toBe('');
  await user.keyboard('{Enter}');
  expect(parseRoute(location.hash).query).toBe('Инди');
  await user.click(screen.getByLabelText('Сбросить поиск'));
  expect(parseRoute(location.hash).query).toBe('');
});
it('ignores results for a cancelled query', async () => {
  const stale = Promise.withResolvers<Response>();
  vi.stubGlobal(
    'fetch',
    vi
      .fn()
      .mockReturnValueOnce(stale.promise)
      .mockResolvedValueOnce(Response.json({ title: 'new' })),
  );
  function Sample({ path }: { path: string }) {
    const { data } = useResource<{ title: string }>(path);
    return <p>{data?.title}</p>;
  }
  const { rerender } = render(<Sample path="/first" />);
  rerender(<Sample path="/second" />);
  await screen.findByText('new');
  stale.resolve(Response.json({ title: 'old' }));
  await stale.promise;
  expect(screen.queryByText('old')).toBeNull();
});
