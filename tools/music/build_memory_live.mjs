// Mulassa Memory's music (owner, 1 Dec 2026): «La tonada» then «De bracet» (src/jocs/songs/), one after the other in one loop,
// played by Lane's live player on its felt keys (games/lane/music.js, band.js) with every voice in from the start, no drums
// and the bass at under half, at one calm tempo. Rendered offline (tools/music/render_lane_run.mjs), the loop's second turn
// cut out (so the first turn's tails ring into its start), a second past its end, at the old file's loudness.
// Writes src/jocs/games/memory/music.mp3 and its loop points, music.json. Needs the dev server (it serves the modules).
//   node tools/music/build_memory_live.mjs [--base=http://127.0.0.1:5191]
import { execFileSync } from 'node:child_process';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { TONADA } from '../../src/jocs/songs/tonada.js';
import { DE_BRACET } from '../../src/jocs/songs/de-bracet.js';

const base = process.argv.find(a => a.startsWith('--base='))?.slice(7) ?? 'http://127.0.0.1:5191';
const BPM = 84, RATE = 44100, LEAD = .03, RMS_DB = -23; // LEAD: the player's first note (music.js); RMS: the file it replaces
const root = new URL('../../', import.meta.url).pathname, beats = TONADA.form.loopEnd + DE_BRACET.form.loopEnd;
const turn = beats * 60 / BPM, seconds = Math.ceil(LEAD + 2 * turn + 2);

// the two tunes as one: the second's beats after the first's
mkdirSync(`${root}tmp/songs`, { recursive: true });
writeFileSync(`${root}tmp/songs/memory-pair.js`, `import { TONADA } from '/src/jocs/songs/tonada.js';
import { DE_BRACET } from '/src/jocs/songs/de-bracet.js';
const at = TONADA.form.loopEnd, shift = notes => (notes ?? []).map(([b, l, m]) => [b + at, l, m]);
export default { id: 'memory-pair', held: true, bpm: [${BPM}, ${BPM}],
  phrases: [...TONADA.phrases, ...DE_BRACET.phrases.map(p => p + at)],
  form: { pickup: 0, loopStart: 0, loopEnd: at + DE_BRACET.form.loopEnd, skipFrom: Infinity, skipTo: Infinity },
  chordAt: b => (b < at ? TONADA.chordAt(b) : DE_BRACET.chordAt(b - at)),
  melody: [...TONADA.melody, ...shift(DE_BRACET.melody)] };
`);
execFileSync('node', [`${root}tools/music/render_lane_run.mjs`, `--base=${base}`, '--songfile=/tmp/songs/memory-pair.js', '--out=memory',
  '--band=lane', `--bpm=${BPM}`, '--speed=20', '--level=3', '--bass=.45', '--nodrums', `--seconds=${seconds}`], { stdio: 'inherit' });

const pcm = new Float32Array(execFileSync('ffmpeg', ['-v', 'error', '-i', `${root}tmp/audio/lane/memory-memory-pair.mp3`,
  '-f', 'f32le', '-ac', '1', '-ar', String(RATE), '-'], { maxBuffer: 1 << 28 }).buffer.slice(0));
const from = Math.round((LEAD + turn) * RATE), loop = Math.round(turn * RATE);
const cut = pcm.slice(from, from + loop + RATE); // the second turn, and a second past it (as the other menus' files)
const rms = Math.sqrt(cut.subarray(0, loop).reduce((s, x) => s + x * x, 0) / loop), gain = 10 ** (RMS_DB / 20) / rms;
const raw = `${root}tmp/audio/lane/memory-loop.f32`;
writeFileSync(raw, Buffer.from(cut.map(x => Math.max(-1, Math.min(1, x * gain))).buffer));
execFileSync('ffmpeg', ['-y', '-v', 'error', '-f', 'f32le', '-ar', String(RATE), '-ac', '1', '-i', raw, '-c:a', 'libmp3lame', '-b:a', '80k',
  `${root}src/jocs/games/memory/music.mp3`]);
writeFileSync(`${root}src/jocs/games/memory/music.json`, JSON.stringify({ start: 0, end: +(loop / RATE).toFixed(4) }));
console.log(`memory music: ${(loop / RATE).toFixed(2)} s loop, gain ${(20 * Math.log10(gain)).toFixed(1)} dB,`,
  `${(readFileSync(`${root}src/jocs/games/memory/music.mp3`).length / 1024).toFixed(0)} KB`);
