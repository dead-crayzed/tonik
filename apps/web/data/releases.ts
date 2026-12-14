import type { Mood, Track } from './tracks';

export type Release = Track & { story: string; status: 'draft' | 'published'; rights: boolean };

export function filterReleases<T extends Pick<Track, 'id' | 'title' | 'author' | 'genre' | 'mood'>>(
  releases: T[],
  query: string,
  mood: Mood,
  favoriteIds: string[] | null,
) {
  const search = query.trim().toLocaleLowerCase('ru');
  return releases.filter(
    (track) =>
      (!favoriteIds || favoriteIds.includes(track.id)) &&
      (mood === 'Все' || track.mood === mood) &&
      `${track.title} ${track.author} ${track.genre}`.toLocaleLowerCase('ru').includes(search),
  );
}
