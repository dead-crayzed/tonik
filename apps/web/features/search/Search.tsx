import { useEffect, useRef, useState } from 'react';
import { Search as Magnifier, X } from 'lucide-react';
import { go, useRoute } from '../../app/router';
import { limits } from '../../../../packages/contracts/index.ts';
export default function Search() {
  const route = useRoute();
  const [value, setValue] = useState(route.query);
  const timer = useRef(0);
  const field = useRef<HTMLInputElement>(null);
  useEffect(() => {
    function sync() {
      window.clearTimeout(timer.current);
      const q = location.hash.split('?')[1];
      setValue(new URLSearchParams(q).get('q') ?? '');
    }
    function focus(e: KeyboardEvent) {
      if (
        e.key === '/' &&
        !e.metaKey &&
        !e.ctrlKey &&
        !document.querySelector('dialog[open]') &&
        !(e.target instanceof HTMLElement && e.target.closest('textarea,input,select'))
      ) {
        e.preventDefault();
        field.current?.focus();
      }
    }
    window.addEventListener('keydown', focus);
    window.addEventListener('hashchange', sync);
    return () => {
      window.clearTimeout(timer.current);
      window.removeEventListener('keydown', focus);
      window.removeEventListener('hashchange', sync);
    };
  }, []);
  function submit(text: string) {
    window.clearTimeout(timer.current);
    const page = route.page === 'favorites' ? 'favorites' : 'catalog';
    go(page, { query: text.trim(), mood: route.mood }, !!route.query && route.page === page);
  }
  return (
    <form
      className="search"
      role="search"
      onSubmit={(e) => {
        e.preventDefault();
        submit(value);
      }}
    >
      <Magnifier size={20} />
      <input
        ref={field}
        type="search"
        placeholder="Трек, артист или жанр"
        aria-label="Поиск музыки"
        maxLength={limits.search}
        value={value}
        onChange={(e) => {
          const text = e.target.value;
          setValue(text);
          window.clearTimeout(timer.current);
          if (!text) submit(text);
          else timer.current = window.setTimeout(() => submit(text), limits.debounceMs);
        }}
      />
      {value ? (
        <button
          className="icon"
          type="button"
          aria-label="Сбросить поиск"
          onClick={() => {
            setValue('');
            submit('');
            field.current?.focus();
          }}
        >
          <X />
        </button>
      ) : (
        <kbd>/</kbd>
      )}
    </form>
  );
}
