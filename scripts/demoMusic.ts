// Deterministic eight-bar sketches for the offline demo. No external audio samples.
import type { Mood } from '../packages/contracts/index.ts';

type Song = {
  id: string;
  title: string;
  author: string;
  genre: string;
  mood: Mood;
  bpm: number;
  root: number;
  chords: number[];
  melody: number[];
  drums: number;
};
export const sessions: Song[] = [
  {
    id: 'v2-01',
    title: 'Волга в июле',
    author: 'Речпорт',
    genre: 'Chillwave',
    mood: 'Расслабиться',
    bpm: 88,
    root: 50,
    chords: [0, 5, 7, 3],
    melody: [7, 10, 12, 15, 14, 10, 7, 5],
    drums: 0.45,
  },
  {
    id: 'v2-02',
    title: 'Пересадка',
    author: 'Последний вагон',
    genre: 'House',
    mood: 'Зарядиться',
    bpm: 126,
    root: 45,
    chords: [0, 0, 8, 7],
    melody: [12, 0, 7, 10, 3, 12, 10, 7],
    drums: 1,
  },
  {
    id: 'v2-03',
    title: 'На высоте',
    author: 'Лёгкий воздух',
    genre: 'Ambient',
    mood: 'Помечтать',
    bpm: 72,
    root: 53,
    chords: [0, 3, 10, 5],
    melody: [12, 7, 15, 10, 19, 15, 7, 10],
    drums: 0,
  },
  {
    id: 'v2-04',
    title: 'Pixel Garden',
    author: 'Satellite Club',
    genre: 'Electronic',
    mood: 'Для фокуса',
    bpm: 114,
    root: 48,
    chords: [0, 3, 8, 10],
    melody: [0, 3, 7, 10, 12, 7, 3, 5],
    drums: 0.56,
  },
  {
    id: 'v2-05',
    title: 'До рассвета',
    author: 'Ночной трамвай',
    genre: 'Synthwave',
    mood: 'Зарядиться',
    bpm: 116,
    root: 47,
    chords: [0, 10, 8, 5],
    melody: [7, 7, 12, 7, 15, 14, 12, 10],
    drums: 0.9,
  },
  {
    id: 'v2-06',
    title: 'Rain on Tape',
    author: 'soft landing',
    genre: 'Lo-fi',
    mood: 'Для фокуса',
    bpm: 79,
    root: 51,
    chords: [0, 5, 3, 8],
    melody: [3, 7, 12, 10, 7, 5, 3, 0],
    drums: 0.38,
  },
  {
    id: 'v2-07',
    title: 'На другом берегу',
    author: 'Речпорт',
    genre: 'Downtempo',
    mood: 'Помечтать',
    bpm: 94,
    root: 46,
    chords: [0, 8, 3, 10],
    melody: [0, 7, 12, 15, 12, 7, 3, 10],
    drums: 0.58,
  },
  {
    id: 'v2-08',
    title: 'Линия света',
    author: 'Лёгкий воздух',
    genre: 'Ambient',
    mood: 'Расслабиться',
    bpm: 68,
    root: 52,
    chords: [0, 7, 5, 3],
    melody: [7, 12, 19, 22, 19, 15, 10, 7],
    drums: 0.12,
  },
];

const sampleRate = 22050;
const phase = (midi: number) => 2 * Math.PI * 440 * 2 ** ((midi - 69) / 12);
function waveHeader(samples: number) {
  const header = Buffer.alloc(44);
  header.write('RIFF');
  header.writeUInt32LE(36 + 2 * samples, 4);
  header.write('WAVEfmt ', 8);
  header.writeUInt32LE(16, 16);
  header.writeUInt16LE(1, 20);
  header.writeUInt16LE(1, 22);
  header.writeUInt32LE(sampleRate, 24);
  header.writeUInt32LE(sampleRate * 2, 28);
  header.writeUInt16LE(2, 32);
  header.writeUInt16LE(16, 34);
  header.write('data', 36);
  header.writeUInt32LE(2 * samples, 40);
  return header;
}
export function synthesize(song: Song) {
  const beat = 60 / song.bpm;
  const duration = beat * 32;
  const frames = Math.round(duration * sampleRate);
  const pcm = Buffer.alloc(frames * 2);
  let seed = song.root;
  const notes = song.melody.map((offset) => phase(song.root + 12 + offset));
  const harmony = song.chords.map((offset) => {
    const major = [3, 8, 10].includes(offset);
    const bass = phase(song.root + offset - 12);
    const chord = [0, major ? 4 : 3, 7, major ? 11 : 10].map((n) => phase(song.root + offset + n));
    return { bass, chord };
  });
  for (let frame = 0; frame < frames; frame++) {
    const time = frame / sampleRate;
    const pulse = Math.floor(time / beat);
    const bar = Math.floor(pulse / 4);
    const eighth = Math.floor((2 * time) / beat);
    const { bass, chord } = harmony[bar % harmony.length]!;
    const offset = time % beat;
    const step = time % (beat / 2);
    const withinBar = time % (beat * 4);
    const fade = Math.min(1, time * 10, (duration - time) / beat);
    const envelope = Math.min(1, withinBar * 7, (4 * beat - withinBar) * 5);
    const pad = chord.reduce((sum, hz) => sum + Math.sin(hz * time), 0) * envelope;
    const low = Math.sin(bass * offset) * Math.min(1, offset * 80, (beat - offset) * 12);
    const note = notes[(eighth + (bar >= 4 ? 2 : 0)) % notes.length]!;
    const lead =
      (Math.sin(note * step) + 0.18 * Math.sin(2 * note * step)) *
      Math.exp(-8 * step) *
      Math.min(1, step * 150, (beat / 2 - step) * 30);
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    const noise = seed / 2147483648 - 1;
    const kick = Math.sin(310 * offset + 28 * (1 - Math.exp(-36 * offset))) * Math.exp(-12 * offset);
    const snare = pulse % 2 === 1 ? noise * Math.exp(-20 * offset) : 0;
    const hat = eighth % 2 === 1 ? noise * Math.exp(-60 * step) : 0;
    const drums = song.drums * (0.27 * kick + 0.12 * snare + 0.08 * hat);
    const value = (0.036 * pad + 0.086 * low + 0.115 * lead + drums) * fade;
    pcm.writeInt16LE(Math.round(32767 * value), frame * 2);
  }
  return Buffer.concat([waveHeader(frames), pcm]);
}
