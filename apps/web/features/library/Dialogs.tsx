import { useState, type FormEvent } from 'react';
import { Check, Flag, Plus, PlusCircle } from 'lucide-react';
import type { Track } from '../../../../packages/contracts/index.ts';
import { useSession, type DialogState } from '../../app/context';
import { href } from '../../app/router';
import Credits from '../../entities/Credits';
import { Cover, Modal, Problem } from '../../shared/ui';
import { api, message } from '../../shared/api';
import { timeLabel } from '../../shared/storage';
import AuthForm from '../auth/AuthForm';
import PlaylistForm from './PlaylistForm';

function ListPicker({ track }: { track: Track }) {
  const { library, change, open, notify } = useSession();
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  async function toggle(id: string, remove: boolean) {
    setBusy(true);
    try {
      await change('/playlists/' + id + '/tracks/' + track.id, remove ? 'DELETE' : 'PUT');
      open(null);
      notify(remove ? 'Убрано из плейлиста.' : 'Трек добавлен.');
    } catch (e) {
      setError(message(e));
    } finally {
      setBusy(false);
    }
  }
  return (
    <Modal busy={busy} title="Добавить в плейлист" close={() => open(null)}>
      <div className="stack">
        <strong>
          {track.title} · {track.author}
        </strong>
        {library.playlists.map((list) => {
          const added = list.ids.includes(track.id);
          return (
            <button
              className="btn between"
              disabled={busy}
              key={list.id}
              aria-pressed={added}
              onClick={() => toggle(list.id, added)}
            >
              {list.title}
              {added ? <Check /> : <Plus />}
            </button>
          );
        })}
        {error && <Problem error={error} />}
        <button className="btn ink" disabled={busy} onClick={() => open({ type: 'playlist', track })}>
          <Plus /> Новый плейлист
        </button>
      </div>
    </Modal>
  );
}

function TrackInfo({ track }: { track: Track }) {
  const { user, open, notify } = useSession();
  const [report, setReport] = useState(false);
  const [error, setError] = useState('');
  async function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const data = new FormData(e.currentTarget);
    try {
      await api('/reports', 'POST', { track: track.id, message: data.get('reason') });
      open(null);
      notify('Жалоба передана модератору.');
    } catch (e) {
      setError(message(e));
    }
  }
  return (
    <Modal title="О треке" close={() => open(null)}>
      <div className="stack">
        <div className="row info-title">
          <Cover src={track.image} />
          <div>
            <h3>{track.title}</h3>
            <a className="link" onClick={() => open(null)} href={href('artist', { id: track.artistId })}>
              {track.author} ↗
            </a>
            <p>
              {track.genre} · {timeLabel(track.duration)} · {track.plays} просл.
            </p>
          </div>
        </div>
        {track.story && <p className="story">{track.story}</p>}
        <button className="btn ink" onClick={() => open({ type: 'add', track })}>
          <PlusCircle /> Добавить в плейлист
        </button>
        <Credits track={track} />
        {report ? (
          <form className="form stack" onSubmit={submit}>
            <label>
              Причина жалобы
              <textarea required maxLength={700} name="reason" />
            </label>
            {error && <Problem error={error} />}
            <button className="btn">Отправить жалобу</button>
          </form>
        ) : (
          <button className="link" onClick={() => (user ? setReport(true) : open({ type: 'auth' }))}>
            <Flag size={15} /> Пожаловаться
          </button>
        )}
      </div>
    </Modal>
  );
}
export default function Dialogs({ dialog }: { dialog: DialogState }) {
  const { user, open } = useSession();
  if (dialog.type === 'track') return <TrackInfo track={dialog.track} />;
  if (dialog.type === 'auth' || !user)
    return (
      <Modal
        title={dialog.type === 'auth' ? 'Аккаунт tonik' : 'Войди для плейлистов'}
        close={() => open(null)}
      >
        <AuthForm register={dialog.type === 'auth' && dialog.register} />
      </Modal>
    );
  if (dialog.type === 'add') return <ListPicker track={dialog.track} />;
  return <PlaylistForm {...dialog} />;
}
