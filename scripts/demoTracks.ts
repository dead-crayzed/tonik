// Used only by the server-side seed script, never as a fallback for the API.
import type { Track } from '../packages/contracts/index.ts';

export const demoTracks: Pick<Track, 'id' | 'title' | 'author' | 'genre' | 'mood' | 'image' | 'audio'>[] = [
  {
    id: 'midnight',
    title: 'Midnight Drive',
    author: 'Nightwave',
    genre: 'Synthwave',
    mood: 'Зарядиться',
    image: '/covers/midnight.svg',
    audio: '/audio/midnight.wav',
  },
  {
    id: 'slow',
    title: 'Slow Mornings',
    author: 'soft landing',
    genre: 'Lo-fi',
    mood: 'Для фокуса',
    image: '/covers/slow.svg',
    audio: '/audio/slow.wav',
  },
  {
    id: 'bloom',
    title: 'In Bloom',
    author: 'June & the Sun',
    genre: 'Indie',
    mood: 'Помечтать',
    image: '/covers/bloom.svg',
    audio: '/audio/bloom.wav',
  },
  {
    id: 'ocean',
    title: 'Ocean Eyes',
    author: 'Blue District',
    genre: 'Ambient',
    mood: 'Расслабиться',
    image: '/covers/ocean.svg',
    audio: '/audio/ocean.wav',
  },
  {
    id: 'orbit',
    title: 'Another Orbit',
    author: 'Satellite Club',
    genre: 'Electronic',
    mood: 'Для фокуса',
    image: '/covers/orbit.svg',
    audio: '/audio/orbit.wav',
  },
  {
    id: 'golden',
    title: 'Golden Hour',
    author: 'Mellow People',
    genre: 'Soul',
    mood: 'Расслабиться',
    image: '/covers/golden.svg',
    audio: '/audio/golden.wav',
  },
];
