import { useState } from 'react';
import { FileAudio2, ImagePlus, Headphones } from 'lucide-react';
import { limits, type Release } from '../../../../packages/contracts/index.ts';
import { upload, checkImage, ApiError, message } from '../../shared/api';
import { Cover, Problem } from '../../shared/ui';
import { timeLabel } from '../../shared/storage';
import { usePlayback } from '../player/context';

type Props = { track: Release; update: (item: Release) => void; setBusy: (busy: boolean) => void };
export default function MediaFields({ track, update, setBusy }: Props) {
  const [progress, setProgress] = useState<number | null>(null);
  const [error, setError] = useState('');
  const { play, track: current, playing, stop } = usePlayback();
  const active = current?.id === track.id;
  async function send(file: File, audio: boolean) {
    setError('');
    setBusy(true);
    try {
      const ext = file.name.split('.').pop()?.toLowerCase() ?? '';
      if (audio && (!['mp3', 'wav', 'flac'].includes(ext) || file.size > limits.audioBytes))
        throw new ApiError(400, 'Выбери MP3, WAV или FLAC до 60 МБ.');
      if (!audio) checkImage(file);
      setProgress(0);
      const path = '/releases/' + track.id + (audio ? '/audio?format=' + ext : '/cover');
      const result = await upload<Release>(path, file, setProgress);
      if (audio && active) stop();
      update(result);
    } catch (e) {
      setError(message(e));
    } finally {
      setBusy(false);
      setProgress(null);
    }
  }
  function file(audio: boolean) {
    return (
      <input
        type="file"
        accept={audio ? '.mp3,.wav,.flac' : 'image/png,image/jpeg,image/webp'}
        aria-label={audio ? 'Загрузить аудио' : 'Загрузить обложку'}
        onChange={(e) => {
          const item = e.target.files?.[0];
          e.target.value = '';
          if (item) void send(item, audio);
        }}
      />
    );
  }
  return (
    <div className="stack">
      <div className="media-fields">
        <Cover src={track.image} alt="Обложка релиза" />
        <div className="stack">
          <label className="file btn">
            <ImagePlus />
            Обложка{file(false)}
          </label>
          {track.status === 'draft' ? (
            <label className="file btn">
              <FileAudio2 />
              {track.audio ? 'Заменить аудио' : 'Загрузить аудио'}
              {file(true)}
            </label>
          ) : (
            <small>Сними трек с публикации для замены аудио.</small>
          )}
          {track.audio && (
            <button type="button" className="link" onClick={() => play(track)}>
              <Headphones size={16} /> {active && playing ? 'Пауза' : 'Прослушать'} ·{' '}
              {timeLabel(track.duration)}
            </button>
          )}
        </div>
      </div>
      <small>MP3, WAV или FLAC до 60 МБ и 15 минут. Обложка до 5 МБ. Файлы сохраняются сразу.</small>
      {progress !== null && (
        <div role="status">
          <progress max={100} value={progress} />
          {progress === 100 ? ' Обработка…' : ` ${progress}%`}
        </div>
      )}
      {error && <Problem error={error} />}
    </div>
  );
}
