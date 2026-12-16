import { useTracks } from '../shared/useTracks';
import { UserPlus, Check } from 'lucide-react';
import { useResource } from '../shared/useResource';
import type { Artist } from '../../../packages/contracts/index.ts';
import { useSession } from '../app/context';
import { useRoute, href } from '../app/router';
import { Cover, Empty, Problem, Skeleton } from '../shared/ui';
import { message } from '../shared/api';
import { countLabel } from '../shared/storage';
import { Cards, Pager, PlayAll } from '../widgets/Collection';

export default function ArtistPage() {
  const { id, number } = useRoute();
  const { user, library, open, change, notify, revision } = useSession();
  const following = library.following.some((artist) => artist.id === id);
  const { data, error, retry } = useResource<Artist>('/artists/' + id, revision + ':' + following);
  const tracks = useTracks({ artist: id, page: number, pageSize: 12 }, revision);
  async function toggle() {
    if (!user) return open({ type: 'auth' });
    try {
      await change('/follows/' + id, following ? 'DELETE' : 'PUT');
    } catch (e) {
      notify(message(e));
    }
  }
  if (error) return <Problem error={error} retry={retry} />;
  if (!data) return <Skeleton />;
  const { queue } = tracks;
  return (
    <>
      <div className="profile-banner">
        {data.banner && <Cover src={data.banner} size={1200} eager />}
        <div>
          <Cover src={data.avatar} alt={data.name} />
          <div>
            <div className="eyebrow">{data.genres || 'Артист'}</div>
            <h1>{data.name}</h1>
          </div>
        </div>
      </div>
      <div className="row wrap between artist-meta">
        <p>
          {countLabel(data.tracks)} · {countLabel(data.followers, ['подписчик', 'подписчика', 'подписчиков'])}{' '}
          · {data.plays} просл.
        </p>
        <div className="row wrap">
          {user?.artistId === id ? (
            <a className="btn" href={href('studio')}>
              В студию
            </a>
          ) : (
            <button className="btn" aria-pressed={following} onClick={toggle}>
              {following ? <Check /> : <UserPlus />}
              {following ? 'Отписаться' : 'Подписаться'}
            </button>
          )}
          {queue && !!queue.total && <PlayAll queue={queue} />}
        </div>
      </div>
      {data.bio && <p className="bio">{data.bio}</p>}
      <div className="section-head">
        <h2>Релизы</h2>
      </div>
      {tracks.error ? (
        <Problem error={tracks.error} retry={tracks.retry} />
      ) : !queue ? (
        <Skeleton />
      ) : (
        <>
          {queue.items.length ? <Cards queue={queue} /> : <Empty title="Релизов пока нет" />}
          <Pager queue={queue} />
        </>
      )}
    </>
  );
}
