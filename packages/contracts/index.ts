export const limits = {
  audioBytes: 60 * 1024 ** 2,
  coverBytes: 5 * 1024 ** 2,
  audioSeconds: 900,
  releases: 50,
  favorites: 1000,
  follows: 300,
  guestFavorites: 100,
  playlistTracks: 300,
  playlists: 50,
  search: 100,
  pageSize: 12,
  debounceMs: 280,
  storageBytes: 512 * 1024 ** 2,
  imagePixels: 25_000_000,
} as const;

export const moods = ['Все', 'Для фокуса', 'Расслабиться', 'Зарядиться', 'Помечтать'] as const;
export type Mood = (typeof moods)[number];
export type User = {
  id: string;
  name: string;
  email: string;
  role: 'listener' | 'artist' | 'admin';
  artistId: string | null;
};
export type Artist = {
  id: string;
  name: string;
  bio: string;
  genres: string;
  avatar: string;
  banner: string;
  followers: number;
  plays: number;
  tracks: number;
};
export type AudioVariant = { bitrate: number; url: string; bytes: number };
export type Credits = {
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
export type Track = Credits & {
  id: string;
  artistId: string;
  title: string;
  author: string;
  genre: string;
  mood: Mood;
  image: string;
  audio: string;
  kind: 'demo' | 'music';
  duration: number;
  variants: AudioVariant[];
  story: string;
  plays: number;
  playedAt?: number;
  resume?: number;
};
export type Release = Track & {
  status: 'draft' | 'published' | 'blocked';
  rights: boolean;
  reason: string;
  listeners: number;
  saves: number;
};
export type Playlist = { id: string; title: string; image: string; ids: string[] };
export type FollowedArtist = Pick<Artist, 'id' | 'name' | 'avatar' | 'genres'>;
export type Library = { favorites: string[]; following: FollowedArtist[]; playlists: Playlist[] };
export type CatalogPage = {
  items: Track[];
  total: number;
  catalogTotal: number;
  page: number;
  pageSize: number;
};
export type Scope = 'all' | 'new' | 'favorites' | 'playlist' | 'history' | 'popular' | 'mix' | 'following';
export type Filters = {
  query?: string;
  mood?: Mood;
  scope?: Scope;
  artist?: string;
  playlist?: string;
  ids?: string[];
  page?: number;
  pageSize?: number;
};
export type Dashboard = {
  users: { id: string; name: string; role: User['role']; blocked: number }[];
  releases: {
    id: string;
    title: string;
    author: string;
    state: Release['status'];
    reports: number;
    reason: string;
  }[];
  reports: { id: string; title: string; trackId: string; message: string }[];
  logs: { id: string; created: number; name: string; action: string; target: string; reason: string }[];
  page: number;
  more: boolean;
};
export type StudioData = { items: Release[]; artist: Artist; bytes: number };
