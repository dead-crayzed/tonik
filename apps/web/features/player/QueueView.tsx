import { useState } from 'react';
import { ChevronLeft, ChevronRight } from 'lucide-react';
import { countLabel, timeLabel } from '../../shared/storage';
import { Cover, Problem } from '../../shared/ui';
import { message } from '../../shared/api';
import { usePlayback, type Queue } from './context';
import { queuePage } from './queue';
import Credits from '../../entities/Credits';

export default function QueueView() {
  const { queue, track, play } = usePlayback();
  const [page, setPage] = useState<Queue | null>(null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const shown = page ?? queue;
  async function turn(number: number) {
    try {
      setBusy(true);
      setError('');
      setPage(await queuePage(shown, number));
    } catch (e) {
      setError(message(e));
    } finally {
      setBusy(false);
    }
  }
  return (
    <>
      <div className="row between">
        <strong>{countLabel(shown.total)}</strong>
        {shown.total > shown.pageSize && (
          <div className="row">
            <button
              className="icon"
              aria-label="Назад по очереди"
              disabled={busy || shown.page === 1}
              onClick={() => turn(shown.page - 1)}
            >
              <ChevronLeft />
            </button>
            <span className="mono">
              {shown.page} / {Math.ceil(shown.total / shown.pageSize)}
            </span>
            <button
              className="icon"
              aria-label="Далее по очереди"
              disabled={busy || shown.page * shown.pageSize >= shown.total}
              onClick={() => turn(shown.page + 1)}
            >
              <ChevronRight />
            </button>
          </div>
        )}
      </div>
      {error && <Problem error={error} />}
      <div className="queue">
        {shown.items.map((item, i) => (
          <button
            key={item.id}
            className="queue-entry"
            aria-current={track?.id === item.id}
            onClick={() => {
              play(item, shown);
              setPage(null);
            }}
          >
            <span className="mono">{(shown.page - 1) * shown.pageSize + i + 1}</span>
            <Cover src={item.image} size={96} />
            <span className="truncate">
              <strong>{item.title}</strong>
              <small>{item.author}</small>
            </span>
            <span className="mono">{timeLabel(item.duration)}</span>
          </button>
        ))}
      </div>
      {track && <Credits track={track} />}
    </>
  );
}
