// Mulassa Lane's live synth band: N2 "Chill hop / lo-fi" in Web Audio.
// A felt-keys lead an octave down, dry and short, under her hooves (it was a Rhodes: too bright, owner 1 Dec 2026),
// muted felt-keys counter, gently rolled Rhodes chords, pillowy round bass with soft nod, and
// dusty laid-back lo-fi drums (subtle snare/hat pocket, brushed wood-rim timbal). Self-contained.

import { createFestival } from './festival.js';
import { hz, clamp, biquad, buildWave, makeNoise } from './synth.js';

export function createBand(ctx, out = ctx.destination) {
  // Warm lo-fi master: clean sub-cut for phones, gentle low-mid warmth, polite presence dip,
  // tape-like 3.7 kHz low-pass (nothing strident above ~4 kHz), peak limiter only.
  const master = ctx.createGain(), comp = ctx.createDynamicsCompressor();
  master.gain.value = 1.0;
  for (const [k, v] of [['threshold', -5], ['knee', 4], ['ratio', 12], ['attack', 0.003], ['release', 0.1]]) comp[k].value = v;
  let chain = master;
  for (const spec of [['highpass', 120, 0.65], ['peaking', 360, 0.7, 0.9], ['peaking', 2600, 0.9, -0.8], ['lowpass', 3700, 0.5]]) {
    chain = chain.connect(biquad(ctx, ...spec));
  }
  chain.connect(comp).connect(out);

  // Soft additive electric-piano & round bass spectra: silky top roll-off, zero square/pulse buzz.
  const keysWave = buildWave(ctx, [0, 1.0, 0.20, 0.06, 0.02]);
  const bassWave = buildWave(ctx, [0, 1.0, 0.76, 0.32, 0.09]);
  const noise = makeNoise(ctx, 0.5);

  const fading = [];
  function makeBus() {
    const root = ctx.createGain(), pump = ctx.createGain();
    const keys = ctx.createGain(), trem = ctx.createOscillator(), tremDepth = ctx.createGain();
    const delay = ctx.createDelay(0.5), fb = ctx.createGain(), wet = ctx.createGain();
    const echoTone = biquad(ctx, 'lowpass', 1550, 0.6);
    root.gain.value = pump.gain.value = keys.gain.value = 1;
    // Gentle Suitcase Rhodes tremolo (±6.5% at 3.8 Hz) so the lead breathes softly in the background.
    trem.type = 'sine';
    trem.frequency.value = 3.8;
    tremDepth.gain.value = 0.065;
    trem.connect(tremDepth).connect(keys.gain);
    // Warm muffled tape echo (210 ms, short feedback): floats the melody back without smearing chords.
    delay.delayTime.value = 0.21;
    fb.gain.value = 0.18;
    wet.gain.value = 0.16;
    root.connect(master);
    pump.connect(root);
    keys.connect(root);
    keys.connect(delay).connect(echoTone).connect(wet).connect(root);
    echoTone.connect(fb).connect(delay);
    // the festival's drums (boom, clap) go round the master's 120 Hz cut and 3.7 kHz roll-off, straight out: the bombo's
    // weight and the clap's snap are what the lo-fi chain takes away; stop() fades them with the rest
    const club = ctx.createGain();
    club.gain.value = 0.56; // keeps the un-limited festival bombo below 0 dBFS now that music.js LEVEL is 1.15
    club.connect(out); // past the limiter too: it would squash the bombo it is there for (the bed's level leaves the headroom)
    return { root, pump, keys, trem, club, delay, echoTone, fb, wet, pumpUntil: 0, dead: false };
  }
  let first = makeBus(), bus = null;
  function curBus() {
    if (!bus) {
      bus = first ?? makeBus();
      first = null;
      bus.trem.start(); // the graph is ready under the cover; its phase still starts with the first note
    }
    return bus;
  }

  function retire(b) {
    if (b.dead) return;
    b.dead = true;
    for (const n of [b.root, b.club, b.pump, b.keys, b.delay, b.echoTone, b.fb, b.wet]) {
      try { n.disconnect(); } catch {}
    }
  }

  function sweep() {
    if (!fading.length) return;
    const now = ctx.currentTime;
    for (let i = fading.length - 1; i >= 0; i--) {
      if (now > fading[i].until + 0.08) { retire(fading[i].bus); fading.splice(i, 1); }
    }
  }

  const when = t => Math.max(ctx.currentTime, Number.isFinite(t) ? t : ctx.currentTime);
  function prep(t, vel, dur = 1) {
    sweep();
    const v = clamp(vel, 0, 1);
    return v > 0.001 && dur > 0 ? { at: when(t), v } : null;
  }
  const setWave = (osc, wave, fallback) => {
    if (wave && osc.setPeriodicWave) osc.setPeriodicWave(wave);
    else osc.type = fallback;
  };
  function adsr(g, at, peak, atkS, sus, decS, len, relS) {
    const atk = at + Math.min(atkS, len * 0.45), hold = at + len;
    const dec = Math.min(hold, at + Math.max(atkS + 0.005, decS)), end = hold + relS;
    g.gain.setValueAtTime(0, at);
    g.gain.linearRampToValueAtTime(peak, atk);
    if (dec > atk + 0.003) g.gain.linearRampToValueAtTime(peak * sus, dec);
    g.gain.setValueAtTime(peak * sus, hold);
    g.gain.linearRampToValueAtTime(0, end);
    return end;
  }

  function percEnv(at, peak, atkS, decS, tailS) {
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, at);
    g.gain.linearRampToValueAtTime(peak, at + atkS);
    g.gain.exponentialRampToValueAtTime(0.0002, at + decS);
    g.gain.linearRampToValueAtTime(0, at + decS + tailS);
    return g;
  }

  function noiseHit(at, freq, q, dur, peak, dest, type = 'bandpass', atkS = 0.003) {
    const s = ctx.createBufferSource(), f = biquad(ctx, type, freq, q), d = Math.max(0.01, dur);
    s.buffer = noise;
    s.loop = true;
    s.connect(f).connect(percEnv(at, peak, atkS, d, 0.008)).connect(dest);
    s.start(at, (at * 3.7) % 0.35);
    s.stop(at + d + 0.018);
  }

  function drumOsc(at, type, f0, f1, sweepS, decS, peak, atkS = 0.003, dest = curBus().root) {
    const o = ctx.createOscillator();
    o.type = type;
    o.frequency.setValueAtTime(f0, at);
    o.frequency.exponentialRampToValueAtTime(f1, at + sweepS);
    o.connect(percEnv(at, peak, atkS, decS, 0.01)).connect(dest);
    o.start(at);
    o.stop(at + decS + 0.02);
  }

  function lpSweep(at, f0, f1, dur, Q) {
    const flt = biquad(ctx, 'lowpass', f0, Q);
    flt.frequency.setValueAtTime(f0, at);
    flt.frequency.exponentialRampToValueAtTime(f1, at + dur);
    return flt;
  }

  function tone(wave, fallback, freq, at, len, [peak, atkS, sus, decS, relS], dest) {
    const o = ctx.createOscillator(), g = ctx.createGain();
    setWave(o, wave, fallback);
    o.frequency.value = freq;
    const end = adsr(g, at, peak, atkS, sus, decS, len, relS);
    o.connect(g).connect(dest);
    o.start(at);
    o.stop(end + 0.02);
  }

  // The lead: felt keys an octave down (owner, 1 Dec 2026: the Rhodes hid her hooves, a thump at 850-1100 Hz,
  // and was too bright): it keeps the tune's rhythm under her steps, low-passed under 900 Hz, no tine, no echo.
  function lead(t, midi, dur, vel = 0.85) {
    const p = prep(t, vel, dur);
    if (!p) return;
    // a soft swell in and a short fade out (owner, 1 Dec 2026: too sharp a start and too dry an end), still under the next note
    const { at, v } = p, f = hz(midi - 12), len = Math.max(0.08, Math.min(dur * 0.8, 0.6));
    const flt = biquad(ctx, 'lowpass', clamp(f * 2.2, 500, 900), 0.5);
    flt.connect(curBus().root);
    tone(keysWave, 'sine', f, at, len, [0.24 * v, 0.04, 0.6, Math.min(len * 0.7, 0.25), clamp(len * 0.4, 0.08, 0.16)], flt);
  }

  // Muted felt-keys counter: darker, softer harmonic shadow tucked behind the Rhodes lead.
  function counter(t, midi, dur, vel = 0.55) {
    const p = prep(t, vel, dur);
    if (!p) return;
    const { at, v } = p, f = hz(midi - 12), len = Math.max(0.05, dur); // an octave down, under the lead as it was written
    const flt = biquad(ctx, 'lowpass', clamp(f * 2.5, 600, 1200), 0.55);
    flt.connect(curBus().keys);
    tone(keysWave, 'sine', f, at, len, [0.125 * v, 0.014, 0.45, Math.min(len * 0.7, 0.2), 0.08], flt);
  }

  // Pillowy lo-fi bass: round sine-warm fundamental with phone-clear 2nd/3rd harmonics, zero buzz.
  function bass(t, midi, dur, vel = 0.8) {
    const p = prep(t, vel, dur);
    if (!p) return;
    let m = midi;
    while (m < 36) m += 12;
    while (m > 60) m -= 12;
    const { at, v } = p, f = hz(m), len = Math.max(0.06, dur);
    const fastTrim = len < 0.22 ? 0.84 : 1; // keeps level-4 octaves groovy instead of loud
    const flt = lpSweep(at, Math.min(860, f * 5.2), clamp(f * 2.5, 220, 440), 0.11, 0.7);
    flt.connect(curBus().pump);
    tone(bassWave, 'triangle', f, at, len, [0.29 * v * fastTrim, 0.008, 0.62, Math.min(len, 0.14), 0.05], flt);
  }

  // Gently rolled Rhodes lounge chords: warm micro-strum and soft shimmer, fades cleanly before next bar.
  function pad(t, midis, dur, vel = 0.4) {
    const p = prep(t, vel, dur);
    const list = Array.isArray(midis) ? midis : [midis];
    if (!p || !list.length) return;
    const { at, v } = p, len = Math.max(0.1, dur - 0.025);
    const flt = lpSweep(at, 1580, 920, Math.min(len, 0.45), 0.55);
    flt.connect(curBus().pump);
    const amp = (0.145 * Math.pow(v, 0.72)) / Math.sqrt(list.length); // lifts gently at level 4
    list.forEach((raw, i) => {
      let m = raw;
      while (m < 57) m += 12;
      const start = at + i * 0.015, noteLen = Math.max(0.06, len - i * 0.015 - 0.05);
      const env = [amp, Math.min(0.026, noteLen * 0.3), 0.54, Math.min(0.24, noteLen * 0.6), 0.055];
      tone(keysWave, 'sine', hz(m) * (1 + (i - 1) * 0.0014), start, noteLen, env, flt); // subtle chorus spread
    });
  }

  // Dusty pillowy chill-hop kick with a gentle cozy nod (never an aggressive club pump).
  function kick(t, vel = 0.9) {
    const p = prep(t, vel);
    if (!p) return;
    const { at, v } = p, b = curBus();
    drumOsc(at, 'sine', 108, 48, 0.055, 0.18, 0.40 * v, 0.003, b.root);
    drumOsc(at, 'triangle', 195, 102, 0.022, 0.052, 0.18 * v, 0.002, b.root);
    noiseHit(at, 560, 0.7, 0.01, 0.065 * v, b.root, 'lowpass', 0.002);
    if (v > 0.15 && at >= b.pumpUntil) {
      b.pump.gain.setValueAtTime(1, at);
      b.pump.gain.linearRampToValueAtTime(1 - 0.14 * v, at + 0.016);
      b.pump.gain.linearRampToValueAtTime(1, at + 0.15);
      b.pumpUntil = at + 0.155;
    }
  }

  // Laid-back lo-fi rim-brush snare (+10 ms chill-hop pocket, warm wood body, dark brush noise).
  function snare(t, vel = 0.8) {
    const p = prep(t, vel);
    if (!p) return;
    const at = p.at + 0.01, b = curBus();
    drumOsc(at, 'triangle', 310, 195, 0.02, 0.042, 0.13 * p.v, 0.002, b.root);
    noiseHit(at, 1850, 0.75, 0.105, 0.21 * p.v, b.root, 'bandpass', 0.004);
  }

  // Dusty brushed shaker-hat: slightly swung (+12 ms offbeats), sixteenth ghosts whispered softly.
  function hat(t, vel = 0.6, open = false) {
    const p = prep(t, vel);
    if (!p) return;
    const ghost = p.v <= 0.3;
    const at = p.at + (ghost ? 0.006 : 0.012);
    const scale = ghost ? 0.36 : 0.68;
    noiseHit(at, open ? 2750 : 3050, 1.0, open ? 0.11 : 0.032, (open ? 0.13 : 0.15) * p.v * scale, curBus().root, 'bandpass', 0.005);
  }

  // Muted lo-fi bongo / brushed rim: warm acoustic pocket while carrying level 0 alone.
  function timbal(t, vel = 0.85) {
    const p = prep(t, vel);
    if (!p) return;
    const strong = p.v >= 0.65;
    const at = p.at + (strong ? 0 : 0.008), b = curBus();
    drumOsc(at, 'sine', strong ? 198 : 245, strong ? 132 : 168, 0.032, 0.095, 0.24 * p.v, 0.003, b.root);
    noiseHit(at, 1250, 1.6, 0.016, 0.055 * p.v, b.root, 'bandpass', 0.003);
  }

  // Gentle chill-hop turnaround: subtle brush/bongo wink on phrases, warm soft swell on level-up.
  function fill(t, beats = 2, spb = 0.4) {
    sweep();
    if (!(beats > 0 && spb > 0)) return;
    const at = when(t), len = beats * spb;
    if (beats <= 1.2) {
      timbal(at + 0.22 * len, 0.38);
      snare(at + 0.56 * len, 0.34);
      timbal(at + 0.82 * len, 0.44);
      return;
    }
    const b = curBus();
    [0, 0.28, 0.54, 0.78].forEach((u, i) => {
      const hitAt = at + u * len;
      if (i === 2) snare(hitAt, 0.42);
      else drumOsc(hitAt, 'sine', 235 - i * 24, 160 - i * 18, 0.035, 0.11, 0.22 + 0.04 * i, 0.003, b.root);
    });
    // Soft chill-hop brush swell leading gently into the next layer.
    noiseHit(at + 0.12 * len, 1150, 0.9, Math.max(0.08, len * 0.86), 0.055, b.root, 'bandpass', Math.max(0.05, len * 0.65));
  }

  function stop(t) {
    sweep();
    if (!bus) return;
    const now = ctx.currentTime, end = Math.max(now + 0.015, Number.isFinite(t) ? t : now + 0.08);
    const fadeStart = Math.max(now, end - 0.25), old = bus;
    bus = null;
    old.root.gain.cancelScheduledValues(now);
    old.root.gain.setValueAtTime(old.root.gain.value, fadeStart);
    old.root.gain.linearRampToValueAtTime(0, end);
    old.club.gain.cancelScheduledValues(now);
    old.club.gain.setValueAtTime(old.club.gain.value, fadeStart);
    old.club.gain.linearRampToValueAtTime(0, end);
    old.trem.onended = () => retire(old);
    old.trem.stop(end + 0.05);
    fading.push({ bus: old, until: end });
  }

  const { boom, clap, riser } = createFestival(ctx, { prep, drumOsc, noiseHit, biquad, noise, bus: curBus }); // festival.js
  return { lead, counter, bass, pad, kick, snare, hat, timbal, fill, stop, boom, clap, riser };
}
