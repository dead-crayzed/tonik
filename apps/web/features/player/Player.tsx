import { useEffect, useState } from 'react';
import { ListMusic, Maximize2, PlusCircle } from 'lucide-react';
import { Cover, Modal, Problem } from '../../shared/ui';
import { href } from '../../app/router';
import { useSession } from '../../app/context';
import LikeButton from '../../entities/LikeButton';
import { usePlayback } from './context';
import { Controls, Sound, Timeline } from './Controls';
import QueueView from './QueueView';
import './player.css';

export default function Player() {
  const { track, error, toggle, skip } = usePlayback();
  const { open } = useSession();
  const [mode, setMode] = useState<'large' | 'queue' | null>(null);
  useEffect(() => {
    function key(event: KeyboardEvent) {
      if (
        event.metaKey ||
        event.ctrlKey ||
        event.altKey ||
        document.querySelector('dialog[open]') ||
        (event.target instanceof HTMLElement &&
          event.target.closest('input,select,textarea,button,a,[contenteditable]'))
      )
        return;
      if (event.code === 'Space') {
        event.preventDefault();
        toggle();
      }
      if (event.shiftKey && event.code === 'ArrowRight') skip(1);
      if (event.shiftKey && event.code === 'ArrowLeft') skip(-1);
    }
    window.addEventListener('keydown', key);
    return () => window.removeEventListener('keydown', key);
  }, [toggle, skip]);
  if (!track) return null;
  const isPreview = 'status' in track && track.status !== 'published';
  const favorite = !isPreview && <LikeButton id={track.id} title={track.title} />;
  const queue = (
    <button className="icon" aria-label="Очередь воспроизведения" onClick={() => setMode('queue')}>
      <ListMusic />
    </button>
  );
  return (
    <>
      <footer className="player" aria-label="Музыкальный плеер">
        {error && (
          <div className="playback-error" role="alert">
            {error}
          </div>
        )}
        <div className="now">
          <button className="now-cover" aria-label="Развернуть плеер" onClick={() => setMode('large')}>
            <Cover src={track.image} size={96} eager />
            <Maximize2 />
          </button>
          <div className="truncate">
            <button onClick={() => setMode('large')}>{track.title}</button>
            <a href={href('artist', { id: track.artistId })}>{track.author}</a>
          </div>
          {favorite}
        </div>
        <div className="player-main">
          <Controls />
          <Timeline />
        </div>
        <div className="player-actions">
          <Sound />
          {queue}
        </div>
      </footer>
      {mode && (
        <Modal title={mode === 'large' ? 'Сейчас играет' : 'Очередь'} close={() => setMode(null)}>
          {mode === 'queue' ? (
            <QueueView />
          ) : (
            <div className="expanded">
              <Cover src={track.image} size={800} alt={'Обложка ' + track.title} />
              <div className="row between">
                <div>
                  <h3>{track.title}</h3>
                  <a href={href('artist', { id: track.artistId })} onClick={() => setMode(null)}>
                    {track.author}
                  </a>
                </div>
                {favorite}
              </div>
              {error && <Problem error={error} />}
              <Timeline />
              <Controls />
              <div className="row between">
                <Sound />
                {!isPreview && (
                  <button
                    className="icon"
                    aria-label="В плейлист"
                    onClick={() => {
                      setMode(null);
                      open({ type: 'add', track });
                    }}
                  >
                    <PlusCircle />
                  </button>
                )}
                {queue}
              </div>
            </div>
          )}
        </Modal>
      )}
    </>
  );
}
