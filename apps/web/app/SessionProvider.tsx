import { lazy, Suspense, useCallback, useEffect, useRef, useState, type ReactNode } from 'react';
import { limits, type Library, type User } from '../../../packages/contracts/index.ts';
import { api, message, upload } from '../shared/api';
import { guestIds, save } from '../shared/storage';
import { go } from './router';
import { SessionContext, type DialogState } from './context';
import { Problem } from '../shared/ui';

const Dialogs = lazy(() => import('../features/library/Dialogs'));
const empty: Library = { favorites: [], playlists: [], following: [] };
export default function SessionProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<User | null>(null);
  const [ready, setReady] = useState(false);
  const [guest, setGuest] = useState(guestIds);
  const [library, setLibrary] = useState<Library>(empty);
  const [libraryError, setError] = useState('');
  const [dialog, open] = useState<DialogState | null>(null);
  const [toast, setToast] = useState('');
  const [revision, setRevision] = useState(0);
  const timer = useRef(0);
  const version = useRef(0);
  const notify = useCallback((text: string) => {
    setToast(text);
    window.clearTimeout(timer.current);
    timer.current = window.setTimeout(() => setToast(''), 3800);
  }, []);
  const pending = useRef(Promise.resolve());
  const change = useCallback(function change(path: string, method: string, data?: unknown) {
    const key = version.current;
    const task = pending.current.then(async () => {
      if (key !== version.current) throw new Error('Account changed');
      const next =
        data instanceof File ? await upload<Library>(path, data) : await api<Library>(path, method, data);
      if (key === version.current) {
        setLibrary(next);
        if (method !== 'GET') save('tonik-library-event', Date.now());
        setError('');
      }
      return next;
    });
    pending.current = task.then(
      () => {},
      () => {},
    );
    return task;
  }, []);
  const syncLibrary = useCallback(() => {
    if (!user) return;
    void change('/library', 'GET').catch((e) => notify(message(e)));
  }, [user, change, notify]);
  const refresh = useCallback(() => {
    setRevision((n) => n + 1);
    syncLibrary();
  }, [syncLibrary]);
  const login = useCallback(async (account: User | null) => {
    const key = ++version.current;
    setUser(account);
    setLibrary(empty);
    setError('');
    open(null);
    if (account) {
      try {
        const data = await api<Library>('/library');
        if (key === version.current) setLibrary(data);
      } catch (e) {
        if (key === version.current) setError(message(e));
      }
    }
    if (key === version.current) setReady(true);
  }, []);
  const reloadUser = useCallback(async () => {
    const key = ++version.current;
    try {
      const { user } = await api<{ user: User | null }>('/session');
      if (key === version.current) await login(user);
    } catch (e) {
      if (key === version.current) {
        setReady(true);
        setError(message(e));
      }
    }
  }, [login]);
  useEffect(() => {
    const expired = () => {
      void login(null);
      notify('Сессия истекла. Войди снова.');
    };
    function sessionChanged(event: StorageEvent) {
      if (event.key === 'tonik-account-event') void reloadUser();
      if (event.key === 'tonik-library-event') syncLibrary();
      if (event.key === 'tonik-favorites') setGuest(guestIds());
    }
    window.addEventListener('storage', sessionChanged);
    window.addEventListener('tonik:expired', expired);
    return () => {
      window.removeEventListener('storage', sessionChanged);
      window.removeEventListener('tonik:expired', expired);
    };
  }, [login, notify, reloadUser, syncLibrary]);
  useEffect(() => {
    const start = window.setTimeout(() => void reloadUser(), 0);
    return () => {
      window.clearTimeout(start);
      window.clearTimeout(timer.current);
    };
  }, [reloadUser]);
  async function logout() {
    try {
      await api('/logout', 'POST');
      await login(null);
      save('tonik-account-event', Date.now());
      go('home');
      notify('Вы вышли из аккаунта.');
    } catch (e) {
      notify(message(e));
    }
  }
  function like(id: string) {
    if (user) {
      const liked = library.favorites.includes(id);
      void change('/favorites/' + id, liked ? 'DELETE' : 'PUT').catch((e) => notify(message(e)));
    } else {
      if (!guest.includes(id) && guest.length >= limits.guestFavorites) {
        notify('Лимит гостя — 100 треков. Войди для расширения библиотеки.');
        return;
      }
      const next = guest.includes(id) ? guest.filter((x) => x !== id) : [id, ...guest];
      setGuest(next);
      save('tonik-favorites', next);
    }
  }
  function forgetGuest() {
    setGuest([]);
    save('tonik-favorites', []);
  }
  async function importFavorites() {
    try {
      await change('/favorites', 'PUT', { ids: guest });
      forgetGuest();
      notify('Доступные треки перенесены в аккаунт.');
    } catch (e) {
      notify(message(e));
    }
  }
  return (
    <SessionContext.Provider
      value={{
        user,
        ready,
        library: user ? library : { ...empty, favorites: ready ? guest : [] },
        guest,
        libraryError,
        revision,
        open,
        notify,
        refresh,
        logout,
        login: async (user) => {
          await login(user);
          save('tonik-account-event', Date.now());
        },
        reloadUser,
        change,
        like,
        importFavorites,
        forgetGuest,
      }}
    >
      {children}
      {dialog && (
        <Suspense fallback={null}>
          <Dialogs dialog={dialog} />
        </Suspense>
      )}
      {libraryError && (
        <div className="toast">
          <Problem error={libraryError} retry={reloadUser} />
        </div>
      )}
      {toast && (
        <button className="toast" role="status" onClick={() => setToast('')}>
          {toast}
        </button>
      )}
    </SessionContext.Provider>
  );
}
