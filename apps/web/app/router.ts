import { useSyncExternalStore } from 'react';
import { moods, type Mood } from '../../../packages/contracts/index.ts';

const pages = [
  'home',
  'catalog',
  'favorites',
  'history',
  'playlists',
  'playlist',
  'artist',
  'studio',
  'account',
  'admin',
  'mix',
  'popular',
  'following',
  'new',
] as const;
export type Page = (typeof pages)[number];
export type Route = { page: Page; id: string; query: string; mood: Mood; number: number };
export function parseRoute(hash: string): Route {
  const [path = '', params = ''] = hash.replace(/^#\/?/, '').split('?');
  const [raw, key = ''] = path.split('/');
  const page = pages.find((p) => p === raw) ?? 'home';
  const options = new URLSearchParams(params);
  return {
    page,
    id: /^[a-z0-9-]{1,100}$/.test(key) ? key : '',
    query: (options.get('q') ?? '').slice(0, 100),
    mood: moods.find((m) => m === options.get('mood')) ?? 'Все',
    number: Math.max(1, Math.min(100000, parseInt(options.get('page') ?? '1', 10) || 1)),
  };
}
export function href(page: Page, options: Partial<Route> = {}) {
  const params = new URLSearchParams();
  if (options.query) params.set('q', options.query);
  if (options.mood && options.mood !== 'Все') params.set('mood', options.mood);
  if (options.number && options.number > 1) params.set('page', String(options.number));
  return `#/${page}${options.id ? '/' + options.id : ''}${params.size ? '?' + params : ''}`;
}
export function go(page: Page, options: Partial<Route> = {}, replace = false) {
  const next = href(page, options);
  if (next === location.hash) return;
  if (replace) {
    history.replaceState(null, '', next);
    window.dispatchEvent(new Event('hashchange'));
  } else location.hash = next;
}
function subscribe(update: () => void) {
  window.addEventListener('hashchange', update);
  return () => window.removeEventListener('hashchange', update);
}
export function useRoute() {
  return parseRoute(
    useSyncExternalStore(
      subscribe,
      () => location.hash,
      () => '',
    ),
  );
}
