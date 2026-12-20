import { createContext, useContext, useSyncExternalStore } from 'react';
import type { Track, Filters } from '../../../../packages/contracts/index.ts';

export type Queue = { items: Track[]; filters?: Filters; page: number; total: number; pageSize: number };
export type Playback = {
  track: Track | null;
  queue: Queue;
  playing: boolean;
  shuffle: boolean;
  repeat: boolean;
  quality: number;
  volume: number;
  error: string;
  play: (track: Track, queue?: Queue) => void;
  toggle: () => void;
  skip: (direction: 1 | -1) => void;
  setVolume: (value: number) => void;
  setQuality: (value: number) => void;
  toggleShuffle: () => void;
  toggleRepeat: () => void;
  stop: () => void;
  forget: (id?: string) => void;
};
// Subscribe only the visible timelines. Audio ticks should never redraw every track card.
export function createClock() {
  let time = 0;
  const listeners = new Set<() => void>();
  return {
    subscribe(callback: () => void) {
      listeners.add(callback);
      return () => {
        listeners.delete(callback);
      };
    },
    read: () => time,
    set(value: number) {
      if (time === value) return;
      time = value;
      listeners.forEach((update) => update());
    },
  };
}
type Clock = { clock: ReturnType<typeof createClock>; duration: number; seek: (seconds: number) => void };
export const PlaybackContext = createContext<Playback | null>(null);
export const ClockContext = createContext<Clock | null>(null);
export function usePlayback() {
  return useContext(PlaybackContext)!;
}
export function useClock() {
  const { clock, duration, seek } = useContext(ClockContext)!;
  const time = useSyncExternalStore(clock.subscribe, clock.read);
  return { time, duration, seek };
}
