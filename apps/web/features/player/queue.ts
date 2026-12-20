import type { Track, CatalogPage } from '../../../../packages/contracts/index.ts';
import { api, catalogUrl } from '../../shared/api';
import type { Queue } from './context';

export function single(track: Track): Queue {
  return { items: [track], page: 1, pageSize: 1, total: 1 };
}
export function targetIndex(queue: Queue, id: string, step: 1 | -1, shuffle: boolean) {
  const local = queue.items.findIndex((item) => item.id === id);
  if (local < 0 || !queue.total) return 0;
  const current = (queue.page - 1) * queue.pageSize + local;
  const delta = shuffle && queue.total > 1 ? 1 + Math.floor(Math.random() * (queue.total - 1)) : step;
  return (current + delta + queue.total) % queue.total;
}
export async function queuePage(queue: Queue, page: number): Promise<Queue> {
  if (!queue.filters || page === queue.page) return queue;
  const filters = { ...queue.filters, page, pageSize: queue.pageSize };
  const result = await api<CatalogPage>(catalogUrl(filters));
  return { ...result, filters };
}
