import type { Track } from '../data/tracks';
import Icon from './Icon';
import './styles/musicCards.css';

type MusicCardProps = {
  track: Track;
  active: boolean;
  playing: boolean;
  liked: boolean;
  onPlay: (track: Track) => void;
  onLike: (id: string) => void;
};

export default function MusicCard({ track, active, playing, liked, onPlay, onLike }: MusicCardProps) {
  const isPlaying = active && playing;

  return (
    <article className={`music-card ${active ? 'is-active' : ''}`}>
      <div className="cover-wrap">
        <img src={track.image} alt={`Обложка ${track.title}`} loading="lazy" />
        <span className="cover-tag">{track.genre}</span>
        <button
          className="card-play"
          onClick={() => onPlay(track)}
          aria-label={`${isPlaying ? 'Приостановить' : 'Слушать'} ${track.title}`}
        >
          <Icon name={isPlaying ? 'pause' : 'play'} />
        </button>
      </div>
      <div className="card-meta">
        <div>
          <h3>{track.title}</h3>
          <p>{track.author}</p>
        </div>
        <button
          className={`icon-button like-button ${liked ? 'liked' : ''}`}
          onClick={() => onLike(track.id)}
          aria-label={`${liked ? 'Удалить из избранного' : 'Добавить в избранное'}: ${track.title}`}
          aria-pressed={liked}
        >
          <Icon name="heart" />
        </button>
      </div>
      <details className="track-license">
        <summary>
          {track.kind === 'demo' ? 'Демо' : track.license.name} · {Math.floor(track.duration / 60)}:
          {String(Math.floor(track.duration % 60)).padStart(2, '0')}
        </summary>
        <p>{track.license.attribution}</p>
        {track.license.url && (
          <a href={track.license.url} target="_blank" rel="noreferrer">
            Лицензия ↗
          </a>
        )}
        {track.source.url && (
          <a href={track.source.url} target="_blank" rel="noreferrer">
            Источник ↗
          </a>
        )}
        <p>{track.license.changes}</p>
      </details>
    </article>
  );
}
