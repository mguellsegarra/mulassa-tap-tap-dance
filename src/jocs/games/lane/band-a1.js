// A1: a small console keyboard, the tune in the middle register with a single quiet room tap.
// The bass and sustained chords carry the loop from the first bar.
const hz = midi => 440 * 2 ** ((midi - 69) / 12);

export function createBand(ctx, out = ctx.destination) {
  function filter(type, freq, q) {
    const node = ctx.createBiquadFilter();
    node.type = type;
    node.frequency.value = freq;
    node.Q.value = q;
    return node;
  }
  const low = filter('highpass', 180, .7), top = filter('lowpass', 2400, .6), limit = ctx.createDynamicsCompressor();
  limit.threshold.value = -3;
  limit.knee.value = 0;
  limit.ratio.value = 20;
  limit.attack.value = .002;
  limit.release.value = .08;
  low.connect(top).connect(limit).connect(out);

  const wave = partials => ctx.createPeriodicWave(new Float32Array(partials.length), Float32Array.from(partials));
  const keys = wave([0, 1, .18, .07, 0, .012]);
  const bassWave = wave([0, 1, .57, .18, .04]); // the octave still carries the bass on a phone
  const noise = ctx.createBuffer(1, Math.ceil(ctx.sampleRate * .12), ctx.sampleRate);
  const grain = noise.getChannelData(0);
  let seed = 173;
  for (let i = 0; i < grain.length; i++) {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    grain[i] = seed / 0x80000000 - 1;
  }

  let bus;
  function voices() {
    if (bus) return bus;
    const root = ctx.createGain(), solo = ctx.createGain(), delay = ctx.createDelay(.1), wet = ctx.createGain();
    delay.delayTime.value = .068;
    wet.gain.value = .085;
    solo.connect(root);
    solo.connect(delay).connect(wet).connect(root);
    root.connect(low);
    // The audio clock retires this run's notes and echo even if a pause stops the frame loop.
    const gate = ctx.createConstantSource();
    root.gain.value = 0;
    gate.offset.value = .67; // matched to M1's run previews before the peak limiter
    gate.connect(root.gain);
    gate.onended = () => { gate.disconnect(); solo.disconnect(); delay.disconnect(); wet.disconnect(); root.disconnect(); };
    gate.start();
    return bus = { root, solo, gate };
  }

  // Keep the release inside the note, including the fast sixteenths at full speed.
  function tone(t, freq, dur, level, shape, attack, sustain, to = voices().root) {
    const o = ctx.createOscillator(), g = ctx.createGain();
    if (shape) o.setPeriodicWave(shape);
    o.frequency.value = freq;
    g.gain.setValueAtTime(0, t);
    g.gain.linearRampToValueAtTime(level, t + Math.min(attack, dur * .24));
    g.gain.linearRampToValueAtTime(level * sustain, t + Math.min(.18, dur * .58));
    g.gain.setValueAtTime(level * sustain, t + dur - Math.min(.075, dur * .27));
    g.gain.linearRampToValueAtTime(0, t + dur);
    o.connect(g).connect(to);
    o.start(t);
    o.stop(t + dur);
    return o;
  }

  function lead(t, midi, dur, v = .8) {
    const o = tone(t, hz(midi - 12), dur, .28 * v, keys, .018, .56, voices().solo);
    if (dur < .32) return;
    const vibrato = ctx.createOscillator(), cents = ctx.createGain();
    vibrato.frequency.value = 4.7;
    cents.gain.setValueAtTime(0, t + .13);
    cents.gain.linearRampToValueAtTime(5, t + .30);
    vibrato.connect(cents).connect(o.detune);
    vibrato.start(t + .13);
    vibrato.stop(t + dur);
  }
  function counter(t, midi, dur, v = .5) {
    tone(t, hz(midi - 12), dur, .115 * v, null, .025, .48);
  }
  function bass(t, midi, dur, v = .8) {
    tone(t, hz(midi + 12), dur, .39 * v, bassWave, .012, .54);
  }
  function pad(t, midis, dur, v = .45) {
    const notes = typeof midis === 'number' ? [midis] : midis;
    for (const m of notes) tone(t, hz(m), dur, .19 * v, null, .075, .77);
  }

  function tap(t, from, to, dur, level) {
    const o = tone(t, from, dur, level, null, .004, .035);
    o.frequency.setValueAtTime(from, t);
    o.frequency.exponentialRampToValueAtTime(to, t + dur * .65);
  }
  function brush(t, freq, dur, level) {
    if (level <= 0) return;
    const source = ctx.createBufferSource(), g = ctx.createGain();
    source.buffer = noise;
    g.gain.setValueAtTime(0, t);
    g.gain.linearRampToValueAtTime(level, t + .004);
    g.gain.exponentialRampToValueAtTime(.0001, t + dur);
    source.connect(filter('bandpass', freq, .8)).connect(g).connect(voices().root);
    source.start(t, t % .03);
    source.stop(t + dur);
  }
  const timbal = (t, v = .8) => tap(t, 318, 221, .080, .15 * v);
  const kick = (t, v = .9) => tap(t, 205, 112, .125, .30 * v);
  const snare = (t, v = .8) => brush(t, 980, .076, .21 * v);
  const hat = (t, v = .5, open = false) => brush(t, 2050, open ? .061 : .036, .13 * v);
  // The change of layer gets two finger taps in its last beat.
  function fill(t, beats = 2, spb = .4) {
    timbal(t + (beats - 1) * spb, .46);
    timbal(t + (beats - .5) * spb, .30);
  }
  function stop(t = ctx.currentTime + .075) {
    if (!bus) return;
    const end = Math.max(ctx.currentTime + .005, t);
    bus.gate.offset.setValueAtTime(bus.gate.offset.value, Math.max(ctx.currentTime, end - .075));
    bus.gate.offset.linearRampToValueAtTime(0, end);
    bus.gate.stop(end);
    bus = null;
  }
  return { calm: true, lead, counter, bass, pad, kick, snare, hat, timbal, fill, stop };
}
