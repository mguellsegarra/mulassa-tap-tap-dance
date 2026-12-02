// Mulassa Lane's live synth band: N4 "Toy box" (rosewood marimba, kalimba & music-box band) in Web Audio.
// Bubbly rosewood marimba + soft celesta/music-box sustain lead, thumb-plucked kalimba counter,
// rolled toy-harp chords, woody pizzicato bass, cajón kick, clave-brush snare, egg-shaker hats,
// and two-tone hollow woodblock timbal. Pure soft sine/triangle families; self-contained.

const hz = midi => 440 * 2 ** ((midi - 69) / 12);
const clamp = (x, lo, hi) => (x < lo ? lo : x > hi ? hi : x);

function biquad(ctx, type, freq, Q = 0.7, gain = 0) {
  const f = ctx.createBiquadFilter();
  f.type = type;
  f.frequency.value = freq;
  f.Q.value = Q;
  if (gain) f.gain.value = gain;
  return f;
}

function buildWave(ctx, amps) {
  if (!ctx.createPeriodicWave) return null;
  return ctx.createPeriodicWave(new Float32Array(amps.length), Float32Array.from(amps), { disableNormalization: false });
}

function makeNoise(ctx, seconds = 0.5) {
  const len = Math.max(64, Math.floor(ctx.sampleRate * seconds));
  const buf = ctx.createBuffer(1, len, ctx.sampleRate), data = buf.getChannelData(0);
  let s = 0x6a93f107; // deterministic PRNG keeps headless renders repeatable
  for (let i = 0; i < len; i++) {
    s = (Math.imul(s, 1664525) + 1013904223) >>> 0;
    data[i] = (s / 0x80000000) - 1;
  }
  return buf;
}

