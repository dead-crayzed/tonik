import { useCallback, useEffect, useRef } from 'react';
import type { Track, Filters } from '../../../../packages/contracts/index.ts';
import { save } from '../../shared/storage';
import { api } from '../../shared/api';
import { bookmark } from './resume';
import type { Queue } from './context';

export function useProgress(key: string, loggedIn: boolean) {
  const state = useRef({
    id: '',
    seconds: 0,
    last: 0,
    reported: false,
    updated: 0,
    filters: undefined as Filters | undefined,
  });
  const flush = useCallback(
    (start = false) => {
      const s = state.current;
      if (!s.id) return;
      save(key, { id: s.id, position: s.last, filters: s.filters });
      if (loggedIn && s.reported)
        void api('/history/' + s.id, 'PUT', { progress: s.last, play: start })
          .then(() => {
            if (start) window.dispatchEvent(new Event('tonik:listened'));
          })
          .catch(() => {});
      s.updated = Date.now();
    },
    [key, loggedIn],
  );
  useEffect(() => {
    const hide = () => flush();
    window.addEventListener('pagehide', hide);
    return () => window.removeEventListener('pagehide', hide);
  }, [flush]);
  const begin = useCallback(
    (track: Track, privatePreview: boolean, time: number, queue: Queue) => {
      flush();
      state.current = {
        id: privatePreview ? '' : track.id,
        seconds: 0,
        last: time,
        // Never persist search terms or copies of the favorites list.
        filters:
          queue.filters && !queue.filters.ids && !queue.filters.query
            ? { ...queue.filters, page: queue.page, pageSize: queue.pageSize }
            : undefined,
        reported: false,
        updated: 0,
      };
    },
    [flush],
  );
  const tick = useCallback(
    (audio: HTMLAudioElement) => {
      const s = state.current;
      if (!s.id) return;
      const delta = audio.currentTime - s.last;
      if (delta > 0 && delta < 1.5 && !audio.seeking) s.seconds += delta;
      s.last = audio.ended ? 0 : audio.currentTime;
      if (!s.reported && s.seconds >= Math.min(5, audio.duration * 0.45)) {
        s.reported = true;
        flush(true);
      } else if (Date.now() - s.updated > 5000 || audio.ended) flush();
    },
    [flush],
  );
  return {
    begin,
    tick,
    flush,
    forget: (id?: string) => {
      if (!id || bookmark(key)?.id === id) save(key, null);
      if (!id || state.current.id === id) state.current.id = '';
    },
    reset: () => {
      state.current.id = '';
    },
  };
}
