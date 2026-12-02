// The runners' voices and the run's few sounds, all synthesised: the Mulassa's nasal bray (a sawtooth through a band-pass) and
// her hooves; the Bou's esquellot, its bellow and its carriers' espadrilles (VOICES).
// One AudioContext whose life (fade on leaving, iOS's audio session, a stalled clock) is Plassa's page-audio.js.
import { createPageAudio } from '#plassa/page-audio.js';
import { createMenuMusic } from '#plassa/menu-music.js';
import { blipOn } from '#plassa/ui-sound.js';
import { musicPref } from '#plassa/music-pref.js';
import { store } from '#plassa/storage.js';
import { createMusic } from './music.js';
import { SONGS } from '../../songs/index.js';
import homeUrl from './menu-music.mp3?url';
import homeLoop from './menu-music.json' with { type: 'json' };

let ctx = null, out = null, noise = null, life = null, home = null, homeOn = false, hooks = {};

function audio() {
  if (ctx) return ctx;
  const AC = window.AudioContext || window.webkitAudioContext;
  if (!AC) return null;
  ctx = new AC();
  out = ctx.createGain();
  out.gain.value = .5;
  out.connect(ctx.destination);
  // page-audio.js unhush() ramps out.gain to 1, matching Pop and the selector's 0.075 RMS level
  home = createMenuMusic(ctx, out, { url: homeUrl, loop: homeLoop });
  noise = ctx.createBuffer(1, ctx.sampleRate, ctx.sampleRate);
  const d = noise.getChannelData(0);
  for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
  // something sounds while she runs and on every press; a stalled clock is the game's to handle (a run pauses)
  life = createPageAudio(ctx, out, { hearing: () => !!hooks.hearing?.(), stall: () => !!hooks.stall?.() });
  return ctx;
}
export const audioPage = h => { hooks = h; };
export const watchAudio = now => life?.watch(now);
// every tap or key (gesture.js): the browser lets the page sound after one; wake(): inside the tap that starts a run
export const unlock = () => { if (audio()) life.gesture(); };
export const wake = () => { if (audio()) life.wake(); };
const ready = () => ctx?.state === 'running';
let blip = null;

function env(at, attack, decay, peak) {
  const g = ctx.createGain();
  g.gain.setValueAtTime(0, at);
  g.gain.linearRampToValueAtTime(peak, at + attack);
  g.gain.exponentialRampToValueAtTime(.0001, at + attack + decay);
  g.connect(out);
  return g;
}
// One syllable of a bray: from f0 to f1 Hz, with the wobble a donkey's voice has. nose: the band it sounds through (Hz)
function bray(at, f0, f1, dur, peak, nose = 1250) {
  const o = ctx.createOscillator(), band = ctx.createBiquadFilter(), wob = ctx.createOscillator(), depth = ctx.createGain();
  o.type = 'sawtooth';
  o.frequency.setValueAtTime(f0, at);
  o.frequency.exponentialRampToValueAtTime(f1, at + dur);
  wob.frequency.value = 28;
  depth.gain.value = f0 * .04;
  wob.connect(depth).connect(o.frequency);
  band.type = 'bandpass';
  band.frequency.value = nose;
  band.Q.value = 2.5;
  o.connect(band).connect(env(at, .015, dur, peak));
  for (const n of [o, wob]) { n.start(at); n.stop(at + dur + .08); }
}
// a cartoon «boing»: a sine that springs up with a wobble that dies out
function boing(at) {
  const o = ctx.createOscillator(), wob = ctx.createOscillator(), depth = ctx.createGain();
  o.type = 'sine';
  o.frequency.setValueAtTime(150, at);
  o.frequency.exponentialRampToValueAtTime(380, at + .35);
  wob.frequency.value = 15;
  depth.gain.setValueAtTime(70, at);
  depth.gain.exponentialRampToValueAtTime(5, at + .45);
  wob.connect(depth).connect(o.frequency);
  o.connect(env(at, .01, .45, .35));
  for (const n of [o, wob]) { n.start(at); n.stop(at + .55); }
}
function thump(at, freq, dur, peak) {
  const s = ctx.createBufferSource(), f = ctx.createBiquadFilter();
  s.buffer = noise;
  f.type = 'bandpass';
  f.frequency.value = freq;
  f.Q.value = 3;
  s.connect(f).connect(env(at, .002, dur, peak));
  s.start(at, Math.random() * .5);
  s.stop(at + dur + .05);
}
// The Bou's esquellot, as mulassa.cat rings it (game/judge.js bellRing): a cowbell's two inharmonic partials (soft triangles)
// and the clapper's knock
function bell(at, f, peak) {
  for (const [k, len, a] of [[1, .32, 1], [1.48, .22, .6]]) {
    const o = ctx.createOscillator();
    o.type = 'triangle';
    o.frequency.setValueAtTime(f * k, at);
    o.frequency.linearRampToValueAtTime(f * k * .98, at + len);
    o.connect(env(at, .003, len, peak * a));
    o.start(at);
    o.stop(at + len + .08);
  }
  thump(at, 1900, .02, peak);
}
// Each runner's own sounds (figures.js gives a runner its `voice`). lane: a lane change, up to the right and down to the left;
// cry: what it says on a hit; step: a foot on the road
const VOICES = {
  mula: {
    lane: (at, dir) => bray(at, dir > 0 ? 430 : 520, dir > 0 ? 640 : 350, .11, .2), // a short «hi!»
    cry(at) { bray(at + .05, 760, 620, .28, .3); bray(at + .36, 330, 170, .5, .32); }, // the whole «iii-aaah»
    step: (at, high) => thump(at, high ? 1100 : 850, .035, .16), // a hoof (louder: the owner wants to hear her trot, 1 Dec 2026)
  },
  bou: {
    lane: (at, dir) => bell(at, dir > 0 ? 520 : 430, .16), // one ring of the esquellot
    cry(at) { for (let i = 0; i < 4; i++) bell(at + .04 + i * .1, 500 - i * 30, .14); bray(at + .3, 150, 105, .6, .5, 430); }, // it jangles, then a low «muuu»
    step: (at, high) => thump(at, high ? 420 : 340, .05, .24), // a jute sole: duller than a hoof
  },
};
export const SFX = {
  ui() { if (ready()) (blip ??= blipOn(ctx, out))(); }, // Plassa's UI blip (ui-sound.js) on this context
  lane(dir, who = 'mula') { if (ready()) VOICES[who].lane(ctx.currentTime, dir); },
  // the hit: a thud, then the runner's cry, and a «boing» as it lands (`land`: seconds after the hit)
  crash(land, who = 'mula') {
    if (!ready()) return;
    const at = ctx.currentTime;
    thump(at, 180, .25, .9);
    VOICES[who].cry(at);
    boing(at + land);
  },
  bump(kind) { if (ready()) { thump(ctx.currentTime, kind === 'ressalt' ? 240 : 420, .12, .5); thump(ctx.currentTime + .09, 1000, .04, .14); } }, // over a speed bump: a dull knock, a hoof
  clop(high, who = 'mula') { if (ready()) VOICES[who].step(ctx.currentTime, high); }, // a foot on the road
};

