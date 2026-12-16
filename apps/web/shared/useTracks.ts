import { useEffect } from 'react';
import type { CatalogPage, Filters } from '../../../packages/contracts/index.ts';
import { useResource } from './useResource';
import { catalogUrl } from './api';

export function useTracks(filters: Filters, refresh: string | number = 0, enabled = true) {
  const result = useResource<CatalogPage>(enabled ? catalogUrl(filters) : null, refresh);
  const { retry } = result;
  useEffect(() => {
    if (!enabled || (filters.scope !== 'history' && filters.scope !== 'mix' && filters.scope !== 'popular'))
      return;
    window.addEventListener('tonik:listened', retry);
    return () => window.removeEventListener('tonik:listened', retry);
  }, [filters.scope, enabled, retry]);
  return { ...result, queue: result.data ? { ...result.data, filters } : undefined };
}
