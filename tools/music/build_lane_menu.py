"""Mulassa Lane's home music proposals: mulassa.cat's menu tune (build_taiko.py's 64-beat AMBIENT loop)
reimagined as a warm pasdoble on Lane's chill-hop / felt-keys palette (src/jocs/games/lane/band.js).

    uv run --python 3.11 --with numpy --with scipy --with lameenc tools/music/build_lane_menu.py [variant|all]

Variants:
  - timbal    (122 BPM): felt keys + Rhodes off-beat pasdoble chords + round um-pa bass + soft brushed timbal.
  - soft      (120 BPM): same pasdoble arrangement without percussion (like Pop's chosen 'soft' variant).
  - cercavila (126 BPM): livelier pasdoble with dry brushed snare march pattern, soft bombo and turnaround roll.

Writes tmp/audio/lane-menu-<variant>.mp3 for review. With OUT=game, writes src/jocs/games/lane/menu-music.mp3
and its loop points, src/jocs/games/lane/menu-music.json.
"""
import json, os, sys
import numpy as np
import lameenc
from scipy.signal import butter, sosfilt

SR = 44100
hz = lambda m: 440.0 * 2.0 ** ((m - 69) / 12.0)
PC = {'C': 0, 'D': 2, 'E': 4, 'F': 5, 'G': 7, 'A': 9, 'B': 11}
midi = lambda n: 12 * (int(n[-1]) + 1) + PC[n[0]]
CH = {'C': (0, 4, 7), 'F': (5, 9, 0), 'G': (7, 11, 2)}
VOICES = {'C': (60, 64, 67), 'F': (60, 65, 69), 'G': (59, 62, 67)}

# --- the shared menu tune (64 beats, 16 bars of 4/4 = 32 bars of 2/4 pasdoble) ---
call, answer = 'R:0.5 C4:0.5 E4:1 G4:1 E4:1', 'E4:0.5 D4:0.5 C4:2 R:1'
BARS = [
    ('C', call), ('C', answer),
    ('F', 'R:0.5 C4:0.5 F4:1 F4:1 C4:1'), ('F', 'C4:1 A3:2 R:1'),
    ('G', 'R:0.5 B3:0.5 D4:1 G4:1 D4:1'), ('G', 'D4:1 B3:2 R:1'),
    ('C', call), ('C', answer),
] * 2
AMB = 64

mel, chords = [], []
for i, (c, line) in enumerate(BARS):
    t = i * 4.0
    for tok in line.split():
        n, d = tok.split(':')
        if n != 'R':
            mel.append((t, float(d), midi(n) + 12))  # C5 register, singing clearly over the accompaniment
        t += float(d)
    if chords and chords[-1][2] == c:
        chords[-1] = (chords[-1][0], t, c)
    else:
        chords.append((i * 4.0, t, c))

chord_at = lambda b: next(c for s, e, c in reversed(chords) if s <= (b % AMB) + 1e-6)


def under_third(m, c):
    """Second voice a third to a sixth below the melody, staying inside the chord (like Gralla II)."""
    tones = CH[c]
    for d in (3, 4, 5, 7, 8, 9):
        if (m - d) % 12 in tones:
            return m - d
    return m - 12


# --- Lane's warm additive instruments (matching band.js: soft spectra, zero buzz) ---
def fade_tail(x, secs=0.025):
    k = min(len(x), int(secs * SR))
    if k > 1:
        x[-k:] *= np.linspace(1.0, 0.0, k)
    return x


def adsr_env(n, atk, dec, sus, hold_s, rel):
    t = np.arange(n) / SR
    env = np.where(
        t < atk,
        t / max(atk, 1e-4),
        sus + (1.0 - sus) * np.exp(-np.maximum(t - atk, 0.0) / max(dec, 1e-3)),
    )
    rel_env = np.clip((hold_s + rel - t) / max(rel, 1e-4), 0.0, 1.0)
    return env * rel_env


def linear_adsr(n, atk_s, dec_s, sus, hold_s, rel_s):
    """Exact linear ADSR from band.js (adsr)."""
    t = np.arange(n) / SR
    atk = min(atk_s, hold_s * 0.45)
    dec = min(hold_s, max(atk_s + 0.005, dec_s))
    end = hold_s + rel_s
    env = np.zeros(n)
    m1 = t < atk
    env[m1] = t[m1] / max(atk, 1e-6)
    if dec > atk + 0.003:
        m2 = (t >= atk) & (t < dec)
        env[m2] = 1.0 + (sus - 1.0) * ((t[m2] - atk) / (dec - atk))
        m3 = (t >= dec) & (t < hold_s)
        env[m3] = sus
    else:
        m3 = (t >= atk) & (t < hold_s)
        env[m3] = sus
    m4 = (t >= hold_s) & (t < end)
    env[m4] = sus * (1.0 - (t[m4] - hold_s) / max(rel_s, 1e-6))
    return env


