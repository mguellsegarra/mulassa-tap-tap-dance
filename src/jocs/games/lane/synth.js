// Reusable Web Audio primitives for Mulassa Lane's live synth band (band.js).
export const hz = midi => 440 * 2 ** ((midi - 69) / 12);
export const clamp = (x, lo, hi) => (x < lo ? lo : x > hi ? hi : x);

export function biquad(ctx, type, freq, Q = 0.7, gain = 0) {
  const f = ctx.createBiquadFilter();
  f.type = type;
  f.frequency.value = freq;
  f.Q.value = Q;
  if (gain) f.gain.value = gain;
  return f;
}

export function buildWave(ctx, amps) {
  if (!ctx.createPeriodicWave) return null;
  return ctx.createPeriodicWave(new Float32Array(amps.length), Float32Array.from(amps), { disableNormalization: false });
}

export function makeNoise(ctx, seconds = 0.5) {
  const len = Math.max(64, Math.floor(ctx.sampleRate * seconds));
  const buf = ctx.createBuffer(1, len, ctx.sampleRate), data = buf.getChannelData(0);
  let s = 0x42c8a91d; // deterministic PRNG keeps headless renders repeatable
  for (let i = 0; i < len; i++) {
    s = (Math.imul(s, 1664525) + 1013904223) >>> 0;
    data[i] = (s / 0x80000000) - 1;
  }
  return buf;
}
