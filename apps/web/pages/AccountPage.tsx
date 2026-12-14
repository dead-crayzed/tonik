import { ArrowUpRight, Disc3, LogOut, ShieldCheck } from 'lucide-react';
import { useSession } from '../app/context';
import { href } from '../app/router';
import { Headline } from '../shared/ui';
import AuthForm from '../features/auth/AuthForm';

export default function AccountPage() {
  const { user, guest, library, logout, importFavorites } = useSession();
  return (
    <>
      <Headline eyebrow="Личный кабинет">{user?.name ?? 'Твой tonik'}</Headline>
      <div className="split">
        <section className="panel stack">
          {user ? (
            <>
              <h2>Мой аккаунт</h2>
              <p>{user.email}</p>
              <p className="mono">
                {user.role === 'admin' ? 'Администратор' : user.artistId ? 'Артист и слушатель' : 'Слушатель'}
              </p>
              <a className="btn" href={href('favorites')}>
                Избранное · {library.favorites.length}
                <ArrowUpRight />
              </a>
              <a className="btn" href={href('playlists')}>
                Плейлисты · {library.playlists.length}
                <ArrowUpRight />
              </a>
              <a className="btn" href={href('history')}>
                История прослушиваний <ArrowUpRight />
              </a>
              <a className="btn" href={href('mix')}>
                Твой микс <ArrowUpRight />
              </a>
              <a className="btn" href={href('following')}>
                Подписки · {library.following.length}
                <ArrowUpRight />
              </a>
              <a className="btn" href={href('studio')}>
                Кабинет артиста <Disc3 />
              </a>
              {user.role === 'admin' && (
                <a className="btn acid" href={href('admin')}>
                  <ShieldCheck /> Модерация
                </a>
              )}
              <button className="link" onClick={logout}>
                <LogOut size={18} /> Выйти из аккаунта
              </button>
            </>
          ) : (
            <AuthForm />
          )}
        </section>
        <aside className="panel acid stack">
          {user && guest.length > 0 ? (
            <>
              <h2>Сохранено в браузере</h2>
              <p>
                В гостевом избранном {guest.length} треков. Переноси их, только если это твоя коллекция. После
                переноса гостевой список очистится.
              </p>
              <button className="btn ink" onClick={importFavorites}>
                Перенести в аккаунт
              </button>
            </>
          ) : (
            <>
              <div className="eyebrow">tonik / библиотека</div>
              <h2>Твоя музыка всегда рядом.</h2>
              <p>
                {user
                  ? 'Собирай плейлисты и открывай треки знакомых артистов.'
                  : 'Войди, чтобы синхронизировать подборки, историю и избранное на своих устройствах.'}
              </p>
              <a className="btn ink" href={href('catalog')}>
                В каталог <ArrowUpRight />
              </a>
            </>
          )}
        </aside>
      </div>
    </>
  );
}
