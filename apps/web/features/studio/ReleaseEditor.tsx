import { useState } from 'react';
import { Trash2, Save, ArrowUpRight } from 'lucide-react';
import { moods, type Release, type Mood } from '../../../../packages/contracts/index.ts';
import { useSession } from '../../app/context';
import { api, message } from '../../shared/api';
import { Problem, Modal } from '../../shared/ui';
import { usePlayback } from '../player/context';
import MediaFields from './MediaFields';

type Props = {
  item: Release;
  changed: (track: Release | null) => void;
  busy: boolean;
  setBusy: (value: boolean) => void;
  dirty: boolean;
  setDirty: (value: boolean) => void;
};
export default function ReleaseEditor({ item, changed, busy, setBusy, dirty, setDirty }: Props) {
  const { notify } = useSession();
  const { track: current, stop } = usePlayback();
  const [editing, setEditing] = useState(item);
  const [error, setError] = useState('');
  const [confirm, setConfirm] = useState(false);
  const published = editing.status === 'published';
  function edit(patch: Partial<Release>) {
    setEditing({ ...editing, ...patch });
    setDirty(true);
  }
  async function remove() {
    setBusy(true);
    setError('');
    try {
      await api('/releases/' + item.id, 'DELETE');
      if (current?.id === item.id) stop();
      setDirty(false);
      changed(null);
      notify('Релиз удалён.');
    } catch (e) {
      setError(message(e));
    } finally {
      setBusy(false);
      setConfirm(false);
    }
  }
  async function save(status: Release['status']) {
    setBusy(true);
    setError('');
    try {
      const result = await api<Release>('/releases/' + item.id, 'PATCH', { ...editing, status });
      setDirty(false);
      setEditing(result);
      changed(result);
      notify(status === 'published' ? 'Релиз опубликован.' : 'Черновик сохранён.');
    } catch (e) {
      setError(message(e));
    } finally {
      setBusy(false);
    }
  }
  function media(result: Release) {
    setEditing({
      ...result,
      title: editing.title,
      genre: editing.genre,
      mood: editing.mood,
      story: editing.story,
      rights: editing.audio === result.audio ? editing.rights : false,
    });
    changed(result);
    notify('Файл сохранён.');
  }
  return (
    <section className="panel form stack">
      <div className="row wrap between">
        <h2>Редактор</h2>
        <span className="mono">{dirty ? 'Есть изменения' : 'Сохранено'}</span>
      </div>
      {editing.status === 'blocked' ? (
        <Problem error={'Релиз снят модератором. ' + editing.reason} />
      ) : (
        <fieldset className="stack" disabled={busy}>
          <label>
            Название трека
            <input
              required
              maxLength={120}
              value={editing.title}
              onChange={(e) => edit({ title: e.target.value })}
            />
          </label>
          <div className="field-pair">
            <label>
              Жанр
              <input
                required
                maxLength={60}
                value={editing.genre}
                onChange={(e) => edit({ genre: e.target.value })}
              />
            </label>
            <label>
              Настроение
              <select value={editing.mood} onChange={(e) => edit({ mood: e.target.value as Mood })}>
                {moods.slice(1).map((m) => (
                  <option key={m}>{m}</option>
                ))}
              </select>
            </label>
          </div>
          <label>
            История трека
            <textarea
              value={editing.story}
              onChange={(e) => edit({ story: e.target.value })}
              rows={3}
              maxLength={3000}
              placeholder="Как родилась эта запись?"
            />
          </label>
          <MediaFields track={editing} update={media} setBusy={setBusy} />
          <label className="check">
            <input
              type="checkbox"
              checked={editing.rights}
              onChange={(e) => edit({ rights: e.target.checked })}
            />
            У меня есть права на запись и разрешения всех участников на публикацию.
          </label>
          <div className="row wrap">
            <button className="btn" onClick={() => save(editing.status)}>
              <Save />
              Сохранить
            </button>
            <button
              className="btn ink"
              disabled={!published && (!editing.audio || !editing.rights)}
              onClick={() => save(published ? 'draft' : 'published')}
            >
              {published ? 'Снять с публикации' : 'Опубликовать'}
              <ArrowUpRight />
            </button>
          </div>
          {dirty && (
            <button
              className="link"
              onClick={() => {
                setEditing(item);
                setDirty(false);
                setError('');
              }}
            >
              Отменить изменения текста
            </button>
          )}
        </fieldset>
      )}
      {error && <Problem error={error} />}
      <button className="link" disabled={busy} onClick={() => setConfirm(true)}>
        <Trash2 size={16} />
        Удалить релиз
      </button>
      {confirm && (
        <Modal title="Удалить релиз?" busy={busy} close={() => setConfirm(false)}>
          <p>
            «{item.title}» исчезнет из каталога, избранного и плейлистов. Восстановить запись будет нельзя.
          </p>
          <div className="row wrap">
            <button className="btn danger" disabled={busy} onClick={remove}>
              Удалить навсегда
            </button>
            <button className="btn" onClick={() => setConfirm(false)}>
              Отмена
            </button>
          </div>
        </Modal>
      )}
    </section>
  );
}
