// Shared catalogue of the songs the games play live, in Pop's live-sequencer format (Lane: Aligot and El Bequetero; the
// two polkas wait for Memory's choice, owner 1 Dec 2026):
// each song provides { id, title, melody: [[beat, beats, midi], ...], chordAt(beat), form, held, bpm, phrases, counter? }.
import { CHORDS } from './chords.js';
import { ALIGOT } from './aligot.js';
import { BEQUETERO } from './bequetero.js';
import { CERVESA } from './cervesa.js';
import { OURS } from './ours.js';

export { CHORDS };
export const SONGS = {
  aligot: ALIGOT,
  bequetero: BEQUETERO,
  cervesa: CERVESA,
  ours: OURS,
};
export const SONG_IDS = Object.keys(SONGS);
