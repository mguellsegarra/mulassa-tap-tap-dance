import { blipOn } from '/packages/plassa/src/ui-sound.js';
import { createMenuMusic } from '/packages/plassa/src/menu-music.js';
import { store } from '/packages/plassa/src/storage.js';
import menuUrl from '/src/jocs/menu/music.mp3?url';
import menuLoop from '/src/jocs/menu/music.json';
import memoryUrl from '/src/jocs/games/memory/music.mp3?url';
import memoryLoop from '/src/jocs/games/memory/music.json';
import laneUrl from '/src/jocs/games/lane/menu-music.mp3?url';
import laneLoop from '/src/jocs/games/lane/menu-music.json';
import { speedAt } from '/src/jocs/games/lane/rules.js';
import * as aligot from '/src/jocs/games/lane/sound.js?check=aligot';
import * as bequetero from '/src/jocs/games/lane/sound.js?check=bequetero';
import * as mulaHit from '/src/jocs/games/lane/sound.js?check=mula-hit';
import * as bouHit from '/src/jocs/games/lane/sound.js?check=bou-hit';
import * as mulaEffects from '/src/jocs/games/lane/sound.js?check=mula-effects';
import * as bouEffects from '/src/jocs/games/lane/sound.js?check=bou-effects';

const Audio = window.AudioContext || window.webkitAudioContext;
const menu = 'Mulassa Games';
const memory = 'Mulassa Memory';
const lane = 'Mulassa Lane';
const laneRunGain = 1.02 * .545;
const tracks = [
  { id: 'M1', game: menu, name: 'Lo-fi del menú', url: menuUrl, loop: menuLoop, gain: 1.19 },
  { id: 'M2', game: menu, name: "Toc d'interfície", effect: blipOn, gain: 1 },
  { id: 'ME1', game: memory, name: 'La tonada · De bracet', url: memoryUrl, loop: memoryLoop, gain: 1.8 },
  ...[
    ['ME2', "Toc d'interfície", [[880, 0, .05, .06]]],
    ['ME3', 'Girar carta', [[620, 0, .09, .14]]],
    ['ME4', 'Error', [[233, 0, .2], [196, .12, .26]]],
    ['ME5', 'Parella', [[659], [880, .09], [1047, .18, .3]]],
    ['ME6', 'Nivell superat', [523, 659, 784, 1047, 784, 1047, 1319].map((freq, i) => [freq, i * .13, .4, .24])],
  ].map(([id, name, notes]) => ({ id, game: memory, name, effect: memoryEffect(notes), gain: 1 })),
  { id: 'L1', game: lane, name: 'Pasdoble del menú', url: laneUrl, loop: laneLoop, gain: 1.05 },
  { id: 'L2', game: lane, name: 'L’Aligot', audio: aligot, song: 'aligot', gain: laneRunGain },
  { id: 'L3', game: lane, name: 'El Bequetero', audio: bequetero, song: 'bequetero', gain: laneRunGain },
  { id: 'L4', game: lane, name: 'Xoc i final musical · Mulassa', audio: mulaHit, song: 'aligot', runner: 'mula', gain: laneRunGain, fx: .545 },
  { id: 'L5', game: lane, name: 'Xoc i final musical · Bou', audio: bouHit, song: 'bequetero', runner: 'bou', gain: laneRunGain, fx: .545 },
  { id: 'L6', game: lane, name: 'Passes, canvis de carril i ressalts · Mulassa', audio: mulaEffects, runner: 'mula', gain: .545 },
  { id: 'L7', game: lane, name: 'Passes, canvis de carril i ressalts · Bou', audio: bouEffects, runner: 'bou', gain: .545 },
];

const master = document.querySelector('#master');
const linkBass = document.querySelector('#link-bass');
const musicTracks = tracks.filter(track => track.url || track.song);
let currentMusic = musicTracks[0];
const error = document.querySelector('#error');
const amplitude = db => 10 ** (db / 20);
const dbfs = peak => peak ? (20 * Math.log10(peak)).toFixed(1) : '−∞';
const adjustment = track => master.checked ? -6 : Number(track.slider.value);
let active, sharedContext;

