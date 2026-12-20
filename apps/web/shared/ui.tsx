import { useEffect, useRef, type ReactNode } from 'react';
import { Disc3, X, AlertTriangle, LoaderCircle } from 'lucide-react';
import { imagePath } from './api';

export function Cover({
  src,
  size = 400,
  alt = '',
  className = '',
  eager = false,
}: {
  src: string;
  alt?: string;
  size?: 96 | 400 | 800 | 1200;
  className?: string;
  eager?: boolean;
}) {
  return (
    <img
      className={'cover ' + className}
      src={imagePath(src, size)}
      loading={eager ? 'eager' : 'lazy'}
      decoding="async"
      alt={alt}
      onError={(e) => {
        if (!e.currentTarget.src.endsWith('/covers/side-b.svg')) e.currentTarget.src = '/covers/side-b.svg';
      }}
    />
  );
}
export function Modal({
  title,
  close,
  children,
  wide = false,
  busy = false,
}: {
  title: string;
  close: () => void;
  children: ReactNode;
  wide?: boolean;
  busy?: boolean;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const dialog = ref.current!;
    dialog.showModal();
    return () => dialog.close();
  }, []);
  return (
    <dialog
      className={'modal' + (wide ? ' wide' : '')}
      ref={ref}
      aria-label={title}
      onCancel={(event) => {
        event.preventDefault();
        if (!busy) close();
      }}
      onClick={(event) => {
        if (event.target === event.currentTarget && !busy) close();
      }}
    >
      <div className="modal-body">
        <div className="modal-title">
          <h2>{title}</h2>
          <button className="icon" aria-label="Закрыть" disabled={busy} onClick={close}>
            <X />
          </button>
        </div>
        {children}
      </div>
    </dialog>
  );
}
export function Empty({ title, children }: { title: string; children?: ReactNode }) {
  return (
    <div className="empty">
      <Disc3 size={40} />
      <h3>{title}</h3>
      {children}
    </div>
  );
}
export function Loading() {
  return (
    <p className="loading" role="status">
      <LoaderCircle /> Загрузка…
    </p>
  );
}
export function Problem({ error, retry }: { error: string; retry?: () => void }) {
  return (
    <div className="error" role="alert">
      <AlertTriangle size={18} />
      <span>{error}</span>
      {retry && (
        <button className="link" onClick={retry} type="button">
          Повторить
        </button>
      )}
    </div>
  );
}
export function Skeleton() {
  return (
    <div className="skeleton grid" role="status" aria-label="Загрузка треков">
      {[1, 2, 3, 4, 5].map((i) => (
        <div key={i} />
      ))}
    </div>
  );
}
export function Headline({
  eyebrow,
  children,
  actions,
}: {
  eyebrow: string;
  children: ReactNode;
  actions?: ReactNode;
}) {
  return (
    <div className="headline">
      <div>
        <div className="eyebrow">{eyebrow}</div>
        <h1>{children}</h1>
      </div>
      {actions}
    </div>
  );
}
