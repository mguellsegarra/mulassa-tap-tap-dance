// «La tonada»: an original tune for Mulassa Memory (one of ten written for it, 1 Dec 2026; the owner chose this and «De bracet»).
// Played soft on felt keys with no drums, prerendered into Memory's loop by tools/music/build_memory_live.mjs.
import { chordIn } from './chords.js';

const D5 = 74, E5 = 76, Fs5 = 78, G5 = 79, A5 = 81;

// Each two-bar turn leaves half a beat for a breath after the landing.
const turn = landing => [[0, 1, Fs5], [1, .5, D5], [1.5, .5, E5], [2, 1.5, landing]];
const answer = landing => [[0, 1, E5], [1, .5, Fs5], [1.5, .5, E5], [2, 1.5, landing]];
const pairs = [
  turn(A5), turn(D5), turn(A5), answer(D5),
  turn(A5), turn(E5), turn(A5), answer(Fs5),

  [[0, 1.5, G5], [2, 1, Fs5], [3, 1, E5]],
  [[0, 1.5, D5], [2, 1.5, E5]],
  [[0, 2, G5], [2, 1, Fs5], [3, 1, D5]],
  [[0, 2, E5], [3, .5, D5], [3.5, .5, E5]],

  turn(A5), turn(D5), turn(A5), [...answer(D5), [3.5, .5, E5]],
];

const bars = [
  'D', 'D', 'Bm', 'Bm', 'D', 'D', 'A', 'D',
  'D', 'D', 'Bm', 'A',  'D', 'A', 'A', 'D',
  'G', 'D', 'Bm', 'A',  'G', 'D', 'Em', 'A',
  'D', 'D', 'Bm', 'Bm', 'D', 'A', 'A', 'D',
];

export const TONADA = {
  id: 'tonada',
  title: 'La tonada', // i18n-ok: the tune's own name
  held: true,
  bpm: [80, 80],
  phrases: [0, 16, 32, 48],
  form: { pickup: 0, loopStart: 0, loopEnd: 64, skipFrom: Infinity, skipTo: Infinity },
  chordAt: chordIn(bars.map((chord, bar) => [bar * 2, (bar + 1) * 2, chord]), 'D'),
  melody: pairs.flatMap((notes, pair) =>
    notes.map(([beat, length, pitch]) => [pair * 4 + beat, length, pitch])),
};
