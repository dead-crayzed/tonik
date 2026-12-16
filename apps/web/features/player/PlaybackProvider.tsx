import { useEffect, useRef, useState, type ReactNode } from 'react';
import type { Track } from '../../../../packages/contracts/index.ts';
import { useSession } from '../../app/context';
import { message } from '../../shared/api';
import { save, stored } from '../../shared/storage';
import { ClockContext, createClock, PlaybackContext, type Queue } from './context';
import { useProgress } from './useProgress';
import { restore } from './resume';
import { single, queuePage, targetIndex } from './queue';

const empty: Queue = { items: [], page: 1, pageSize: 1, total: 0 };
type Selection = { track: Track; queue: Queue; preview: boolean };
export default function PlaybackProvider({ children, initial }: { children: ReactNode; initial?: Queue }) {
  const { user, notify } = useSession();
  const key = 'tonik-last-' + (user?.id ?? 'guest');
  const { begin, flush, tick, reset, forget } = useProgress(key, !!user);
  const [selected, setSelected] = useState<Selection | null>(null);
  const [playing, setPlaying] = useState(false);
  const [quality, changeQuality] = useState(() => (stored('tonik-quality') === 128 ? 128 : 192));
  const [volume, setVolume] = useState(() => {
    const value = stored('tonik-volume');
    return typeof value === 'number' && value >= 0 && value <= 1 ? value : 0.65;
  });
  const [shuffle, setShuffle] = useState(false);
  const [repeat, setRepeat] = useState(false);
  const [clock] = useState(createClock);
  const [duration, setDuration] = useState(0);
  const [error, setError] = useState('');
  const audio = useRef<HTMLAudioElement>(null);
  const resume = useRef<number | null>(null);
  const action = useRef(0);
  const restored =
    selected?.queue.total === 1 &&
    !selected.preview &&
    !selected.queue.filters &&
    initial?.items.some((item) => item.id === selected.track.id);
  const queue = restored && initial ? initial : (selected?.queue ?? initial ?? empty);
  const track = selected?.track ?? queue.items[0] ?? null;
  const src = track?.variants.find((v) => v.bitrate === quality)?.url || track?.audio || undefined;

  useEffect(() => {
    if (action.current) return;
    const controller = new AbortController();
    restore(key, !!user, controller.signal)
      .then((found) => {
        if (!found || controller.signal.aborted || action.current) return;
        const { track: item, queue: source, time } = found;
        const position = time < item.duration - 0.5 ? time : 0;
        resume.current = position;
        begin(item, false, position, source);
        setSelected({ track: item, queue: source, preview: false });
        clock.set(position);
        if (
          audio.current?.readyState &&
          audio.current.getAttribute('src') === item.variants.find((v) => v.bitrate === quality)?.url
        ) {
          audio.current.currentTime = position;
          resume.current = null;
        }
      })
      .catch(() => {});
    return () => controller.abort();
  }, [key, user, begin, quality, clock]);
  useEffect(() => {
    save('tonik-volume', volume);
    if (audio.current) audio.current.volume = volume;
  }, [volume]);
  useEffect(() => {
    save('tonik-quality', quality);
  }, [quality]);
  useEffect(() => {
    const player = audio.current;
    if (!player || !src) return;
    if (!playing) {
      player.pause();
      return;
    }
    let cancelled = false;
    void player.play().catch((e: unknown) => {
      if (cancelled || (e instanceof DOMException && e.name === 'AbortError')) return;
      setError('Нажми воспроизведение ещё раз.');
      setPlaying(false);
    });
    return () => {
      cancelled = true;
    };
  }, [playing, src]);
  function select(next: Track, list: Queue, preview = false) {
    action.current++;
    const position = next.resume && next.resume < next.duration - 0.5 ? next.resume : 0;
    begin(next, preview, position, list);
    resume.current = position;
    if (track?.id === next.id && audio.current?.readyState) {
      audio.current.currentTime = position;
      resume.current = null;
    }
    setSelected({ track: next, queue: list, preview });
    clock.set(position);
    setDuration(next.duration);
    setPlaying(true);
    setError('');
  }
  function toggle() {
    if (!track) return;
    action.current++;
    if (!selected) {
      select(track, queue);
      return;
    }
    if (playing) flush();
    if (!playing && audio.current?.error) audio.current.load();
    if (!playing && audio.current?.ended) begin(track, selected.preview, 0, queue);
    setPlaying(!playing);
    setError('');
  }
  function play(item: Track, list?: Queue) {
    const preview = 'status' in item && item.status !== 'published';
    if (selected && track?.id === item.id && track.audio === item.audio) {
      setSelected({ track: item, queue: list ?? selected.queue, preview });
      toggle();
      return;
    }
    select(item, list ?? single(item), preview);
  }
  async function skip(step: 1 | -1) {
    if (!track) return;
    const current = ++action.current;
    const index = targetIndex(queue, track.id, step, shuffle);
    try {
      const page = await queuePage(queue, Math.floor(index / queue.pageSize) + 1);
      if (action.current !== current) return;
      const next = page.items[index % page.pageSize] ?? page.items[0];
      if (!next) {
        setPlaying(false);
        notify('Очередь изменилась. Выбери трек снова.');
        return;
      }
      select(next, page, selected?.preview);
    } catch (e) {
      setPlaying(false);
      notify(message(e));
    }
  }
  function seek(seconds: number) {
    const player = audio.current;
    if (!player || !track) return;
    if (!selected) {
      action.current++;
      begin(track, false, seconds, queue);
      setSelected({ track, queue, preview: false });
    }
    if (!Number.isFinite(player.duration)) {
      resume.current = seconds;
      clock.set(seconds);
      player.load();
      return;
    }
    player.currentTime = Math.min(player.duration, Math.max(0, seconds));
    clock.set(player.currentTime);
    tick(player);
    flush();
  }
  function setQuality(value: number) {
    const next = track?.variants.find((v) => v.bitrate === value)?.url;
    if (selected && next && src !== next)
      resume.current = resume.current ?? audio.current?.currentTime ?? clock.read();
    action.current++;
    changeQuality(value);
  }
  function stop() {
    action.current++;
    setPlaying(false);
    setSelected(null);
    setDuration(0);
    clock.set(0);
    setError('');
    resume.current = null;
    if (audio.current) audio.current.pause();
    reset();
    save(key, null);
  }
  return (
    <PlaybackContext.Provider
      value={{
        track,
        playing,
        queue,
        shuffle,
        repeat,
        volume,
        quality,
        error,
        play,
        toggle,
        skip,
        setVolume,
        setQuality,
        stop,
        forget,
        toggleShuffle: () => setShuffle((s) => !s),
        toggleRepeat: () => setRepeat((s) => !s),
      }}
    >
      <audio
        ref={audio}
        src={src}
        loop={repeat}
        preload={selected ? 'metadata' : 'none'}
        onLoadedMetadata={(e) => {
          const el = e.currentTarget;
          setDuration(el.duration);
          if (resume.current !== null) el.currentTime = Math.min(resume.current, el.duration);
          resume.current = null;
          clock.set(el.currentTime);
        }}
        onTimeUpdate={(e) => {
          if (resume.current !== null) return;
          clock.set(e.currentTarget.currentTime);
          tick(e.currentTarget);
        }}
        onPlaying={() => setError('')}
        onEnded={(e) => {
          tick(e.currentTarget);
          if (queue.total > 1) void skip(1);
          else setPlaying(false);
        }}
        onError={() => {
          if (src) {
            setError('Запись недоступна. Выбери другой трек.');
            setPlaying(false);
          }
        }}
      />
      <ClockContext.Provider value={{ clock, duration: duration || track?.duration || 0, seek }}>
        {children}
      </ClockContext.Provider>
    </PlaybackContext.Provider>
  );
}
