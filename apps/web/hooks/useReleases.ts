import { useEffect, useState } from 'react';
import type { Release } from '../data/releases';
import { studioApi } from '../data/studioApi';

export default function useReleases() {
  const [releases, setReleases] = useState<Release[]>([]);
  const [releaseError, setReleaseError] = useState('');
  const [revision, setRevision] = useState(0);
  useEffect(() => {
    let active = true;
    studioApi<{ items: Release[] }>('/public')
      .then((result) => {
        if (active) {
          setReleases(result.items);
          setReleaseError('');
        }
      })
      .catch(() => {
        if (active) setReleaseError('Новые релизы временно недоступны.');
      });
    return () => {
      active = false;
    };
  }, [revision]);
  return { releases, releaseError, refreshReleases: () => setRevision((value) => value + 1) };
}
