import { useState, type FormEvent } from 'react';
import { ArrowUpRight } from 'lucide-react';
import type { User } from '../../../../packages/contracts/index.ts';
import { useSession } from '../../app/context';
import { api, message } from '../../shared/api';
import { Problem } from '../../shared/ui';
export default function AuthForm({
  register = false,
  artist = false,
}: {
  register?: boolean;
  artist?: boolean;
}) {
  const { login, notify } = useSession();
  const [create, setCreate] = useState(register);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  async function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const data = Object.fromEntries(new FormData(e.currentTarget));
    setError('');
    setBusy(true);
    try {
      const { user } = await api<{ user: User }>(create ? '/register' : '/login', 'POST', data);
      await login(user);
      notify('Привет, ' + user.name + '!');
    } catch (e) {
      setError(message(e));
    } finally {
      setBusy(false);
    }
  }
  return (
    <form className="form" onSubmit={submit}>
      <div className="tabs">
        {['Войти', 'Регистрация'].map((label, i) => (
          <button
            key={label}
            type="button"
            aria-pressed={create === !!i}
            disabled={busy}
            onClick={() => {
              setCreate(!!i);
              setError('');
            }}
          >
            {label}
          </button>
        ))}
      </div>
      <fieldset className="stack" disabled={busy}>
        {create && (
          <>
            <label>
              Имя или псевдоним
              <input
                name="name"
                required
                maxLength={80}
                autoComplete="nickname"
                placeholder="Как тебя зовут?"
              />
            </label>
            <label>
              Профиль
              <select name="role" defaultValue={artist ? 'artist' : 'listener'}>
                <option value="listener">Слушатель</option>
                <option value="artist">Артист и слушатель</option>
              </select>
            </label>
          </>
        )}
        <label>
          Электронная почта
          <input
            name="email"
            type="email"
            required
            autoComplete="email"
            maxLength={254}
            placeholder="name@example.com"
          />
        </label>
        <label>
          Пароль
          <input
            type="password"
            name="password"
            minLength={10}
            maxLength={128}
            required
            placeholder="От 10 символов"
            autoComplete={create ? 'new-password' : 'current-password'}
          />
        </label>
        {error && <Problem error={error} />}
        <button className="btn ink" type="submit">
          {busy ? 'Секунду…' : create ? 'Создать аккаунт' : 'Войти в аккаунт'}
          <ArrowUpRight />
        </button>
      </fieldset>
    </form>
  );
}
