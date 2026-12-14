import type { Mood, View } from '../data/tracks';
import Icon from './Icon';
import type { IconName } from './Icon';
import './styles/SideBar.css';

type SidebarProps = {
  view: View;
  mood: Mood;
  count: number;
  onNavigate: (view: View) => void;
  onMood: (mood: Mood) => void;
};
const navigation: { view: View; label: string; icon: IconName }[] = [
  { view: 'studio', label: 'Кабинет артиста', icon: 'music' },
  { view: 'home', label: 'Открыть', icon: 'home' },
  { view: 'favorites', label: 'Любимые треки', icon: 'heart' },
  { view: 'library', label: 'Каталог', icon: 'library' },
];
const collections: { mood: Mood; label: string; color: string }[] = [
  { mood: 'Для фокуса', label: 'В потоке', color: 'sage' },
  { mood: 'Расслабиться', label: 'Без спешки', color: 'peach' },
  { mood: 'Помечтать', label: 'Где-то далеко', color: 'lilac' },
];

export default function Sidebar({ view, mood, count, onNavigate, onMood }: SidebarProps) {
  return (
    <aside className="sidebar">
      <a className="brand" href="#main" onClick={() => onNavigate('home')} aria-label="tonik — главная">
        <span className="brand-wordmark">
          tonik<span className="brand-dot">.</span>
        </span>
      </a>
      <span className="sidebar-label">ТВОЁ ПРОСТРАНСТВО</span>
      <nav aria-label="Основная навигация">
        {navigation.map((item) => (
          <button
            key={item.view}
            className={`nav-item ${view === item.view ? 'selected' : ''}`}
            onClick={() => onNavigate(item.view)}
            aria-current={view === item.view ? 'page' : undefined}
          >
            <Icon name={item.icon} />
            {item.label}
            {item.view === 'favorites' && <span className="nav-count">{count}</span>}
          </button>
        ))}
      </nav>
      <div className="sidebar-divider" />
      <span className="sidebar-label">ЧАСТОТЫ</span>
      <div className="collection-links">
        {collections.map((item) => (
          <button
            key={item.mood}
            className={`collection-link ${mood === item.mood ? 'collection-active' : ''}`}
            onClick={() => onMood(item.mood)}
          >
            <span className={`collection-icon ${item.color}`}>
              <Icon name="music" />
            </span>
            <span>
              {item.label}
              <small>Под настроение</small>
            </span>
          </button>
        ))}
      </div>
      <div className="sidebar-note">
        <span className="little-star">✳</span>
        <h3>
          ЗВУЧИ
          <br />
          ПО-СВОЕМУ.
        </h3>
        <p>
          Независимая сцена.
          <br />
          Без лишнего шума.
        </p>
        <span className="note-line" />
      </div>
      <span className="sidebar-footer">НЕЗАВИСИМЫЙ ЗВУК / 2026</span>
    </aside>
  );
}
