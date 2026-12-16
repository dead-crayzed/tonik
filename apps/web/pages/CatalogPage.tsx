import { useTracks } from '../shared/useTracks';
import { ArrowUpRight, Trash2 } from 'lucide-react';
import { useState } from 'react';
import { limits, moods, type Scope } from '../../../packages/contracts/index.ts';
import { useSession } from '../app/context';
import { href, useRoute, type Page } from '../app/router';
import { api, message } from '../shared/api';
import { countLabel } from '../shared/storage';
import { Headline, Modal, Problem, Skeleton } from '../shared/ui';
import { ArtistBlock, Cards, NoTracks, Pager } from '../widgets/Collection';
import { TrackRow } from '../entities/TrackCard';
import { usePlayback } from '../features/player/context';
import Gate from '../features/auth/Gate';

const sections: Partial<Record<Page, [Scope, string, string]>> = {
  favorites: ['favorites', 'Избранное', 'Любимые треки'],
  history: ['history', 'История', 'Недавно слушали'],
  popular: ['popular', 'В эфире', 'По количеству прослушиваний'],
  following: ['following', 'Подписки', 'Мои артисты'],
  mix: ['mix', 'Твой микс', 'По истории, избранному и подпискам'],
  new: ['new', 'Новые голоса', 'Публикации артистов'],
};
export default function CatalogPage({ initial }: { initial: ReturnType<typeof useTracks> }) {
  const route = useRoute();
  const { forget } = usePlayback();
  const { user, library, revision, guest, ready, notify, refresh } = useSession();
  const [confirm, setConfirm] = useState(false);
  const [scope, title, eyebrow] = sections[route.page] ?? ['all', 'Каталог', 'Вся музыка'];
  const guestLikes = scope === 'favorites' && !user;
  const requiresLogin = ['following', 'mix', 'history'].includes(scope);
  const filters = {
    scope: guestLikes ? ('all' as const) : scope,
    mood: route.mood,
    query: route.query,
    page: route.number,
    pageSize: limits.pageSize,
    ids: guestLikes ? guest : undefined,
  };
  const changes =
    scope === 'mix'
      ? library.favorites.join(',') + ':' + library.following.length
      : scope === 'favorites'
        ? library.favorites.length
        : scope === 'following'
          ? library.following.length
          : 0;
  const useInitial = scope === 'all' && route.number === 1 && !route.query && route.mood === 'Все';
  const results = useTracks(filters, revision + ':' + changes, !useInitial && (!requiresLogin || !!user));
  const { queue, error, retry } = useInitial ? initial : results;
  if (requiresLogin && !user) return <Gate />;
  const toggleHistory = async (id?: string) => {
    try {
      await api('/history' + (id ? '/' + id : ''), 'DELETE');
      forget(id);
      setConfirm(false);
      refresh();
    } catch (e) {
      notify(message(e));
    }
  };
  return (
    <>
      <Headline eyebrow={eyebrow} actions={queue && <span className="tag">{countLabel(queue.total)}</span>}>
        {route.query ? 'Поиск' : title}
      </Headline>
      {scope === 'following' && library.following.length > 0 && (
        <section className="block">
          {library.following.map((artist) => (
            <ArtistBlock key={artist.id} data={artist} />
          ))}
        </section>
      )}
      {scope === 'history' && !!queue?.total && (
        <button className="link" onClick={() => setConfirm(true)}>
          <Trash2 size={18} />
          Очистить историю
        </button>
      )}
      {confirm && (
        <Modal title="Очистить историю?" close={() => setConfirm(false)}>
          <p>История аккаунта будет удалена на всех устройствах.</p>
          <button className="btn danger" onClick={() => toggleHistory()}>
            Очистить
          </button>
        </Modal>
      )}
      {guestLikes && ready && (
        <p className="hint">
          Сохранено в этом браузере.{' '}
          <a className="link" href={href('account')}>
            Войти в аккаунт ↗
          </a>
        </p>
      )}
      {scope === 'favorites' && user && guest.length > 0 && (
        <a className="link" href={href('account')}>
          Перенести избранное из браузера <ArrowUpRight size={18} />
        </a>
      )}
      {['all', 'new', 'popular'].includes(scope) && (
        <nav className="tabs compact" aria-label="Разделы каталога">
          {(
            [
              ['catalog', 'Вся музыка'],
              ['new', 'Новые голоса'],
              ['popular', 'В эфире'],
            ] as const
          ).map(([page, label]) => (
            <a key={page} aria-current={route.page === page ? 'page' : undefined} href={href(page)}>
              {label}
            </a>
          ))}
        </nav>
      )}
      <nav className="filters" aria-label="Настроение">
        {moods.map((mood) => (
          <a
            key={mood}
            aria-current={route.mood === mood ? 'true' : undefined}
            href={href(route.page, { ...route, mood, number: 1 })}
          >
            {mood}
          </a>
        ))}
      </nav>
      {error ? (
        <Problem error={error} retry={retry} />
      ) : !queue ? (
        <Skeleton />
      ) : (
        <>
          {!queue.items.length ? (
            <NoTracks />
          ) : scope === 'history' ? (
            queue.items.map((track, index) => (
              <TrackRow
                key={track.id}
                queue={queue}
                track={track}
                index={index}
                remove={() => toggleHistory(track.id)}
              />
            ))
          ) : (
            <Cards queue={queue} />
          )}
          <Pager queue={queue} />
        </>
      )}
    </>
  );
}
