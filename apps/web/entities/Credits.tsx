import type { Track } from '../../../packages/contracts/index.ts';
export default function Credits({ track }: { track: Track }) {
  const { license, source } = track;
  return (
    <div className="credits">
      <strong>
        {track.kind === 'demo' ? 'Демо · ' : ''}
        {license.name}
      </strong>
      <p>{license.attribution}</p>
      <p>{license.changes}</p>
      {/^https:\/\//.test(license.url) && (
        <a href={license.url} target="_blank" rel="noreferrer">
          Лицензия ↗
        </a>
      )}
      {/^https:\/\//.test(source.url) && (
        <a href={source.url} target="_blank" rel="noreferrer">
          Источник ↗
        </a>
      )}
    </div>
  );
}
