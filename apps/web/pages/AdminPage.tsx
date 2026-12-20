import { useState, type FormEvent } from 'react';
import type { Dashboard } from '../../../packages/contracts/index.ts';
import { useSession } from '../app/context';
import { useResource } from '../shared/useResource';
import { api, message } from '../shared/api';
import { Empty, Headline, Loading, Modal, Problem } from '../shared/ui';

const labels = {
  block: 'Заблокировать',
  unblock: 'Разблокировать',
  remove: 'Снять с публикации',
  restore: 'Разрешить публикацию',
  dismiss: 'Отклонить жалобу',
  promote: 'Назначить модератором',
};
type Action = { action: keyof typeof labels; target: string; title: string };
export default function AdminPage() {
  const { user, refresh, notify } = useSession();
  const [page, setPage] = useState(1);
  const [task, setTask] = useState<Action | null>(null);
  const [problem, setProblem] = useState('');
  const [busy, setBusy] = useState(false);
  const admin = user?.role === 'admin';
  const { data, error, retry } = useResource<Dashboard>(admin ? '/admin?page=' + page : null);
  async function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const reason = new FormData(e.currentTarget).get('reason');
    setBusy(true);
    setProblem('');
    try {
      await api('/admin', 'POST', { ...task, reason });
      setTask(null);
      retry();
      refresh();
      notify('Действие записано в журнал.');
    } catch (e) {
      setProblem(message(e));
    } finally {
      setBusy(false);
    }
  }
  function actionButton(action: Action['action'], target: string, title: string) {
    return (
      <button
        className="btn"
        onClick={() => {
          setProblem('');
          setTask({ action, target, title });
        }}
      >
        {labels[action]}
      </button>
    );
  }
  if (!admin) return <Empty title="Доступ только для модератора" />;
  if (error) return <Problem error={error} retry={retry} />;
  if (!data) return <Loading />;
  return (
    <>
      <Headline eyebrow="Управление платформой">Модерация</Headline>
      <div className="stack">
        <section className="panel stack">
          <h2>Жалобы</h2>
          {!data.reports.length && <p>Нет новых жалоб на этой странице.</p>}
          {data.reports.map((r) => (
            <div key={r.id}>
              <strong>{r.title}</strong>
              <p>{r.message}</p>
              <div className="row wrap">
                {actionButton('remove', r.trackId, r.title)}
                {actionButton('dismiss', r.id, r.title)}
              </div>
            </div>
          ))}
        </section>
        <section className="panel stack">
          <h2>Релизы</h2>
          {data.releases.map((r) => (
            <div className="row between wrap" key={r.id}>
              <div>
                <strong>
                  {r.title} · {r.author}
                </strong>
                <small>{r.state === 'blocked' ? r.reason : 'Жалоб: ' + r.reports}</small>
              </div>
              {actionButton(r.state === 'blocked' ? 'restore' : 'remove', r.id, r.title)}
            </div>
          ))}
        </section>
        <section className="panel stack">
          <h2>Пользователи</h2>
          {data.users.map((u) => (
            <div className="row between wrap" key={u.id}>
              <div>
                <strong>
                  {u.name} · {u.role}
                </strong>
                <small>{u.id}</small>
              </div>
              {u.role !== 'admin' && actionButton(u.blocked ? 'unblock' : 'block', u.id, u.name)}
            </div>
          ))}
        </section>
        <section className="panel stack">
          <h2>Журнал действий</h2>
          {data.logs.map((l) => (
            <div key={l.id}>
              <strong>
                {l.name} · {labels[l.action as keyof typeof labels]}
              </strong>
              <small>
                {new Date(l.created).toLocaleString('ru')} · {l.target}
              </small>
              <p>{l.reason}</p>
            </div>
          ))}
        </section>
        <div className="pager">
          <button className="btn" disabled={page === 1} onClick={() => setPage(page - 1)}>
            Назад
          </button>
          <span>{page}</span>
          <button className="btn" disabled={!data.more} onClick={() => setPage(page + 1)}>
            Далее
          </button>
        </div>
      </div>
      {task && (
        <Modal title={labels[task.action]} busy={busy} close={() => setTask(null)}>
          <form className="form stack" onSubmit={submit}>
            <strong>{task.title}</strong>
            <label>
              Причина
              <textarea required name="reason" maxLength={300} />
            </label>
            {problem && <Problem error={problem} />}
            <button className="btn ink" disabled={busy}>
              Подтвердить
            </button>
          </form>
        </Modal>
      )}
    </>
  );
}
