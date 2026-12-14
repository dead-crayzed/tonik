import test from 'node:test';
import assert from 'node:assert/strict';
import { filterReleases } from '../apps/web/data/releases.ts';
import { demoTracks } from '../apps/web/data/demoTracks.ts';

test('artist queue follows search, mood and favorite filters in display order', () => {
  const ids = filterReleases(demoTracks, '  O ', 'Для фокуса', ['orbit', 'slow', 'golden']).map(track => track.id);
  assert.deepEqual(ids, ['slow', 'orbit']);
  assert.deepEqual(filterReleases(demoTracks, ' satellite ', 'Все', null), [demoTracks[4]]);
  assert.deepEqual(filterReleases(demoTracks, '', 'Все', []), []);
});
