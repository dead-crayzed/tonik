import { useCallback, useEffect, useRef } from 'react';
import type { Track } from '../../../../packages/contracts/index.ts';
import { save, stored } from '../../shared/storage';
import { api } from '../../shared/api';

export function bookmark(key: string) {
  const value = stored(key);
  if (
    !value ||
    typeof value !== 'object' ||
    !('id' in value) ||
    typeof value.id !== 'string' ||
    !/^[a-z0-9-]{1,100}$/.test(value.id)
  )
    return null;
  const time = 'position' in value ? Number(value.position) : 0;
  return { id: value.id, time: Number.isFinite(time) && time > 0 ? time : 0 };
}

export function useProgress(key: string, loggedIn: boolean) {
  const state = useRef({ id: '', seconds: 0, last: 0, reported: false, updated: 0 });
  const flush = useCallback(
    (start = false) => {
      const s = state.current;
      if (!s.id) return;
      save(key, { id: s.id, position: s.last });
      if (loggedIn && s.reported)
        void api('/history/' + s.id, 'PUT', { progress: s.last, play: start }).catch(() => {});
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
    (track: Track, privatePreview: boolean, time: number) => {
      flush();
      state.current = {
        id: privatePreview ? '' : track.id,
        seconds: 0,
        last: time,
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
    reset: () => {
      state.current.id = '';
    },
  };
}