def biquad_lp(x, freq, q=0.5):
    """RBJ audio-EQ cookbook 2nd-order lowpass matching Web Audio BiquadFilterNode."""
    w0 = 2.0 * np.pi * freq / SR
    alpha = np.sin(w0) / (2.0 * q)
    c = np.cos(w0)
    b0 = (1.0 - c) * 0.5
    b1 = 1.0 - c
    b2 = b0
    a0 = 1.0 + alpha
    a1 = -2.0 * c
    a2 = 1.0 - alpha
    return sosfilt(np.array([[b0 / a0, b1 / a0, b2 / a0, 1.0, a1 / a0, a2 / a0]]), x)


def band_lead(m, dur, oct_shift=-12):
    """Exact in-game lead voice from src/jocs/games/lane/band.js:
    keysWave [1.0, 0.20, 0.06, 0.02], 40 ms soft swell in, linear decay to 0.6,
    smooth release, and 2nd-order lowpass clamped to 500-900 Hz (Q=0.5)."""
    f = hz(m + oct_shift)
    length = max(0.08, min(dur * 0.8, 0.6))
    rel = min(0.16, max(0.08, length * 0.4))
    dec = min(length * 0.7, 0.25)
    n = int((length + rel + 0.03) * SR)
    t = np.arange(n) / SR
    tone = (
        1.0 * np.sin(2 * np.pi * f * t)
        + 0.20 * np.sin(2 * np.pi * 2 * f * t)
        + 0.06 * np.sin(2 * np.pi * 3 * f * t)
        + 0.02 * np.sin(2 * np.pi * 4 * f * t)
    )
    x = tone * linear_adsr(n, 0.04, dec, 0.6, length, rel)
    cutoff = min(900.0, max(500.0, f * 2.2))
    return fade_tail(biquad_lp(x, cutoff, q=0.5))


def band_counter(m, dur, oct_shift=-12):
    """Exact in-game muted felt-keys counter from src/jocs/games/lane/band.js."""
    f = hz(m + oct_shift)
    length = max(0.05, dur)
    dec = min(length * 0.7, 0.2)
    rel = 0.08
    n = int((length + rel + 0.03) * SR)
    t = np.arange(n) / SR
    tone = (
        1.0 * np.sin(2 * np.pi * f * t)
        + 0.20 * np.sin(2 * np.pi * 2 * f * t)
        + 0.06 * np.sin(2 * np.pi * 3 * f * t)
        + 0.02 * np.sin(2 * np.pi * 4 * f * t)
    )
    x = tone * linear_adsr(n, 0.014, dec, 0.45, length, rel)
    cutoff = min(1200.0, max(600.0, f * 2.5))
    return fade_tail(biquad_lp(x, cutoff, q=0.55))


def felt_lead(m, dur, bright=False):
    """Felt keys (band.js keysWave): warm round attack, soft decay, gentle harmonics."""
    hold = max(0.09, min(dur * 0.85, 0.75))
    rel = min(0.18, max(0.08, dur * 0.35))
    n = int((hold + rel + 0.03) * SR)
    t = np.arange(n) / SR
    f = hz(m)
    w = (1.0, 0.28, 0.10, 0.035) if bright else (1.0, 0.20, 0.06, 0.02)
    tone = (
        w[0] * np.sin(2 * np.pi * f * t)
        + w[1] * np.sin(2 * np.pi * 2 * f * t) * np.exp(-t / 0.35)
        + w[2] * np.sin(2 * np.pi * 3 * f * t) * np.exp(-t / 0.18)
        + w[3] * np.sin(2 * np.pi * 4 * f * t) * np.exp(-t / 0.10)
    )
    x = tone * adsr_env(n, 0.014, 0.22, 0.55, hold, rel)
    cutoff = min(2200, max(900, f * (3.0 if bright else 2.2)))
    return fade_tail(sosfilt(butter(2, cutoff, 'lowpass', fs=SR, output='sos'), x))


