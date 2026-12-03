// «De bracet»: an original tune for Mulassa Memory (one of ten written for it, 1 Dec 2026; the owner chose this and «La tonada»).
// Played soft on felt keys with no drums, prerendered into Memory's loop by tools/music/build_memory_live.mjs.
import { chordIn } from './chords.js';

// The soft kalimba sounds one octave below these written notes.
const call = [[0.5, 0.5, 72], [1, 1, 76], [2, 1, 79], [3, 1, 76]];
const answer = [[0, 1.5, 79], [1.5, 0.5, 81], [2, 1.5, 76]];

const bars = [
  call, answer,
  [[0.5, 0.5, 74], [1, 1, 77], [2, 1.5, 81], [3.5, 0.5, 79]],
  [[0, 1.5, 74], [1.5, 0.5, 76], [2, 1.5, 74]],

  call, answer,
  [[0.5, 1, 77], [1.5, 0.5, 79], [2, 1, 81], [3, 1, 77]],
  [[0, 0.5, 76], [0.5, 0.5, 74], [1, 2, 72]], // the menu's original answer

  [[0, 2.5, 81], [2.5, 0.5, 84], [3, 1, 83]],
  [[0, 2, 79], [2, 1, 76], [3.5, 0.5, 79]],
  [[0, 3, 81], [3, 0.5, 79], [3.5, 0.5, 76]],
  [[0, 1, 79], [1, 2, 76]],

  [[0, 2, 77], [2, 1, 81], [3, 1, 84]],
  [[0, 1.5, 84], [1.5, 0.5, 83], [2, 1.5, 81]],
  [[0, 1, 81], [1, 0.5, 79], [1.5, 1.5, 77], [3, 1, 74]],
  [[0, 1.5, 79], [2, 1, 74]],

  call, answer,
  [[0.5, 1, 81], [1.5, 0.5, 79], [2, 1.5, 77], [3.5, 0.5, 76]],
  [[0, 1.5, 74], [1.5, 0.5, 79], [2, 1.5, 74]],
];

const harmony = [
  'C', 'Am', 'Dm', 'G',
  'C', 'Am', 'F', 'C',
  'Am', 'Em', 'F', 'C',
  'Dm', 'Am', 'F', 'G',
  'C', 'Am', 'F', 'G',
];

export const DE_BRACET = {
  id: 'de-bracet',
  title: 'De bracet', // i18n-ok: the tune's own name
  held: true,
  bpm: [88, 88],
  phrases: [0, 16, 32, 48, 64],
  form: { pickup: 0, loopStart: 0, loopEnd: 80, skipFrom: Infinity, skipTo: Infinity },
  chordAt: chordIn(harmony.map((chord, bar) => [bar * 4, (bar + 1) * 4, chord]), 'C'),
  melody: bars.flatMap((notes, bar) => notes.map(([at, beats, midi]) => [bar * 4 + at, beats, midi])),
};
