import { Pause, Play, SkipBack, SkipForward, Repeat1, Shuffle, Volume2, VolumeX } from 'lucide-react';
import { useRef } from 'react';
import { timeLabel } from '../../shared/storage';
import { useClock, usePlayback } from './context';

export function Controls() {
  const { toggle, playing, repeat, shuffle, toggleRepeat, toggleShuffle, skip } = usePlayback();
  return (
    <div className="transport">
      <button
        className="icon extra"
        aria-label="Случайный порядок"
        aria-pressed={shuffle}
        onClick={toggleShuffle}
      >
        <Shuffle />
      </button>
      <button className="icon back" aria-label="Предыдущий трек" onClick={() => skip(-1)}>
        <SkipBack fill="currentColor" />
      </button>
      <button className="icon play" aria-label={playing ? 'Пауза' : 'Воспроизвести'} onClick={toggle}>
        {playing ? <Pause fill="currentColor" /> : <Play fill="currentColor" />}
      </button>
      <button className="icon" aria-label="Следующий трек" onClick={() => skip(1)}>
        <SkipForward fill="currentColor" />
      </button>
      <button className="icon extra" aria-label="Повторять трек" aria-pressed={repeat} onClick={toggleRepeat}>
        <Repeat1 />
      </button>
    </div>
  );
}
export function Timeline() {
  const { time, duration, seek } = useClock();
  return (
    <div className="timeline mono">
      <span>{timeLabel(time)}</span>
      <input
        type="range"
        aria-label="Позиция воспроизведения"
        value={Math.min(duration, time)}
        min={0}
        max={duration || 1}
        step={0.1}
        onChange={(e) => seek(Number(e.target.value))}
        style={{ backgroundSize: (time / (duration || 1)) * 100 + '% 4px, 100% 4px' }}
      />
      <span>{timeLabel(duration)}</span>
    </div>
  );
}
export function Sound() {
  const { quality, setQuality, volume, setVolume } = usePlayback();
  const previous = useRef(0.65);
  function mute() {
    if (volume) {
      previous.current = volume;
      setVolume(0);
    } else setVolume(previous.current);
  }
  return (
    <div className="sound">
      <select
        aria-label="Качество аудио"
        value={quality}
        onChange={(e) => setQuality(Number(e.target.value))}
      >
        <option value={128}>128 кбит/с</option>
        <option value={192}>192 кбит/с</option>
      </select>
      <button className="icon" aria-label={volume ? 'Выключить звук' : 'Включить звук'} onClick={mute}>
        {volume ? <Volume2 /> : <VolumeX />}
      </button>
      <input
        type="range"
        min={0}
        max={1}
        step={0.01}
        value={volume}
        aria-label="Громкость"
        style={{ backgroundSize: volume * 100 + '% 4px, 100% 4px' }}
        onChange={(e) => setVolume(Number(e.target.value))}
      />
    </div>
  );
}
