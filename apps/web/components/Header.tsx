import Icon from './Icon';
import './styles/Header.css';

type HeaderProps = {
  query: string;
  onSearch: (value: string) => void;
};

export default function Header({ query, onSearch }: HeaderProps) {
  return (
    <header className="header">
      <span className="header-caption">НЕЗАВИСИМАЯ МУЗЫКАЛЬНАЯ СЦЕНА</span>
      <div className="header-actions">
        <label className="search-field">
          <Icon name="search" />
          <input
            type="search"
            maxLength={100}
            placeholder="Трек, исполнитель или жанр"
            value={query}
            onChange={(event) => onSearch(event.target.value)}
            aria-label="Поиск музыки"
          />
        </label>
        <span className="header-stamp">tonik / ALPHA</span>
      </div>
    </header>
  );
}
