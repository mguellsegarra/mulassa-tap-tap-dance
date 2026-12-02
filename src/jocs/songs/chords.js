// Shared harmony table for mini-game live sequencers (Pop's format: chord name -> pitch classes).
export const CHORDS = {
  C: [0, 4, 7],
  Cm: [0, 3, 7],
  C7: [0, 4, 7, 10],
  D: [2, 6, 9],
  Dm: [2, 5, 9],
  Dm7: [2, 5, 9, 0],
  D7: [2, 6, 9, 0],
  E: [4, 8, 11],
  Em: [4, 7, 11],
  E7: [4, 8, 11, 2],
  Eb: [3, 7, 10],
  F: [5, 9, 0],
  Fm: [5, 8, 0],
  'F#m': [6, 9, 1],
  G: [7, 11, 2],
  Gm: [7, 10, 2],
  G7: [7, 11, 2, 5],
  Ab: [8, 0, 3],
  A: [9, 1, 4],
  Am: [9, 0, 4],
  A7: [9, 1, 4, 7],
  Bb: [10, 2, 5],
  Bm: [11, 2, 6],
  B7: [11, 3, 6, 9],
};

// Look up a beat inside sorted [from, to, chord] ranges, falling back to `home`.
export const chordIn = (ranges, home) => beat =>
  ranges.find(([a, b]) => beat >= a && beat < b)?.[2] ?? home;