export function createBand(ctx, out = ctx.destination) {
  // Sunlit wooden-room master: phone-safe high-pass, warm wood body, silky 4.0 kHz cap, peak limiter.
  const master = ctx.createGain(), comp = ctx.createDynamicsCompressor();
  master.gain.value = 1.18;
  for (const [k, v] of [['threshold', -5], ['knee', 4], ['ratio', 14], ['attack', 0.002], ['release', 0.09]]) comp[k].value = v;
  let chain = master;
  for (const spec of [
    ['highpass', 135, 0.65],
    ['peaking', 440, 0.8, 1.1],
    ['peaking', 2600, 0.9, -0.4],
    ['lowpass', 4000, 0.55],
  ]) chain = chain.connect(biquad(ctx, ...spec));
  chain.connect(comp).connect(out);

  // Soft wooden & plucked additive spectra: pure warm fundamentals with gentle toy-box shimmer, zero buzz.
  const kalimbaWave = buildWave(ctx, [0, 1.0, 0.28, 0.08, 0.025]);
  const harpWave = buildWave(ctx, [0, 1.0, 0.32, 0.11, 0.03]);
  const bassWave = buildWave(ctx, [0, 1.0, 0.64, 0.28, 0.08]);
  const noise = makeNoise(ctx, 0.5);

  const fading = [];
  function makeBus() {
    const root = ctx.createGain(), room = ctx.createGain();
    const delay = ctx.createDelay(0.4), fb = ctx.createGain(), wet = ctx.createGain();
    const roomTone = biquad(ctx, 'lowpass', 2100, 0.6);
    root.gain.value = room.gain.value = 1;
    // Short cozy wooden-room ambience (110 ms) so marimba & kalimba plucks bloom gently.
    delay.delayTime.value = 0.11;
    fb.gain.value = 0.15;
    wet.gain.value = 0.14;
    root.connect(master);
    room.connect(root);
    room.connect(delay).connect(roomTone).connect(wet).connect(root);
    roomTone.connect(fb).connect(delay);
    return { root, room };
  }
  let bus = makeBus();

  function sweep() {
    if (!fading.length) return;
    const now = ctx.currentTime;
    for (let i = fading.length - 1; i >= 0; i--) {
      if (now > fading[i].until + 0.08) { fading[i].node.disconnect(); fading.splice(i, 1); }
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

  function pluckEnv(g, at, peak, atkS, decS, floor, holdEnd, end) {
    const atk = at + Math.min(atkS, (holdEnd - at) * 0.45);
    const dec = Math.min(holdEnd, at + Math.max(atkS + 0.006, decS));
    g.gain.setValueAtTime(0, at);
    g.gain.linearRampToValueAtTime(peak, atk);
    if (dec > atk + 0.003) g.gain.exponentialRampToValueAtTime(Math.max(peak * floor, 0.0002), dec);
    g.gain.setValueAtTime(Math.max(peak * floor, 0.0002), holdEnd);
    g.gain.linearRampToValueAtTime(0, end);
  }

  function percEnv(at, peak, atkS, decS, tailS) {
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, at);
    g.gain.linearRampToValueAtTime(peak, at + atkS);
    g.gain.exponentialRampToValueAtTime(0.0002, at + decS);
    g.gain.linearRampToValueAtTime(0, at + decS + tailS);
    return g;
  }

  function noiseHit(at, freq, q, dur, peak, dest, type = 'bandpass', atkS = 0.004) {
    const s = ctx.createBufferSource(), f = biquad(ctx, type, freq, q), d = Math.max(0.01, dur);
    s.buffer = noise;
    s.connect(f).connect(percEnv(at, peak, atkS, d, 0.008)).connect(dest);
    s.start(at, (at * 6.3) % 0.35);
    s.stop(at + d + 0.018);
  }

  function drumOsc(at, type, f0, f1, sweepS, decS, peak, atkS = 0.002) {
    const o = ctx.createOscillator();
    o.type = type;
    o.frequency.setValueAtTime(f0, at);
    o.frequency.exponentialRampToValueAtTime(f1, at + sweepS);
    o.connect(percEnv(at, peak, atkS, decS, 0.01)).connect(bus.root);
    o.start(at);
    o.stop(at + decS + 0.02);
  }

  function bellPartial(at, freq, dur, peak, atkS) {
    const o = ctx.createOscillator();
    o.type = 'sine';
    o.frequency.value = freq;
    o.connect(percEnv(at, peak, atkS, dur, 0.014)).connect(bus.room);
    o.start(at);
    o.stop(at + dur + 0.028);
  }

  // Rosewood marimba + gentle music-box/celesta sustain on held notes: bubbly, sweet, never piercing.
  function lead(t, midi, dur, vel = 0.85) {
    const p = prep(t, vel, dur);
    if (!p) return;
    const { at, v } = p, f = hz(midi), len = Math.max(0.06, dur);
    const ring = Math.max(len, 0.22), end = at + ring + 0.09;

    // Warm rosewood marimba fundamental + gentle celesta hold for longer lyrical phrases.
    const o = ctx.createOscillator(), g = ctx.createGain();
    o.type = 'sine';
    o.frequency.value = f;
    pluckEnv(g, at, 0.24 * v, 0.005, Math.min(ring * 0.8, 0.26), len >= 0.36 ? 0.36 : 0.16, at + ring, end);
    o.connect(g).connect(bus.room);
    o.start(at);
    o.stop(end + 0.02);

    // Music-box / kalimba 2nd-harmonic shimmer and marimba 3rd/4th wooden bell chirp (kept below 3.6 kHz).
    if (f * 2 < 3400) bellPartial(at, f * 2, Math.min(ring, 0.32), 0.165 * v, 0.003);
    const hiMult = f * 4 < 3400 ? 4 : 3;
    if (f * hiMult < 3600) bellPartial(at, f * hiMult, 0.095, 0.08 * v, 0.0025);
    noiseHit(at, 1350, 2.0, 0.012, 0.028 * v, bus.room, 'bandpass', 0.002); // soft felt mallet knock
  }

  // Thumb-plucked kalimba counter: sweet round wooden tine answering beneath the marimba.
  function counter(t, midi, dur, vel = 0.55) {
    const p = prep(t, vel, dur);
    if (!p) return;
    const { at, v } = p, f = hz(midi), len = Math.max(0.06, dur);
    const ring = Math.max(len, 0.18), end = at + ring + 0.07;
    const o = ctx.createOscillator(), g = ctx.createGain();
    const flt = biquad(ctx, 'lowpass', clamp(f * 3.0, 1000, 2400), 0.55);
    setWave(o, kalimbaWave, 'sine');
    o.frequency.value = f;
    pluckEnv(g, at, 0.15 * v, 0.005, Math.min(ring * 0.85, 0.22), 0.18, at + ring, end);
    o.connect(flt).connect(g).connect(bus.room);
    o.start(at);
    o.stop(end + 0.02);
  }

  // Woody pizzicato / bass-marimba pluck: warm acoustic bounce, clear on phone speakers.
  function bass(t, midi, dur, vel = 0.8) {
    const p = prep(t, vel, dur);
    if (!p) return;
    let m = midi;
    while (m < 36) m += 12;
    while (m > 60) m -= 12;
    const { at, v } = p, f = hz(m), len = Math.max(0.06, dur), end = at + len + 0.055;
    const fastTrim = len < 0.22 ? 0.86 : 1;
    const o = ctx.createOscillator(), g = ctx.createGain();
    const flt = biquad(ctx, 'lowpass', Math.min(820, f * 5.0), 0.75);
    flt.frequency.setValueAtTime(Math.min(820, f * 5.0), at);
    flt.frequency.exponentialRampToValueAtTime(clamp(f * 2.4, 210, 400), at + 0.11);
    setWave(o, bassWave, 'triangle');
    o.frequency.value = f;
    pluckEnv(g, at, 0.34 * v * fastTrim, 0.005, Math.min(len * 0.85, 0.18), 0.34, at + len, end);
    o.connect(flt).connect(g).connect(bus.root);
    o.start(at);
    o.stop(end + 0.02);
  }

  // Gently rolled toy-harp chords: light arpeggiated shimmer that never clogs the harmony.
  function pad(t, midis, dur, vel = 0.4) {
    const p = prep(t, vel, dur);
    const list = Array.isArray(midis) ? midis : [midis];
    if (!p || !list.length) return;
    const { at, v } = p, len = Math.max(0.11, dur - 0.025);
    const flt = biquad(ctx, 'lowpass', 2350, 0.55);
    flt.connect(bus.room);
    const amp = (0.165 * Math.pow(v, 0.74)) / Math.sqrt(list.length);
    list.forEach((raw, i) => {
      let m = raw;
      while (m < 57) m += 12;
      const start = at + i * 0.026;
      const hold = Math.max(start + 0.06, at + len - 0.05);
      const end = hold + 0.055;
      const o = ctx.createOscillator(), g = ctx.createGain();
      setWave(o, harpWave, 'sine');
      o.frequency.value = hz(m);
      pluckEnv(g, start, amp, 0.009, Math.min(0.32, (hold - start) * 0.85), 0.28, hold, end);
      o.connect(g).connect(flt);
      o.start(start);
      o.stop(end + 0.02);
    });
  }

  // Soft hollow wooden cajón kick: bouncy acoustic warmth without club sub-thud.
  function kick(t, vel = 0.9) {
    const p = prep(t, vel);
    if (!p) return;
    drumOsc(p.at, 'sine', 128, 58, 0.042, 0.145, 0.42 * p.v, 0.003);
    drumOsc(p.at, 'triangle', 235, 142, 0.02, 0.048, 0.17 * p.v, 0.002);
  }

  // Gentle wooden clave + soft sand-block brush snare.
  function snare(t, vel = 0.8) {
    const p = prep(t, vel);
    if (!p) return;
    drumOsc(p.at, 'sine', 520, 445, 0.014, 0.032, 0.11 * p.v, 0.0018);
    noiseHit(p.at, 2050, 0.9, 0.068, 0.15 * p.v, bus.root, 'bandpass', 0.004);
  }

  // Soft egg-shaker hat: silky 7 ms brush onset, airy and non-fatiguing on level-4 sixteenths.
  function hat(t, vel = 0.6, open = false) {
    const p = prep(t, vel);
    if (!p) return;
    const scale = p.v <= 0.3 ? 0.42 : 0.72;
    noiseHit(p.at, open ? 2950 : 3250, 1.35, open ? 0.08 : 0.034, (open ? 0.13 : 0.15) * p.v * scale, bus.root, 'bandpass', 0.007);
  }

  // Two-tone hollow wooden temple-block: charming toy-parade pulse carrying level 0 alone.
  function woodblock(at, freq, v) {
    drumOsc(at, 'sine', freq * 1.07, freq, 0.011, 0.058, 0.22 * v, 0.002);
    drumOsc(at, 'triangle', freq * 1.62, freq * 1.5, 0.01, 0.022, 0.06 * v, 0.0018);
    noiseHit(at, 1550, 2.2, 0.01, 0.04 * v, bus.root, 'bandpass', 0.002);
  }
  function timbal(t, vel = 0.85) {
    const p = prep(t, vel);
    if (p) woodblock(p.at, p.v >= 0.65 ? 410 : 560, p.v);
  }

  // Cute wooden-block turnaround: tiny gentle wood taps on phrases, bouncy 4-block pattern on level-up.
  function fill(t, beats = 2, spb = 0.4) {
    sweep();
    if (!(beats > 0 && spb > 0)) return;
    const at = when(t), len = beats * spb;
    if (beats <= 1.2) {
      [560, 480, 410].forEach((f, i) => woodblock(at + (0.2 + i * 0.28) * len, f, 0.42 + 0.08 * i));
      return;
    }
    [600, 520, 450, 385].forEach((f, i) => {
      const hitAt = at + (i / 4) * len;
      woodblock(hitAt, f, 0.46 + 0.09 * i);
      if (i % 2 === 1) hat(hitAt + spb * 0.25, 0.45, false);
    });
    hat(at + len * 0.88, 0.55, true);
  }

  function stop(t) {
    sweep();
    const now = ctx.currentTime, end = Math.max(now + 0.015, Number.isFinite(t) ? t : now + 0.08);
    const fadeStart = Math.max(now, end - 0.25), old = bus;
    old.root.gain.cancelScheduledValues(now);
    old.root.gain.setValueAtTime(old.root.gain.value, fadeStart);
    old.root.gain.linearRampToValueAtTime(0, end);
    fading.push({ node: old.root, until: end });
    bus = makeBus();
  }

  return { lead, counter, bass, pad, kick, snare, hat, timbal, fill, stop };
}
