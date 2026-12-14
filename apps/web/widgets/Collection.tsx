import { ArrowUpRight, ChevronLeft, ChevronRight, Play } from 'lucide-react';
import { href, useRoute, type Page } from '../app/router';
import { TrackCard, TrackRow } from '../entities/TrackCard';
import { Cover, Empty, Problem, Skeleton } from '../shared/ui';
import { usePlayback, type Queue } from '../features/player/context';
import { useSession } from '../app/context';
import type { Filters } from '../../../packages/contracts/index.ts';
import { useResource } from '../shared/useResource';
import { useTracks } from '../shared/useTracks';
export function SectionLink({ title, page }: { title: string; page: Page }) {
  return (
    <div className="section-head">
      <h2>{title}</h2>
      <a className="link" href={href(page)}>
        Все треки <ArrowUpRight size={18} />
      </a>
    </div>
  );
}
export function PlayAll({ queue }: { queue: Queue }) {
  const { play } = usePlayback();
  return (
    <button className="btn ink" onClick={() => play(queue.items[0]!, queue)} disabled={!queue.items.length}>
      <Play fill="currentColor" />
      Слушать
    </button>
  );
}
export function Cards({ queue, preview = false }: { queue: Queue; preview?: boolean }) {
  return (
    <div className={'grid' + (preview ? ' teaser' : '')}>
      {(preview ? queue.items.slice(0, 6) : queue.items).map((track, i) => (
        <TrackCard track={track} index={(queue.page - 1) * queue.pageSize + i} key={track.id} queue={queue} />
      ))}
    </div>
  );
}
export function Pager({ queue }: { queue: Queue }) {
  const route = useRoute();
  const max = Math.ceil(queue.total / queue.pageSize);
  if (max <= 1 && route.number === 1) return null;
  return (
    <nav className="pager" aria-label="Страницы">
      {route.number > 1 && (
        <a
          className="btn"
          href={href(route.page, { ...route, number: Math.max(1, Math.min(max, route.number - 1)) })}
        >
          <ChevronLeft /> Назад
        </a>
      )}
      <span className="mono">
        {Math.min(route.number, max) || 1} / {max || 1}
      </span>
      {route.number < max && (
        <a className="btn" href={href(route.page, { ...route, number: route.number + 1 })}>
          Далее <ChevronRight />
        </a>
      )}
    </nav>
  );
}
export function Collection({
  filters,
  title,
  page,
  rows = false,
}: {
  filters: Filters;
  title: string;
  page: Page;
  rows?: boolean;
}) {
  const { revision } = useSession();
  const { queue, error, retry } = useTracks(filters, revision);
  if (error) return <Problem error={error} retry={retry} />;
  if (!queue || !queue.total) return null;
  return (
    <section className="block">
      <SectionLink title={title} page={page} />
      {rows ? (
        queue.items
          .slice(0, 4)
          .map((track, index) => <TrackRow key={track.id} track={track} queue={queue} index={index} />)
      ) : (
        <Cards queue={queue} preview />
      )}
    </section>
  );
}
export function ArtistBlock({ id }: { id: string }) {
  const { library, change, notify } = useSession();
  const { data, error, retry } = useResource<import('../../../packages/contracts/index.ts').Artist>(
    '/artists/' + id,
  );
  if (error) return <Problem error={error} retry={retry} />;
  if (!data) return <Skeleton />;
  const active = library.following.includes(id);
  return (
    <div className="track-row">
      <Cover src={data.avatar} size={96} />
      <a className="truncate" href={href('artist', { id })}>
        <strong>{data.name}</strong>
        <small>{data.genres}</small>
      </a>
      <button
        className="btn"
        onClick={() =>
          void change('/follows/' + id, active ? 'DELETE' : 'PUT').catch(() =>
            notify('Не удалось обновить подписку.'),
          )
        }
      >
        {active ? 'Отписаться' : 'Подписаться'}
      </button>
    </div>
  );
}
export function NoTracks() {
  return (
    <Empty title="Пока здесь тихо">
      <p>Попробуй другой фильтр или выбери музыку в каталоге.</p>
      <a href={href('catalog')} className="btn ink">
        Открыть каталог
      </a>
    </Empty>
  );
}
