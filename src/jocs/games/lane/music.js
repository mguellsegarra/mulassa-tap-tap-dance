// The run's music, played live as Pop's (pop/sequencer.js): the run's tune (src/jocs/songs/) laid out note by note on the audio
// clock through the band (band.js), its tempo following her speed and its voices coming in as she speeds up. It is not part of
// the run: nothing here reaches rules.js or the server's replay.
// Levels: 0 the lead and the timbal · 1 + the bass and a quiet harmony · 2 + kick and snare · 3 + hats and the second gralla
// · 4 the peak (driving bass, sixteenth hats, the harmony up) · 5 the festival, past FESTIVAL_M metres at the peak: a techno
// bombo on every beat, claps, open hats on the off-beats, a riser into it (owner, 2 Dec 2026). A level comes in on a phrase of the tune (song.phrases): two
// beats before it the rhythm drops out under a fill. From the kick on, every phrase ends on a one-beat fill.
import { createBand } from './band.js';
import { CHORDS } from '../../songs/chords.js';
import { speedAt } from './rules.js';

const STEP = .5; // the grid: half a beat, as Pop's
const AHEAD = .15, LEAD = .03; // s laid out ahead of the audio clock (short: little is queued past a crash); the least a note is ahead
const SLOW = speedAt(0), FAST = speedAt(60), TEMPO_LIMIT = 48; // her speed at the start and at the top of the ramp
const LEVEL_AT = [2, 8, 14, 20].map(speedAt); // the speeds a level comes in at, by run seconds (compressed so every pre-level plays a full phrase before the ~650–700 m festival)
// the timbal by half beat of a bar: alone it carries the pulse; under the kick it only answers
const TIMBAL = [[.85, 0, .5, .45, .8, 0, .5, .55], [0, 0, 0, .4, 0, 0, .45, .5]];
const NONE = [];
const FESTIVAL_M = 620;
const LEVEL = 1.02; // lifts a run above the menu while keeping festival true peaks <= -1 dBTP across all songs (owner, 2 Dec 2026)

export const levelOf = (speed, metres = 0) => { const n = LEVEL_AT.reduce((n, at) => n + (speed >= at), 0); return n + (n === 4 && metres >= FESTIVAL_M); };
// the tune's tempo for her speed: its opening tempo at the start, its peak at the top of the ramp, a little more with the creep. Keep that peak tempo on the late climb.
export const bpmAt = (song, speed) => song.bpm[0] + (song.bpm[1] - song.bpm[0]) * (Math.min(speed, TEMPO_LIMIT) - SLOW) / (FAST - SLOW);
// the next position played (Pop's conductor.js): past the end, back to the loop's start; a skipped stretch is jumped
export const wrapBeat = (pos, f) => (pos >= f.loopEnd ? wrapBeat(pos - f.loopEnd + f.loopStart, f)
  : pos >= f.skipFrom && pos < f.skipTo ? pos - f.skipFrom + f.skipTo : pos);
// the second gralla where the tune has none written: the chord's note a third to a sixth under the lead's
export const under = (midi, tones) => { for (let d = 3; d <= 9; d++) if (tones.includes((midi - d) % 12)) return midi - d; return midi - 12; };

// notes by the step they fall in: sixteenths and triplets sound at their own time inside it; one note per onset, the first written
function bySteps(notes) {
  const steps = new Map();
  for (const n of notes) {
    const at = Math.floor(n[0] / STEP + 1e-6) * STEP;
    if (!steps.has(at)) steps.set(at, []);
    if (!steps.get(at).some(o => o[0] === n[0])) steps.get(at).push(n);
  }
  return steps;
}
// The phrases written in triplets (the Bou's march), by where they start: there the rhythm swings, its off-beats a third late
function swungOf(song) {
  const out = new Set();
  song.phrases.forEach((from, i) => {
    let thirds = 0, straight = 0;
    for (const [at] of song.melody) {
      if (at < from || at >= (song.phrases[i + 1] ?? Infinity)) continue;
      const twelfth = Math.round(at % 1 * 12);
      if (twelfth === 4 || twelfth === 8) thirds++; else if (twelfth % 3 === 0 && twelfth) straight++;
    }
    if (thirds > straight) out.add(wrapBeat(from, song.form));
  });
  return out;
}

