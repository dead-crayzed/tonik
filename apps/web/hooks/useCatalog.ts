import { useEffect, useState } from 'react';
import type { CatalogPage, Mood } from '../data/tracks';

type CatalogOptions = { query: string; mood: Mood; page: number; favoriteIds: string[] | null };
const emptyPage: CatalogPage = { items: [], total: 0, catalogTotal: 0, page: 1, pageSize: 24 };

export default function useCatalog({ query, mood, page, favoriteIds }: CatalogOptions) {
  const params = new URLSearchParams({ query: query.trim(), mood, page: String(page), pageSize: '24' });
  if (favoriteIds !== null) params.set('ids', favoriteIds.join(','));
  const url = `/api/tracks?${params}`;
  const [attempt, setAttempt] = useState(0);
  const key = `${url}:${attempt}`;
  const [result, setResult] = useState<{ key: string; data: CatalogPage; error: string }>({
    key: '',
    data: emptyPage,
    error: '',
  });

  useEffect(() => {
    const controller = new AbortController();
    const timer = setTimeout(async () => {
      try {
        const response = await fetch(url, { signal: controller.signal });
        if (!response.ok) throw new Error('Catalog request failed');
        const data: CatalogPage = await response.json();
        if (
          !Array.isArray(data.items) ||
          !Number.isInteger(data.total) ||
          !Number.isInteger(data.catalogTotal)
        ) {
          throw new Error('Unexpected catalog response');
        }
        if (!controller.signal.aborted) setResult({ key, data, error: '' });
      } catch {
        if (!controller.signal.aborted)
          setResult({
            key,
            data: emptyPage,
            error: 'Не удалось загрузить каталог. Проверь запуск сервера и подключение к базе данных.',
          });
      }
    }, 250);
    return () => {
      clearTimeout(timer);
      controller.abort();
    };
  }, [url, key]);

  const loading = result.key !== key;
  return {
    ...(loading ? emptyPage : result.data),
    loading,
    error: loading ? '' : result.error,
    retry: () => setAttempt((value) => value + 1),
  };
}
