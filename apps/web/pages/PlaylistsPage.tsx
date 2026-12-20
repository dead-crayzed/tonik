import { useTracks } from '../shared/useTracks';
import { ListMusic, Plus, Pencil } from 'lucide-react';
import { useState } from 'react';
import type { Playlist } from '../../../packages/contracts/index.ts';
import { useSession } from '../app/context';
import { href, useRoute } from '../app/router';
import { message } from '../shared/api';
import { countLabel } from '../shared/storage';
import { Cover, Empty, Headline, Loading, Problem, Skeleton } from '../shared/ui';
import Gate from '../features/auth/Gate';
import { TrackRow } from '../entities/TrackCard';
import { Pager, PlayAll } from '../widgets/Collection';
import { usePlayback } from '../features/player/context';

function PlaylistCover({ list }: { list: Playlist }) {
  return list.image ? (
    <Cover src={list.image} alt={list.title} />
  ) : (
    <div className="list-placeholder">
      <ListMusic />
      <span>tonik.</span>
    </div>
  );
}
function Detail({ list }: { list: Playlist }) {
  const { number } = useRoute();
  const { change, open, notify, revision } = useSession();
  const { queue: active, stop } = usePlayback();
  const [pending, setPending] = useState(false);
  const { queue, error, retry } = useTracks(
    { scope: 'playlist', playlist: list.id, page: number, pageSize: 50 },
    revision + ':' + list.ids.join(','),
  );
  async function modify(track: string, delta?: number) {
    if (pending) return;
    setPending(true);
    const path = '/playlists/' + list.id;
    try {
      if (delta) {
        const ids = list.ids.slice();
        const index = ids.indexOf(track);
        if (index < 0 || !ids[index + delta]) return;
        ids.splice(index, 1);
        ids.splice(index + delta, 0, track);
        await change(path, 'PATCH', { ids });
      } else {
        await change(path + '/tracks/' + track, 'DELETE');
        if (active.filters?.playlist === list.id && active.total === 1) stop();
        notify('Убрано из плейлиста.');
      }
    } catch (e) {
      notify(message(e));
    } finally {
      setPending(false);
    }
  }
  return (
    <>
      <div className="playlist-head">
        <PlaylistCover list={list} />
        <div>
          <a className="eyebrow" href={href('playlists')}>
            Мои плейлисты / {countLabel(list.ids.length)}
          </a>
          <h1>{list.title}</h1>
          <div className="row wrap">
            {queue && queue.total > 0 && <PlayAll queue={queue} />}
            <button className="btn" onClick={() => open({ type: 'playlist', id: list.id })}>
              <Pencil /> Изменить
            </button>
            <a className="btn" href={href('catalog')}>
              <Plus /> Треки
            </a>
          </div>
        </div>
      </div>
      {error ? (
        <Problem error={error} retry={retry} />
      ) : !queue ? (
        <Skeleton />
      ) : (
        <>
          {!queue.items.length && (
            <Empty title="Добавь первые треки">
              <p>Нажимай «+» рядом с треком в каталоге.</p>
              <a className="btn ink" href={href('catalog')}>
                Выбрать музыку
              </a>
            </Empty>
          )}
          <fieldset disabled={pending}>
            {queue.items.map((track, i) => (
              <TrackRow
                key={track.id}
                track={track}
                index={i + (number - 1) * queue.pageSize}
                queue={queue}
                move={(d) => modify(track.id, d)}
                remove={() => modify(track.id)}
              />
            ))}
          </fieldset>
          <Pager queue={queue} />
        </>
      )}
    </>
  );
}
export default function PlaylistsPage() {
  const { library, user, ready, open } = useSession();
  const { page, id } = useRoute();
  if (!ready) return <Loading />;
  if (!user) return <Gate />;
  if (page === 'playlist') {
    const list = library.playlists.find((item) => item.id === id);
    return list ? (
      <Detail list={list} />
    ) : (
      <Empty title="Плейлист недоступен">
        <a className="link" href={href('playlists')}>
          Мои плейлисты
        </a>
      </Empty>
    );
  }
  const create = (
    <button className="btn ink" onClick={() => open({ type: 'playlist' })}>
      <Plus />
      Создать
    </button>
  );
  return (
    <>
      <Headline eyebrow="Моя библиотека" actions={create}>
        Плейлисты
      </Headline>
      {library.playlists.length ? (
        <div className="grid">
          {library.playlists.map((list) => (
            <a key={list.id} className="list-card" href={href('playlist', { id: list.id })}>
              <PlaylistCover list={list} />
              <h3>{list.title}</h3>
              <small>{countLabel(list.ids.length)}</small>
            </a>
          ))}
        </div>
      ) : (
        <Empty title="Музыка для любого повода">
          <p>Создай подборку, придумай название и добавь обложку.</p>
        </Empty>
      )}
    </>
  );
}