// Strong phrase downbeats for the festival drop: 8-bar (>= 16-beat) phrases, skipping short 4-bar intros/bridges.
function strongPhrases(song) {
  const f = song.form, p = song.phrases;
  const out = p.filter((from, i) => {
    const to = p[i + 1] ?? f.loopEnd;
    const skip = f.skipFrom >= from && f.skipTo <= to ? f.skipTo - f.skipFrom : 0;
    return to - from - skip >= 16;
  });
  return out.length ? out : p;
}

// One player on `ctx`, sounding into `out` through `band`. tick(speed) each frame of a run lays out what is due.
// band.stop(t): what sounds and what is queued fades out by t, and the band plays on after.
// make: the band's maker (band.js, the chill hop the owner chose; band-<id>.js, the styles kept for Memory's choice).
export function createMusic(ctx, out, make = createBand) {
  const pad = [0, 0, 0], bed = ctx.createGain();
  bed.gain.value = LEVEL;
  bed.connect(out);
  const band = make(ctx, bed);
  const maxLevel = band.calm ? 3 : band.boom ? 5 : 4; // A1 keeps the regular bass pulse and only fills when a layer joins; the festival needs the bombo
  let song = null, lead = null, second = null, starts = null, swung = null, pre2 = null, festPre2 = null, pre1 = null; // the run's tune, laid out by start()
  let pos = 0, next = 0, level = 0, chord = null, lastMidi = 72, swing = false;
  let quiet = 0, up = false; // steps left of a fill, the rhythm out under it; the fill brings the next level in
  let playing = false, paused = false;

  function step(t, spb, speed, metres) {
    const bar = pos % 4, onBeat = pos % 1 === 0, tones = CHORDS[song.chordAt(pos)];
    if (starts.has(pos)) swing = swung.has(pos);
    if (quiet && !--quiet && up) { up = false; level++; }
    // Project metres to the drop landing (2 beats after the riser starts) so a phrase right past FESTIVAL_M is not missed.
    const atDrop = level === 4 ? metres + speed * (Math.min(AHEAD, Math.max(0, t - ctx.currentTime)) + 2 * spb) : metres;
    if (!quiet && (level === 4 ? festPre2 : pre2).has(pos) && level < maxLevel && levelOf(speed, atDrop) > level) {
      quiet = 4; up = true; band.fill(t, 2, spb);
      if (level === 4) band.riser(t, 2 * spb); // the festival's build: a riser over the fill, into the drop
    }
    else if (!band.calm && !quiet && level >= 2 && pre1.has(pos)) { quiet = 2; band.fill(t, 1, spb); }

    for (const n of lead.get(pos) ?? NONE) {
      const at = t + (n[0] - pos) * spb;
      band.lead(at, n[2], n[1] * spb, .7 + .06 * level);
      if (level >= 3 && !second && n[1] >= .5) band.counter(at, under(n[2], tones), n[1] * spb, .45);
      lastMidi = n[2];
    }
    if (level >= 3 && second) for (const n of second.get(pos) ?? NONE) band.counter(t + (n[0] - pos) * spb, n[2], n[1] * spb, .5); // the written Gralla II
    // the harmony, held to the chord's end or the bar's: gone before the next one, whatever the tempo does meanwhile
    if (level >= 1 && (tones !== chord || bar === 0)) {
      let beats = STEP;
      while (bar + beats < 4 && CHORDS[song.chordAt(wrapBeat(pos + beats, song.form))] === tones) beats += STEP;
      for (let i = 0; i < 3; i++) pad[i] = 57 + (tones[i] + 3) % 12; // from A3 up: a phone's speaker has it
      band.pad(t, pad, beats * spb * .95, level >= 4 ? .8 : .45);
    }
    chord = tones;
    if (quiet) return;

    const late = swing && !onBeat ? spb / 6 : 0, hit = TIMBAL[level >= 2 ? 1 : 0][bar * 2];
    if (hit) band.timbal(t + late, hit);
    if (level >= 4) band.bass(t + late, 36 + tones[0] + (onBeat ? 0 : 12), spb * .4, onBeat ? .9 : .6); // the peak: driving octaves
    else if (level >= 1 && onBeat) { // root, fifth: the polka's um-pah
      const fifth = bar % 2 ? (tones[2] - tones[0] + 12) % 12 : 0;
      band.bass(t, 36 + tones[0] + fifth, spb * (fifth ? .5 : .9), fifth ? .6 : .9);
    }
    if (level >= 5) { // the festival: four on the floor, claps on the backbeat, open hats between
      if (onBeat) { band.boom(t, 1); if (bar % 2) band.clap(t, .8); } else band.hat(t, .7, true);
    } else if (level >= 2 && onBeat) {
      band.kick(t, bar % 2 ? .8 : 1);
      if (bar % 2) band.snare(t, .8);
    }
    if (level >= 3 && level < 5 && !onBeat) band.hat(t + late, .5, level >= 4 && bar % 2 === 1.5);
    if (level >= 4 && !swing) band.hat(t + spb * .25, .25, false);
  }

  function prepare(s) {
    if (s === song) return;
    const f = s.form, back = (p, n) => (p - f.loopStart < n ? p - n + f.loopEnd - f.loopStart : p - n);
    song = s; lead = bySteps(s.melody); second = s.counter ? bySteps(s.counter) : null;
    starts = new Set(s.phrases.map(p => wrapBeat(p, f))); swung = swungOf(s);
    pre2 = new Set(s.phrases.map(p => back(p, 2))); pre1 = new Set(s.phrases.map(p => back(p, 1)));
    festPre2 = new Set(strongPhrases(s).map(p => back(p, 2)));
  }
  return {
    prepare,
    // a run starts: `s` is its tune (src/jocs/songs/), from its pickup; `from`: the voices already in (a calm game's full bed)
    start(s, from = 0) {
      prepare(s);
      pos = s.form.pickup; next = quiet = 0; level = Math.max(from, band.calm ? 1 : 0); up = swing = paused = false; chord = null;
      playing = true;
    },
    tick(speed, metres = 0) {
      if (!playing) return;
      const now = ctx.currentTime;
      if (next < now) next = now + LEAD; // behind (the start, a pause, a long frame, a clock that stood still): the tune waits, it never bursts
      while (next < now + AHEAD) {
        const spb = 60 / bpmAt(song, speed);
        step(next, spb, speed, metres);
        next += spb * STEP;
        pos = wrapBeat(pos + STEP, song.form);
      }
    },
    // she hits something: the tune breaks off and tumbles down the chord with the timbal
    crash() {
      if (!playing) return;
      playing = false;
      const t = ctx.currentTime + LEAD;
      for (let i = 0, m = lastMidi; chord && i < 4; i++) {
        m = under(m, chord);
        band.lead(t + i * .08, m, .09, .6 - .1 * i);
        band.timbal(t + i * .08, .8 - .15 * i);
      }
      band.stop(t + .5);
    },
    // a pause holds it: silence, and it goes on from where it was (the half beat already queued is let go)
    pause() { if (playing) { playing = false; paused = true; band.stop(ctx.currentTime + .05); } },
    resume() { if (paused) { paused = false; playing = true; } },
    stop() { if (playing || paused) band.stop(ctx.currentTime + .1); playing = paused = false; },
  };
}
