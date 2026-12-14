import { ArrowUpRight, Play, Pause } from 'lucide-react';
import { usePlayback, type Queue } from '../features/player/context';
import { href } from '../app/router';
import { Cover } from '../shared/ui';
import { countLabel } from '../shared/storage';

export default function Hero({ queue }: { queue?: Queue }) {
  const { playing, play, track } = usePlayback();
  const first = queue?.items[0];
  const current = playing && first?.id === track?.id;
  return (
    <section className="hero" aria-labelledby="hero-heading">
      <div className="poster">
        <div className="eyebrow">
          <span className="live-dot" />
          Независимая сцена
        </div>
        <h1 id="hero-heading">
          Музыка
          <br />
          без рамок<span>.</span>
        </h1>
        <div className="hero-buttons">
          <button
            disabled={!first}
            className="btn ink"
            onClick={() => {
              if (first) play(first, queue);
            }}
          >
            {current ? <Pause fill="currentColor" /> : <Play fill="currentColor" />}
            {current ? 'Пауза' : 'Слушать микс'}
          </button>
          <a className="link" href={href('studio')}>
            Загрузить трек <ArrowUpRight size={18} />
          </a>
        </div>
      </div>
      <div className={'record-art ' + (playing ? 'spinning' : '')} aria-hidden="true">
        <div className="dots" />
        <div className="record">
          <div className="record-label">
            {track && <Cover eager size={400} src={track.image} />}
            <b>tonik.</b>
          </div>
        </div>
        <div className="sticker">
          <span>
            VOL.
            <br />
            <strong>02</strong>
          </span>
        </div>
        <div className="print-code">
          <i />
          {queue ? countLabel(queue.total) : 'TONIK'} / STEREO
        </div>
      </div>
    </section>
  );
}