function finalMix(ctx, track) {
  const gain = ctx.createGain();
  gain.gain.value = 0;
  gain.connect(ctx.destination);
  // Read each output channel separately so stereo downmixing cannot hide a peak.
  const splitter = ctx.createChannelSplitter(ctx.destination.channelCount);
  gain.connect(splitter);
  const channels = Array.from({ length: splitter.numberOfOutputs }, (_, i) => {
    const analyser = ctx.createAnalyser();
    analyser.fftSize = 16384;
    splitter.connect(analyser, i);
    return { analyser, samples: new Float32Array(analyser.fftSize) };
  });
  const mix = { ctx, input: gain, gain, channels };
  if (track.bass) {
    const input = ctx.createGain();
    const cut = ctx.createBiquadFilter();
    cut.type = 'highpass';
    cut.Q.value = .707;
    const shelf = ctx.createBiquadFilter();
    shelf.type = 'lowshelf';
    cut.connect(shelf);
    shelf.connect(gain);
    Object.assign(mix, { input, cut, shelf });
    tuneBass(mix, readBass(track));
  }
  return mix;
}

function withLaneSettings(use, song) {
  const { get, set } = store;
  // Lane's normal alternation picks the requested song without touching saved game settings.
  store.get = key => key === 'jocs.lane.song' ? (song === 'aligot' ? 'bequetero' : 'aligot') : get(key);
  store.set = (key, value) => {
    if (key !== 'jocs.lane.song' && key !== 'menu-music') set(key, value);
  };
  try { return use(); } finally { Object.assign(store, { get, set }); }
}

function laneMix(track) {
  if (track.mix) return track.mix;
  const previous = window.AudioContext;
  // Lane owns its context and soft ceiling. Interpose only at its destination connection,
  // synchronously during wake(), and keep each demo's tails on its own muted bus.
  window.AudioContext = class extends Audio {
    constructor() {
      super();
      const mix = track.mix = finalMix(this, track);
      const createGain = this.createGain.bind(this);
      this.createGain = () => {
        const node = createGain();
        const connect = node.connect.bind(node);
        node.connect = (target, ...args) => connect(target === this.destination ? mix.input : target, ...args);
        return node;
      };
    }
  };
  try {
    track.audio.audioPage({ hearing: () => active?.track === track });
    withLaneSettings(() => track.audio.music.setOn(true));
    track.audio.wake();
    if (!track.mix) throw new Error('No s’ha pogut obrir la sortida de Lane.');
    delete track.mix.ctx.createGain;
    return track.mix;
  } finally { window.AudioContext = previous; }
}

function startLane(session) {
  const { track, mix: { ctx } } = session;
  const { music, SFX } = track.audio;
  if (track.song) withLaneSettings(() => music.start(), track.song);
  let last = ctx.currentTime, metres = 0, event = 0;
  const start = last;
  const effects = [
    () => SFX.clop(false, track.runner), () => SFX.clop(true, track.runner),
    () => SFX.lane(1, track.runner), () => SFX.lane(-1, track.runner),
    () => SFX.bump('ressalt'), () => SFX.bump('banda'), () => SFX.ui(),
  ];
  session.step = () => {
    const time = ctx.currentTime;
    const elapsed = time - start;
    if (track.song) {
      if (track.runner && elapsed >= 2 && !event) {
        SFX.crash(.7, track.runner); // LAND_S from Lane's figures.js
        music.crash();
        event++;
      } else if (!event) {
        const speed = speedAt(elapsed);
        metres += speed * (time - last);
        music.tick(speed, Math.floor(metres));
      }
    } else if (elapsed >= event * .5 && event < effects.length) {
      effects[event++]();
    }
    last = time;
    if (track.runner && elapsed >= 4) stop();
  };
  session.stopSource = () => music.stop();
}

// Memory's audio.js owns the game's context, page lifecycle and preference migration.
// Keep its SFX note envelope and partial gains here so the probe can use its own metered output.
function memoryEffect(notes) {
  return (ctx, out) => {
    function note(freq, at = 0, length = .18, level = .22) {
      if (ctx.state !== 'running') return;
      const t = ctx.currentTime + at, env = ctx.createGain();
      env.gain.setValueAtTime(0, t);
      env.gain.linearRampToValueAtTime(level * .5, t + .008);
      env.gain.exponentialRampToValueAtTime(.0001, t + length);
      env.connect(out);
      for (const [mult, amp] of [[1, 1], [2, .3]]) {
        const o = ctx.createOscillator(), g = ctx.createGain();
        o.frequency.value = freq * mult;
        g.gain.value = amp;
        o.connect(g).connect(env);
        o.start(t);
        o.stop(t + length);
      }
    }
    return () => notes.forEach(args => note(...args));
  };
}

function startEffect(session) {
  const { track, mix: { ctx, gain } } = session;
  const trigger = track.trigger ??= track.effect(ctx, gain);
  let next = ctx.currentTime;
  session.step = () => {
    const time = ctx.currentTime;
    if (time < next) return;
    trigger();
    next = time + 1.25; // Leave room for Memory's 1.18 s win phrase.
  };
}

