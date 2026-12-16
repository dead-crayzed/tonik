import { lazy, Suspense, useEffect, useState } from 'react';
import { useSession } from './app/context';
import { useRoute, href } from './app/router';
import Navigation, { Header } from './widgets/Navigation';
import { useTracks } from './shared/useTracks';
import HomePage from './pages/HomePage';
import CatalogPage from './pages/CatalogPage';
import { Loading } from './shared/ui';
import PlaybackProvider from './features/player/PlaybackProvider';
import Player from './features/player/Player';
import SessionProvider from './app/SessionProvider';

const Studio = lazy(() => import('./pages/StudioPage'));
const Account = lazy(() => import('./pages/AccountPage'));
const Playlists = lazy(() => import('./pages/PlaylistsPage'));
const Artist = lazy(() => import('./pages/ArtistPage'));
const Admin = lazy(() => import('./pages/AdminPage'));

function Shell() {
  const { user, ready, revision } = useSession();
  const { page, id, number, query, mood } = useRoute();
  const [visitedStudio, setVisitedStudio] = useState(page === 'studio');
  const initial = useTracks({ pageSize: 12 }, revision);
  useEffect(() => {
    window.scrollTo({ top: 0, behavior: 'instant' });
    document.title =
      'tonik. / ' +
      {
        home: 'Открыть',
        catalog: 'Каталог',
        artist: 'Артист',
        account: 'Профиль',
        studio: 'Студия',
        admin: 'Модерация',
        favorites: 'Избранное',
        playlists: 'Плейлисты',
        playlist: 'Плейлист',
        history: 'История',
        new: 'Новые голоса',
        mix: 'Твой микс',
        popular: 'В эфире',
        following: 'Подписки',
      }[page];
  }, [page, id, number, query, mood]);
  if (page === 'studio' && !visitedStudio) setVisitedStudio(true);
  function content() {
    switch (page) {
      case 'home':
        return <HomePage result={initial} />;
      case 'artist':
        return <Artist />;
      case 'account':
        return <Account />;
      case 'playlists':
      case 'playlist':
        return <Playlists />;
      case 'admin':
        return <Admin />;
      case 'studio':
        return null;
      default:
        return <CatalogPage initial={initial} />;
    }
  }
  return (
    <PlaybackProvider initial={initial.queue} key={user?.id ?? 'guest'}>
      <a
        className="skip"
        href="#content"
        onClick={(event) => {
          event.preventDefault();
          document.getElementById('content')?.focus();
        }}
      >
        К содержимому
      </a>
      <Navigation />
      <div className="workspace">
        <Header />
        <main id="content" tabIndex={-1}>
          <Suspense fallback={<Loading />}>
            {ready || page === 'home' || page === 'catalog' ? content() : <Loading />}
          </Suspense>
          {visitedStudio && (
            <div hidden={page !== 'studio'}>
              <Suspense fallback={<Loading />}>{ready ? <Studio /> : <Loading />}</Suspense>
            </div>
          )}
        </main>
        <div className="site-end">
          <a href={href('home')}>tonik.</a>
          <span className="mono">Независимая музыкальная сцена / 02</span>
        </div>
      </div>
      <Player />
    </PlaybackProvider>
  );
}
export default function App() {
  return (
    <SessionProvider>
      <Shell />
    </SessionProvider>
  );
}
