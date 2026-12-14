import { useState } from 'react';
import './App.css';
import Studio from './components/Studio';
import { filterReleases } from './data/releases';
import useReleases from './hooks/useReleases';
import MusicCard from './components/MusicCard';
import Header from './components/Header';
import Main from './components/Main';
import Sidebar from './components/SideBar';
import Player from './components/Player';
import type { Mood, Track, View } from './data/tracks';
import useFavorites from './hooks/useFavorites';
import useCatalog from './hooks/useCatalog';

export default function App() {
  const [view, setView] = useState<View>(window.location.hash === '#studio' ? 'studio' : 'home');
  const { releases, releaseError, refreshReleases } = useReleases();
  const [mood, setMood] = useState<Mood>('Все');
  const [query, setQuery] = useState('');
  const [page, setPage] = useState(1);
  const [currentTrack, setCurrentTrack] = useState<Track | null>(null);
  const [queue, setQueue] = useState<Track[]>([]);
  const [playing, setPlaying] = useState(false);
  const { favorites, toggleFavorite } = useFavorites();
  const favoriteIds = view === 'favorites' ? favorites : null;
  const catalog = useCatalog({ query, mood, page, favoriteIds });
  const visibleReleases = filterReleases(releases, query, mood, favoriteIds);
  const activeTrack = currentTrack ?? catalog.items[0] ?? null;

  function navigate(nextView: View) {
    setView(nextView);
    window.history.replaceState(null, '', nextView === 'studio' ? '#studio' : '#main');
    setMood('Все');
    setQuery('');
    setPage(1);
  }

  function selectMood(nextMood: Mood) {
    setMood(nextMood);
    setPage(1);
  }

  function playTrack(track: Track) {
    setPlaying((current) => (activeTrack?.id === track.id ? !current : true));
    setCurrentTrack(track);
    // Snapshot the loaded page: searching later must not interrupt playback.
    setQueue(
      view !== 'studio' && visibleReleases.some((item) => item.id === track.id)
        ? visibleReleases
        : catalog.items.some((item) => item.id === track.id)
          ? catalog.items
          : [track],
    );
  }

  return (
    <div className="app-shell">
      <a className="skip-link" href={view === 'studio' ? '#studio-main' : '#main'}>
        Перейти к музыке
      </a>
      <Sidebar
        view={view}
        mood={mood}
        count={favorites.length}
        onNavigate={navigate}
        onMood={(nextMood) => {
          navigate('home');
          selectMood(nextMood);
        }}
      />
      <div className="workspace">
        <Header
          query={query}
          onSearch={(value) => {
            if (view === 'studio') navigate('home');
            setQuery(value);
            setPage(1);
          }}
        />
        <div hidden={view !== 'studio'}>
          <Studio
            onPlay={playTrack}
            onChanged={() => {
              refreshReleases();
              catalog.retry();
            }}
          />
        </div>
        {view !== 'studio' && (
          <>
            <Main
              hasArtistFavorites={view === 'favorites' && visibleReleases.length > 0}
              view={view}
              mood={mood}
              query={query}
              tracks={catalog.items}
              favorites={favorites}
              currentId={activeTrack?.id ?? ''}
              playing={playing}
              onMood={selectMood}
              onPlay={playTrack}
              onLike={toggleFavorite}
              onReset={() => navigate('home')}
              total={catalog.total}
              catalogTotal={catalog.catalogTotal}
              page={page}
              pageSize={catalog.pageSize}
              loading={catalog.loading}
              error={catalog.error}
              onRetry={catalog.retry}
              onPage={setPage}
            >
              {(view === 'home' || view === 'favorites') && (
                <section className="artist-releases" aria-label="Релизы артистов">
                  <div className="section-heading">
                    <div>
                      <span className="eyebrow">ПРЯМО ИЗ КОМНАТ И СТУДИЙ</span>
                      <h2>{view === 'favorites' ? 'НАХОДКИ АРТИСТОВ' : 'НОВЫЕ ГОЛОСА ↗'}</h2>
                    </div>
                    <button className="text-button" onClick={() => navigate('studio')}>
                      Загрузить свой трек ↗
                    </button>
                  </div>
                  {releaseError && (
                    <p role="alert">
                      {releaseError} <button onClick={() => refreshReleases()}>Повторить</button>
                    </p>
                  )}
                  <div className="music-grid">
                    {visibleReleases.map((track) => (
                      <div key={track.id}>
                        <MusicCard
                          track={track}
                          active={activeTrack?.id === track.id}
                          playing={playing}
                          liked={favorites.includes(track.id)}
                          onPlay={playTrack}
                          onLike={toggleFavorite}
                        />
                        {track.story && <p className="release-story">{track.story}</p>}
                      </div>
                    ))}
                  </div>
                  {!releaseError && !releases.length && (
                    <div className="release-invitation">
                      <h3>ЗДЕСЬ БУДЕТ ТВОЯ МУЗЫКА.</h3>
                      <p>Первым независимым голосом можешь стать ты.</p>
                      <button className="primary-button" onClick={() => navigate('studio')}>
                        Открыть кабинет артиста ↗
                      </button>
                    </div>
                  )}
                </section>
              )}
            </Main>
          </>
        )}
      </div>
      {activeTrack ? (
        <Player
          track={activeTrack}
          tracks={queue.length ? queue : catalog.items}
          playing={playing}
          liked={favorites.includes(activeTrack.id)}
          onPlayingChange={setPlaying}
          onPlayPause={() => {
            setCurrentTrack(activeTrack);
            if (!queue.length) setQueue(catalog.items);
            setPlaying((value) => !value);
          }}
          onSelect={(track) => {
            if (!queue.length) setQueue(catalog.items);
            setCurrentTrack(track);
            setPlaying(true);
          }}
          onLike={toggleFavorite}
        />
      ) : (
        <footer className="player-placeholder">tonik · Выбери трек в каталоге, чтобы начать слушать</footer>
      )}
    </div>
  );
}