function applyLevel(track) {
  track.slider.disabled = master.checked;
  const db = adjustment(track);
  const factor = amplitude(db);
  const adjusted = (track.gain * factor).toFixed(3);
  const fx = track.fx ? ' · efectes ×' + (track.fx * factor).toFixed(3) : '';
  renderBass(track);
  track.levelLabel.value = `${db > 0 ? '+' : ''}${db} dB · ×${adjusted}${fx}`;
  if (active?.track === track && active.mix) {
    const { ctx, gain } = active.mix;
    gain.gain.setTargetAtTime(factor, ctx.currentTime, .01);
    restartMeter(track, ctx);
  }
}

function readBass(track) {
  const [cut, shelf, frequency] = track.bass.inputs.map(input => Number(input.value));
  // The slider's first position is off, followed immediately by 60 Hz.
  return { cut: cut === 5 ? 0 : cut * 10, shelf, frequency };
}

function tuneBass(mix, settings) {
  const { ctx, input, cut, shelf } = mix;
  const enabled = settings.cut > 0;
  if (mix.cutEnabled !== enabled) {
    input.disconnect();
    input.connect(enabled ? cut : shelf);
    mix.cutEnabled = enabled;
  }
  if (enabled) cut.frequency.setTargetAtTime(settings.cut, ctx.currentTime, .01);
  shelf.frequency.setTargetAtTime(settings.frequency, ctx.currentTime, .01);
  shelf.gain.setTargetAtTime(settings.shelf, ctx.currentTime, .01);
}

const decibels = value => String(value).replace('-', '−') + ' dB';

function renderBass(track, settings) {
  if (!track.bass) return;
  const { cut, shelf, frequency } = settings ?? readBass(track);
  const cutoff = cut ? `${cut} Hz` : 'desactivat';
  const values = [cut ? cutoff : 'Desactivat', decibels(shelf), `${frequency} Hz`];
  track.bass.inputs.forEach((input, i) => {
    input.parentElement.querySelector('output').value = values[i];
    input.setAttribute('aria-valuetext', values[i]);
  });
  track.bass.summary.textContent =
    `${track.id} · tall ${cutoff} · greus ${values[1]} a ${values[2]} · volum ${decibels(adjustment(track))}`;
}

function updateBass(source) {
  currentMusic = source;
  const values = source.bass.inputs.map(input => input.value);
  for (const track of linkBass.checked ? musicTracks : [source]) {
    track.bass.inputs.forEach((input, i) => { input.value = values[i]; });
    const settings = readBass(track);
    renderBass(track, settings);
    if (!track.mix) continue;
    tuneBass(track.mix, settings);
    if (active?.track === track) restartMeter(track, track.mix.ctx);
  }
}

function restartMeter(track, ctx) {
  resetMeter(track);
  // Drop the analyser's pre-adjustment samples.
  active.lastFrame = Math.round((ctx.currentTime + .05) * ctx.sampleRate);
}

function resetMeter(track) {
  track.maxPeak = track.clips = 0;
  renderMeter(track, 0);
}

function renderMeter(track, peak) {
  track.meter.value = peak ? Math.max(-60, Number(dbfs(peak))) : -60;
  track.now.textContent = peak ? `Pic ${dbfs(peak)} dBFS` : 'Pic —';
  track.max.textContent = track.maxPeak ? `Màx. ${dbfs(track.maxPeak)} dBFS` : 'Màx. —';
  track.clip.textContent = track.clips ? `CLIP ${track.clips}` : '0 clips';
  track.clip.classList.toggle('hit', track.clips > 0);
}

function tick(session) {
  if (active !== session) return;
  session.step?.();
  if (active !== session) return;
  const { track, mix: { ctx, channels } } = session;
  const frame = Math.round(ctx.currentTime * ctx.sampleRate);
  let peak = 0;
  if (frame > session.lastFrame) {
    for (const { analyser, samples } of channels) {
      analyser.getFloatTimeDomainData(samples);
      // Count only frames added since the last read, even when analyser windows overlap.
      for (let i = Math.max(0, samples.length - (frame - session.lastFrame)); i < samples.length; i++) {
        const sample = Math.abs(samples[i]);
        peak = Math.max(peak, sample);
        if (sample >= .99) track.clips++;
      }
    }
    session.lastFrame = frame;
    track.maxPeak = Math.max(track.maxPeak, peak);
    renderMeter(track, peak);
  }
  session.raf = requestAnimationFrame(() => tick(session));
}

