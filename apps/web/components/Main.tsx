import type { ReactNode } from 'react';
import type { Mood, Track, View } from '../data/tracks';
import { moods } from '../data/tracks';
import MusicCard from './MusicCard';
import Icon from './Icon';
import './styles/Main.css';

type MainProps = {
  children?: ReactNode;
  hasArtistFavorites?: boolean;
  view: View;
  mood: Mood;
  query: string;
  tracks: Track[];
  favorites: string[];
  currentId: string;
  playing: boolean;
  onMood: (mood: Mood) => void;
  onPlay: (track: Track) => void;
  onLike: (id: string) => void;
  onReset: () => void;
  total: number;
  catalogTotal: number;
  page: number;
  pageSize: number;
  loading: boolean;
  error: string;
  onRetry: () => void;
  onPage: (page: number) => void;
};

export default function Main({
  children,
  hasArtistFavorites,
  view,
  mood,
  query,
  tracks,
  favorites,
  currentId,
  playing,
  onMood,
  onPlay,
  onLike,
  onReset,
  total,
  catalogTotal,
  page,
  pageSize,
  loading,
  error,
  onRetry,
  onPage,
}: MainProps) {
  const title = query
    ? 'Результаты поиска'
    : view === 'favorites'
      ? 'Любимые треки'
      : view === 'library'
        ? 'КАТАЛОГ'
        : 'ЗВУК ВНЕ РАМОК';
  const catalogEmpty = catalogTotal === 0;
  const mixPlaying = playing && tracks[0]?.id === currentId;

  return (
    <main id="main" className="main-content">
      <div className="page-heading">
        <div>
          <span className="eyebrow">СЛУШАТЬ / НАХОДИТЬ / ПЕРЕДАВАТЬ</span>
          <h1>
            {title}
            <span>.</span>
          </h1>
          <p>
            {view === 'favorites'
              ? 'Всё, что хочется слушать снова и снова.'
              : 'Независимые записи. Неожиданные встречи. Твоя сторона музыки.'}
          </p>
        </div>
        <span className="edition">
          НЕЗАВИСИМАЯ ТЕРРИТОРИЯ <span>VOL. 001 ↗</span>
        </span>
      </div>

      {view === 'home' && !query && (
        <section className="hero" aria-labelledby="hero-title">
          <div className="hero-content">
            <h2 id="hero-title">
              МУЗЫКА
              <br />
              <em>БЕЗ РАМОК.</em>
            </h2>
            <p>
              Звук, которому тесно в форматах.
              <br className="desktop-break" /> Включай. Находи своё.
            </p>
            <button
              className="primary-button"
              onClick={() => {
                const first = tracks[0];
                if (first) onPlay(first);
              }}
              disabled={!tracks.length}
            >
              <Icon name={mixPlaying ? 'pause' : 'play'} />
              {mixPlaying ? 'Пауза' : 'Включить звук'}
            </button>
            <span className="hero-footnote">{catalogTotal} ТРЕКОВ В КАТАЛОГЕ</span>
          </div>
          <div className="hero-art" aria-hidden="true">
            <div className="orbit-line" />
            <div className="vinyl">
              <div className="vinyl-label">
                <span>tonik</span>
                <small>tonik · INDEPENDENT</small>
                <i />
              </div>
            </div>
            <span className="art-caption">NO FRAME. JUST SOUND.</span>
          </div>
        </section>
      )}

      {children}
      <section className="catalog" aria-labelledby="catalog-title">
        <div className="section-heading">
          <div>
            <span className="eyebrow">01 / НА ЧАСТОТЕ</span>
            <h2 id="catalog-title">
              {view === 'favorites'
                ? 'Сохранено из каталога'
                : view === 'library'
                  ? 'Все треки'
                  : 'СЛУШАТЬ СЕЙЧАС'}
            </h2>
          </div>
          <span className="track-count">{loading ? 'Загружаем…' : `${total} из ${catalogTotal} треков`}</span>
        </div>
        <div className="mood-filters" aria-label="Настроение">
          {moods.map((item) => (
            <button
              key={item}
              className={mood === item ? 'active' : ''}
              aria-pressed={mood === item}
              onClick={() => onMood(item)}
            >
              {item === 'Все' && <span>✳</span>}
              {item}
            </button>
          ))}
        </div>
        {loading ? (
          <div className="catalog-status" role="status">
            Загружаем музыку…
          </div>
        ) : error ? (
          <div className="catalog-status" role="alert">
            <p>{error}</p>
            <button className="primary-button" onClick={onRetry}>
              Попробовать снова
            </button>
          </div>
        ) : tracks.length ? (
          <div className="music-grid">
            {tracks.map((track) => (
              <MusicCard
                key={track.id}
                track={track}
                active={currentId === track.id}
                playing={playing}
                liked={favorites.includes(track.id)}
                onPlay={onPlay}
                onLike={onLike}
              />
            ))}
          </div>
        ) : (
          <div className="empty-state">
            <Icon name={view === 'favorites' ? 'heart' : 'search'} />
            <h3>
              {hasArtistFavorites
                ? 'Сохранённые релизы артистов — выше'
                : catalogEmpty
                  ? 'Каталог пока пуст'
                  : view === 'favorites' && !query && mood === 'Все'
                    ? 'Здесь будут любимые треки'
                    : 'Пока ничего не нашлось'}
            </h3>
            <p>
              {hasArtistFavorites
                ? 'Здесь появятся твои находки из основного каталога.'
                : catalogEmpty
                  ? 'Здесь появится музыка, когда в коллекцию будут добавлены первые треки.'
                  : view === 'favorites'
                    ? 'Нажми на сердечко у трека в каталоге или измени фильтры.'
                    : 'Попробуй другое название, исполнителя или настроение.'}
            </p>
            {catalogEmpty ? (
              <button className="text-button" onClick={onRetry}>
                Обновить каталог <Icon name="arrow" />
              </button>
            ) : (
              <button className="text-button" onClick={onReset}>
                Вернуться ко всем трекам <Icon name="arrow" />
              </button>
            )}
          </div>
        )}
        {!loading && !error && total > pageSize && (
          <nav className="pagination" aria-label="Страницы каталога">
            <button disabled={page <= 1} onClick={() => onPage(page - 1)}>
              ← Назад
            </button>
            <span>
              Страница {page} из {Math.ceil(total / pageSize)}
            </span>
            <button disabled={page * pageSize >= total} onClick={() => onPage(page + 1)}>
              Далее →
            </button>
          </nav>
        )}
        {!loading && !error && total > 0 && !tracks.length && page > 1 && (
          <button className="text-button" onClick={() => onPage(1)}>
            К первой странице
          </button>
        )}
      </section>
      <footer className="main-footer">
        <span>
          tonik. <span>Музыка ближе, чем кажется.</span>
        </span>
        <small>Независимые звуки. Настоящие эмоции.</small>
      </footer>
    </main>
  );
}
