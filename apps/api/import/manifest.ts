import type { Mood } from '../../../packages/contracts/index.ts';
export type ManifestItem = {
  id: string;
  title: string;
  author: string;
  genre: string;
  mood: Mood;
  image: string;
  provider: string;
  sourceId: string;
  sourceUrl: string;
  downloadUrl: string;
  license: string;
  licenseUrl: string;
  attribution: string;
  evidenceUrl: string;
  reviewedAt: string;
  approved: boolean;
};
import { moods } from '../catalog/query.ts';
import { validateSourceUrl } from './download.ts';

export function validateManifest(entries: unknown): ManifestItem[] {
  if (!Array.isArray(entries) || entries.length < 1 || entries.length > 20)
    throw new Error('Manifest must contain 1–20 reviewed tracks');
  const ids = new Set();
  const sources = new Set();
  for (const item of entries) {
    if (!item || !/^[a-z0-9-]{1,100}$/.test(item.id) || ids.has(item.id))
      throw new Error('Track IDs must be unique safe slugs');
    ids.add(item.id);
    if (item.provider !== 'incompetech' || !/^[A-Z0-9-]{1,80}$/.test(item.sourceId))
      throw new Error('Unsupported source provider or source ID');
    const sourceKey = `${item.provider}:${item.sourceId}`;
    if (sources.has(sourceKey)) throw new Error('Duplicate source track');
    sources.add(sourceKey);
    for (const key of ['title', 'author', 'genre', 'attribution']) {
      if (typeof item[key] !== 'string' || !item[key].trim() || item[key].length > 1000)
        throw new Error(`Invalid ${key}`);
    }
    if (!moods.includes(item.mood) || !/^\/covers\/[a-z0-9-]+\.svg$/.test(item.image))
      throw new Error('Invalid mood or local cover');
    const licenses: Record<string, string> = {
      'CC BY 4.0': 'https://creativecommons.org/licenses/by/4.0/',
      'CC0 1.0': 'https://creativecommons.org/publicdomain/zero/1.0/',
    };
    if (!Object.hasOwn(licenses, item.license) || licenses[item.license] !== item.licenseUrl)
      throw new Error('Only reviewed CC BY 4.0 / CC0 1.0 sources are supported');
    const reviewedDate = Date.parse(item.reviewedAt);
    if (item.approved !== true || !Number.isFinite(reviewedDate) || reviewedDate > Date.now())
      throw new Error('Track must be approved with a valid past review date');
    for (const key of ['sourceUrl', 'downloadUrl', 'evidenceUrl']) validateSourceUrl(item[key]);
  }
  return entries;
}
