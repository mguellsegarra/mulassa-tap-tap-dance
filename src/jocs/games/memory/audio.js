// Music and effects on one context. The music is Memory's own: «La tonada» and «De bracet» on felt keys (tools/music/build_memory_live.mjs), played by the
// base's menu-music.js; the effects are soft additive sines, as in Mulassa (docs/agents/audio.md): no square buzz.
// The ♪ (Plassa's music switch, music-pref.js) is the music's only: the cards' sounds always play (the owner, 1 Dec 2026).
// A browser lets it sound only after a tap: unlock() is every tap.
import url from './music.mp3?url';
import loopAt from './music.json' with { type: 'json' };
import { createMenuMusic } from '#plassa/menu-music.js';
import { createPageAudio } from '#plassa/page-audio.js';
import { musicPref } from '#plassa/music-pref.js';
import { errors, errorName } from '#plassa/errors.js';

musicPref.adopt('bestiari-sound'); // Memory's own key from before Plassa ('on' / 'off', the same words)
const MUTE_URL = new URLSearchParams(location.search).has('mute'); // ?mute: silent for this visit, the saved choice stays
let on = !MUTE_URL && musicPref.get(), playing = false, ctx = null, out = null, life = null, loop = null, broken = false;
const hearing = () => on || playing;

function audio(preparing = false) {
  if (ctx) return true;
  if (broken) return false;
  try {
    ctx = new AudioContext();
    if (!(ctx.sampleRate > 0)) throw new RangeError('no sample rate'); // WebKit's broken context (Pop's Sentry, 12 Nov 2026)
    out = ctx.createGain();
    out.connect(ctx.destination);
    const music = ctx.createGain();
    music.gain.value = 1.8;
    // the bass 9 dB down below 150 Hz: at ×1.8 it made a phone's speaker buzz (owner, S10, 3 Dec 2026)
    const bass = Object.assign(ctx.createBiquadFilter(), { type: 'lowshelf' });
    bass.frequency.value = 150; bass.gain.value = -9;
    music.connect(bass).connect(out);
    life = createPageAudio(ctx, out, { hearing }); // 'ambient' on idle menus with music off so iOS never pauses other apps
    loop = createMenuMusic(ctx, music, { url, loop: loopAt });
    return true;
  } catch (e) {
    if (!preparing) { // a browser that requires activation gets another try inside the gesture
      errors.report('audio-unavailable', { name: errorName(e) });
      broken = true;
    }
    ctx?.close?.()?.catch?.(() => {});
    ctx = null;
    return false;
  }
}

// Open the output device under the loading cover. Resume and playback still belong to the gesture.
export function prepareAudio() {
  if (!ctx && on && audio(true) && ctx.state === 'running') {
    ctx.suspend().catch(e => errors.report('audio-suspend-failed', { name: errorName(e) }));
  }
}
export const musicOn = () => on;
// active play keeps the context awake for card SFX even when music is off; leaving to menus with music off hushes it
export function setPlayingAudio(active) {
  playing = active;
  if (active && audio()) life.wake();
  else if (!hearing()) life?.hush();
}
// inside the ♪ tap: the loop starts or fades out; if idle with music off, hush so iOS yields playback
export function setMusicOn(v) {
  on = v;
  if (!MUTE_URL) musicPref.set(v);
  if (!audio()) return;
  if (v) { loop.play(); life.wake(); } else { loop.stop(); if (!hearing()) life.hush(); }
}
// every tap or key (gesture.js): the first one the browser counts starts the loop
export function unlock() {
  if (!hearing() && !ctx) return;
  if (!audio()) return;
  life.gesture();
  if (on) { loop.play(); life.wake(); }
}
export const watchAudio = now => life?.watch(now);

function note(freq, at = 0, length = .18, level = .22) {
  if (ctx?.state !== 'running') return;
  const t = ctx.currentTime + at, env = ctx.createGain();
  env.gain.setValueAtTime(0, t);
  env.gain.linearRampToValueAtTime(level * .5, t + .008);
  env.gain.exponentialRampToValueAtTime(.0001, t + length);
  env.connect(out);
  for (const [mult, amp] of [[1, 1], [2, .3]]) {
    const o = ctx.createOscillator(), g = ctx.createGain();
    o.frequency.value = freq * mult; g.gain.value = amp;
    o.connect(g).connect(env); o.start(t); o.stop(t + length);
  }
}
export const SFX = {
  ui: () => note(880, 0, .05, .06), // the base's UI blip (ui-sound.js)
  flip: () => note(620, 0, .09, .14),
  miss: () => { note(233, 0, .2); note(196, .12, .26); },
  match: () => { note(659, 0); note(880, .09); note(1047, .18, .3); },
  win: () => [523, 659, 784, 1047, 784, 1047, 1319].forEach((f, i) => note(f, i * .13, .4, .24)),
};