def felt_counter(m, dur):
    """Darker, softer second voice tucked under the lead."""
    hold = max(0.08, min(dur * 0.8, 0.6))
    rel = 0.10
    n = int((hold + rel + 0.02) * SR)
    t = np.arange(n) / SR
    f = hz(m)
    tone = np.sin(2 * np.pi * f * t) + 0.16 * np.sin(2 * np.pi * 2 * f * t) * np.exp(-t / 0.25)
    x = tone * adsr_env(n, 0.018, 0.20, 0.45, hold, rel)
    return fade_tail(sosfilt(butter(2, min(1300, max(650, f * 2.0)), 'lowpass', fs=SR, output='sos'), x))


def rhodes_pah(notes, dur):
    """Short rolled Rhodes/felt off-beat chord stab for the pasdoble 'um-PA'."""
    n = int((dur + 0.16) * SR)
    out = np.zeros(n)
    for i, m in enumerate(notes):
        off = int(i * 0.008 * SR)
        m_len = n - off
        if m_len <= 16:
            continue
        t = np.arange(m_len) / SR
        f = hz(m) * (1.0 + (i - 1) * 0.0012)
        tone = np.sin(2 * np.pi * f * t) + 0.22 * np.sin(2 * np.pi * 2 * f * t) * np.exp(-t / 0.15)
        e = adsr_env(m_len, 0.008, 0.10, 0.35, dur * 0.65, 0.07)
        out[off:] += tone * e / np.sqrt(len(notes))
    return fade_tail(sosfilt(butter(2, 1650, 'lowpass', fs=SR, output='sos'), out))


def warm_pad(notes, dur):
    """Quiet held Rhodes bed tying the bars together."""
    n = int((dur + 0.25) * SR)
    out = np.zeros(n)
    for i, m in enumerate(notes):
        t = np.arange(n) / SR
        f = hz(m) * (1.0 + (i - 1) * 0.0015)
        tone = np.sin(2 * np.pi * f * t) + 0.14 * np.sin(2 * np.pi * 2 * f * t) * np.exp(-t / 0.5)
        e = adsr_env(n, 0.09, 0.4, 0.65, dur * 0.9, 0.18)
        out += tone * e / np.sqrt(len(notes))
    return fade_tail(sosfilt(butter(2, 1200, 'lowpass', fs=SR, output='sos'), out))


def round_bass(m, dur):
    """Pillowy round bass (band.js bassWave): clear 2nd/3rd harmonics for phone speakers, zero buzz."""
    n = int((dur + 0.10) * SR)
    t = np.arange(n) / SR
    f = hz(m)
    tone = (
        1.0 * np.sin(2 * np.pi * f * t)
        + 0.72 * np.sin(2 * np.pi * 2 * f * t) * np.exp(-t / 0.28)
        + 0.28 * np.sin(2 * np.pi * 3 * f * t) * np.exp(-t / 0.15)
        + 0.07 * np.sin(2 * np.pi * 4 * f * t) * np.exp(-t / 0.08)
    )
    e = adsr_env(n, 0.008, 0.14, 0.58, dur * 0.78, 0.055)
    return fade_tail(sosfilt(butter(2, min(720, f * 4.5), 'lowpass', fs=SR, output='sos'), tone * e))


def make_bombo(rng):
    """Soft dusty pasdoble bombo (warm thump, never clubby)."""
    n = int(0.20 * SR)
    t = np.arange(n) / SR
    f = 105.0 * (52.0 / 105.0) ** np.clip(t / 0.055, 0.0, 1.0)
    body = np.sin(2 * np.pi * np.cumsum(f) / SR) * np.exp(-t / 0.075) * np.minimum(t / 0.003, 1.0)
    click = sosfilt(butter(2, 520, 'lowpass', fs=SR, output='sos'), rng.standard_normal(n)) * np.exp(-t / 0.012) * 0.12
    return fade_tail(body + click)


def make_timbal(rng, strong=True):
    """Muted acoustic timbal / wood-rim (matching band.js timbal)."""
    n = int(0.14 * SR)
    t = np.arange(n) / SR
    f0, f1 = (196.0, 132.0) if strong else (242.0, 168.0)
    f = f0 * (f1 / f0) ** np.clip(t / 0.032, 0.0, 1.0)
    body = np.sin(2 * np.pi * np.cumsum(f) / SR) * np.exp(-t / 0.042) * np.minimum(t / 0.003, 1.0)
    rim = sosfilt(butter(2, [950, 1700], 'bandpass', fs=SR, output='sos'), rng.standard_normal(n)) * np.exp(-t / 0.014) * 0.22
    return fade_tail(body + rim)