function stop() {
  const session = active;
  if (!session) return;
  active = undefined;
  cancelAnimationFrame(session.raf);
  session.stopSource?.();
  if (session.mix) {
    const { ctx, gain } = session.mix;
    gain.gain.cancelScheduledValues(ctx.currentTime);
    gain.gain.setValueAtTime(0, ctx.currentTime);
  }
  const { track } = session;
  track.button.setAttribute('aria-pressed', 'false');
  track.verb.textContent = 'Escolta';
  renderMeter(track, 0);
}

async function play(track) {
  if (track.bass) currentMusic = track;
  const wasActive = active?.track === track;
  stop();
  if (wasActive) return;
  error.hidden = true;
  resetMeter(track);
  const session = active = { track };
  try {
    // Creating and resuming the context both happen in the tap, before any await.
    const mix = session.mix = track.audio ? laneMix(track) : (track.mix ??= finalMix(sharedContext ??= new Audio(), track));
    const { ctx, input, gain } = mix;
    if (track.audio) track.audio.wake();
    await ctx.resume();
    if (active !== session) return;
    gain.gain.value = amplitude(adjustment(track));
    session.lastFrame = Math.round(ctx.currentTime * ctx.sampleRate);
    track.button.setAttribute('aria-pressed', 'true');
    track.verb.textContent = 'Atura';
    if (track.url) {
      track.player ??= createMenuMusic(ctx, input, { url: track.url, loop: track.loop, level: track.gain });
      track.player.play();
      session.stopSource = () => track.player.stop();
    } else if (track.audio) startLane(session);
    else startEffect(session);
    tick(session);
  } catch (e) {
    if (active !== session) return;
    stop();
    error.textContent = `${track.id} · ${e.message}`;
    error.hidden = false;
  }
}

function detail(track, file) {
  const fx = track.fx ? ' · efectes ×' + track.fx : '';
  const shape = track.audio ? ' · limitador' : '';
  track.detail.textContent = `${track.game} · joc ×${Number(track.gain.toFixed(3))}${fx}${shape} · ${file}`;
}

for (const track of tracks) {
  const row = document.querySelector('#track').content.firstElementChild.cloneNode(true);
  row.id = track.id;
  for (const name of ['detail', 'verb', 'now', 'max', 'clip']) track[name] = row.querySelector('.' + name);
  track.button = row.querySelector('button');
  track.slider = row.querySelector('input');
  track.meter = row.querySelector('meter');
  track.levelLabel = row.querySelector('output');
  row.querySelector('.title').textContent = `${track.id} · ${track.name}`;
  track.slider.setAttribute('aria-label', `Nivell de ${track.id}`);
  track.slider.addEventListener('input', () => applyLevel(track));
  track.button.addEventListener('click', () => play(track));
  detail(track, track.url ? 'pic del fitxer …' : 'sintetitzat');
  if (musicTracks.includes(track)) {
    const bass = document.querySelector('#bass').content.firstElementChild.cloneNode(true);
    const inputs = [...bass.querySelectorAll('input')];
    track.bass = { inputs, summary: bass.querySelector('.bass-summary') };
    bass.addEventListener('input', () => updateBass(track));
    const reset = bass.querySelector('button');
    reset.setAttribute('aria-label', `Reinicia els greus de ${track.id}`);
    reset.addEventListener('click', () => {
      inputs.forEach(input => { input.value = input.defaultValue; });
      updateBass(track);
    });
    row.append(bass);
  }
  resetMeter(track);
  applyLevel(track);
  document.querySelector('#tracks').append(row);
}
linkBass.addEventListener('change', () => {
  if (linkBass.checked) updateBass(currentMusic);
});
master.addEventListener('change', () => tracks.forEach(applyLevel));
document.addEventListener('visibilitychange', () => { if (document.hidden) stop(); });

async function readFilePeaks() {
  const Decoder = window.OfflineAudioContext || window.webkitOfflineAudioContext;
  const decoder = new Decoder(1, 1, 44100);
  for (const track of tracks.filter(track => track.url)) {
    try {
      const response = await fetch(track.url);
      if (!response.ok) throw new Error(String(response.status));
      const buffer = await decoder.decodeAudioData(await response.arrayBuffer());
      let peak = 0;
      for (let i = 0; i < buffer.numberOfChannels; i++) {
        for (const sample of buffer.getChannelData(i)) peak = Math.max(peak, Math.abs(sample));
      }
      detail(track, `fitxer ${dbfs(peak)} dBFS`);
    } catch { detail(track, 'error de lectura del fitxer'); }
  }
}
readFilePeaks();
