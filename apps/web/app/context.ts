import { createContext, useContext } from 'react';
import type { User, Track, Library } from '../../../packages/contracts/index.ts';
export type DialogState =
  | { type: 'auth'; register?: boolean }
  | { type: 'track' | 'add'; track: Track }
  | { type: 'playlist'; id?: string; track?: Track };
export type Session = {
  user: User | null;
  ready: boolean;
  library: Library;
  guest: string[];
  revision: number;
  libraryError: string;
  open: (d: DialogState | null) => void;
  notify: (message: string) => void;
  refresh: () => void;
  logout: () => Promise<void>;
  login: (user: User) => Promise<void>;
  reloadUser: () => Promise<void>;
  change: (path: string, method: string, data?: unknown) => Promise<Library>;
  like: (id: string) => void;
  importFavorites: () => Promise<void>;
  forgetGuest: () => void;
};
export const SessionContext = createContext<Session | null>(null);
export function useSession() {
  const session = useContext(SessionContext);
  if (!session) throw new Error('SessionProvider is missing.');
  return session;
}