def make_snare(rng, ghost=False):
    """Dry brushed pasdoble snare (warm wood body + filtered brush)."""
    dur = 0.065 if ghost else 0.12
    n = int((dur + 0.02) * SR)
    t = np.arange(n) / SR
    f = 290.0 * (185.0 / 290.0) ** np.clip(t / 0.02, 0.0, 1.0)
    body = np.sin(2 * np.pi * np.cumsum(f) / SR) * np.exp(-t / (0.022 if ghost else 0.035)) * 0.35
    brush = sosfilt(butter(2, [1100, 2900], 'bandpass', fs=SR, output='sos'), rng.standard_normal(n))
    brush *= np.exp(-t / (0.022 if ghost else 0.048)) * np.minimum(t / 0.003, 1.0)
    return fade_tail(body + brush)


# --- Variant presets ---
VARIANTS = {
    'timbal': dict(
        bpm=122,
        bright=False,
        lead_voice='band',
        lead_oct=-12,
        hp_hz=145,
        counter_from=32,   # enters softly on the second 8 bars
        drums='timbal',
        levels=dict(melody=0, counter=-8.5, pah=-8.0, pad=-15, bass=-4.5, timbal=-10.0),
    ),
    'timbal-low': dict(
        bpm=122,
        bright=False,
        lead_voice='band',
        lead_oct=-24,      # one octave lower (C3..G3)
        hp_hz=115,         # band.js master HP (~120 Hz) so the low lead keeps its warmth
        counter_from=32,
        drums='timbal',
        levels=dict(melody=0, counter=-10.0, pah=-8.5, pad=-15.5, bass=-6.0, timbal=-10.0),
    ),
    'soft': dict(
        bpm=120,
        bright=False,
        lead_voice='felt',
        counter_from=32,
        drums='none',
        levels=dict(melody=0, counter=-6.5, pah=-6, pad=-13, bass=-3.5),
    ),
    'cercavila': dict(
        bpm=126,
        bright=True,
        lead_voice='felt',
        counter_from=0,    # duet from the start
        drums='cercavila',
        levels=dict(melody=0, counter=-6, pah=-6, pad=-15, bass=-3.5, bombo=-8.5, snare=-11),
    ),
}


