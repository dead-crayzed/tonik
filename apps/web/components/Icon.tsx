export type IconName =
  | 'home'
  | 'search'
  | 'heart'
  | 'library'
  | 'play'
  | 'pause'
  | 'next'
  | 'previous'
  | 'volume'
  | 'queue'
  | 'shuffle'
  | 'repeat'
  | 'arrow'
  | 'music'
  | 'close';
const paths: Record<IconName, string> = {
  home: 'm3 10 9-7 9 7v10H15v-7H9v7H3Z',
  search: 'M21 21l-5-5M18 10a8 8 0 1 1-16 0 8 8 0 0 1 16 0',
  heart:
    'M20.8 4.6a5.5 5.5 0 0 0-7.8 0L12 5.7l-1.1-1.1a5.5 5.5 0 0 0-7.8 7.8L12 21l8.8-8.6a5.5 5.5 0 0 0 0-7.8Z',
  library: 'M4 4v16M9 4v16m5-15 6-1 3 15-6 1Z',
  play: 'm9 5 11 7-11 7Z',
  pause: 'M8 5v14M16 5v14',
  next: 'm5 5 10 7-10 7ZM19 5v14',
  previous: 'm19 5-10 7 10 7ZM5 5v14',
  volume: 'M11 4 5 9H2v6h3l6 5ZM15 8a6 6 0 0 1 0 8m3-11a10 10 0 0 1 0 14',
  queue: 'M3 5h18M3 11h18M3 17h10m4-2 5 4-5 3Z',
  shuffle: 'M3 5h3c5 0 7 14 12 14h3m-4-4 4 4-4 4M3 19h3c2 0 3-2 4-4m4-6c1-2 2-4 4-4h3m-4-4 4 4-4 4',
  repeat: 'm17 2 4 4-4 4M3 11V9a3 3 0 0 1 3-3h15M7 22l-4-4 4-4m14-1v2a3 3 0 0 1-3 3H3',
  arrow: 'M4 12h16m-6-6 6 6-6 6',
  music: 'M9 18V5l12-2v13M9 9l12-2M9 18a3 3 0 1 1-3-3h3m12 1a3 3 0 1 1-3-3h3',
  close: 'm6 6 12 12M6 18 18 6',
};
export default function Icon({ name }: { name: IconName }) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill={['play', 'next', 'previous'].includes(name) ? 'currentColor' : 'none'}
      stroke="currentColor"
      strokeWidth="1.6"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <path d={paths[name]} />
    </svg>
  );
}
