// Lane's run music (owner, 1 Dec 2026: Aligot and El Bequetero, Pop's way): the tempo rises with her speed, the voices come in
// as she speeds up, the tune loops round its form for minutes with every note in order, and a pause, a crash or the end of a
// run leave nothing more scheduled. A recording band and a fake clock stand in for Web Audio.
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { createMusic, bpmAt, levelOf } from '../../src/jocs/games/lane/music.js';
import { speedAt } from '../../src/jocs/games/lane/rules.js';
import { SONGS, CHORDS } from '../../src/jocs/songs/index.js';

const LANE = ['aligot', 'bequetero'];
const VOICES = ['lead', 'counter', 'bass', 'pad', 'kick', 'snare', 'hat', 'timbal', 'fill'];

function rig() {
  const ctx = { currentTime: 0, createGain: () => ({ gain: { value: 1 }, connect() {} }) }, log = [], stops = [];
  const band = Object.fromEntries(VOICES.map(v => [v, (t, ...rest) => log.push({ v, t, rest })]));
  band.stop = t => stops.push(t);
  return { ctx, log, stops, music: createMusic(ctx, {}, () => band) };
}
// play `secs` of a run at 60 fps, her speed as a run has it from `from` s on
const run = (r, secs, from = 0) => { for (let i = 0; i < secs * 60; i++) { r.ctx.currentTime += 1 / 60; r.music.tick(speedAt(from + i / 60)); } };

for (const id of LANE) {
  const song = SONGS[id], f = song.form;
  assert.ok(song, id);
  // the score: onsets in order, no note over the next, loops and phrases on bar lines, every chord known
  for (let i = 1; i < song.melody.length; i++) {
    const [a, b] = [song.melody[i - 1], song.melody[i]];
    assert.ok(b[0] > a[0] && a[0] + a[1] <= b[0] + 1e-6, `${id}: note ${i} overlaps or runs back`);
  }
  for (const beat of [f.loopStart, f.loopEnd, ...song.phrases]) assert.equal(beat % 2, 0, `${id}: ${beat} off a bar line`); // 2/4: a pasdoble's bar
  for (let b = f.pickup; b < f.loopEnd; b += .5) assert.ok(CHORDS[song.chordAt(b)], `${id}: no chord at ${b}`);

  // the tempo: its opening at the start, its peak at the top of the ramp, rising all the way
  assert.equal(bpmAt(song, speedAt(0)), song.bpm[0]);
  assert.ok(Math.abs(bpmAt(song, speedAt(60)) - song.bpm[1]) < 1e-9);
  assert.ok(bpmAt(song, speedAt(30)) > bpmAt(song, speedAt(10)), `${id}: the tempo does not rise`);

  // a five-minute run: the lead never goes back in time, keeps going, and the full band comes in after the first minute
  const r = rig();
  r.music.start(song);
  run(r, 300);
  const lead = r.log.filter(e => e.v === 'lead');
  for (let i = 1; i < lead.length; i++) assert.ok(lead[i].t >= lead[i - 1].t, `${id}: lead out of order at ${i}`);
  assert.ok(lead.at(-1).t > 295, `${id}: the tune stopped before the end of the run`);
  assert.ok(!r.log.some(e => e.v === 'kick' && e.t < 8), `${id}: drums before the run picks up`);
  assert.ok(r.log.some(e => e.v === 'kick' && e.t > 60) && r.log.some(e => e.v === 'hat' && e.t > 60), `${id}: no full band at speed`);

  // a pause: silence (the band stops), nothing laid out while paused, and on from there when it resumes
  r.music.pause();
  assert.equal(r.stops.length, 1);
  const n = r.log.length;
  run(r, 5, 300);
  assert.equal(r.log.length, n, `${id}: notes while paused`);
  r.music.resume();
  run(r, 2, 305);
  assert.ok(r.log.length > n, `${id}: no music after resuming`);

  // a crash: a short tumble, the band stops, and nothing after it
  r.music.crash();
  assert.equal(r.stops.length, 2);
  const after = r.log.length;
  run(r, 5, 307);
  assert.equal(r.log.length, after, `${id}: notes after the crash`);
}
assert.deepEqual([0, 8, 18, 32, 50].map(s => levelOf(speedAt(s) + 1e-9)), [0, 1, 2, 3, 4], 'one more voice at each step of the ramp');
// the home's pasdoble loop (tools/music/build_lane_menu.py): 64 beats at 122 BPM from its first note
const homeLoop = JSON.parse(readFileSync(new URL('../../src/jocs/games/lane/menu-music.json', import.meta.url), 'utf8'));
assert.equal(homeLoop.start, 0, 'home music starts on the tune\'s first note');
assert.ok(Math.abs(homeLoop.end - 64 * 60 / 122) < 1e-3, 'home music is 64 beats at 122 BPM');
assert.ok(existsSync(new URL('../../src/jocs/games/lane/menu-music.mp3', import.meta.url)), 'home music mp3 exists');
console.log(`lane-music: ok (${LANE.join(', ')}, home loop)`);
