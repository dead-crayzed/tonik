import { useEffect, useRef, useState } from 'react';
import type { Track } from '../data/tracks';
import Icon from './Icon';
import './styles/Player.css';

type PlayerProps = {
  track: Track;
  tracks: Track[];
  playing: boolean;
  liked: boolean;
  onPlayingChange: (playing: boolean) => void;
  onSelect: (track: Track) => void;
  onLike: (id: string) => void;
  onPlayPause: () => void;
};

function formatTime(seconds: number) {
  if (!Number.isFinite(seconds)) return '0:00';
  return `${Math.floor(seconds / 60)}:${String(Math.floor(seconds % 60)).padStart(2, '0')}`;
}

export default function Player({
  track,
  tracks,
  playing,
  liked,
  onPlayingChange,
  onSelect,
  onLike,
  onPlayPause,
}: PlayerProps) {
  const audioRef = useRef<HTMLAudioElement>(null);
  const [time, setTime] = useState(0);
  const [duration, setDuration] = useState(0);
  const [volume, setVolume] = useState(0.65);
  const [shuffle, setShuffle] = useState(false);
  const [repeat, setRepeat] = useState(false);
  const [queueOpen, setQueueOpen] = useState(false);
  const [error, setError] = useState('');
  const [quality, setQuality] = useState(192);
  const resumeTimeRef = useRef<{ trackId: string; time: number } | null>(null);
  const audioSource = track.variants.find((variant) => variant.bitrate === quality)?.url ?? track.audio;
  const queueButtonRef = useRef<HTMLButtonElement>(null);
  const queueCloseRef = useRef<HTMLButtonElement>(null);

  // Synchronize React's playback state with the browser's audio element.
  useEffect(() => {
    const audio = audioRef.current;
    if (!audio) return;
    let cancelled = false;

    if (playing) {
      void audio.play().catch((reason: unknown) => {
        // Switching tracks can cancel the previous play request; that is expected.
        if (cancelled || (reason instanceof DOMException && reason.name === 'AbortError')) return;
        setError('Не удалось включить трек. Попробуй нажать воспроизведение ещё раз.');
        onPlayingChange(false);
      });
    } else {
      audio.pause();
    }

    return () => {
      cancelled = true;
    };
  }, [playing, audioSource, onPlayingChange]);

  useEffect(() => {
    if (audioRef.current) audioRef.current.volume = volume;
  }, [volume]);

  useEffect(() => {
    if (queueOpen) queueCloseRef.current?.focus();
  }, [queueOpen]);

  function closeQueue() {
    setQueueOpen(false);
    queueButtonRef.current?.focus();
  }

  function changeTrack(direction: number) {
    const currentIndex = tracks.findIndex((item) => item.id === track.id);
    const offset =
      shuffle && tracks.length > 1 ? 1 + Math.floor(Math.random() * (tracks.length - 1)) : direction;
    const next = tracks[(currentIndex + offset + tracks.length) % tracks.length];
    if (next) {
      if (next.id === track.id && audioRef.current) audioRef.current.currentTime = 0;
      onSelect(next);
    }
  }

  return (
    <>
      <audio
        ref={audioRef}
        src={audioSource}
        preload="metadata"
        loop={repeat}
        onLoadStart={() => {
          setTime(0);
          setDuration(0);
          setError('');
        }}
        onLoadedMetadata={(event) => {
          setDuration(event.currentTarget.duration);
          const resume = resumeTimeRef.current;
          if (resume?.trackId === track.id)
            event.currentTarget.currentTime = Math.min(resume.time, event.currentTarget.duration);
          resumeTimeRef.current = null;
        }}
        onTimeUpdate={(event) => setTime(event.currentTarget.currentTime)}
        onPlaying={() => setError('')}
        onEnded={() => (tracks.length > 1 ? changeTrack(1) : onPlayingChange(false))}
        onError={() => {
          setError('Аудиозапись недоступна. Выбери другой трек.');
          onPlayingChange(false);
        }}
      />

      {queueOpen && (
        <section
          className="queue-panel"
          aria-label="Очередь воспроизведения"
          onKeyDown={(event) => {
            if (event.key === 'Escape') closeQueue();
          }}
        >
          <div className="queue-heading">
            <div>
              <h2>Очередь</h2>
              <p>Выбранная страница · {tracks.length} треков</p>
            </div>
            <button
              ref={queueCloseRef}
              className="icon-button"
              onClick={closeQueue}
              aria-label="Закрыть очередь"
            >
              <Icon name="close" />
            </button>
          </div>
          <div className="queue-license">
            <strong>
              {track.title} · {track.license.name}
            </strong>
            <p>{track.license.attribution}</p>
            {track.license.url && (
              <a href={track.license.url} target="_blank" rel="noreferrer">
                Условия лицензии ↗
              </a>
            )}
            {track.source.url && (
              <a href={track.source.url} target="_blank" rel="noreferrer">
                Источник ↗
              </a>
            )}
            <p>{track.license.changes}</p>
          </div>
          {tracks.map((item, index) => (
            <button
              key={item.id}
              className={`queue-track ${item.id === track.id ? 'current' : ''}`}
              onClick={() => onSelect(item)}
            >
              <span>{String(index + 1).padStart(2, '0')}</span>
              <img src={item.image} alt="" />
              <span>
                {item.title}
                <small>{item.author}</small>
              </span>
              {item.id === track.id && <Icon name={playing ? 'pause' : 'play'} />}
            </button>
          ))}
        </section>
      )}

      <footer className="player" aria-label="Музыкальный плеер">
        <div className="now-playing">
          <img src={track.image} alt={`Обложка ${track.title}`} />
          <div>
            <strong>{track.title}</strong>
            <span>
              {track.author} {track.kind === 'demo' && <small>· демо</small>}
            </span>
          </div>
          <button
            className={`icon-button like-button ${liked ? 'liked' : ''}`}
            onClick={() => onLike(track.id)}
            aria-label={liked ? 'Удалить текущий трек из избранного' : 'Добавить текущий трек в избранное'}
            aria-pressed={liked}
          >
            <Icon name="heart" />
          </button>
        </div>

        <div className="player-center">
          <div className="playback-buttons">
            <button
              className={`icon-button optional-control ${shuffle ? 'enabled' : ''}`}
              aria-label="Случайный порядок"
              aria-pressed={shuffle}
              onClick={() => setShuffle((value) => !value)}
            >
              <Icon name="shuffle" />
            </button>
            <button className="icon-button" aria-label="Предыдущий трек" onClick={() => changeTrack(-1)}>
              <Icon name="previous" />
            </button>
            <button
              className="player-play"
              aria-label={playing ? 'Пауза' : 'Воспроизвести'}
              onClick={onPlayPause}
            >
              <Icon name={playing ? 'pause' : 'play'} />
            </button>
            <button className="icon-button" aria-label="Следующий трек" onClick={() => changeTrack(1)}>
              <Icon name="next" />
            </button>
            <button
              className={`icon-button optional-control ${repeat ? 'enabled' : ''}`}
              aria-label="Повторять текущий трек"
              aria-pressed={repeat}
              onClick={() => setRepeat((value) => !value)}
            >
              <Icon name="repeat" />
            </button>
          </div>
          <div className="timeline">
            <span>{formatTime(time)}</span>
            <input
              type="range"
              min="0"
              max={duration || 0}
              step="0.1"
              value={Math.min(time, duration || 0)}
              aria-label="Позиция воспроизведения"
              onChange={(event) => {
                const value = Number(event.target.value);
                if (audioRef.current) audioRef.current.currentTime = value;
                setTime(value);
              }}
            />
            <span>{formatTime(duration)}</span>
          </div>
        </div>

        <div className="player-tools">
          <label className="quality-control">
            <span className="sr-only">Качество аудио</span>
            <select
              value={quality}
              onChange={(event) => {
                resumeTimeRef.current = { trackId: track.id, time: audioRef.current?.currentTime ?? 0 };
                setQuality(Number(event.target.value));
              }}
            >
              <option value={128}>128 кбит/с</option>
              <option value={192}>192 кбит/с</option>
            </select>
          </label>
          <Icon name="volume" />
          <input
            type="range"
            min="0"
            max="1"
            step="0.01"
            value={volume}
            onChange={(event) => setVolume(Number(event.target.value))}
            aria-label="Громкость"
          />
          <span className="tool-divider" />
          <button
            ref={queueButtonRef}
            className={`icon-button ${queueOpen ? 'enabled' : ''}`}
            onClick={() => setQueueOpen((value) => !value)}
            aria-label="Очередь воспроизведения"
            aria-expanded={queueOpen}
          >
            <Icon name="queue" />
          </button>
        </div>
        {error && (
          <p className="player-error" role="alert">
            {error}
          </p>
        )}
      </footer>
    </>
  );
}
