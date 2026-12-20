import { useEffect, useState, type FormEvent } from 'react';
import { ArrowUpRight, Plus } from 'lucide-react';
import { limits, type StudioData, type Release } from '../../../packages/contracts/index.ts';
import { useSession } from '../app/context';
import { href } from '../app/router';
import { useResource } from '../shared/useResource';
import { Cover, Empty, Headline, Loading, Problem } from '../shared/ui';
import { api, message } from '../shared/api';
import ProfileEditor from '../features/studio/ProfileEditor';
import ReleaseEditor from '../features/studio/ReleaseEditor';
import AuthForm from '../features/auth/AuthForm';
import '../features/studio/studio.css';

export default function StudioPage() {
  const { user } = useSession();
  return (
    <>
      <Headline
        eyebrow="tonik / кабинет артиста"
        actions={
          user?.artistId && (
            <a className="btn" href={href('artist', { id: user.artistId })}>
              Моя страница
              <ArrowUpRight />
            </a>
          )
        }
      >
        Студия
      </Headline>
      {!user ? (
        <div className="split">
          <div className="panel acid poster-text">
            <span className="eyebrow">Независимая сцена</span>
            <h2>
              Твой
              <br />
              выход.
            </h2>
            <p>Придумай название, добавь аудио и обложку. Расскажи историю записи и выпусти трек на tonik.</p>
          </div>
          <section className="panel">
            <AuthForm register artist />
          </section>
        </div>
      ) : user.artistId ? (
        <Workspace />
      ) : (
        <ProfileEditor />
      )}
    </>
  );
}

function Workspace() {
  const { refresh } = useSession();
  const { data, error, retry } = useResource<StudioData>('/releases');
  const [id, setId] = useState('');
  const [dirty, setDirty] = useState(false);
  const [busy, setBusy] = useState(false);
  const [profile, setProfile] = useState(false);
  const [problem, setProblem] = useState('');
  const [pending, setPending] = useState<Release | null>(null);
  const locked = dirty || busy;
  useEffect(() => {
    if (!locked) return;
    const warn = (event: BeforeUnloadEvent) => {
      event.preventDefault();
      event.returnValue = true;
    };
    window.addEventListener('beforeunload', warn);
    return () => window.removeEventListener('beforeunload', warn);
  }, [locked]);
  function changed(next: Release | null) {
    setId(next?.id ?? '');
    setPending(next);
    retry();
    refresh();
  }
  async function create(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (locked) return;
    const form = e.currentTarget;
    setBusy(true);
    setProblem('');
    try {
      const item = await api<Release>('/releases', 'POST', { title: new FormData(form).get('title') });
      form.reset();
      changed(item);
    } catch (e) {
      setProblem(message(e));
    } finally {
      setBusy(false);
    }
  }
  if (error) return <Problem error={error} retry={retry} />;
  if (!data) return <Loading />;
  const selected = pending?.id === id ? pending : data.items.find((item) => item.id === id);
  return (
    <>
      <div className="stats">
        <div>
          <b>{data.artist.plays}</b>Прослушиваний
        </div>
        <div>
          <b>{data.artist.followers}</b>Подписчиков
        </div>
        <div>
          <b>
            {data.items.length} / {limits.releases}
          </b>
          Релизов
        </div>
        <div>
          <b>{(data.bytes / 1024 ** 2).toFixed(1)} МБ</b>из 512 МБ
        </div>
      </div>
      <div className="tabs compact">
        <button aria-pressed={!profile} disabled={locked} onClick={() => setProfile(false)}>
          Мои релизы
        </button>
        <button aria-pressed={profile} disabled={locked} onClick={() => setProfile(true)}>
          Профиль
        </button>
      </div>
      {profile ? (
        <ProfileEditor
          artist={data.artist}
          onDone={() => {
            retry();
            setProfile(false);
          }}
        />
      ) : (
        <div className="studio-layout">
          <section className="stack">
            <form className="form panel" onSubmit={create}>
              <fieldset className="stack" disabled={locked}>
                <label>
                  Новый релиз
                  <input type="text" placeholder="Название трека" name="title" required maxLength={120} />
                </label>
                <button className="btn ink" type="submit">
                  <Plus />
                  Создать черновик
                </button>
                {problem && <Problem error={problem} />}
              </fieldset>
            </form>
            <div className="studio-list">
              {data.items.map((item) => (
                <button
                  key={item.id}
                  className="release-row"
                  aria-pressed={item.id === id}
                  disabled={locked}
                  onClick={() => {
                    setId(item.id);
                    setPending(null);
                  }}
                >
                  <Cover src={item.image} size={96} />
                  <span className="truncate">
                    <strong>{item.title}</strong>
                    <small>
                      {
                        { draft: 'Черновик', published: 'Опубликован', blocked: 'Снят модератором' }[
                          item.status
                        ]
                      }
                    </small>
                    <small>
                      {item.plays} просл. · {item.listeners} слуш. · {item.saves} ♥
                    </small>
                  </span>
                </button>
              ))}
            </div>
          </section>
          {selected ? (
            <ReleaseEditor
              key={selected.id}
              item={selected}
              changed={changed}
              dirty={dirty}
              setDirty={setDirty}
              busy={busy}
              setBusy={setBusy}
            />
          ) : (
            <Empty title="Расскажи о своём звуке">
              <p>Создай черновик или выбери релиз, чтобы продолжить.</p>
            </Empty>
          )}
        </div>
      )}
    </>
  );
}
