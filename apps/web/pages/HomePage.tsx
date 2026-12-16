import { useState, useRef, useEffect } from 'react';
import { useTracks } from '../shared/useTracks';
import { ArrowUpRight, Orbit, Sun, Headphones, Zap } from 'lucide-react';
import { useSession } from '../app/context';
import { href } from '../app/router';
import Hero from '../widgets/Hero';
import { Cards, Collection, SectionLink } from '../widgets/Collection';
import { Empty, Problem, Skeleton } from '../shared/ui';
const moods = [
  ['Для фокуса', Headphones, 'focus'],
  ['Расслабиться', Sun, 'rest'],
  ['Зарядиться', Zap, 'energy'],
  ['Помечтать', Orbit, 'dream'],
] as const;
function Recommendations() {
  const { user, ready } = useSession();
  const anchor = useRef<HTMLDivElement>(null);
  const [show, setShow] = useState(false);
  useEffect(() => {
    const observer = new IntersectionObserver((entries) => {
      if (entries.some((entry) => entry.isIntersecting)) {
        setShow(true);
        observer.disconnect();
      }
    });
    observer.observe(anchor.current!);
    return () => observer.disconnect();
  }, []);
  return (
    <div ref={anchor} className="recommendations">
      {ready && show && (
        <Collection
          title={user ? 'Рекомендации для тебя' : 'Рекомендуем послушать'}
          page={user ? 'mix' : 'popular'}
          filters={{ scope: user ? 'mix' : 'popular', pageSize: 12 }}
          rows
        />
      )}
    </div>
  );
}

export default function HomePage({ result }: { result: ReturnType<typeof useTracks> }) {
  const { user } = useSession();
  const { queue, error, retry } = result;
  const releases = queue?.items[0]?.source.provider === 'artist';
  return (
    <>
      <Hero queue={queue} />
      <section className="block">
        <SectionLink title={releases ? 'Новинки каталога' : 'Выбор редакции'} page="catalog" />
        {error ? (
          <Problem error={error} retry={retry} />
        ) : !queue ? (
          <Skeleton />
        ) : queue.total ? (
          <Cards queue={queue} preview />
        ) : (
          <Empty title="Открой сцену первым">
            <a className="btn ink" href={href('studio')}>
              Загрузить трек <ArrowUpRight />
            </a>
          </Empty>
        )}
      </section>
      {user && (
        <Collection
          title="Недавно слушали"
          page="history"
          filters={{ scope: 'history', pageSize: 12 }}
          rows
        />
      )}
      <section className="block moods">
        <div className="section-head">
          <h2>По настроению</h2>
        </div>
        <div className="mood-links">
          {moods.map(([mood, Icon, theme]) => (
            <a key={mood} href={href('catalog', { mood })} className={theme}>
              <Icon />
              <b>{mood}</b>
              <ArrowUpRight />
            </a>
          ))}
        </div>
      </section>
      <Recommendations />
      {releases && (
        <Collection title="Новые голоса" page="new" filters={{ scope: 'new', pageSize: 12 }} rows />
      )}
      <section className="feature-tiles">
        <a className="tile" href={href('popular')}>
          <span className="eyebrow">Самые слушаемые</span>
          <b>
            В эфире <ArrowUpRight />
          </b>
        </a>
        <a className="tile" href={href(user ? 'mix' : 'studio')}>
          <span className="eyebrow">{user ? 'По твоей истории' : 'Кабинет артиста'}</span>
          <b>
            {user ? 'Твой микс' : 'На сцену'} <ArrowUpRight />
          </b>
        </a>
      </section>
    </>
  );
}
