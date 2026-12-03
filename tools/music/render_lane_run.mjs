// Renders the music of a Mulassa Lane run to tmp/audio/lane/<out>-<song>.mp3, to listen to it without playing: the game's
// own player (src/jocs/games/lane/music.js) and band on an OfflineAudioContext, ticked 20 times a second with the speed a run
// has at each moment (rules.js speedAt), a crash 2 s before the end. Needs the dev server (it serves the modules).
// --band: the style's band (lane: band.js; another: band-<id>.js, as the game's ?band=). --out: the files' prefix.
//   node tools/music/render_lane_run.mjs [--base=http://127.0.0.1:5191] [--seconds=90] [--song=<id>,<id>] [--band=lane] [--out=lane-live] [--speed=<m/s>] [--bpm=<n>] [--soft] [--songfile=/tmp/<file>.js] [--level=<0-4>] [--bass=<gain>] [--nodrums]
import { execFileSync } from 'node:child_process';
import { mkdirSync, writeFileSync, rmSync } from 'node:fs';

const arg = (name, fallback) => process.argv.find(a => a.startsWith(`--${name}=`))?.split('=')[1] ?? fallback;
const base = arg('base', 'http://127.0.0.1:5191'), seconds = Number(arg('seconds', 90)), RATE = 44100;
const band = arg('band', 'lane'), out = arg('out', 'lane-live'), speed = Number(arg('speed', 0)), bpm = Number(arg('bpm', 0)), soft = process.argv.includes('--soft'), songfile = arg('songfile', ''), from = Number(arg('level', 0)), low = Number(arg('bass', 1)), still = process.argv.includes('--nodrums'); // --nodrums: no percussion at all // --level: voices in from the start; --bass: its gain // --songfile=/tmp/x.js: a tune not in the catalogue (default export) // --speed: held, no crash; --bpm: a fixed tempo; --soft: below
const dir = new URL('../../tmp/audio/lane/', import.meta.url).pathname;
mkdirSync(dir, { recursive: true });
const { chromium } = await import(`${process.env.PLAYWRIGHT_DIR ?? '/tmp/ui-inv-pw'}/node_modules/playwright/index.mjs`); // as tools/qa/

const browser = await chromium.launch({ channel: 'chrome', headless: true, chromiumSandbox: true });
try {
  const page = await browser.newPage();
  page.on('pageerror', e => { throw e; });
  await page.goto(`${base}/robots.txt`); // a page of the server's own, with nothing on it (a made-up one may not import from a LAN address)
  const ids = songfile ? songfile.split('/').pop().replace(/\.js$/, '') : arg('song', await page.evaluate(async () => (await import('/src/jocs/songs/index.js')).SONG_IDS.join()));
  for (const id of ids.split(',')) {
    const { pcm, rms } = await page.evaluate(async ({ id, seconds, RATE, band, speed, bpm, soft, songfile, from, low, still }) => {
      const [{ createMusic }, { SONGS }, { speedAt }] = await Promise.all(
        ['games/lane/music.js', 'songs/index.js', 'games/lane/rules.js'].map(f => import(`/src/jocs/${f}`)));
      const ctx = new OfflineAudioContext(1, RATE * seconds, RATE), crashAt = seconds - 2;
      const own = (await import(`/src/jocs/games/lane/band${band === 'lane' ? '' : '-' + band}.js`)).createBand;
      // --soft (a background tune, owner 1 Dec 2026): the tune on the band's second voice, an octave down and quieter, no timbal
      const make = !soft && low === 1 && !still ? own : (c, o) => {
        const b = own(c, o), mute = () => {}, w = { ...b, bass: (t, m, d, v) => b.bass(t, m, d, v * low) };
        if (soft) Object.assign(w, { lead: (t, m, d, v) => b.counter(t, m - 12, d, v * .8), timbal: mute });
        if (still) Object.assign(w, { kick: mute, snare: mute, hat: mute, timbal: mute, fill: mute });
        return w;
      };
      const music = createMusic(ctx, ctx.destination, make); // without the page's last gain (sound.js, .5): 6 dB over the game, to listen to
      const tune = songfile ? (await import(songfile)).default : SONGS[id];
      music.start(bpm ? { ...tune, bpm: [bpm, bpm] } : tune, from);
      let metres = 0; // as a run counts them: the festival comes in past FESTIVAL_M (music.js)
      for (let t = 0; t < seconds; t += .05) ctx.suspend(t).then(() => { const v = speed || speedAt(t); if (speed || t < crashAt) music.tick(v, metres); else music.crash(); metres += v * .05; ctx.resume(); });
      const data = (await ctx.startRendering()).getChannelData(0), bytes = new Uint8Array(data.length * 2), view = new DataView(bytes.buffer);
      for (let i = 0; i < data.length; i++) view.setInt16(i * 2, Math.max(-1, Math.min(1, data[i])) * 32767, true);
      // how loud each 10 s is (dB RMS) and the loudest sample: the crescendo and the headroom, in numbers
      const rms = [];
      for (let from = 0; from < data.length; from += RATE * 10) {
        let sum = 0, peak = 0;
        const to = Math.min(data.length, from + RATE * 10);
        for (let i = from; i < to; i++) { sum += data[i] * data[i]; peak = Math.max(peak, Math.abs(data[i])); }
        rms.push(`${(10 * Math.log10(sum / (to - from) || 1e-12)).toFixed(1)} (peak ${peak.toFixed(2)})`);
      }
      let text = '';
      for (let i = 0; i < bytes.length; i += 0x8000) text += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
      return { pcm: btoa(text), rms };
    }, { id, seconds, RATE, band, speed, bpm, soft, songfile, from, low, still });
    const raw = `${dir}${out}-${id}.s16`, mp3 = `${dir}${out}-${id}.mp3`;
    writeFileSync(raw, Buffer.from(pcm, 'base64'));
    execFileSync('ffmpeg', ['-y', '-loglevel', 'error', '-f', 's16le', '-ar', String(RATE), '-ac', '1', '-i', raw, '-c:a', 'libmp3lame', '-b:a', '96k', mp3]);
    rmSync(raw);
    console.log(`${mp3}\n  dB RMS per 10 s: ${rms.join(' · ')}`);
  }
} finally {
  await browser.close();
}
