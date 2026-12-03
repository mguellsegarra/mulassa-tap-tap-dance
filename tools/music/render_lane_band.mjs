#!/usr/bin/env node
// Headless OfflineAudioContext renderer for Mulassa Lane's live synth bands (`band.js`, `band-n3.js`, ...) + `src/jocs/songs/`.
// Renders MP3 previews to tmp/audio/lane/r3-<band>-<song>.mp3 via tools/dev/lane-band.html.
// Usage: node tools/music/render_lane_band.mjs --url=http://<dev-host>:<port>/tools/dev/lane-band.html [--band=lane] [--song=aligot,bequetero]
//   [--seconds=70] [--helper=<chrome skill's sandboxed-browser.mjs>] [--pw=<dir with playwright installed>]
//   (or LANE_BAND_URL, SANDBOXED_BROWSER, PW_DIR in the environment)
import { execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, writeFileSync, unlinkSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';

const ROOT = resolve(import.meta.dirname, '../..');
const OUT = join(ROOT, 'tmp/audio/lane');
const args = Object.fromEntries(process.argv.slice(2).map(a => {
  const [k, ...v] = a.replace(/^--/, '').split('=');
  return [k, v.length ? v.join('=') : '1'];
}));
const URL = args.url ?? process.env.LANE_BAND_URL;
if (!URL) {
  console.error('render_lane_band: give the lane-band page, --url=http://<dev-host>:<port>/tools/dev/lane-band.html or LANE_BAND_URL');
  process.exit(2);
}
const PW_DIR = args.pw ?? process.env.PW_DIR ?? '/tmp/ui-inv-pw';
const BANDS = (args.band ?? 'lane').split(',').filter(Boolean);
const SONGS = (args.song ?? 'aligot,bequetero').split(',').filter(Boolean);
const SECONDS = Number(args.seconds ?? 70);

mkdirSync(OUT, { recursive: true });

async function runWithBrowser(work) {
  const helper = args.helper ?? process.env.SANDBOXED_BROWSER;
  if (helper && existsSync(helper)) {
    const { withSandboxedBrowser } = await import(pathToFileURL(helper).href);
    return withSandboxedBrowser({ minimumChromeVersion: '130.0.0.0', playwrightFrom: PW_DIR }, work);
  }
  const { chromium } = await import(pathToFileURL(join(PW_DIR, 'node_modules/playwright/index.mjs')).href);
  const browser = await chromium.launch({ channel: 'chrome', chromiumSandbox: true, headless: true });
  try { return await work(browser); } finally { await browser.close(); }
}

const results = await runWithBrowser(async browser => {
  const page = await browser.newPage();
  const pageErrors = [];
  page.on('pageerror', e => pageErrors.push(String(e)));
  await page.goto(URL, { waitUntil: 'networkidle' });

  const out = [];
  for (const band of BANDS) {
    for (const song of SONGS) {
      const res = await page.evaluate(
        ({ song, seconds, band }) => window.renderOffline(song, seconds, band, 44100),
        { song, seconds: SECONDS, band },
      );
      const name = `r3-${band}-${song}`;
      const wavPath = join(OUT, `${name}.wav`);
      const mp3Path = join(OUT, `${name}.mp3`);
      writeFileSync(wavPath, Buffer.from(res.wavBase64, 'base64'));
      execFileSync('ffmpeg', ['-y', '-v', 'error', '-i', wavPath, '-c:a', 'libmp3lame', '-b:a', '128k', mp3Path]);
      unlinkSync(wavPath);
      out.push({ name, band, song, seconds: SECONDS, peak: +res.peak.toFixed(4), rms: res.rms, mp3: mp3Path });
      console.log(`rendered ${name}.mp3 (${SECONDS} s, peak ${res.peak.toFixed(4)})\n  dB RMS/10s: ${res.rms.join(' · ')}`);
    }
  }
  if (pageErrors.length) throw new Error(`Page errors: ${pageErrors.join('; ')}`);
  return out;
});

writeFileSync(join(OUT, 'band-manifest.json'), JSON.stringify(results, null, 2) + '\n');
console.log(`done: ${results.length} renders in ${OUT}`);
