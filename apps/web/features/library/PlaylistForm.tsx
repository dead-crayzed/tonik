import { useState, type FormEvent } from 'react';
import { ImagePlus, Trash2 } from 'lucide-react';
import type { Track } from '../../../../packages/contracts/index.ts';
import { useSession } from '../../app/context';
import { go } from '../../app/router';
import { checkImage, message } from '../../shared/api';
import { Modal, Problem } from '../../shared/ui';

export default function PlaylistForm({ id, track }: { id?: string; track?: Track }) {
  const { open, change, library, notify } = useSession();
  const [key, setKey] = useState(id);
  const list = library.playlists.find((item) => item.id === key);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [confirm, setConfirm] = useState(false);
  const [file, setFile] = useState<File | null>(null);
  async function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setError('');
    setBusy(true);
    const title = new FormData(e.currentTarget).get('title');
    try {
      if (file && !confirm) checkImage(file);
      if (confirm && key) {
        await change('/playlists/' + key, 'DELETE');
        open(null);
        go('playlists');
        notify('Плейлист удалён.');
        return;
      }
      const next = await change(key ? '/playlists/' + key : '/playlists', key ? 'PATCH' : 'POST', { title });
      const newId = key ?? next.playlists.find((n) => !library.playlists.some((l) => l.id === n.id))?.id;
      if (!newId) throw new Error('Не удалось получить плейлист.');
      setKey(newId);
      if (track) await change('/playlists/' + newId + '/tracks/' + track.id, 'PUT');
      if (file) await change('/playlists/' + newId + '/cover', 'PUT', file);
      open(null);
      if (!track) go('playlist', { id: newId });
      notify(track ? 'Трек добавлен.' : 'Плейлист сохранён.');
    } catch (e) {
      setError(message(e));
    } finally {
      setBusy(false);
    }
  }
  return (
    <Modal title={list ? 'Изменить плейлист' : 'Новый плейлист'} busy={busy} close={() => open(null)}>
      <form className="form" onSubmit={submit}>
        <fieldset className="stack" disabled={busy}>
          {confirm ? (
            <p>Удалить «{list?.title}»? Сами треки останутся в каталоге.</p>
          ) : (
            <>
              <label>
                Название плейлиста
                <input
                  name="title"
                  maxLength={100}
                  defaultValue={list?.title}
                  placeholder="Моя подборка"
                  required
                />
              </label>
              <label className="file btn">
                <ImagePlus />
                {file?.name || 'Выбрать обложку'}
                <input
                  type="file"
                  aria-label="Обложка плейлиста"
                  accept="image/png,image/jpeg,image/webp"
                  onChange={(e) => setFile(e.target.files?.[0] ?? null)}
                />
              </label>
            </>
          )}
          {error && <Problem error={error} />}
          <button className={'btn ' + (confirm ? 'danger' : 'ink')} type="submit">
            {confirm ? 'Удалить навсегда' : busy ? 'Сохраняем…' : list ? 'Сохранить' : 'Создать плейлист'}
          </button>
          {list && (
            <button type="button" className="link" onClick={() => setConfirm(!confirm)}>
              {!confirm && <Trash2 size={16} />}
              {confirm ? 'Отмена' : 'Удалить плейлист'}
            </button>
          )}
        </fieldset>
      </form>
    </Modal>
  );
}
