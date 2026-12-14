export type Mood = 'Все' | 'Для фокуса' | 'Расслабиться' | 'Зарядиться' | 'Помечтать';
export type View = 'home' | 'favorites' | 'library' | 'studio';
export type AudioVariant = { bitrate: number; url: string; bytes: number };
export type Track = {
  id: string;
  title: string;
  author: string;
  genre: string;
  mood: Mood;
  image: string;
  audio: string;
  kind: 'demo' | 'music';
  duration: number;
  variants: AudioVariant[];
  source: {
    provider: string;
    id: string;
    url: string;
    evidenceUrl?: string;
    reviewedAt?: string;
    sha256?: string;
  };
  license: { name: string; url: string; attribution: string; changes: string; checkedAt: string };
};
export type CatalogPage = {
  items: Track[];
  total: number;
  catalogTotal: number;
  page: number;
  pageSize: number;
};
export const moods: Mood[] = ['Все', 'Для фокуса', 'Расслабиться', 'Зарядиться', 'Помечтать'];