def render_variant(name, to_game=False):
    cfg = VARIANTS[name]
    rng = np.random.default_rng(42)
    spb = 60.0 / cfg['bpm']
    loop = int(round(AMB * spb * SR))
    bufs = {k: np.zeros(loop + 6 * SR) for k in cfg['levels']}

    def put(k, beat, x, vel=1.0, late_s=0.0):
        i = int(round((beat * spb + late_s) * SR))
        if i < 0:
            return
        b = bufs[k]
        n = min(len(x), len(b) - i)
        if n > 0:
            b[i:i + n] += x[:n] * vel

    # 1. Melody + duet counter (pasdoble thirds/sixths)
    use_band = cfg.get('lead_voice') == 'band'
    lead_oct = cfg.get('lead_oct', -12)
    for s, d, m in mel:
        c = chord_at(s)
        vel = 1.0 if (s % 1.0) < 0.01 else 0.88
        lead_x = band_lead(m, d * spb, oct_shift=lead_oct) if use_band else felt_lead(m, d * spb, bright=cfg['bright'])
        put('melody', s, lead_x, vel)
        if s >= cfg['counter_from']:
            cm = under_third(m, c)
            cnt_x = band_counter(cm, d * spb, oct_shift=-12) if use_band else felt_counter(cm, d * spb)
            put('counter', s, cnt_x, vel * 0.92, late_s=0.006)

    # 2. Held warm pad per harmonic block
    for s, e, c in chords:
        put('pad', s, warm_pad(VOICES[c], (e - s) * spb))

    # 3. Pasdoble 'um-PA um-PA': bass on every quarter-note step (root on even beats, fifth on odd),
    #    warm Rhodes stab on every 8th-note off-beat (0.5, 1.5, 2.5, 3.5).
    for b in range(AMB):
        c = chord_at(b)
        root_pc = CH[c][0]
        root = 48 + root_pc if root_pc < 7 else 36 + root_pc  # C3..F#3: sits cleanly on phones
        # Classic pasdoble bass alternation: root on 1 & 3, fifth below/above on 2 & 4;
        # gentle leading approach on the last beat before a chord change.
        nxt = chord_at(b + 1)
        if b % 2 == 0:
            bm, bvel = root, 1.0
        elif nxt != c and (b % 4 == 3):
            nxt_pc = CH[nxt][0]
            nxt_root = 48 + nxt_pc if nxt_pc < 7 else 36 + nxt_pc
            bm, bvel = nxt_root - 1 if nxt_root > root else nxt_root + 2, 0.82
        else:
            fifth = root + 7 if root <= 48 else root - 5
            bm, bvel = fifth, 0.78
        put('bass', b, round_bass(bm, spb * 0.62), bvel)
        put('pah', b + 0.5, rhodes_pah(VOICES[c], spb * 0.42), 0.92 if b % 2 == 0 else 0.78)

    # 4. Percussion by variant
    if cfg['drums'] == 'timbal':
        # Soft pasdoble timbal: steady march pulse with light pickup on beat 3.75 every 2 bars
        for b in range(AMB):
            strong = (b % 2 == 0)
            put('timbal', b, make_timbal(rng, strong=strong), 0.95 if strong else 0.65)
            put('timbal', b + 0.5, make_timbal(rng, strong=False), 0.42)
            if b % 8 == 7:
                put('timbal', b + 0.75, make_timbal(rng, strong=False), 0.55)
    elif cfg['drums'] == 'cercavila':
        # Classic pasdoble rhythm: soft bombo on every beat, dry brushed snare on offbeats + march 'ta-ra-ta' pickups,
        # plus a short snare roll in the last 2 beats (62..64) into the loop restart.
        for b in range(AMB):
            put('bombo', b, make_bombo(rng), 1.0 if b % 2 == 0 else 0.80)
            if b >= AMB - 2:
                # Turnaround march roll into bar 1
                for sub, v in ((0.0, 0.55), (0.25, 0.45), (0.5, 0.65), (0.75, 0.75)):
                    put('snare', b + sub, make_snare(rng, ghost=(sub in (0.25, 0.75))), v)
            else:
                put('snare', b + 0.5, make_snare(rng, ghost=False), 0.90 if b % 2 == 0 else 0.72)
                if b % 2 == 0:
                    put('snare', b + 0.75, make_snare(rng, ghost=True), 0.45)
                if b % 8 == 7:
                    put('snare', b + 0.75, make_snare(rng, ghost=True), 0.62)

    # 5. Master bus: phone-friendly HP/LP, tail wrap for seamless loop, RMS-calibrated mix
    hp = butter(2, cfg.get('hp_hz', 145), 'highpass', fs=SR, output='sos')
    lp = butter(2, 3600, 'lowpass', fs=SR, output='sos')
    mix = np.zeros(loop)
    for k, x in bufs.items():
        y = sosfilt(hp, sosfilt(lp, x))
        y[:len(y) - loop] += y[loop:]
        steady = y[:loop]
        rms = np.sqrt(np.mean(steady ** 2))
        if rms > 1e-9:
            mix += steady * (10.0 ** (cfg['levels'][k] / 20.0)) / rms

    # Match the other homes' level (0.075 RMS, well behind gameplay)
    mix *= 0.075 / np.sqrt(np.mean(mix ** 2))
    out = np.tanh(mix * 1.3) / 1.3
    peak = float(np.abs(out).max())
    seam = float(abs(out[-1] - out[0]))
    assert peak < 0.7, f'peak too high: {peak}'
    assert seam < 0.03, f'loop seam too large: {seam}'

    # Append 1 s continuation past loop point (as Pop and Games selector)
    full = np.concatenate([out, out[:SR]])
    enc = lameenc.Encoder()
    enc.set_bit_rate(80)
    enc.set_in_sample_rate(SR)
    enc.set_channels(1)
    enc.set_quality(2)
    data = enc.encode((full * 32767).astype(np.int16).tobytes()) + enc.flush()

    path = 'src/jocs/games/lane/menu-music.mp3' if to_game else f'tmp/audio/lane-menu-{name}.mp3'
    os.makedirs(os.path.dirname(path), exist_ok=True)
    with open(path, 'wb') as f:
        f.write(data)
    if to_game:
        with open('src/jocs/games/lane/menu-music.json', 'w') as f:
            # Join inside the repeated audio so the MP3 encoder's lead-in plays only once.
            start = 0.125
            json.dump({'start': start, 'end': start + loop / SR}, f)
    print(f'{path} | {cfg["bpm"]} BPM | {len(data) / 1024:.0f} KB | loop {loop / SR:.3f} s | peak {peak:.2f} | seam {seam:.4f}')


if __name__ == '__main__':
    arg = sys.argv[1] if len(sys.argv) > 1 else 'all'
    to_game = os.environ.get('OUT') == 'game'
    if arg == 'all':
        for v in VARIANTS:
            render_variant(v, to_game=False)
    else:
        render_variant(arg, to_game=to_game)
