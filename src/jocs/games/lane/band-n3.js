// Mulassa Lane's live synth band: N3 "Cosy console game" (gentle 8/16-bit village theme) in Web Audio.
// Rounded triangle/ocarina lead with warm delayed vibrato and short SNES-style room echo (zero square buzz),
// delicate plucked-harp counter, velvety detuned 16-bit string pad, bouncy rounded triangle bass,
// and light playful retro percussion. Self-contained.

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
  let s = 0x19d5e24b; // deterministic PRNG keeps headless renders repeatable
  for (let i = 0; i < len; i++) {
    s = (Math.imul(s, 1664525) + 1013904223) >>> 0;
    data[i] = (s / 0x80000000) - 1;
  }
  return buf;
}

export function createBand(ctx, out = ctx.destination) {
  // Cosy console master: phone-safe high-pass, warm midrange smile, gentle 3.8 kHz CRT low-pass, peak limiter.
  const master = ctx.createGain(), comp = ctx.createDynamicsCompressor();
  master.gain.value = 0.90;
  for (const [k, v] of [['threshold', -5], ['knee', 4], ['ratio', 14], ['attack', 0.002], ['release', 0.09]]) comp[k].value = v;
  let chain = master;
  for (const spec of [
    ['highpass', 125, 0.65],
    ['peaking', 480, 0.8, 1.1],
    ['peaking', 2700, 0.9, -0.7],
    ['lowpass', 3800, 0.5],
  ]) chain = chain.connect(biquad(ctx, ...spec));
  chain.connect(comp).connect(out);

  // Rounded triangle/flute additive spectra: nostalgic console color with smooth high roll-off (no pulse buzz).
  const fluteWave = buildWave(ctx, [0, 1.0, 0.16, 0.20, 0.04, 0.05, 0.015]);
  const harpWave = buildWave(ctx, [0, 1.0, 0.25, 0.09, 0.03]);
  const padWave = buildWave(ctx, [0, 1.0, 0.24, 0.10, 0.04]);
  const bassWave = buildWave(ctx, [0, 1.0, 0.66, 0.34, 0.08, 0.04]);
  const noise = makeNoise(ctx, 0.5);

  const fading = [];
  function makeBus() {
    const root = ctx.createGain(), mel = ctx.createGain();
    const delay = ctx.createDelay(0.5), fb = ctx.createGain(), wet = ctx.createGain();
    const echoTone = biquad(ctx, 'lowpass', 1850, 0.6);
    root.gain.value = mel.gain.value = 1;
    // Short SNES-like hardware echo (145 ms, dark feedback) so melodies float warmly without chord mud.
    delay.delayTime.value = 0.145;
    fb.gain.value = 0.21;
    wet.gain.value = 0.17;
    root.connect(master);
    mel.connect(root);
    mel.connect(delay).connect(echoTone).connect(wet).connect(root);
    echoTone.connect(fb).connect(delay);
    return { root, mel };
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

  function adsr(g, at, peak, atkS, sus, decS, len, relS) {
    const atk = at + Math.min(atkS, len * 0.45);
    const hold = at + len;
    const dec = Math.min(hold, at + Math.max(atkS + 0.005, decS));
    const end = hold + relS;
    g.gain.setValueAtTime(0, at);
    g.gain.linearRampToValueAtTime(peak, atk);
    if (dec > atk + 0.003) g.gain.linearRampToValueAtTime(peak * sus, dec);
    g.gain.setValueAtTime(peak * sus, hold);
    g.gain.linearRampToValueAtTime(0, end);
    return end;
  }

  function noiseHit(at, freq, q, dur, peak, dest, type = 'bandpass', atkS = 0.003) {
    const s = ctx.createBufferSource(), f = biquad(ctx, type, freq, q), g = ctx.createGain();
    const d = Math.max(0.01, dur);
    s.buffer = noise;
    g.gain.setValueAtTime(0.0001, at);
    g.gain.linearRampToValueAtTime(peak, at + atkS);
    g.gain.exponentialRampToValueAtTime(0.0002, at + d);
    g.gain.linearRampToValueAtTime(0, at + d + 0.008);
    s.connect(f).connect(g).connect(dest);
    s.start(at, (at * 5.1) % 0.35);
    s.stop(at + d + 0.018);
  }

  function drumOsc(at, type, f0, f1, sweepS, decS, peak, atkS = 0.002) {
    const o = ctx.createOscillator(), g = ctx.createGain();
    o.type = type;
    o.frequency.setValueAtTime(f0, at);
    o.frequency.exponentialRampToValueAtTime(f1, at + sweepS);
    g.gain.setValueAtTime(0.0001, at);
    g.gain.linearRampToValueAtTime(peak, at + atkS);
    g.gain.exponentialRampToValueAtTime(0.0002, at + decS);
    g.gain.linearRampToValueAtTime(0, at + decS + 0.01);
    o.connect(g).connect(bus.root);
    o.start(at);
    o.stop(at + decS + 0.02);
  }

  // Soft 16-bit ocarina/triangle lead: gentle pitch bloom, delayed village vibrato, pitch-tracked low-pass.
  function lead(t, midi, dur, vel = 0.85) {
    const p = prep(t, vel, dur);
    if (!p) return;
    const { at, v } = p, f = hz(midi), len = Math.max(0.05, dur);
    const rel = clamp(len * 0.28, 0.055, 0.11);
    const o = ctx.createOscillator(), g = ctx.createGain();
    const flt = biquad(ctx, 'lowpass', clamp(f * 3.5, 1150, 2850), 0.55);
    setWave(o, fluteWave, 'triangle');
    o.frequency.setValueAtTime(f * 0.994, at); // tiny cheerful pitch bloom on attack
    o.frequency.exponentialRampToValueAtTime(f, at + 0.012);
    const end = adsr(g, at, 0.185 * v, 0.011, 0.72, Math.min(len * 0.5, 0.14), len, rel);
    if (len >= 0.24) {
      const vib = ctx.createOscillator(), depth = ctx.createGain();
      vib.frequency.value = 5.4;
      depth.gain.setValueAtTime(0, at);
      depth.gain.setValueAtTime(0, at + 0.075);
      depth.gain.linearRampToValueAtTime(f * 0.0042, at + Math.min(len, 0.24));
      vib.connect(depth).connect(o.frequency);
      vib.start(at);
      vib.stop(end + 0.02);
    }
    o.connect(flt).connect(g).connect(bus.mel);
    o.start(at);
    o.stop(end + 0.02);
  }

  // Delicate 16-bit harp-pluck counter: rings softly below the flute without crowding the tune.
  function counter(t, midi, dur, vel = 0.55) {
    const p = prep(t, vel, dur);
    if (!p) return;
    const { at, v } = p, f = hz(midi), len = Math.max(0.05, dur);
    const o = ctx.createOscillator(), g = ctx.createGain();
    const flt = biquad(ctx, 'lowpass', clamp(f * 2.5, 850, 1850), 0.55);
    setWave(o, harpWave, 'sine');
    o.frequency.value = f;
    const end = adsr(g, at, 0.125 * v, 0.007, 0.28, Math.min(len * 0.8, 0.19), len, 0.075);
    o.connect(flt).connect(g).connect(bus.mel);
    o.start(at);
    o.stop(end + 0.02);
  }

  // Classic rounded console triangle bass: bouncy, warm, clear on phone speakers via 2nd/3rd harmonics.
  function bass(t, midi, dur, vel = 0.8) {
    const p = prep(t, vel, dur);
    if (!p) return;
    let m = midi;
    while (m < 36) m += 12;
    while (m > 60) m -= 12;
    const { at, v } = p, f = hz(m), len = Math.max(0.055, dur * 0.9);
    const fastTrim = len < 0.2 ? 0.86 : 1;
    const o = ctx.createOscillator(), g = ctx.createGain();
    const flt = biquad(ctx, 'lowpass', clamp(f * 4.2, 340, 880), 0.65);
    setWave(o, bassWave, 'triangle');
    o.frequency.value = f;
    const end = adsr(g, at, 0.31 * v * fastTrim, 0.008, 0.66, Math.min(len, 0.11), len, 0.042);
    o.connect(flt).connect(g).connect(bus.root);
    o.start(at);
    o.stop(end + 0.02);
  }

  // Warm 16-bit village string cushion: gently detuned pair per chord tone, silky slow swell.
  function pad(t, midis, dur, vel = 0.4) {
    const p = prep(t, vel, dur);
    const list = Array.isArray(midis) ? midis : [midis];
    if (!p || !list.length) return;
    const { at, v } = p, len = Math.max(0.1, dur - 0.025);
    const flt = biquad(ctx, 'lowpass', 1500, 0.5), g = ctx.createGain();
    const amp = (0.135 * Math.pow(v, 0.72)) / Math.sqrt(list.length * 2);
    const end = adsr(g, at, amp, Math.min(0.048, len * 0.35), 0.68, Math.min(0.2, len * 0.55), Math.max(0.05, len - 0.055), 0.055);
    flt.connect(g).connect(bus.root);
    for (const raw of list) {
      let m = raw;
      while (m < 57) m += 12;
      const base = hz(m);
      for (const det of [0.998, 1.002]) {
        const o = ctx.createOscillator();
        setWave(o, padWave, 'sine');
        o.frequency.value = base * det;
        o.connect(flt);
        o.start(at);
        o.stop(end + 0.02);
      }
    }
  }

  // Light cosy console kick: gentle rounded tom-thump, supportive without pounding.
  function kick(t, vel = 0.9) {
    const p = prep(t, vel);
    if (!p) return;
    drumOsc(p.at, 'sine', 122, 54, 0.045, 0.15, 0.40 * p.v, 0.003);
    drumOsc(p.at, 'triangle', 220, 125, 0.02, 0.048, 0.17 * p.v, 0.002);
  }

  // Soft 16-bit brushed snare pop: tidy short noise + gentle body, never snappy or harsh.
  function snare(t, vel = 0.8) {
    const p = prep(t, vel);
    if (!p) return;
    drumOsc(p.at, 'triangle', 245, 165, 0.02, 0.045, 0.14 * p.v, 0.002);
    noiseHit(p.at, 1950, 0.85, 0.072, 0.17 * p.v, bus.root, 'bandpass', 0.003);
  }

  // Tiny soft console tick/shaker: keeps high frequencies polite and level-4 sixteenths airy.
  function hat(t, vel = 0.6, open = false) {
    const p = prep(t, vel);
    if (!p) return;
    const scale = p.v <= 0.3 ? 0.42 : 0.72;
    noiseHit(p.at, open ? 2900 : 3200, 1.3, open ? 0.075 : 0.024, (open ? 0.13 : 0.15) * p.v * scale, bus.root, 'bandpass', 0.003);
  }

  // Playful hollow console hand-drum: warm and charming while carrying level 0 alone.
  function timbal(t, vel = 0.85) {
    const p = prep(t, vel);
    if (!p) return;
    const strong = p.v >= 0.65;
    drumOsc(p.at, 'sine', strong ? 240 : 295, strong ? 165 : 210, 0.028, 0.088, 0.25 * p.v, 0.002);
    drumOsc(p.at, 'triangle', strong ? 380 : 450, strong ? 290 : 350, 0.018, 0.036, 0.07 * p.v, 0.002);
  }

  // Cute retro turnaround: tiny 3-tap wooden cadence on phrases, playful tom + soft chime on level-up.
  function fill(t, beats = 2, spb = 0.4) {
    sweep();
    if (!(beats > 0 && spb > 0)) return;
    const at = when(t), len = beats * spb;
    if (beats <= 1.2) {
      [280, 235, 195].forEach((f, i) => drumOsc(at + (0.2 + i * 0.28) * len, 'sine', f, f * 0.74, 0.028, 0.08, 0.19 + 0.04 * i, 0.002));
      return;
    }
    const notes = [310, 270, 230, 185];
    notes.forEach((f, i) => {
      const hitAt = at + (i / 4) * len;
      drumOsc(hitAt, 'sine', f, f * 0.72, 0.032, 0.095, 0.22 + 0.04 * i, 0.002);
      if (i === 3) snare(hitAt, 0.48);
    });
    // Soft bell sparkle landing gently on the phrase downbeat.
    const chime = ctx.createOscillator(), cg = ctx.createGain(), land = at + len;
    chime.type = 'sine';
    chime.frequency.value = 1046.5; // C6 soft console ping
    cg.gain.setValueAtTime(0.0001, land);
    cg.gain.linearRampToValueAtTime(0.055, land + 0.008);
    cg.gain.exponentialRampToValueAtTime(0.0002, land + 0.24);
    cg.gain.linearRampToValueAtTime(0, land + 0.26);
    chime.connect(cg).connect(bus.mel);
    chime.start(land);
    chime.stop(land + 0.28);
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
