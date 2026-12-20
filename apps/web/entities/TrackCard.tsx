import { Ellipsis, Play, Pause, Plus, ChevronUp, ChevronDown, Minus } from 'lucide-react';
import { type Track } from '../../../packages/contracts/index.ts';
import { href } from '../app/router';
import { useSession } from '../app/context';
import { timeLabel } from '../shared/storage';
import { Cover } from '../shared/ui';
import LikeButton from './LikeButton';
import { usePlayback, type Queue } from '../features/player/context';

const dateLabel = new Intl.DateTimeFormat('ru-RU', {
  day: 'numeric',
  month: 'short',
  hour: '2-digit',
  minute: '2-digit',
});
type Props = { track: Track; queue: Queue; index: number };
function useTrackActions({ track, queue }: Props) {
  const { play, track: current, playing } = usePlayback();
  const { open } = useSession();
  const active = current?.id === track.id;
  const audible = active && playing;
  const button = (
    <button
      className="icon card-play"
      aria-label={(audible ? 'Приостановить ' : 'Слушать ') + track.title}
      onClick={() => play(track, queue)}
    >
      {audible ? <Pause fill="currentColor" /> : <Play fill="currentColor" />}
    </button>
  );
  const menu = (
    <button
      className="icon"
      aria-label={'О треке ' + track.title}
      onClick={() => open({ type: 'track', track })}
    >
      <Ellipsis />
    </button>
  );
  const artist = <a href={href('artist', { id: track.artistId })}>{track.author}</a>;
  const add = (
    <button
      className="icon"
      aria-label={'В плейлист: ' + track.title}
      onClick={() => open({ type: 'add', track })}
    >
      <Plus />
    </button>
  );
  return { active, audible, button, menu, artist, add };
}
export function TrackCard(props: Props) {
  const { track, index } = props;
  const { active, audible, button, menu, artist, add } = useTrackActions(props);
  return (
    <article className={'track-card' + (active ? ' current' : '') + (audible ? ' audible' : '')}>
      <div className="sleeve">
        <Cover src={track.image} alt={'Обложка ' + track.title} eager={index < 3} />
        <span className="sleeve-number mono">
          {audible ? (
            <i className="eq">
              <i />
              <i />
              <i />
              <i />
            </i>
          ) : (
            String(index + 1).padStart(2, '0')
          )}
        </span>
        <span className="sleeve-time mono">{timeLabel(track.duration)}</span>
        {button}
      </div>
      <div className="track-meta">
        <div className="truncate">
          <h3 title={track.title}>{track.title}</h3>
          {artist}
        </div>
        <LikeButton id={track.id} title={track.title} />
      </div>
      <div className="card-tools">
        <span className="mono">{track.genre}</span>
        {add}
        {menu}
      </div>
    </article>
  );
}
export function TrackRow(props: Props & { move?: (delta: number) => void; remove?: () => void }) {
  const { track, move, remove, queue, index } = props;
  const { button, menu, artist, add, active } = useTrackActions(props);
  return (
    <div className={'track-row' + (active ? ' selected' : '')}>
      <div className="row-art">
        <Cover src={track.image} size={96} />
        {button}
      </div>
      <div className="truncate">
        <strong title={track.title}>{track.title}</strong>
        {artist}
        {track.playedAt && (
          <time dateTime={new Date(track.playedAt).toISOString()}>
            {dateLabel.format(track.playedAt)}
            {track.resume ? ' · с ' + timeLabel(track.resume) : ''}
          </time>
        )}
      </div>
      <span className="mono row-time">{timeLabel(track.duration)}</span>
      <LikeButton id={track.id} title={track.title} />
      {move && (
        <div className="order">
          <button
            className="icon"
            aria-label={'Выше: ' + track.title}
            disabled={index === 0}
            onClick={() => move(-1)}
          >
            <ChevronUp />
          </button>
          <button
            className="icon"
            aria-label={'Ниже: ' + track.title}
            disabled={index === queue.total - 1}
            onClick={() => move(1)}
          >
            <ChevronDown />
          </button>
        </div>
      )}
      {remove ? (
        <button className="icon" aria-label={'Убрать: ' + track.title} onClick={remove}>
          <Minus />
        </button>
      ) : (
        add
      )}
      {menu}
    </div>
  );
}
