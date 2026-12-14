import { useEffect, useState } from 'react';

const storageKey = 'tonik-favorites';

export default function useFavorites() {
  // Read once when the component mounts. Stored JSON is not necessarily valid.
  const [favorites, setFavorites] = useState<string[]>(() => {
    try {
      const saved: unknown = JSON.parse(localStorage.getItem(storageKey) ?? '[]');
      return Array.isArray(saved)
        ? [
            ...new Set(
              saved.filter((id): id is string => typeof id === 'string' && /^[a-z0-9-]{1,100}$/.test(id)),
            ),
          ].slice(0, 100)
        : [];
    } catch {
      return [];
    }
  });

  // Keep the state updater pure; persistence is a separate side effect.
  useEffect(() => {
    try {
      localStorage.setItem(storageKey, JSON.stringify(favorites));
    } catch {
      // If storage is unavailable, favorites still work until the page reloads.
    }
  }, [favorites]);

  function toggleFavorite(id: string) {
    setFavorites((current) =>
      current.includes(id)
        ? current.filter((item) => item !== id)
        : current.length < 100
          ? [...current, id]
          : current,
    );
  }

  return { favorites, toggleFavorite };
}