// The run's music (music.js) and the home's (menu-music.js, tools/music/build_lane_menu.py), on this context. Each run plays
// one tune, the next run the next one (as Pop's flow.js), remembered across visits; ?song=aligot forces one (dev). The ♪ is
// Plassa's one switch (music-pref.js) and the music's only: the runners' sounds stay. ?mute: no music for this visit.
const QUERY = new URLSearchParams(location.search), MUTE = QUERY.has('mute'), SONG_KEY = 'jocs.lane.song';
const FORCED = import.meta.env.DEV && SONGS[QUERY.get('song')] ? QUERY.get('song') : null;
const LANE_SONGS = ['aligot', 'bequetero']; // the owner's two for Lane (1 Dec 2026); the calm ones are Memory's
// Lane's sound is band.js (N2, chill hop with a dry lead: owner, 1 Dec 2026); ?band=<id> tries another style in dev.
let makeBand;
if (import.meta.env.DEV) {
  const load = import.meta.glob('./band-*.js')[`./band-${QUERY.get('band')}.js`];
  if (load) makeBand = (await load()).createBand;
}
let musicOn = !MUTE && musicPref.get(), player = null;
function nextSong() {
  const id = FORCED ?? LANE_SONGS[(LANE_SONGS.indexOf(store.get(SONG_KEY)) + 1) % LANE_SONGS.length];
  store.set(SONG_KEY, id);
  return SONGS[id];
}
export const music = {
  on: () => musicOn,
  setOn(v) {
    musicOn = v;
    if (!MUTE) musicPref.set(v);
    if (!v) home?.stop();
    else if (homeOn && audio()) { home.play(); life.wake(); }
  },
  bindSwitch(el) {
    const show = () => { el.setAttribute('aria-pressed', musicOn); el.querySelector('.music-off').toggleAttribute('hidden', musicOn); };
    el.onclick = () => { music.setOn(!musicOn); show(); };
    show();
  },
  home() {
    player?.stop();
    homeOn = true;
    if (musicOn && audio()) { home.play(); life.resume(); }
  },
  start() {
    homeOn = false;
    home?.stop();
    if (musicOn && audio()) (player ??= createMusic(ctx, out, makeBand)).start(nextSong());
  }, // inside the tap that starts a run, after wake()
  tick: speed => player?.tick(speed), // each frame of a run
  crash: () => player?.crash(),
  pause: () => player?.pause(),
  resume: () => player?.resume(),
  stop: () => player?.stop(),
};
