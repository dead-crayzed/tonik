import { useState, type FormEvent } from 'react';
import { ArrowUpRight, ImagePlus } from 'lucide-react';
import type { Artist } from '../../../../packages/contracts/index.ts';
import { api, upload, checkImage, message } from '../../shared/api';
import { Cover, Problem } from '../../shared/ui';
import { href } from '../../app/router';
import { useSession } from '../../app/context';

export default function ProfileEditor({ artist, onDone }: { artist?: Artist; onDone?: () => void }) {
  const { user, reloadUser, notify, refresh } = useSession();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [media, setMedia] = useState(artist);
  async function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const data = Object.fromEntries(new FormData(e.currentTarget));
    setBusy(true);
    setError('');
    try {
      await api('/profile', artist ? 'PATCH' : 'POST', data);
      if (!artist) await reloadUser();
      onDone?.();
      refresh();
      notify('Профиль сохранён.');
    } catch (e) {
      setError(message(e));
    } finally {
      setBusy(false);
    }
  }
  async function picture(file: File, field: 'avatar' | 'banner') {
    setBusy(true);
    setError('');
    try {
      checkImage(file);
      setMedia(await upload<Artist>('/profile/' + field, file));
      refresh();
      notify('Изображение обновлено.');
    } catch (e) {
      setError(message(e));
    } finally {
      setBusy(false);
    }
  }
  return (
    <form className="form panel" onSubmit={submit}>
      <fieldset disabled={busy} className="stack">
        <h2>{artist ? 'Профиль артиста' : 'Стать артистом'}</h2>
        {!artist && (
          <p>
            Добавь публичный профиль к своему аккаунту. История, плейлисты и избранное останутся при тебе.
          </p>
        )}
        {media && (
          <>
            <a className="link" href={href('artist', { id: media.id })}>
              Моя страница <ArrowUpRight size={18} />
            </a>
            {(['avatar', 'banner'] as const).map((field) => (
              <div className="row wrap profile-file" key={field}>
                <Cover src={media[field]} size={96} />
                <label className="btn file">
                  <ImagePlus />
                  {field === 'avatar' ? 'Аватар' : 'Шапка профиля'}
                  <input
                    type="file"
                    accept="image/jpeg,image/png,image/webp"
                    onChange={(e) => {
                      const file = e.target.files?.[0];
                      e.target.value = '';
                      if (file) void picture(file, field);
                    }}
                  />
                </label>
              </div>
            ))}
            <small>JPEG, PNG, WebP до 5 МБ. Изображения сохраняются сразу.</small>
          </>
        )}
        <label>
          Сценическое имя
          <input name="name" required maxLength={80} defaultValue={artist?.name ?? user?.name} />
        </label>
        <label>
          Жанры
          <input
            name="genres"
            maxLength={120}
            placeholder="Электроника, инди"
            defaultValue={artist?.genres}
          />
        </label>
        <label>
          Об артисте
          <textarea rows={4} name="bio" maxLength={1800} defaultValue={artist?.bio} />
        </label>
        {error && <Problem error={error} />}
        <button className="btn ink" type="submit">
          {artist ? 'Сохранить профиль' : 'Создать профиль артиста'}
        </button>
      </fieldset>
    </form>
  );
}
