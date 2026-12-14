import { useEffect, useState } from 'react';
import type { Track } from '../data/tracks';
import { studioApi } from '../data/studioApi';
import { moods } from '../data/tracks';
import type { Release } from '../data/releases';
type Artist = { id: string; name: string; email: string };
export default function Studio({
  onPlay,
  onChanged,
}: {
  onPlay: (track: Track) => void;
  onChanged: () => void;
}) {
  const [user, setUser] = useState<Artist | null>(null);
  const [ready, setReady] = useState(false);
  const [register, setRegister] = useState(true);
  const [items, setItems] = useState<Release[]>([]);
  const [editing, setEditing] = useState<Release | null>(null);
  const [dirty, setDirty] = useState(false);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');
  const [progress, setProgress] = useState<number | null>(null);
  const [deleteId, setDeleteId] = useState('');
  const [newTitle, setNewTitle] = useState('');
  async function reload() {
    setItems((await studioApi<{ items: Release[] }>('/releases')).items);
  }
  useEffect(() => {
    let active = true;
    studioApi<{ user: Artist | null }>('/session')
      .then(async (result) => {
        if (!active) return;
        setUser(result.user);
        if (result.user) {
          const list = await studioApi<{ items: Release[] }>('/releases');
          if (active) setItems(list.items);
        }
      })
      .catch((e) => {
        if (active) setError(e.message);
      })
      .finally(() => {
        if (active) setReady(true);
      });
    return () => {
      active = false;
    };
  }, []);
  useEffect(() => {
    if (!dirty && !busy) return;
    const warn = (event: BeforeUnloadEvent) => {
      event.preventDefault();
    };
    window.addEventListener('beforeunload', warn);
    return () => window.removeEventListener('beforeunload', warn);
  }, [dirty, busy]);
  async function action(fn: () => Promise<void>) {
    setBusy(true);
    setError('');
    setMessage('');
    try {
      await fn();
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Не удалось выполнить действие.');
    } finally {
      setBusy(false);
    }
  }
  function update(patch: Partial<Release>) {
    if (editing) {
      setEditing({ ...editing, ...patch });
      setDirty(true);
    }
  }
  async function save(status: Release['status']) {
    if (!editing) return;
    await action(async () => {
      const saved = await studioApi<Release>(`/releases/${editing.id}`, 'PATCH', { ...editing, status });
      setEditing(saved);
      setDirty(false);
      await reload();
      onChanged();
      setMessage(
        status === 'published'
          ? 'Релиз опубликован. Он появился в разделе «Открыть».'
          : 'Черновик сохранён. Он доступен только тебе.',
      );
    });
  }
  function upload(file: File) {
    if (!editing) return;
    const extension = file.name.split('.').pop()?.toLowerCase();
    if (!['mp3', 'wav', 'flac'].includes(extension || '') || file.size > 60 * 1024 * 1024) {
      setError('Выбери MP3, WAV или FLAC до 60 МБ.');
      return;
    }
    void action(async () => {
      setProgress(0);
      try {
        const result = await new Promise<Release>((resolve, reject) => {
          const xhr = new XMLHttpRequest();
          xhr.open('PUT', `/api/studio/releases/${editing.id}/audio?format=${extension}`);
          xhr.setRequestHeader('X-Studio-Request', '1');
          xhr.timeout = 240000;
          xhr.upload.onprogress = (event) => {
            if (event.lengthComputable) setProgress(Math.round((event.loaded / event.total) * 100));
          };
          xhr.onerror = () => reject(new Error('Соединение прервалось. Повтори загрузку.'));
          xhr.ontimeout = () =>
            reject(new Error('Обработка заняла слишком много времени. Обнови список перед повтором.'));
          xhr.onload = () => {
            try {
              const data = JSON.parse(xhr.responseText);
              if (xhr.status >= 200 && xhr.status < 300) resolve(data);
              else reject(new Error(data.error || 'Не удалось загрузить файл.'));
            } catch {
              reject(new Error('Не удалось обработать ответ сервера.'));
            }
          };
          xhr.send(file);
        });
        setEditing({ ...editing, audio: result.audio, variants: result.variants, duration: result.duration });
        await reload();
        setMessage('Аудио готово. Прослушай запись перед публикацией.');
      } finally {
        setProgress(null);
      }
    });
  }
  return (
    <main id="studio-main" className="main-content studio">
      <div className="studio-heading">
        <div>
          <span className="eyebrow">tonik / ДЛЯ АРТИСТОВ</span>
          <h1>
            ТВОЙ
            <br />
            <span>ВЫХОД.</span>
          </h1>
        </div>
        <p>
          Запиши. Загрузи. Дай услышать.
          <br />
          Независимая музыка начинается с тебя.
        </p>
      </div>
      {error && (
        <div className="studio-alert" role="alert">
          {error}
        </div>
      )}
      {message && (
        <div className="studio-message" role="status">
          {message}
        </div>
      )}
      {!ready ? (
        <p role="status">Открываем кабинет…</p>
      ) : !user ? (
        <div className="auth-layout">
          <div className="studio-manifest">
            <span>01 / СВОБОДА ЗВУКА</span>
            <h2>
              ЗДЕСЬ
              <br />
              МОЖНО
              <br />
              ЗВУЧАТЬ.
            </h2>
            <p>Свой релиз. Своя история. Прямая связь со слушателем.</p>
            <div className="manifest-cross" aria-hidden="true">
              ↗
            </div>
          </div>
          <form
            className="studio-form"
            onSubmit={(event) => {
              event.preventDefault();
              const data = Object.fromEntries(new FormData(event.currentTarget));
              void action(async () => {
                const result = await studioApi<{ user: Artist }>(
                  register ? '/register' : '/login',
                  'POST',
                  data,
                );
                setUser(result.user);
                await reload();
              });
            }}
          >
            <div className="auth-tabs">
              <button
                type="button"
                aria-pressed={register}
                onClick={() => {
                  setRegister(true);
                  setError('');
                }}
              >
                Создать аккаунт
              </button>
              <button
                type="button"
                aria-pressed={!register}
                onClick={() => {
                  setRegister(false);
                  setError('');
                }}
              >
                Войти
              </button>
            </div>
            <h2>{register ? 'Начни свою историю' : 'С возвращением'}</h2>
            <fieldset disabled={busy}>
              {register && (
                <label>
                  Имя артиста
                  <input
                    name="name"
                    required
                    maxLength={80}
                    autoComplete="nickname"
                    placeholder="Как тебя услышит мир"
                  />
                </label>
              )}
              <label>
                Email
                <input
                  name="email"
                  type="email"
                  required
                  maxLength={254}
                  autoComplete="email"
                  placeholder="you@example.com"
                />
              </label>
              <label>
                Пароль
                <input
                  name="password"
                  type="password"
                  required
                  minLength={10}
                  maxLength={128}
                  autoComplete={register ? 'new-password' : 'current-password'}
                  placeholder="Не меньше 10 символов"
                />
              </label>
              <button className="primary-button" type="submit">
                {busy ? 'Подожди…' : register ? 'Создать кабинет ↗' : 'Войти ↗'}
              </button>
            </fieldset>
            <p className="form-note">Закрытая альфа · MP3 / WAV / FLAC · до 15 минут</p>
          </form>
        </div>
      ) : (
        <>
          <div className="artist-strip">
            <span>
              <b>{user.name}</b>
              <small>{user.email}</small>
            </span>
            <span>{items.length} / 50 релизов</span>
            <button
              disabled={busy || dirty}
              onClick={() =>
                void action(async () => {
                  await studioApi('/logout', 'POST', {});
                  setUser(null);
                  setItems([]);
                  setEditing(null);
                })
              }
            >
              Выйти ↗
            </button>
          </div>
          <div className="studio-layout">
            <section className="release-list">
              <div className="section-heading">
                <h2>
                  МОИ РЕЛИЗЫ <sup>{items.length.toString().padStart(2, '0')}</sup>
                </h2>
              </div>
              <form
                className="new-release"
                onSubmit={(event) => {
                  event.preventDefault();
                  void action(async () => {
                    const created = await studioApi<Release>('/releases', 'POST', { title: newTitle });
                    setEditing(created);
                    setNewTitle('');
                    setDirty(false);
                    setDeleteId('');
                    await reload();
                  });
                }}
              >
                <input
                  aria-label="Название нового релиза"
                  value={newTitle}
                  onChange={(e) => setNewTitle(e.target.value)}
                  required
                  maxLength={120}
                  placeholder="Название нового трека"
                  disabled={busy || dirty}
                />
                <button className="primary-button" disabled={busy || dirty}>
                  + Создать черновик
                </button>
              </form>
              {!items.length && (
                <div className="empty-studio">
                  <span>Ø</span>
                  <h3>Первый трек — за тобой.</h3>
                  <p>Укажи название. Затем добавь звук и расскажи его историю.</p>
                </div>
              )}
              {items.map((item, index) => (
                <button
                  key={item.id}
                  className={`release-row ${editing?.id === item.id ? 'selected' : ''}`}
                  disabled={busy || (dirty && editing?.id !== item.id)}
                  onClick={() => {
                    if (!dirty) {
                      setEditing(item);
                      setDeleteId('');
                      setMessage('');
                    }
                  }}
                >
                  <span className="release-number">{String(index + 1).padStart(2, '0')}</span>
                  <span>
                    <strong>{item.title}</strong>
                    <small>
                      {item.genre} · {item.audio ? `${Math.ceil(item.duration)} сек` : 'Аудио не загружено'}
                    </small>
                  </span>
                  <span className={`status-label ${item.status}`}>
                    {item.status === 'published' ? 'В эфире' : 'Черновик'}
                  </span>
                </button>
              ))}
            </section>
            <section className="release-editor">
              {editing ? (
                <>
                  <div className="editor-heading">
                    <span className="eyebrow">РЕДАКТОР РЕЛИЗА</span>
                    <span>{dirty ? '● Есть изменения' : '✓ Сохранено'}</span>
                  </div>
                  <fieldset disabled={busy} className="studio-form">
                    <label>
                      Название трека
                      <input
                        value={editing.title}
                        onChange={(e) => update({ title: e.target.value })}
                        maxLength={120}
                        required
                      />
                    </label>
                    <div className="field-pair">
                      <label>
                        Жанр
                        <input
                          value={editing.genre}
                          onChange={(e) => update({ genre: e.target.value })}
                          maxLength={60}
                          required
                        />
                      </label>
                      <label>
                        Настроение
                        <select
                          value={editing.mood}
                          onChange={(e) => update({ mood: e.target.value as Release['mood'] })}
                        >
                          {moods
                            .filter((m) => m !== 'Все')
                            .map((m) => (
                              <option key={m}>{m}</option>
                            ))}
                        </select>
                      </label>
                    </div>
                    <label>
                      История трека
                      <textarea
                        value={editing.story}
                        onChange={(e) => update({ story: e.target.value })}
                        rows={4}
                        maxLength={3000}
                        placeholder="Где он родился? Что ты хочешь сказать слушателю?"
                      />
                      <small>{editing.story.length} / 3000</small>
                    </label>
                    <div className="cover-upload">
                      <img src={editing.image} alt="Обложка релиза" />
                      <label className="file-button">
                        Изменить обложку
                        <input
                          type="file"
                          accept="image/png,image/jpeg"
                          onChange={(event) => {
                            const file = event.target.files?.[0];
                            event.target.value = '';
                            if (!file) return;
                            if (file.size > 5 * 1024 * 1024) {
                              setError('Обложка: PNG или JPEG до 5 МБ.');
                              return;
                            }
                            void action(async () => {
                              const response = await fetch(`/api/studio/releases/${editing.id}/cover`, {
                                method: 'PUT',
                                headers: { 'X-Studio-Request': '1' },
                                body: file,
                              });
                              const result = await response.json();
                              if (!response.ok) throw new Error(result.error);
                              setEditing({ ...editing, image: result.image });
                              await reload();
                              onChanged();
                              setMessage('Обложка обновлена.');
                            });
                          }}
                        />
                      </label>
                      <small>PNG / JPEG · до 5 МБ</small>
                    </div>
                    <div className="upload-zone">
                      <span className="upload-symbol" aria-hidden="true">
                        ↑
                      </span>
                      <strong>{editing.audio ? 'Запись загружена' : 'Добавь свой звук'}</strong>
                      <span>MP3, WAV, FLAC · до 60 МБ · до 15 минут</span>
                      {editing.status === 'draft' ? (
                        <label className="file-button">
                          {editing.audio ? 'Заменить аудио' : 'Выбрать файл'}
                          <input
                            type="file"
                            accept=".mp3,.wav,.flac"
                            onChange={(e) => {
                              const file = e.target.files?.[0];
                              if (file) upload(file);
                              e.target.value = '';
                            }}
                          />
                        </label>
                      ) : (
                        <p>Сними релиз с публикации, чтобы заменить запись.</p>
                      )}
                      {progress !== null && (
                        <div role="status">
                          <progress value={progress} max={100} />
                          <p>
                            {progress < 100 ? `Загрузка ${progress}%` : 'Файл получен. Обрабатываем звук…'}
                          </p>
                        </div>
                      )}
                    </div>
                    {editing.audio && (
                      <button className="preview-track" onClick={() => onPlay(editing)}>
                        ▶ Прослушать запись · {Math.ceil(editing.duration)} сек
                      </button>
                    )}
                    <label className="rights-check">
                      <input
                        type="checkbox"
                        checked={editing.rights}
                        onChange={(e) => update({ rights: e.target.checked })}
                      />
                      <span>
                        У меня есть права на публикацию этой записи и разрешения всех её участников.
                      </span>
                    </label>
                    <div className="editor-actions">
                      <button className="secondary-button" onClick={() => void save(editing.status)}>
                        Сохранить
                      </button>
                      <button
                        className="primary-button"
                        disabled={editing.status === 'draft' && (!editing.audio || !editing.rights)}
                        onClick={() => void save(editing.status === 'published' ? 'draft' : 'published')}
                      >
                        {editing.status === 'published' ? 'Снять с публикации' : 'Опубликовать ↗'}
                      </button>
                    </div>
                    {dirty && (
                      <button
                        className="text-button"
                        onClick={() => {
                          setEditing(items.find((item) => item.id === editing.id) || editing);
                          setDirty(false);
                        }}
                      >
                        Отменить изменения
                      </button>
                    )}
                    <div className="delete-area">
                      {deleteId === editing.id ? (
                        <>
                          <p>Удалить «{editing.title}» и его аудиофайл? Восстановить запись не получится.</p>
                          <button
                            className="danger-button"
                            onClick={() =>
                              void action(async () => {
                                await studioApi(`/releases/${editing.id}`, 'DELETE');
                                setEditing(null);
                                setDirty(false);
                                setDeleteId('');
                                await reload();
                                onChanged();
                              })
                            }
                          >
                            Удалить навсегда
                          </button>
                          <button className="text-button" onClick={() => setDeleteId('')}>
                            Отмена
                          </button>
                        </>
                      ) : (
                        <button className="text-button" onClick={() => setDeleteId(editing.id)}>
                          Удалить релиз
                        </button>
                      )}
                    </div>
                  </fieldset>
                </>
              ) : (
                <div className="editor-idle">
                  <span>tonik</span>
                  <p>Выбери релиз или создай первый черновик.</p>
                </div>
              )}
            </section>
          </div>
        </>
      )}
    </main>
  );
}
