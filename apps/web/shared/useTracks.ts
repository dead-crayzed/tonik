import type { CatalogPage, Filters } from '../../../packages/contracts/index.ts';
import { useResource } from './useResource';
import { catalogUrl } from './api';

export function useTracks(filters: Filters, refresh: string | number = 0, enabled = true) {
  const result = useResource<CatalogPage>(enabled ? catalogUrl(filters) : null, refresh);
  return { ...result, queue: result.data ? { ...result.data, filters } : undefined };
}
