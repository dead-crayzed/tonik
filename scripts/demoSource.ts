import { readFile } from 'node:fs/promises';
import { demoTracks } from './demoTracks.ts';
import { sessions, synthesize } from './demoMusic.ts';

export const tracks = [
  ...demoTracks.map(({ audio, ...track }) => ({
    track,
    seconds: 12,
    render: () => readFile(new URL('../public' + audio, import.meta.url)),
  })),
  ...sessions.map((song) => {
    const { id, title, author, genre, mood } = song;
    return {
      track: { id, title, author, genre, mood, image: '/covers/' + id + '.svg' },
      seconds: (32 * 60) / song.bpm,
      render: async () => synthesize(song),
    };
  }),
];
