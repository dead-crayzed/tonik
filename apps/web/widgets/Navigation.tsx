import {
  AudioLines,
  Compass,
  LibraryBig,
  Heart,
  History,
  Plus,
  Disc3,
  ListMusic,
  UserRound,
  ArrowUpRight,
  ShieldCheck,
  Radio,
  ChevronsUp,
} from 'lucide-react';
import { useSession } from '../app/context';
import { href, useRoute, type Page } from '../app/router';
import Search from '../features/search/Search';
const main = [
  ['home', 'Открыть', Compass],
  ['catalog', 'Каталог', LibraryBig],
  ['favorites', 'Избранное', Heart],
  ['history', 'История', History],
  ['following', 'Подписки', Radio],
] as const;
const mobile = [
  ...main.slice(0, 3),
  ['playlists', 'Плейлисты', ListMusic],
  ['account', 'Профиль', UserRound],
] as const;
function Logo() {
  return (
    <a className="logo" href={href('home')} aria-label="tonik — главная">
      <span>
        tonik<span>.</span>
      </span>
      <sup>✳</sup>
    </a>
  );
}
export function Header() {
  const { user, ready, open } = useSession();
  return (
    <header className="topbar">
      <Logo />
      <Search />
      <div className="access">
        <a className="btn studio-link" href={href('studio')}>
          <AudioLines /> Студия
        </a>
        {user ? (
          <a href={href('account')} aria-label="Аккаунт" className="account-link">
            <span>{user.name[0]}</span>
            <b>{user.name}</b>
          </a>
        ) : (
          <button
            className="btn ink"
            aria-label="Войти"
            disabled={!ready}
            onClick={() => open({ type: 'auth' })}
          >
            <UserRound />
            <span>Войти</span>
          </button>
        )}
      </div>
    </header>
  );
}
export default function Navigation() {
  const { user, library, open } = useSession();
  const route = useRoute();
  const active = (page: Page) =>
    route.page === page || (page === 'playlists' && route.page === 'playlist') ? 'page' : undefined;
  return (
    <>
      <aside className="sidebar">
        <Logo />
        <nav className="side-links" aria-label="Основная навигация">
          {main.map(([page, label, Icon]) => (
            <a key={page} href={href(page)} aria-current={active(page)}>
              <Icon />
              {label}
              {page === 'favorites' && library.favorites.length > 0 && (
                <span className="mono">{library.favorites.length}</span>
              )}
            </a>
          ))}
          {user?.role === 'admin' && (
            <a href={href('admin')} aria-current={active('admin')}>
              <ShieldCheck /> Модерация
            </a>
          )}
        </nav>
        <div className="side-lists">
          <div className="row between">
            <a className="eyebrow" href={href('playlists')}>
              Плейлисты
            </a>
            <button className="icon" aria-label="Новый плейлист" onClick={() => open({ type: 'playlist' })}>
              <Plus />
            </button>
          </div>
          {library.playlists.map((item) => (
            <a
              key={item.id}
              className="mini-list"
              aria-current={route.id === item.id ? 'page' : undefined}
              href={href('playlist', { id: item.id })}
            >
              <ListMusic />
              <span>{item.title}</span>
            </a>
          ))}
          {!library.playlists.length && (
            <button className="new-list" onClick={() => open({ type: 'playlist' })}>
              <Plus />
              Создать плейлист
            </button>
          )}
        </div>
        <a href={href('studio')} className="artist-ad">
          <span>
            <Disc3 />
            <ArrowUpRight />
          </span>
          <b>
            Твой звук<span>.</span>
          </b>
          <small>{user?.artistId ? 'Кабинет артиста' : 'Опубликуй свой трек'}</small>
        </a>
        <div className="sidebar-end mono">
          <ChevronsUp size={16} /> TONIK / VOL. 02
        </div>
      </aside>
      <nav aria-label="Разделы" className="mobile-nav">
        {mobile.map(([page, label, Icon]) => (
          <a key={page} href={href(page)} aria-current={active(page)}>
            <Icon />
            {label}
          </a>
        ))}
      </nav>
    </>
  );
}
