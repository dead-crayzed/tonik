import { limits } from '../../../packages/contracts/index.ts';
export function stored(key: string): unknown {
  if (typeof window === 'undefined') return null;
  try {
    return JSON.parse(localStorage.getItem(key) ?? 'null');
  } catch {
    return null;
  }
}
export function save(key: string, value: unknown) {
  try {
    localStorage.setItem(key, JSON.stringify(value));
  } catch {
    /* Browser storage is optional. */
  }
}
export function guestIds() {
  const saved = stored('tonik-favorites');
  if (!Array.isArray(saved)) return [];
  return [
    ...new Set(saved.filter((x): x is string => typeof x === 'string' && /^[a-z0-9-]{1,100}$/.test(x))),
  ].slice(0, limits.guestFavorites);
}
export function timeLabel(seconds: number) {
  const s = Number.isFinite(seconds) ? Math.max(0, Math.floor(seconds)) : 0;
  return Math.floor(s / 60) + ':' + String(s % 60).padStart(2, '0');
}
export function countLabel(n: number, forms: [string, string, string] = ['трек', 'трека', 'треков']) {
  const index = n % 100 >= 11 && n % 100 <= 14 ? 2 : n % 10 === 1 ? 0 : n % 10 >= 2 && n % 10 <= 4 ? 1 : 2;
  return `${n} ${forms[index]}`;
}
