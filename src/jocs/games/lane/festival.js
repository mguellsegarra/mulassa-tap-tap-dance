// Mulassa Lane's festival drums (band.js plays them past ~650 m): they reuse the band's helpers and its current bus,
// which stop() swaps for a fresh one, hence bus() and not the bus itself.
export function createFestival(ctx, { prep, drumOsc, noiseHit, biquad, noise, bus }) {
  // The festival (owner, 2 Dec 2026, a run past ~650 m): a techno four-on-the-floor bombo, a deep sine drop with a click and
  // the whole bed ducking under it, a clap on the backbeat, and a noise riser into it.
  function boom(t, vel = 1) {
    const p = prep(t, vel);
    if (!p) return;
    const { at, v } = p, b = bus();
    drumOsc(at, 'sine', 240, 50, 0.07, 0.34, 1.3 * v, 0.002, b.club); // the body: its punch starts high enough for a phone's speaker
    drumOsc(at, 'square', 210, 80, 0.05, 0.14, 0.5 * v, 0.001, b.club); // the square's overtones: the thump a small speaker still plays
    drumOsc(at, 'triangle', 700, 200, 0.018, 0.05, 0.7 * v, 0.001, b.club); // the knock
    noiseHit(at, 3200, 0.8, 0.015, 0.35 * v, b.club, 'bandpass', 0.001); // the beater's click
    if (at >= b.pumpUntil) {
      b.pump.gain.setValueAtTime(1, at);
      b.pump.gain.linearRampToValueAtTime(0.35, at + 0.012);
      b.pump.gain.linearRampToValueAtTime(1, at + 0.24);
      b.pumpUntil = at + 0.245;
    }
  }
  function clap(t, vel = 0.8) {
    const p = prep(t, vel);
    if (!p) return;
    for (const [d, k] of [[0, 0.7], [0.011, 0.8], [0.023, 1]]) noiseHit(p.at + d, 1350, 1.1, d ? 0.12 : 0.012, 0.2 * p.v * k, bus().club, 'bandpass', 0.001);
  }
  function riser(t, len) {
    const p = prep(t, 1, len);
    if (!p) return;
    const s = ctx.createBufferSource(), f = biquad(ctx, 'bandpass', 400, 1.4), g = ctx.createGain();
    s.buffer = noise;
    s.loop = true;
    f.frequency.setValueAtTime(400, p.at);
    f.frequency.exponentialRampToValueAtTime(7000, p.at + len);
    g.gain.setValueAtTime(0.0001, p.at);
    g.gain.exponentialRampToValueAtTime(0.16, p.at + len);
    g.gain.linearRampToValueAtTime(0, p.at + len + 0.02);
    s.connect(f).connect(g).connect(bus().root);
    s.start(p.at);
    s.stop(p.at + len + 0.05);
  }
  return { boom, clap, riser };
}
