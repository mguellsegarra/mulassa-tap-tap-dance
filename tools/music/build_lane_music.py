"""Mulassa Lane run music proposals: Ball de la Mulassa and Ball del Bou tradicional, in crescendo.

Renders 3 distinct arcade-runner styles (M1 electro-folk, M2 xaranga brass, M3 16-bit FM arcade)
for BOTH tunes using the real melodies from music/mulassa/score.json and
music/bou-tradicional/score.json (no invented tunes).

Each track is structured as a ~57-61 s through-composed crescendo matching Lane's speedAt(t)
ramp (14 -> 40 m/s over the first minute), seamlessly entering a ~22-25 s constant-tempo
peak loop [loopStart, loopEnd) with a 1.0 s continuation tail for gapless Web Audio looping.

Run from the worktree root:
    uv run --python 3.11 --with numpy --with scipy --with soundfile tools/music/build_lane_music.py

Optional flags:
    --style m1|m2|m3     Render only one style (default: all three)
    --tune mulassa|bou   Render only one tune (default: both)

Outputs review MP3s and manifest.json under tmp/audio/lane/. Never touches public/music/.
"""
from __future__ import annotations

import argparse
import json
import math
import subprocess
import tempfile
from pathlib import Path

import numpy as np
import soundfile as sf
from scipy.signal import butter, fftconvolve, iirpeak, lfilter, sosfilt

ROOT = Path(__file__).resolve().parents[2]
OUT_DIR = ROOT / 'tmp/audio/lane'
SR = 44100
BITRATE = '96k'

PC = {'C': 0, 'D': 2, 'E': 4, 'F': 5, 'G': 7, 'A': 9, 'B': 11}
CHORDS = {
    'C': (0, 4, 7), 'Cm': (0, 3, 7), 'Dm': (2, 5, 9), 'Dm7': (2, 5, 9, 0),
    'E': (4, 8, 11), 'Eb': (3, 7, 10), 'F': (5, 9, 0), 'Fm': (5, 8, 0),
    'G': (7, 11, 2), 'G7': (7, 11, 2, 5), 'Ab': (8, 0, 3), 'Am': (9, 0, 4),
    'Bb': (10, 2, 5),
}

# Mulassa source-bar harmony (mirrors tools/music/build_taiko.py)
MULASSA_A_CH = ['Cm', 'Eb', ['Eb', 'Bb', 'Cm', 'G'], ['Cm', 'G'], 'Ab', 'Eb', 'G', ['Cm', 'G']]
MULASSA_B_CH = ['C', 'G', 'G7', 'C']
MULASSA_C_CH = ['C', 'Dm', 'F', 'C', 'C', 'Dm', 'Dm7', 'C']
MULASSA_BAR_CHORD: dict[int, str | list[str]] = {}
for _b in range(1, 17):
    MULASSA_BAR_CHORD[_b] = MULASSA_A_CH[(_b - 1) % 8]
MULASSA_BAR_CHORD[16] = 'C'  # Picardy third landing into B
for _b in range(17, 33):
    MULASSA_BAR_CHORD[_b] = MULASSA_B_CH[(_b - 17) % 4]
for _b in range(42, 50):
    MULASSA_BAR_CHORD[_b] = MULASSA_B_CH[(_b - 42) % 4]
MULASSA_BAR_CHORD[49] = 'C'
for _b in range(50, 74):
    MULASSA_BAR_CHORD[_b] = MULASSA_C_CH[(_b - 50) % 8]
MULASSA_BAR_CHORD[0] = 'G'

# Bou tradicional source-bar harmony (derived directly from the 3 voices in music/bou-tradicional/score.json)
BOU_BAR_CHORD: dict[int, str | list[str]] = {
    1: ['Cm', 'G'], 2: ['Cm', 'G'], 3: 'Cm', 4: ['Cm', 'G'],
    5: ['Cm', 'G'], 6: ['Cm', 'G'], 7: 'Cm', 8: ['Ab', 'G', 'Cm', 'G'],
    9: 'Cm', 10: 'Cm', 11: 'G', 12: 'G',
    13: 'Cm', 14: ['Cm', 'Cm', 'Fm', 'C'], 15: ['Fm', 'Fm', 'G', 'Fm'], 16: ['G', 'G', 'Fm', 'G'],
    27: 'Cm', 28: ['G', 'Cm'], 29: 'Cm', 30: ['G', 'Cm'],
    31: 'Am', 32: ['E', 'Am'], 33: 'Am', 34: ['E', 'Am'],
    35: 'C', 36: ['C', 'G', 'C', 'G'], 37: 'C', 38: ['C', 'G', 'C', 'C'],
    39: 'Am', 40: ['Am', 'E', 'Am', 'E'], 41: 'Am', 42: ['Am', 'E', 'Am', 'G'],
    60: 'C', 61: ['G', 'C'], 62: 'C', 63: ['G', 'C'],
    72: 'Am', 73: ['Am', 'E', 'Am', 'E'], 74: 'Am', 75: ['Am', 'E', 'Am', 'G'],
    76: 'C', 77: ['C', 'G', 'C', 'G'], 78: 'C', 79: ['C', 'G', 'C', 'C'],
    80: 'Am', 81: ['Am', 'E', 'Am', 'E'], 82: 'Am', 83: ['Am', 'E', 'Am', 'G'],
    84: 'C', 85: ['G', 'C'], 86: ['C', 'C', 'C', 'F'], 87: ['G', 'C'],
}


def hz(m: float) -> float:
    return 440.0 * 2.0 ** ((m - 69.0) / 12.0)


def midi_of(name: str) -> int:
    acc = name.count('#') - name.count('b')
    return 12 * (int(name[-1]) + 1) + PC[name[0]] + acc


def voicing(name: str, low: int = 57) -> list[int]:
    return sorted(low + (pc - low) % 12 for pc in CHORDS[name])


def bass_root(name: str, low: int = 36) -> int:
    r = CHORDS[name][0]
    return low + r if r < 8 else (low - 12) + r


def lp(x: np.ndarray, a: float) -> np.ndarray:
    return lfilter([1.0 - a], [1.0, -a], x)


def bp(x: np.ndarray, lo: float, hi: float, order: int = 2) -> np.ndarray:
    return sosfilt(butter(order, [lo, hi], 'bandpass', fs=SR, output='sos'), x)


def hp(x: np.ndarray, freq: float, order: int = 2) -> np.ndarray:
    return sosfilt(butter(order, freq, 'highpass', fs=SR, output='sos'), x)


def lp_but(x: np.ndarray, freq: float, order: int = 2) -> np.ndarray:
    return sosfilt(butter(order, freq, 'lowpass', fs=SR, output='sos'), x)


def put(buf: np.ndarray, at_s: float, mono: np.ndarray, pan: float = 0.0) -> None:
    i = int(round(at_s * SR))
    if i >= len(buf) or i + len(mono) <= 0:
        return
    src0 = max(0, -i)
    dst0 = max(0, i)
    n = min(len(mono) - src0, len(buf) - dst0)
    if n <= 0:
        return
    p = max(-0.45, min(0.45, pan))  # narrow stereo: headphones get depth, phone mono stays phase-safe
    seg = mono[src0:src0 + n]
    buf[dst0:dst0 + n, 0] += seg * math.sqrt(0.5 * (1.0 - p))
    buf[dst0:dst0 + n, 1] += seg * math.sqrt(0.5 * (1.0 + p))


def adsr(t: np.ndarray, dur: float, a: float, r: float, sus: float = 0.85, dec: float = 0.2) -> np.ndarray:
    env = np.minimum(1.0, t / max(a, 1e-4)) * (sus + (1.0 - sus) * np.exp(-t / max(dec, 1e-4)))
    return env * np.clip((dur - t) / max(r, 1e-4), 0.0, 1.0)


# ------------------------------------------------------------------ score timelines
def build_mulassa_score(peak_bpm: float, start_bpm: float) -> dict:
    """Build Mulassa Lane timeline (build + 2 peak laps for steady-state loop extraction)."""
    raw = dict(json.load(open(ROOT / 'music/mulassa/score.json'))['bars'])

    def parse_bar(bar_num: int, beat0: float, scale: float, override: str | None = None):
        notes = []
        t = beat0
        for tok in (override or raw[bar_num]).split():
            n, d = tok.split(':')
            dur = float(d) * scale
            if n != 'R':
                notes.append((t, dur, midi_of(n), 0))
            t += dur
        return notes, t

    # Section spec: (stage, bar_list_with_scale_and_override, target_bpm_start, target_bpm_end)
    # Build spans 148 beats (~57-59 s); peak loop is 64 beats (~22-23 s) at constant peak_bpm.
    b_mid1 = start_bpm + (peak_bpm - start_bpm) * 0.30
    b_mid2 = start_bpm + (peak_bpm - start_bpm) * 0.65
    b_mid3 = start_bpm + (peak_bpm - start_bpm) * 0.90

    # Stage labels: 'S1' (lean), 'S2' (groove enters), 'S3a' (B bright), 'S3b' (B+arp build),
    # 'S3c' (C pre-peak), 'S3d' (C riser), 'P1'..'P4' (peak loop 64 beats: C -> C' -> B-turbo -> C-frenzy)
    seq = [
        # Opening pickup + Part A first phrase (lean)
        ('S1', [(0, 2.0, None), (1, 2.0, None), (2, 2.0, None), (3, 2.0, None), (4, 2.0, None)], start_bpm, start_bpm + 2),
        # Part A second phrase (groove enters + Picardy roll into B)
        ('S2', [(5, 2.0, None), (6, 2.0, None), (7, 2.0, None), (16, 1.0, 'C5:4 R:3 E5:0.5 E5:0.5')], start_bpm + 2, b_mid1),
        # Part B (bright C major bounce)
        ('S3a', [(b, 1.0, None) for b in range(17, 25)], b_mid1 + 2, b_mid2),
        ('S3a', [(b, 1.0, None) for b in range(17, 25)], b_mid2, b_mid2 + 3),
        ('S3b', [(b, 1.0, None) for b in range(25, 32)] + [(49, 1.0, None)], b_mid2 + 3, b_mid3),
        # Part C build up to peak loop
        ('S3c', [(b, 1.0, None) for b in range(50, 58)], b_mid3, peak_bpm - 1),
        ('S3d', [(b, 1.0, None) for b in range(58, 66)], peak_bpm - 1, peak_bpm),
    ]
    peak_seq = [
        ('P1', [(b, 1.0, None) for b in range(50, 58)], peak_bpm, peak_bpm),
        ('P2', [(b, 1.0, None) for b in range(58, 65)] + [(24, 1.0, None)], peak_bpm, peak_bpm),
        ('P3', [(b, 1.0, None) for b in range(17, 24)] + [(49, 1.0, None)], peak_bpm, peak_bpm),
        ('P4', [(b, 1.0, None) for b in range(50, 58)], peak_bpm, peak_bpm),
    ]

    melody, chords, stages, tempo_spans = [], [], [], []
    beat = 0.0
    loop_beat_start = None
    loop_beat_end = None

    full_seq = seq + peak_seq + peak_seq  # render 2 peak laps for exact steady-state tail
    for idx, (stage, items, bpm0, bpm1) in enumerate(full_seq):
        if idx == len(seq):
            loop_beat_start = beat
        if idx == len(seq) + len(peak_seq):
            loop_beat_end = beat
        seg_start = beat
        for bar_num, scale, ov in items:
            ns, nxt = parse_bar(bar_num, beat, scale, ov)
            melody.extend(ns)
            c = MULASSA_BAR_CHORD[bar_num]
            if isinstance(c, list):
                q = (nxt - beat) / len(c)
                for k, x in enumerate(c):
                    chords.append((beat + k * q, beat + (k + 1) * q, x))
            else:
                chords.append((beat, nxt, c))
            beat = nxt
        stages.append((seg_start, beat, stage))
        tempo_spans.append((seg_start, beat, bpm0, bpm1))

    # Build strong-beat harmony verification (no semitone clash on strong beats of melody)
    chord_at = lambda b: next(c for s, e, c in reversed(chords) if s <= b + 1e-6)
    stage_at = lambda b: next(st for s, e, st in reversed(stages) if s <= b + 1e-6)
    clashes = []
    for s, d, m, v in melody:
        if v != 0:
            continue
        st = stage_at(s)
        is_strong = (s % 2 == 0) if st in ('S1', 'S2') else (s % 1 == 0)
        if is_strong and any((m - pc) % 12 == 1 for pc in CHORDS[chord_at(s)]):
            clashes.append((s, m, chord_at(s), st))
    assert not clashes, f'Mulassa harmony clash: {clashes[:5]}'

    # Special measure markers: drumroll on bar 16 beats 4..7 (beats 64..67), risers before peak
    rolls = [(64.0, 3.0)]  # bar 16 drumroll before Part B!
    risers = [(144.0, 4.0)]  # final measure of S3d before peak loop
    crashes = [4.0, 36.0, 68.0, 100.0, 116.0] + [
        base + off for base in (loop_beat_start, loop_beat_end) for off in (0.0, 16.0, 32.0, 48.0)
    ]

    return dict(
        tune='mulassa',
        melody=melody,
        harm_notes=[],
        bass_notes=[],
        chords=chords,
        stages=stages,
        tempo_spans=tempo_spans,
        loop_beat_start=loop_beat_start,
        loop_beat_end=loop_beat_end,
        total_beats=beat,
        rolls=rolls,
        risers=risers,
        crashes=crashes,
        pickup_beats=4.0,
    )


def build_bou_score(peak_bpm: float, start_bpm: float) -> dict:
    """Build Bou Tradicional Lane timeline from music/bou-tradicional/score.json."""
    raw = json.load(open(ROOT / 'music/bou-tradicional/score.json'))
    by_bar = {b['bar']: b for b in raw['bars']}

    b_mid1 = start_bpm + (peak_bpm - start_bpm) * 0.25
    b_mid2 = start_bpm + (peak_bpm - start_bpm) * 0.55
    b_mid3 = start_bpm + (peak_bpm - start_bpm) * 0.85

    # 2-beat crisp drum pickup (beats 0..2), then 4-beat bars on beats 2, 6, 10...
    # Actually align bars to beat 4 (with a short 2-beat pickup starting at beat 2, rendered from beat 2)
    # Better: 4-beat bar 0 is simply 2 beats of drum pickup (offset = 2 beats -> 0.9 s) so bar 1 lands on beat 2!
    # Wait: keeping measures 4-beat aligned (pickup = 4 beats where beats 0..2 are empty/skipped -> start audio at beat 2)
    # makes every measure modulo-4 aligned! Let's use beat 0..2 as a crisp 2-beat pickup and start bars at beat 2,
    # tracking `bar_origin = 2.0` so drum patterns align cleanly to every bar downbeat!
    bar_origin = 2.0

    seq = [
        # Bars 1-4: iconic Bou fanfare (lean)
        ('S1', [1, 2, 3, 4], start_bpm, start_bpm + 2),
        # Bars 5-8: second fanfare phrase (light hats/pulse entering)
        ('S1b', [5, 6, 7, 8], start_bpm + 2, start_bpm + 4),
        # Bars 9-16: swung Cm march (groove locks in! Bar 16 G7 -> Bar 27 Cm!)
        ('S2', [9, 10, 11, 12, 13, 14, 15, 16], start_bpm + 5, b_mid1),
        # Bars 27-34: running 8th-note dance theme (Cm -> Am)
        ('S3a', [27, 28, 29, 30, 31, 32, 33, 34], b_mid1 + 2, b_mid2),
        # Bars 35-42: galloping C major -> Am build
        ('S3b', [35, 36, 37, 38, 39, 40, 41, 42], b_mid2, b_mid3),
        # Bars 60-63: radiant C major run-up + riser into Peak Loop (Bar 72)
        ('S3d', [60, 61, 62, 63], b_mid3 + 2, peak_bpm),
    ]
    peak_seq = [
        ('P1', [72, 73, 74, 75], peak_bpm, peak_bpm),  # Am galloping climax
        ('P2', [76, 77, 78, 79], peak_bpm, peak_bpm),  # C major triumph
        ('P3', [80, 81, 82, 83], peak_bpm, peak_bpm),  # Am soaring to A5!
        ('P4', [84, 85, 86, 87], peak_bpm, peak_bpm),  # C major finale loop -> back to 72
    ]

    melody, harm_notes, bass_notes, chords, stages, tempo_spans = [], [], [], [], [], []
    # Pickup span (beats 0..2)
    stages.append((0.0, bar_origin, 'PICKUP'))
    tempo_spans.append((0.0, bar_origin, start_bpm, start_bpm))
    chords.append((0.0, bar_origin, 'Cm'))
    beat = bar_origin
    loop_beat_start = None
    loop_beat_end = None

    full_seq = seq + peak_seq + peak_seq
    for idx, (stage, bar_list, bpm0, bpm1) in enumerate(full_seq):
        if idx == len(seq):
            loop_beat_start = beat
        if idx == len(seq) + len(peak_seq):
            loop_beat_end = beat
        seg_start = beat
        for bar_num in bar_list:
            b = by_bar[bar_num]
            for v_idx, target in ((0, melody), (1, harm_notes), (2, bass_notes)):
                for nt in b['voices'][v_idx]:
                    if nt['pitch'] is None:
                        continue
                    # Preserve octave chord flag as slightly quieter in lead
                    target.append((beat + nt['beat'], nt['duration'], nt['pitch'], 1 if nt.get('chord') else 0))
            c = BOU_BAR_CHORD[bar_num]
            if isinstance(c, list):
                q = 4.0 / len(c)
                for k, x in enumerate(c):
                    chords.append((beat + k * q, beat + (k + 1) * q, x))
            else:
                chords.append((beat, beat + 4.0, c))
            beat += 4.0
        stages.append((seg_start, beat, stage))
        tempo_spans.append((seg_start, beat, bpm0, bpm1))

    # Strong-beat harmony check on Gralla I (only beat-aligned downbeats/quarter beats, skipping grace/passing ornaments)
    chord_at = lambda b: next(c for s, e, c in reversed(chords) if s <= b + 1e-6)
    clashes = []
    for s, d, m, is_ch in melody:
        if is_ch or d < 0.45:
            continue
        local = (s - bar_origin) % 4.0
        if abs(local - round(local)) < 1e-3 and int(round(local)) in (0, 2):
            if any((m - pc) % 12 == 1 for pc in CHORDS[chord_at(s)]):
                clashes.append((s, m, chord_at(s)))
    assert not clashes, f'Bou harmony clash: {clashes[:5]}'

    # Rolls & risers: beat 2+32=34 (bar 9 entry), beat 2+60=62 (bar 16->27), beat 2+140=142 (bar 63->72)
    risers = [(loop_beat_start - 4.0, 4.0)]
    rolls = [(loop_beat_start - 2.0, 2.0), (loop_beat_end - 2.0, 2.0), (loop_beat_end + (loop_beat_end - loop_beat_start) - 2.0, 2.0)]
    crashes = [bar_origin, bar_origin + 32, bar_origin + 64, bar_origin + 96, bar_origin + 128,
               loop_beat_start, loop_beat_start + 16, loop_beat_start + 32, loop_beat_start + 48,
               loop_beat_end, loop_beat_end + 16, loop_beat_end + 32, loop_beat_end + 48]

    return dict(
        tune='bou',
        melody=melody,
        harm_notes=harm_notes,
        bass_notes=bass_notes,
        chords=chords,
        stages=stages,
        tempo_spans=tempo_spans,
        loop_beat_start=loop_beat_start,
        loop_beat_end=loop_beat_end,
        total_beats=beat,
        rolls=rolls,
        risers=risers,
        crashes=crashes,
        pickup_beats=bar_origin,
    )


def build_time_map(score: dict):
    """Sub-beat smooth tempo integrator (1/24 beat steps).

    Constant-tempo peak laps are snapped to an exact integer sample count so lap 1 and lap 2
    align to the exact sample (0.00000 loop residual regardless of BPM).
    """
    DIV = 24
    total_steps = int(round(score['total_beats'] * DIV))
    dt_steps = np.empty(total_steps, dtype=np.float64)
    loop_s = score['loop_beat_start']
    loop_e = score['loop_beat_end']
    loop_len_beats = loop_e - loop_s
    for seg_s, seg_e, b0, b1 in score['tempo_spans']:
        i0 = int(round(seg_s * DIV))
        i1 = int(round(seg_e * DIV))
        if i1 <= i0:
            continue
        if b0 == b1 and seg_s >= loop_s - 1e-6:
            # Snap peak lap to an exact multiple of 1152 samples (one MP3 frame = 26.1 ms, <=0.09 BPM shift)
            # so lap 1 and lap 2 align on both PCM sample grid AND LAME MP3 MDCT frame boundaries!
            lap_samples = round(loop_len_beats * 60.0 / b0 * SR / 1152) * 1152
            dt_steps[i0:i1] = (lap_samples / SR) / (loop_len_beats * DIV)
        else:
            u = (np.arange(i1 - i0) + 0.5) / (i1 - i0)
            su = u * u * (3.0 - 2.0 * u)
            bpms = b0 + (b1 - b0) * su
            dt_steps[i0:i1] = 60.0 / bpms / DIV
    secs = np.concatenate([[0.0], np.cumsum(dt_steps)])

    def sec(b: float) -> float:
        pos = max(0.0, min(b * DIV, total_steps))
        k = int(pos)
        if k >= total_steps:
            return float(secs[-1])
        frac = pos - k
        return float(secs[k] + frac * (secs[k + 1] - secs[k]))

    return sec


# ------------------------------------------------------------------ synthesis primitives
class SynthKit:
    """Warm, phone-friendly synthesisers for M1 (electro-folk), M2 (xaranga brass), M3 (16-bit FM)."""

    def __init__(self, style: str, seed: int = 11):
        self.style = style
        self.rng = np.random.default_rng(seed)
        self.noise = self.rng.standard_normal(SR * 4)
        self._perc_cache: dict[str, np.ndarray] = {}

    def additive(self, f: float, dur: float, tilt: float, bright_decay: float = 0.4,
                 detune: float = 0.0, vib: float = 0.0, fmax: float = 6500.0,
                 odd_boost: float = 1.0, scoop_cents: float = 0.0) -> tuple[np.ndarray, np.ndarray]:
        n = max(16, int(dur * SR))
        t = np.arange(n) / SR
        v = 1.0 + vib * np.sin(2.0 * np.pi * 5.2 * t) * np.clip((t - 0.12) / 0.25, 0.0, 1.0)
        if scoop_cents:
            v = v * (2.0 ** ((scoop_cents * np.exp(-t / 0.022)) / 1200.0))
        ph = 2.0 * np.pi * f * (2.0 ** (detune / 1200.0)) * np.cumsum(v) / SR
        out = np.zeros_like(t)
        for k in range(1, 15):
            if k * f > fmax:
                break
            w = (k ** -tilt) * (odd_boost if k % 2 == 1 else 1.0)
            out += w * np.exp(-t * bright_decay * (k - 1)) * np.sin(k * ph)
        return out, t

    # ---- M1 instruments: warm electro-folk ----
    def m1_lead(self, f: float, dur: float, detune: float = 0.0, vib: float = 0.0) -> np.ndarray:
        """Warm double-reed-inspired folk synth: woody formant warmth, zero gralla harshness."""
        L = dur + 0.09
        w, t = self.additive(f, L, tilt=1.22, bright_decay=0.55, detune=detune, vib=vib,
                             fmax=5400.0, odd_boost=1.18, scoop_cents=-22.0)
        # Gentle warm woodwind formant resonance around 950 Hz & 1750 Hz
        f1 = lfilter(*iirpeak(950.0, 2.0, SR), w)
        f2 = lfilter(*iirpeak(1750.0, 2.8, SR), w)
        body = 0.65 * w + 0.25 * f1 + 0.14 * f2
        # Soft breath chiff at attack
        chiff = bp(self.noise[:len(t)], 1400, 3200) * np.exp(-t / 0.014) * 0.06
        env = adsr(t, L, 0.012, 0.08, sus=0.82, dec=0.22)
        return (body + chiff) * env

    def m1_bass(self, f: float, dur: float) -> np.ndarray:
        """Warm pumping synth bass with strong 2nd/3rd harmonics for phone speakers."""
        L = dur + 0.04
        w, t = self.additive(f, L, tilt=1.35, bright_decay=5.0, fmax=1400.0)
        sub = np.sin(2.0 * np.pi * f * t)
        mid = 0.55 * np.sin(2.0 * np.pi * 2.0 * f * t) + 0.22 * np.sin(2.0 * np.pi * 3.0 * f * t)
        x = 0.55 * sub + 0.45 * w + 0.30 * mid * np.exp(-t / 0.12)
        return x * adsr(t, L, 0.005, 0.035, sus=0.72, dec=0.14)

    def m1_chord(self, f: float, dur: float) -> np.ndarray:
        """Warm electric-piano / house chord stab."""
        L = dur + 0.12
        n = max(16, int(L * SR))
        t = np.arange(n) / SR
        bite = 0.85 * np.exp(-t / 0.08) + 0.15
        x = np.sin(2.0 * np.pi * f * t + bite * np.sin(2.0 * np.pi * f * t))
        return x * adsr(t, L, 0.008, 0.10, sus=0.55, dec=0.18)

    def m1_arp(self, f: float, dur: float = 0.20) -> np.ndarray:
        w, t = self.additive(f, dur, tilt=1.55, bright_decay=9.0, fmax=5500.0)
        return w * np.minimum(1.0, t / 0.004) * np.exp(-t / 0.055)

    # ---- M2 instruments: Xaranga Turbo brass band ----
    def m2_trumpet(self, f: float, dur: float, detune: float = 0.0, vib: float = 0.0) -> np.ndarray:
        """Warm festive trumpet/cornet: lively brass bloom, capped smoothly < 5.2 kHz."""
        L = dur + 0.08
        n = max(16, int(L * SR))
        t = np.arange(n) / SR
        scoop = 1.0 - 0.015 * np.exp(-t / 0.022)
        v = scoop * (1.0 + vib * np.sin(2.0 * np.pi * 5.4 * t) * np.clip((t - 0.14) / 0.22, 0.0, 1.0))
        ph = 2.0 * np.pi * f * (2.0 ** (detune / 1200.0)) * np.cumsum(v) / SR
        # Brass bloom: upper harmonics rise over 25 ms then settle
        tilt = 2.35 - 1.15 * (1.0 - np.exp(-t / 0.025)) * np.exp(-t / 0.35)
        out = np.zeros_like(t)
        for k in range(1, 12):
            if k * f > 5200.0:
                break
            out += np.exp(-tilt * math.log(k)) * np.sin(k * ph)
        # Warm brass bell formant around 1200 Hz
        out = 0.72 * out + 0.28 * lfilter(*iirpeak(1200.0, 2.2, SR), out)
        return out * adsr(t, L, 0.010, 0.065, sus=0.84, dec=0.18)

    def m2_tuba(self, f: float, dur: float) -> np.ndarray:
        """Fat bouncy sousaphone / tuba: huge warm mid-bass presence on phone speakers."""
        L = dur + 0.06
        n = max(16, int(L * SR))
        t = np.arange(n) / SR
        scoop = 1.0 - 0.020 * np.exp(-t / 0.020)
        ph = 2.0 * np.pi * f * np.cumsum(scoop) / SR
        # Rich 2nd/3rd/4th brass partials give genuine tuba warmth
        bloom = 1.0 - 0.55 * np.exp(-t / 0.028)
        out = (np.sin(ph)
               + 0.72 * bloom * np.sin(2.0 * ph)
               + 0.42 * bloom * np.sin(3.0 * ph) * np.exp(-t / 0.28)
               + 0.18 * bloom * np.sin(4.0 * ph) * np.exp(-t / 0.18))
        return out * adsr(t, L, 0.014, 0.055, sus=0.68, dec=0.16)

    def m2_horn_stab(self, f: float, dur: float = 0.24, detune: float = 0.0) -> np.ndarray:
        n = max(16, int(dur * SR))
        t = np.arange(n) / SR
        ph = 2.0 * np.pi * f * (2.0 ** (detune / 1200.0)) * t
        tilt = 2.4 - 1.1 * (1.0 - np.exp(-t / 0.022)) * np.exp(-t / 0.16)
        out = sum(np.exp(-tilt * math.log(k)) * np.sin(k * ph) for k in range(1, 9) if k * f < 4500.0)
        return out * adsr(t, dur, 0.010, 0.07, sus=0.45, dec=0.09)

    def m2_nylon(self, f: float, dur: float = 0.30) -> np.ndarray:
        n = max(16, int(dur * SR))
        t = np.arange(n) / SR
        out = sum(k ** -1.8 * abs(math.sin(math.pi * k * 0.22)) * np.exp(-t * (2.5 + 1.5 * (k - 1)))
                  * np.sin(2.0 * np.pi * f * k * t) for k in range(1, 9) if k * f < 3800.0)
        return out * np.minimum(1.0, t / 0.008) * np.clip((dur - t) / 0.06, 0.0, 1.0)

    # ---- M3 instruments: Warm 16-bit OutRun / FM Arcade ----
    def m3_fm_lead(self, f: float, dur: float, detune: float = 0.0, vib: float = 0.0) -> np.ndarray:
        """Warm 16-bit Sega/DX FM synth-brass lead: snappy attack, pure singing sustain, zero harsh buzz."""
        L = dur + 0.07
        n = max(16, int(L * SR))
        t = np.arange(n) / SR
        f0 = f * (2.0 ** (detune / 1200.0))
        v = 1.0 + vib * np.sin(2.0 * np.pi * 5.8 * t) * np.clip((t - 0.10) / 0.20, 0.0, 1.0)
        ph = 2.0 * np.pi * f0 * np.cumsum(v) / SR
        # 2-op FM with warm decaying brightness (mod ratio 2:1 -> crisp brassy onset -> sweet tone)
        idx = 1.35 * np.exp(-t / 0.075) + 0.42
        mod = idx * np.sin(2.0 * ph) + 0.28 * np.exp(-t / 0.04) * np.sin(ph)
        x = np.sin(ph + mod) + 0.25 * np.sin(2.0 * ph) * np.exp(-t / 0.18)
        x = lp_but(x, 5800.0)
        return x * adsr(t, L, 0.004, 0.055, sus=0.80, dec=0.16)

    def m3_fm_bass(self, f: float, dur: float) -> np.ndarray:
        """Punchy OutRun/16-bit FM slap bass: tight mid-bass growl, crystal clear on phone speakers."""
        L = dur + 0.03
        n = max(16, int(L * SR))
        t = np.arange(n) / SR
        ph = 2.0 * np.pi * f * t
        idx = 2.1 * np.exp(-t / 0.045) + 0.45
        x = np.sin(ph + idx * np.sin(ph)) + 0.38 * np.sin(ph)
        x = lp_but(x, 2200.0)
        return x * adsr(t, L, 0.003, 0.025, sus=0.65, dec=0.09)

    def m3_tri_arp(self, f: float, dur: float = 0.16) -> np.ndarray:
        """Silky 16-bit triangle-bell arpeggio (rounded harmonics, zero NES square buzz)."""
        n = max(16, int(dur * SR))
        t = np.arange(n) / SR
        ph = 2.0 * np.pi * f * t
        # Soft triangle approximation + subtle 2nd harmonic sparkle
        tri = (np.sin(ph) - (1.0 / 9.0) * np.sin(3.0 * ph) + (1.0 / 25.0) * np.sin(5.0 * ph))
        x = tri + 0.18 * np.sin(2.0 * ph) * np.exp(-t / 0.035)
        return x * np.minimum(1.0, t / 0.002) * np.exp(-t / 0.048)

    def m3_fm_stab(self, f: float, dur: float = 0.22) -> np.ndarray:
        n = max(16, int(dur * SR))
        t = np.arange(n) / SR
        ph = 2.0 * np.pi * f * t
        idx = 1.4 * np.exp(-t / 0.06) + 0.35
        x = np.sin(ph + idx * np.sin(2.0 * ph))
        return lp_but(x, 4800.0) * adsr(t, dur, 0.004, 0.06, sus=0.45, dec=0.09)

    # ---- Shared sparkle bell (glockenspiel) ----
    def glock(self, f: float, dur: float = 0.85) -> np.ndarray:
        n = max(16, int(dur * SR))
        t = np.arange(n) / SR
        parts = ((1.0, 1.0, 0.45), (2.76, 0.26, 0.14), (5.40, 0.09, 0.05))
        out = sum(a * np.exp(-t / d) * np.sin(2.0 * np.pi * f * r * t) for r, a, d in parts if f * r < 11000.0)
        return out * np.minimum(1.0, t / 0.002)

    # ---- Style-tailored percussion (with phone-audible kicks + Valls timbal) ----
    def perc(self, kind: str, vel: float = 1.0) -> np.ndarray:
        key = f'{self.style}:{kind}'
        if key not in self._perc_cache:
            t = np.arange(int(1.2 * SR)) / SR
            nz = self.noise[:len(t)]
            if kind == 'kick':
                if self.style == 'm1':
                    # Punchy house kick: sub sweep + rounded mid-bass beater (phone-audible!)
                    f_sub = 48.0 + 115.0 * np.exp(-t / 0.032)
                    sub = np.sin(2.0 * np.pi * np.cumsum(f_sub) / SR) * np.exp(-t / 0.22)
                    f_mid = 195.0 + 130.0 * np.exp(-t / 0.011)
                    ph_m = 2.0 * np.pi * np.cumsum(f_mid) / SR
                    mid = (np.sin(ph_m) + 0.30 * np.sin(2.0 * ph_m)) * np.exp(-t / 0.055)
                    click = lp(nz, 0.45) * np.exp(-t / 0.003)
                    x = (0.78 * sub + 0.52 * mid + 0.22 * click) * np.minimum(1.0, t / 0.0015)
                elif self.style == 'm2':
                    # Acoustic bombo de xaranga: warm resonant drum head + felt mallet thump
                    f_sub = 58.0 + 95.0 * np.exp(-t / 0.042)
                    sub = np.sin(2.0 * np.pi * np.cumsum(f_sub) / SR) * np.exp(-t / 0.26)
                    f_mid = 165.0 + 95.0 * np.exp(-t / 0.018)
                    mid = np.sin(2.0 * np.pi * np.cumsum(f_mid) / SR) * np.exp(-t / 0.085)
                    mallet = bp(nz, 180, 900) * np.exp(-t / 0.015)
                    x = (0.75 * sub + 0.55 * mid + 0.35 * mallet) * np.minimum(1.0, t / 0.0025)
                else:
                    # Crisp 16-bit arcade kick: fast tight pitch drop + snappy beater
                    f_sub = 52.0 + 165.0 * np.exp(-t / 0.022)
                    sub = np.sin(2.0 * np.pi * np.cumsum(f_sub) / SR) * np.exp(-t / 0.17)
                    f_mid = 230.0 + 190.0 * np.exp(-t / 0.009)
                    mid = np.sin(2.0 * np.pi * np.cumsum(f_mid) / SR) * np.exp(-t / 0.042)
                    click = bp(nz, 900, 3500) * np.exp(-t / 0.004)
                    x = (0.72 * sub + 0.56 * mid + 0.28 * click) * np.minimum(1.0, t / 0.001)
            elif kind == 'snare':
                if self.style == 'm2':
                    # Marching snare: crisp wire rattle + tight 210 Hz shell
                    body = np.sin(2.0 * np.pi * 215.0 * t) * np.exp(-t / 0.045)
                    wire = bp(nz, 900, 5800) * np.exp(-t / 0.11)
                    x = 0.85 * (0.48 * body + 0.72 * wire)
                elif self.style == 'm3':
                    # Gated 16-bit retro snare: snappy body + crispy short burst
                    body = np.sin(2.0 * np.pi * 225.0 * t) * np.exp(-t / 0.04)
                    burst = bp(nz, 1100, 6200) * np.minimum(1.0, t / 0.002) * np.clip((0.12 - t) / 0.04, 0.0, 1.0)
                    x = 0.85 * (0.50 * body + 0.70 * burst)
                else:
                    body = np.sin(2.0 * np.pi * 195.0 * t) * np.exp(-t / 0.045)
                    wire = bp(nz, 800, 5200) * np.exp(-t / 0.105)
                    x = 0.82 * (0.52 * body + 0.62 * wire)
            elif kind == 'clap':
                e = sum(np.exp(-np.clip(t - k * 0.009, 0.0, None) / 0.011) * (t >= k * 0.009) for k in range(3))
                x = 0.52 * bp(nz, 850, 3800) * (e + 0.65 * np.exp(-t / 0.085))
            elif kind == 'hat':
                x = 0.28 * bp(nz, 4500, 12000) * np.exp(-t / 0.026)
            elif kind == 'ohat':
                x = 0.24 * bp(nz, 4000, 11800) * np.exp(-t / 0.13)
            elif kind == 'shaker':
                x = 0.25 * bp(nz, 3400, 10500) * np.minimum(1.0, t / 0.007) * np.exp(-t / 0.032)
            elif kind == 'tamb':
                ring = sum(np.sin(2.0 * np.pi * fq * t) for fq in (6200.0, 8100.0, 9800.0))
                x = 0.20 * (bp(nz, 4000, 11500) + 0.22 * ring * nz) * np.exp(-t / 0.065)
            elif kind == 'cowbell':
                x = 0.20 * (np.sin(2.0 * np.pi * 587.0 * t) + 0.68 * np.sin(2.0 * np.pi * 845.0 * t)) * (
                    0.55 * np.exp(-t / 0.012) + 0.45 * np.exp(-t / 0.095))
            elif kind == 'crash':
                x = 0.30 * bp(nz, 2800, 11500) * np.exp(-t / 0.65) * np.minimum(1.0, t / 0.005)
            elif kind == 'tim':
                # Dry Valls timbal: unmistakable Catalan festa drum!
                f = 155.0 + 95.0 * np.exp(-t / 0.028)
                x = (0.85 * np.sin(2.0 * np.pi * np.cumsum(f) / SR) * np.exp(-t / 0.11)
                     + 0.28 * bp(nz, 700, 3200) * np.exp(-t / 0.018))
            elif kind == 'don':
                f = 74.0 + 72.0 * np.exp(-t / 0.045)
                x = (0.90 * np.sin(2.0 * np.pi * np.cumsum(f) / SR) * np.exp(-t / 0.25)
                     + 0.30 * lp(nz, 0.78) * np.exp(-t / 0.025))
            elif kind == 'ka':
                x = 0.42 * (np.sin(2.0 * np.pi * 840.0 * t) * np.exp(-t / 0.016)
                            + 0.45 * bp(nz, 1000, 4200) * np.exp(-t / 0.011))
            elif kind.startswith('tom'):
                f_base = {'tom_hi': 240.0, 'tom_mid': 175.0, 'tom_lo': 125.0}[kind]
                f = f_base * (1.0 + 0.55 * np.exp(-t / 0.025))
                x = 0.78 * np.sin(2.0 * np.pi * np.cumsum(f) / SR) * np.exp(-t / 0.14)
            else:
                raise ValueError(f'Unknown perc kind: {kind}')
            self._perc_cache[key] = x
        return vel * self._perc_cache[key]

    def riser(self, seconds: float) -> np.ndarray:
        """Filtered white-noise tension sweep into a major arrival, cut cleanly on downbeat."""
        n = max(32, int(seconds * SR))
        t = np.arange(n) / SR
        nz = np.resize(self.noise, n)
        # Rising band brightness via crossfading low and high bands
        lo = bp(nz, 300, 1400)
        hi = bp(nz, 1200, 5200)
        u = t / max(t[-1], 1e-4)
        env = (u ** 2.4) * np.clip((seconds - t) / 0.012, 0.0, 1.0)
        return 0.28 * ((1.0 - u) * lo + u * hi) * env


# ------------------------------------------------------------------ arrangement + render
STAGE_ENERGY = {
    'PICKUP': 0.55,
    'S1': 0.62,
    'S1b': 0.72,
    'S2': 0.80,
    'S3a': 0.90,
    'S3b': 0.96,
    'S3c': 1.02,
    'S3d': 1.08,
    'P1': 1.14,
    'P2': 1.18,
    'P3': 1.14,
    'P4': 1.20,
}

# Rhythm patterns per stage (16 steps = 1 four-beat measure)
DRUM_PATTERNS = {
    'm1': {  # Electro-Folk House: timbal leads S1, house kick locks in S2, full club-festa peak!
        'S1':  dict(tim='x.....x.x.......', ka='....o.......o...', shaker='o.o.o.o.o.o.o.o.'),
        'S1b': dict(tim='x.....x.x..o....', ka='....o.......o.o.', shaker='oxoooxoooxoooxoo', ohat='..o...o...o...o.'),
        'S2':  dict(kick='x...x...x...x...', clap='....o.......o...', ohat='..x...x...x...x.', tim='x.....x.x.......', shaker='oxoooxoooxoooxoo'),
        'S3a': dict(kick='x...x...x...x...', snare='....o.......o...', clap='....x.......x...', ohat='..x...x...x...x.', hat='o.o.o.o.o.o.o.o.', tim='x..o....x..o....'),
        'S3b': dict(kick='x...x...x...x...', snare='....x.......x...', clap='....x.......x...', ohat='..x...x...x...x.', hat='oooooooooooooooo', tim='x..x....x..x....', tamb='....x.......x...'),
        'S3c': dict(kick='x...x...x...x...', snare='....x.......x...', clap='....x.......x...', ohat='..x...x...x...x.', hat='xoxoxoxoxoxoxoxo', tim='x..x..o.x..x....', tamb='..x...x...x...x.'),
        'S3d': dict(kick='x...x...x...x...', snare='....x.......x...', clap='....x.......x...', ohat='..x...x...x...x.', hat='xoxoxoxoxoxoxoxo', tim='x..x..x.x..x..x.', tamb='..x...x...x...x.'),
        'P1':  dict(kick='x...x...x...x...', snare='....x.......x...', clap='....x.......x...', ohat='..x...x...x...x.', hat='xoxoxoxoxoxoxoxo', tim='x..x..x.x..x....', tamb='..x...x...x...x.', don='x.......x.......'),
        'P2':  dict(kick='x...x...x...x.o.', snare='....x.......x...', clap='....x.......x...', ohat='..x...x...x...x.', hat='xoxoxoxoxoxoxoxo', tim='x..x..x.x..x..o.', tamb='..x...x...x...x.', cowbell='..o...o...o...o.'),
        'P3':  dict(kick='x...x...x...x...', snare='....x.......x...', clap='....x.......x...', ohat='..x...x...x...x.', hat='oooooooooooooooo', tim='x..x....x..x....', tamb='..x...x...x...x.'),
        'P4':  dict(kick='x...x...x...x.o.', snare='....x.......x...', clap='....x.......x...', ohat='..x...x...x...x.', hat='xoxoxoxoxoxoxoxo', tim='x.o.x.o.x.o.x.o.', tamb='..x...x...x...x.', cowbell='x.o.x.o.x.o.x.o.', don='x.....x.x.......'),
    },
    'm2': {  # Xaranga Turbo: street marching cadence -> bombo & snare -> full cercavila frenzy!
        'S1':  dict(tim='x.......x..o....', snare='....o.......o...', ka='........o.......', shaker='o...o...o...o...'),
        'S1b': dict(kick='x.......x.......', tim='x.....o.x..o....', snare='....o.......o.o.', shaker='o.o.o.o.o.o.o.o.'),
        'S2':  dict(kick='x.......x...x...', snare='....x..o....x...', clap='....x.......x...', tim='x.....x.x.......', hat='..o...o...o...o.', shaker='oxoooxoooxoooxoo'),
        'S3a': dict(kick='x...x...x...x...', snare='....x..o....x..o', clap='....x.......x...', ohat='..x...x...x...x.', tim='x..x....x..x....', tamb='....x.......x...'),
        'S3b': dict(kick='x...x...x...x...', snare='....x..o....x.ox', clap='....x.......x...', ohat='..x...x...x...x.', tim='x..x..o.x..x....', tamb='..x...x...x...x.'),
        'S3c': dict(kick='x...x...x...x.o.', snare='..o.x..o..o.x..o', clap='....x.......x...', ohat='..x...x...x...x.', tim='x..x..x.x..x....', tamb='..x...x...x...x.', don='x.......x.......'),
        'S3d': dict(kick='x...x...x...x.o.', snare='..o.x..o..o.x.ox', clap='....x.......x...', ohat='..x...x...x...x.', tim='x..x..x.x..x..x.', tamb='..x...x...x...x.', don='x.....x.x.......'),
        'P1':  dict(kick='x...x...x...x.o.', snare='..o.x..o..o.x..o', clap='....x.......x...', ohat='..x...x...x...x.', tim='x..x..x.x..x..o.', tamb='..x...x...x...x.', don='x.......x.......'),
        'P2':  dict(kick='x...x...x...x.o.', snare='..o.x..o..o.x.ox', clap='....x.......x...', ohat='..x...x...x...x.', tim='x.o.x.o.x.o.x.o.', tamb='..x...x...x...x.', cowbell='..x...x...x...x.', don='x.....x.x.......'),
        'P3':  dict(kick='x...x...x...x...', snare='....x..o....x..o', clap='....x.......x...', ohat='..x...x...x...x.', tim='x..x....x..x....', tamb='..x...x...x...x.'),
        'P4':  dict(kick='x...x...x...x.x.', snare='..o.x.oo..o.x.ox', clap='x...x...x...x...', ohat='..x...x...x...x.', tim='x.o.x.o.x.o.x.o.', tamb='..x...x...x...x.', cowbell='x.o.x.o.x.o.x.o.', don='x..x..x.x..x....'),
    },
    'm3': {  # Arcade 16-bit OutRun: tight retro drums + crisp 16ths + timbal heritage accents!
        'S1':  dict(tim='x.......x.......', hat='x.o.x.o.x.o.x.o.', ka='....o.......o...'),
        'S1b': dict(kick='x.......x.......', snare='....o.......o...', hat='x.o.x.o.x.o.x.o.', tim='x.....o.x.......'),
        'S2':  dict(kick='x.......x.x.....', snare='....x.......x...', hat='xoxoxoxoxoxoxoxo', ohat='..o...o...o...o.', tim='x.....o.x.......'),
        'S3a': dict(kick='x...x...x...x...', snare='....x.......x...', hat='xoxoxoxoxoxoxoxo', ohat='..x...x...x...x.', tim='x..o....x..o....'),
        'S3b': dict(kick='x...x...x.o.x...', snare='....x.......x...', clap='....o.......o...', hat='xoxoxoxoxoxoxoxo', ohat='..x...x...x...x.', tim='x..x....x..x....'),
        'S3c': dict(kick='x...x...x.o.x...', snare='....x.......x...', clap='....x.......x...', hat='xoxoxoxoxoxoxoxo', ohat='..x...x...x...x.', tim='x..x..o.x..x....', tamb='..o...o...o...o.'),
        'S3d': dict(kick='x...x...x.o.x.o.', snare='....x.......x...', clap='....x.......x...', hat='xoxoxoxoxoxoxoxo', ohat='..x...x...x...x.', tim='x..x..x.x..x..x.', tamb='..x...x...x...x.'),
        'P1':  dict(kick='x...x...x.o.x...', snare='....x.......x...', clap='....x.......x...', hat='xoxoxoxoxoxoxoxo', ohat='..x...x...x...x.', tim='x..x..o.x..x....', tamb='..x...x...x...x.'),
        'P2':  dict(kick='x...x...x.o.x.o.', snare='....x.......x...', clap='....x.......x...', hat='xoxoxoxoxoxoxoxo', ohat='..x...x...x...x.', tim='x..x..x.x..x..o.', tamb='..x...x...x...x.', cowbell='..o...o...o...o.'),
        'P3':  dict(kick='x...x...x...x...', snare='....x.......x...', clap='....x.......x...', hat='xoxoxoxoxoxoxoxo', ohat='..x...x...x...x.', tim='x..o....x..o....'),
        'P4':  dict(kick='x...x.o.x.o.x.o.', snare='....x.......x...', clap='....x.......x...', hat='xoxoxoxoxoxoxoxo', ohat='..x...x...x...x.', tim='x.o.x.o.x.o.x.o.', tamb='..x...x...x...x.', cowbell='x.o.x.o.x.o.x.o.'),
    },
}

BASS_PATTERNS = {
    'm1': {  # (step, len_steps, interval_semitones)
        'S1':  [(0, 4, 0), (8, 4, 7)],
        'S1b': [(0, 3, 0), (6, 2, 0), (8, 3, 7), (14, 2, 12)],
        'S2':  [(0, 3, 0), (6, 2, 12), (8, 3, 0), (14, 2, 7)],
        'S3a': [(2, 2, 0), (6, 2, 12), (10, 2, 0), (14, 2, 12)],  # offbeat house bounce!
        'S3b': [(0, 2, 0), (2, 2, 12), (6, 2, 12), (8, 2, 0), (10, 2, 12), (14, 2, 7)],
        'S3c': [(i * 2, 2, 12 * (i % 2)) for i in range(8)],
        'S3d': [(i * 2, 2, 12 * (i % 2)) for i in range(8)],
        'P1':  [(i * 2, 2, 12 * (i % 2)) for i in range(8)],
        'P2':  [(i * 2, 2, 12 * (i % 2)) for i in range(8)],
        'P3':  [(2, 2, 0), (4, 2, 12), (6, 2, 0), (10, 2, 0), (12, 2, 12), (14, 2, 7)],
        'P4':  [(i * 2, 2, 12 * (i % 2)) for i in range(8)],
    },
    'm2': {  # Tuba oom-pah -> driving festa bounce
        'S1':  [(0, 4, 0), (8, 4, 7)],
        'S1b': [(0, 4, 0), (8, 4, 7)],
        'S2':  [(0, 3, 0), (6, 2, 7), (8, 3, 0), (14, 2, 7)],
        'S3a': [(0, 3, 0), (4, 2, 7), (8, 3, 0), (12, 2, 7), (14, 2, 12)],
        'S3b': [(0, 2, 0), (4, 2, 7), (6, 2, 12), (8, 2, 0), (12, 2, 7), (14, 2, 12)],
        'S3c': [(i * 2, 2, (0, 12, 7, 12)[i % 4]) for i in range(8)],
        'S3d': [(i * 2, 2, (0, 12, 7, 12)[i % 4]) for i in range(8)],
        'P1':  [(i * 2, 2, (0, 12, 7, 12)[i % 4]) for i in range(8)],
        'P2':  [(i * 2, 2, (0, 12, 7, 12)[i % 4]) for i in range(8)],
        'P3':  [(0, 3, 0), (4, 2, 7), (8, 3, 0), (12, 2, 7), (14, 2, 12)],
        'P4':  [(i * 2, 2, (0, 12, 7, 12)[i % 4]) for i in range(8)],
    },
    'm3': {  # OutRun / 16-bit FM octave driving bass
        'S1':  [(0, 3, 0), (8, 3, 0), (14, 2, 7)],
        'S1b': [(0, 2, 0), (4, 2, 12), (8, 2, 0), (12, 2, 7)],
        'S2':  [(0, 2, 0), (2, 2, 12), (6, 2, 0), (8, 2, 0), (10, 2, 12), (14, 2, 7)],
        'S3a': [(i * 2, 2, 12 * (i % 2)) for i in range(8)],
        'S3b': [(i * 2, 2, 12 * (i % 2)) for i in range(8)],
        'S3c': [(i * 2, 2, 12 * (i % 2)) for i in range(8)],
        'S3d': [(i * 2, 2, 12 * (i % 2)) for i in range(8)],
        'P1':  [(i * 2, 2, 12 * (i % 2)) for i in range(8)],
        'P2':  [(i * 2, 2, 12 * (i % 2)) for i in range(8)],
        'P3':  [(i * 2, 2, 12 * (i % 2)) for i in range(8)],
        'P4':  [(i * 2, 2, 12 * (i % 2)) for i in range(8)],
    },
}


def render_track(style: str, tune: str) -> dict:
    # Tempo settings per (style, tune)
    TEMPOS = {
        ('m1', 'mulassa'): (144.0, 168.0),
        ('m1', 'bou'):     (130.0, 156.0),
        ('m2', 'mulassa'): (146.0, 170.0),
        ('m2', 'bou'):     (132.0, 158.0),
        ('m3', 'mulassa'): (150.0, 174.0),
        ('m3', 'bou'):     (134.0, 162.0),
    }
    start_bpm, peak_bpm = TEMPOS[(style, tune)]
    score = build_mulassa_score(peak_bpm, start_bpm) if tune == 'mulassa' else build_bou_score(peak_bpm, start_bpm)
    sec = build_time_map(score)
    span = lambda b0, db: sec(b0 + db) - sec(b0)

    chord_at = lambda b: next(c for s, e, c in reversed(score['chords']) if s <= b + 1e-6)
    stage_at = lambda b: next(st for s, e, st in reversed(score['stages']) if s <= b + 1e-6)

    total_sec = sec(score['total_beats'])
    N = int(round((total_sec + 3.0) * SR))
    STEMS = ('lead', 'harm', 'chord', 'arp', 'bell', 'bass', 'drums', 'perc', 'fx')
    stem = {k: np.zeros((N, 2), dtype=np.float64) for k in STEMS}
    kit = SynthKit(style, seed={'m1': 11, 'm2': 23, 'm3': 37}[style])

    # 1) Lead melody (authentic score notes)
    for b, d, m, is_ch in score['melody']:
        st = stage_at(b)
        en = STAGE_ENERGY.get(st, 1.0)
        dur = max(0.04, span(b, d) - 0.014)
        vib = 0.0042 if d >= 1.5 else 0.0
        amp = (0.35 if is_ch else 1.0) * (0.72 + 0.28 * min(1.0, (en - 0.55) / 0.65))
        # Single center voice in S1/S1b; lush narrow stereo double from S2 onward
        layers = ((0.0, 0.0, 1.0),) if st in ('S1', 'S1b', 'PICKUP') else (
            (0.0, 0.0, 0.88), (6.0, -0.28, 0.28), (-6.0, 0.28, 0.28)
        )
        for det, pan, g in layers:
            if style == 'm1':
                w = kit.m1_lead(hz(m), dur, det, vib)
            elif style == 'm2':
                w = kit.m2_trumpet(hz(m), dur, det, vib)
            else:
                w = kit.m3_fm_lead(hz(m), dur, det, vib)
            put(stem['lead'], sec(b), w * amp * g, pan)

        # Octave sparkle / bell doubling enters in S3b..Peak
        bell_g = {'S3b': 0.35, 'S3c': 0.55, 'S3d': 0.75, 'P1': 0.85, 'P2': 1.0, 'P3': 0.65, 'P4': 1.05}.get(st, 0.0)
        if bell_g > 0 and not is_ch and (d >= 0.45 or st in ('P2', 'P4')):
            # Cap pitch so bell never gets painfully high (> C7 = MIDI 96)
            bm = m + 12 if m + 12 <= 93 else m
            put(stem['bell'], sec(b), kit.glock(hz(bm), 0.70) * bell_g, 0.20)

    # 2) Real Gralla II harmony for Bou (kept gently underneath the lead, Marc's rule!)
    for b, d, m, is_ch in score['harm_notes']:
        st = stage_at(b)
        hg = {'S1': 0.0, 'S1b': 0.22, 'S2': 0.32, 'S3a': 0.38, 'S3b': 0.42, 'S3d': 0.45,
              'P1': 0.48, 'P2': 0.52, 'P3': 0.48, 'P4': 0.55}.get(st, 0.0)
        if hg <= 0:
            continue
        dur = max(0.04, span(b, d) - 0.015)
        if style == 'm1':
            w = kit.m1_lead(hz(m), dur, 0.0, 0.0)
        elif style == 'm2':
            w = kit.m2_trumpet(hz(m), dur, 0.0, 0.0)
        else:
            w = kit.m3_fm_lead(hz(m), dur, 0.0, 0.0)
        put(stem['harm'], sec(b), w * hg * (0.4 if is_ch else 1.0), -0.22)

    # 3) Measure-by-measure backing: bass, chords, arps, drums & fills
    origin = score['pickup_beats']
    # Short drum pickup before bar 1 on Bou (beats 0..2) and Mulassa (beats 0..4 already have G4 G4)
    if tune == 'bou':
        put(stem['perc'], sec(0.0), kit.perc('tim', 0.65), -0.1)
        put(stem['perc'], sec(1.0), kit.perc('tim', 0.80), -0.1)
        put(stem['perc'], sec(1.5), kit.perc('tim', 0.90), -0.1)
    else:
        # Mulassa beat 0..4 has G4 G4 pickup: add two warm timbal pulses underneath
        put(stem['perc'], sec(0.0), kit.perc('tim', 0.60), -0.1)
        put(stem['perc'], sec(2.0), kit.perc('tim', 0.75), -0.1)
        put(stem['perc'], sec(3.0), kit.perc('ka', 0.50), 0.2)
        put(stem['perc'], sec(3.5), kit.perc('tim', 0.80), -0.1)

    kick_times = []
    measure_idx = 0
    b0 = origin
    roll_set = {(round(rb, 2), round(rl, 2)) for rb, rl in score['rolls']}

    while b0 < score['total_beats'] - 1e-6:
        st = stage_at(b0 + 0.01)
        en = STAGE_ENERGY.get(st, 1.0)
        pat = DRUM_PATTERNS[style].get(st, {})

        # Check if this measure has an explicit roll (e.g., Mulassa bar 16 beats 64..67, Bou bar 63/87 beats +2..+4)
        in_roll_window = None
        for rb, rl in score['rolls']:
            if b0 - 1e-3 <= rb < b0 + 4.0 - 1e-3:
                in_roll_window = (rb, rl)
                break

        # Is this a phrase-end measure (every 4th measure from S2 onward) -> add energetic 1-beat fill!
        is_phrase_end = (st not in ('S1', 'S1b', 'PICKUP')) and ((measure_idx % 4) == 3)
        is_pre_peak_bar = abs((b0 + 4.0) - score['loop_beat_start']) < 1e-3 or abs((b0 + 4.0) - score['loop_beat_end']) < 1e-3 or abs((b0 + 4.0) - score['total_beats']) < 1e-3

        # Drums & percussion
        for inst, steps in pat.items():
            bus = 'perc' if inst in ('tim', 'don', 'ka', 'shaker', 'tamb', 'cowbell') else 'drums'
            pan = {'kick': 0.0, 'snare': 0.05, 'clap': -0.12, 'hat': 0.25, 'ohat': 0.28,
                   'shaker': 0.32, 'tamb': -0.30, 'cowbell': -0.22, 'tim': -0.14, 'don': -0.10, 'ka': 0.22}.get(inst, 0.0)
            for i, ch in enumerate(steps):
                if ch == '.':
                    continue
                bt = b0 + i / 4.0
                if bt >= score['total_beats'] - 1e-6:
                    continue
                # Clear final beat for phrase-end fill or explicit roll
                if in_roll_window and in_roll_window[0] <= bt < in_roll_window[0] + in_roll_window[1]:
                    continue
                if is_phrase_end and i >= 12 and inst in ('kick', 'snare', 'clap', 'tim'):
                    continue
                vel = (1.0 if ch == 'x' else 0.56) * (0.72 + 0.38 * max(0.0, en - 0.55))
                if inst == 'kick':
                    kick_times.append(sec(bt))
                put(stem[bus], sec(bt), kit.perc(inst, vel), pan)

        # Phrase-end mini-fill (beats 3..4 of every 4th measure from S2 onward, if not overridden by longer roll)
        if is_phrase_end and not in_roll_window:
            if style == 'm3':
                # Classic 16-bit descending arcade tom fill!
                for k, (off, tk) in enumerate(((3.0, 'tom_hi'), (3.25, 'tom_hi'), (3.5, 'tom_mid'), (3.75, 'tom_lo'))):
                    put(stem['drums'], sec(b0 + off), kit.perc(tk, 0.72 + 0.08 * k), -0.25 + 0.16 * k)
            else:
                for k, off in enumerate((3.0, 3.25, 3.5, 3.75)):
                    put(stem['drums'], sec(b0 + off), kit.perc('snare', (0.48 + 0.15 * k) * en), 0.05)
                put(stem['perc'], sec(b0 + 3.0), kit.perc('tim', 0.75 * en), -0.14)
                put(stem['perc'], sec(b0 + 3.5), kit.perc('tim', 0.92 * en), -0.14)
            if is_pre_peak_bar:
                # Extra punchy kick buildup on beats 3 & 3.5 into the Peak arrival!
                for off in (3.0, 3.5):
                    put(stem['drums'], sec(b0 + off), kit.perc('kick', 0.95), 0.0)

        # Bass line
        bpat = BASS_PATTERNS[style].get(st, [])
        bass_gain = 0.68 + 0.42 * max(0.0, en - 0.55)
        for step, ln, iv in bpat:
            bt = b0 + step / 4.0
            if bt >= score['total_beats'] - 1e-6:
                continue
            if in_roll_window and in_roll_window[0] <= bt < in_roll_window[0] + in_roll_window[1]:
                continue
            c = chord_at(bt)
            root = bass_root(c, low=36)
            m_note = root + iv
            dur = max(0.05, span(bt, ln / 4.0) - 0.015)
            if style == 'm1':
                w = kit.m1_bass(hz(m_note), dur)
            elif style == 'm2':
                w = kit.m2_tuba(hz(m_note), dur)
            else:
                w = kit.m3_fm_bass(hz(m_note), dur)
            put(stem['bass'], sec(bt), w * bass_gain, 0.0)

        # Chord stabs / harmony bed
        chord_g = {'S1': 0.0, 'S1b': 0.30, 'S2': 0.52, 'S3a': 0.72, 'S3b': 0.85,
                   'S3c': 0.95, 'S3d': 1.0, 'P1': 1.05, 'P2': 1.10, 'P3': 0.92, 'P4': 1.12}.get(st, 0.0)
        if chord_g > 0:
            stab_steps = [4, 12] if st in ('S1b', 'S2') else [2, 6, 10, 14]
            for step in stab_steps:
                bt = b0 + step / 4.0
                if bt >= score['total_beats'] - 1e-6:
                    continue
                if in_roll_window and in_roll_window[0] <= bt < in_roll_window[0] + in_roll_window[1]:
                    continue
                c = chord_at(bt)
                notes = voicing(c, 57)
                for idx_n, mn in enumerate(notes):
                    pan_n = (-0.28, 0.0, 0.28, -0.15)[idx_n % 4]
                    if style == 'm1':
                        w = kit.m1_chord(hz(mn), span(bt, 0.55))
                        put(stem['chord'], sec(bt), w * chord_g * 0.45, pan_n)
                    elif style == 'm2':
                        w = kit.m2_horn_stab(hz(mn), 0.22, -4 if idx_n % 2 else 4)
                        put(stem['chord'], sec(bt), w * chord_g * 0.45, pan_n)
                        # Acoustic guitar upstroke on beats 2 & 4
                        if step in (4, 12, 2, 10):
                            put(stem['chord'], sec(bt) + 0.008 * idx_n, kit.m2_nylon(hz(mn + 12), 0.24) * chord_g * 0.26, -pan_n)
                    else:
                        w = kit.m3_fm_stab(hz(mn), 0.20)
                        put(stem['chord'], sec(bt), w * chord_g * 0.40, pan_n)

        # Arpeggios (M1 glass plucks in S3b..P4; M3 signature 16th triangle arps from S2..P4; M2 subtle upper brass sparkle only in P2/P4)
        arp_g = 0.0
        if style == 'm3':
            arp_g = {'S2': 0.35, 'S3a': 0.55, 'S3b': 0.72, 'S3c': 0.85, 'S3d': 0.95,
                     'P1': 1.0, 'P2': 1.08, 'P3': 0.85, 'P4': 1.12}.get(st, 0.0)
        elif style == 'm1':
            arp_g = {'S3b': 0.45, 'S3c': 0.68, 'S3d': 0.82, 'P1': 0.90, 'P2': 1.0, 'P3': 0.75, 'P4': 1.05}.get(st, 0.0)
        if arp_g > 0:
            for i in range(16):
                bt = b0 + i / 4.0
                if bt >= score['total_beats'] - 1e-6:
                    continue
                if in_roll_window and in_roll_window[0] <= bt < in_roll_window[0] + in_roll_window[1]:
                    continue
                tones = CHORDS[chord_at(bt)]
                pat_i = (0, 1, 2, 3, 2, 1, 2, 1)[i % 8]  # divides 16 cleanly so peak loop phase repeats identically
                mn = 60 + tones[pat_i % len(tones)] + 12 * (pat_i // len(tones))
                if mn < 64:
                    mn += 12
                w = kit.m3_tri_arp(hz(mn), 0.15) if style == 'm3' else kit.m1_arp(hz(mn), 0.18)
                put(stem['arp'], sec(bt), w * arp_g * 0.42, -0.32 if i % 2 else 0.32)

        b0 += 4.0
        measure_idx += 1

    # Explicit rolls, risers, and crashes
    for rb, rl in score['rolls']:
        n_sn = int(round(rl * 4))
        for i in range(n_sn):
            v = 0.35 + 0.65 * (i / max(1, n_sn - 1))
            put(stem['drums'], sec(rb + i / 4.0), kit.perc('snare', v * 0.95), 0.05)
            if i % 2 == 0:
                put(stem['perc'], sec(rb + i / 4.0), kit.perc('tim', v * 0.95), -0.14)
        put(stem['fx'], sec(rb), kit.riser(span(rb, rl)) * 0.85, 0.0)

    for rb, rl in score['risers']:
        put(stem['fx'], sec(rb), kit.riser(span(rb, rl)) * (1.05 if style == 'm1' else 0.72), 0.0)

    for cb in score['crashes']:
        if cb < score['total_beats'] - 1e-6:
            st = stage_at(cb + 0.01)
            cg = 0.65 if st in ('S1', 'S1b', 'S2') else 0.92
            put(stem['drums'], sec(cb), kit.perc('crash', cg), -0.20)

    # Sidechain pumping on M1 (bass + chords breathe with the house kick!)
    if style == 'm1' and kick_times:
        duck = np.ones(N, dtype=np.float64)
        dn = int(0.22 * SR)
        curve = 1.0 - 0.38 * np.exp(-np.arange(dn) / SR / 0.065)
        for kt in kick_times:
            i = int(round(kt * SR))
            n = min(dn, N - i)
            if n > 0:
                duck[i:i + n] = np.minimum(duck[i:i + n], curve[:n])
        stem['bass'] *= duck[:, None]
        stem['chord'] *= duck[:, None]

    # Style-specific mix balances (calibrated so melody always leads clearly, bass & kick punch on phones)
    GAINS = {
        'm1': dict(lead=0.40, harm=0.14, chord=0.16, arp=0.15, bell=0.09, bass=0.28, drums=0.48, perc=0.40, fx=0.22),
        'm2': dict(lead=0.47, harm=0.16, chord=0.18, arp=0.00, bell=0.11, bass=0.19, drums=0.42, perc=0.46, fx=0.16),
        'm3': dict(lead=0.36, harm=0.14, chord=0.15, arp=0.19, bell=0.08, bass=0.27, drums=0.46, perc=0.34, fx=0.18),
    }[style]

    dry = sum(stem[k] * g for k, g in GAINS.items())

    # Tight, warm room reverb (shorter on M3 arcade, airier on M1/M2, zero muddy boom)
    ir_len = 0.75 if style == 'm3' else 1.15
    ir_dec = 0.16 if style == 'm3' else 0.26
    it = np.arange(int(ir_len * SR)) / SR
    rng_ir = np.random.default_rng(101)
    ir = np.stack([bp(rng_ir.standard_normal(len(it)), 280, 5400) * np.exp(-it / ir_dec) for _ in range(2)], 1)
    ir[:int(0.015 * SR)] = 0.0
    ir /= np.sqrt(np.sum(ir ** 2, axis=0)) * 5.5

    send = (stem['lead'] * 0.28 + stem['harm'] * 0.10 + stem['chord'] * 0.14
            + stem['arp'] * 0.12 + stem['bell'] * 0.18 + stem['drums'] * 0.08 + stem['perc'] * 0.06)
    wet = np.stack([fftconvolve(send[:, c], ir[:, c])[:N] for c in range(2)], 1)
    wet_amt = 0.28 if style == 'm3' else 0.42
    raw_mix = dry + wet * wet_amt

    # Mobile-friendly master tonal polish: clean sub rumble < 42 Hz, crisp warm highs < 13.5 kHz
    for c in range(2):
        raw_mix[:, c] = hp(raw_mix[:, c], 42.0)
        raw_mix[:, c] = lp_but(raw_mix[:, c], 13500.0)

    # ------------------------------------------------------------------ exact seamless loop assembly
    # raw_mix contains [build (0..N_start), peak_lap1 (N_start..N_end), peak_lap2 (N_end..N_end+L)]
    n_start = int(round(sec(score['loop_beat_start']) * SR))
    n_end = int(round(sec(score['loop_beat_end']) * SR))
    L_samp = n_end - n_start
    assert n_end + L_samp <= len(raw_mix), 'buffer too short for 2nd peak lap'

    # peak_steady is lap 2: already carries lap 1's identical reverb tail across its start,
    # so peak_steady[-1] flows sample-accurately into peak_steady[0]!
    peak_steady = raw_mix[n_end:n_end + L_samp].copy()

    # Build ends cleanly into peak_steady[0] via a 40 ms equal-power blend right before n_start
    # matching lap 1's end (also matches the pre-downbeat MP3 MDCT frame!).
    build_seg = raw_mix[:n_start].copy()
    xf = int(0.040 * SR)
    w_fade = np.linspace(0.0, 1.0, xf)[:, None]
    build_seg[-xf:] = build_seg[-xf:] * (1.0 - w_fade) + raw_mix[n_end - xf:n_end] * w_fade

    # Concatenate: build + steady peak loop + 1.0 s continuation past loopEnd
    tail_n = SR
    assembled = np.concatenate([build_seg, peak_steady, peak_steady[:tail_n]], axis=0)

    # Gentle fade-in (12 ms) at t=0 to guarantee zero click on start
    fin = int(0.012 * SR)
    assembled[:fin] *= np.linspace(0.0, 1.0, fin)[:, None]

    # Master dynamics: normalize peak-region RMS so peak sits punchy and consistent (~-13 LUFS)
    # while leaving the Stage 1 opening naturally ~5-6 dB quieter (a genuine crescendo!)
    peak_rms = float(np.sqrt(np.mean(assembled[n_start:n_end] ** 2)))
    target_peak_rms = 0.185  # ~ -14.7 dBFS RMS -> ~ -13.0 LUFS integrated across all 6 tracks
    assembled *= target_peak_rms / max(peak_rms, 1e-9)

    # Soft musical saturation + strict ceiling <= 0.79 (keeps MP3 true peak safely below -1.5 dBFS)
    assembled = np.tanh(assembled * 1.30) / math.tanh(1.30)
    max_pk = float(np.max(np.abs(assembled)))
    if max_pk > 0.79:
        assembled *= 0.79 / max_pk

    # Verify BOTH seams (true splice residual vs natural downbeat slope)
    # Because build_seg[-1] blends cleanly into raw_mix[n_end - 1] (the exact sample preceding peak_steady[0]),
    # the true splice error at the loop wrap is how closely lap 2's end matches lap 1's end right before n_start.
    entrance_step = float(np.max(np.abs(assembled[n_start - 1] - assembled[n_start])))
    loop_step = float(np.max(np.abs(assembled[n_end - 1] - assembled[n_start])))
    loop_residual = float(np.max(np.abs(assembled[n_end - 1] - assembled[n_start - 1])))
    assert loop_residual < 0.008, f'loop seam residual too large: {loop_residual}'

    # Write WAV -> encode MP3 via ffmpeg (writes standard LAME Xing/Info gapless headers!)
    OUT_DIR.mkdir(parents=True, exist_ok=True)
    mp3_path = OUT_DIR / f'lane-{style}-{tune}.mp3'
    with tempfile.TemporaryDirectory(prefix='lane-audio-') as td:
        wav_path = Path(td) / 'out.wav'
        dec_path = Path(td) / 'dec.wav'
        sf.write(wav_path, assembled.astype(np.float32), SR, subtype='PCM_24')
        subprocess.run([
            'ffmpeg', '-hide_banner', '-loglevel', 'error', '-y',
            '-i', str(wav_path), '-c:a', 'libmp3lame', '-b:a', BITRATE,
            '-joint_stereo', '1', str(mp3_path),
        ], check=True)
        # Decode back to verify MP3 peak, duration, LUFS, and spectral balance
        subprocess.run([
            'ffmpeg', '-hide_banner', '-loglevel', 'error', '-y',
            '-i', str(mp3_path), str(dec_path),
        ], check=True)
        dec, dec_sr = sf.read(dec_path, dtype='float32')
        assert dec_sr == SR

        # Measure EBU R128 integrated loudness and true peak via ffmpeg
        eb = subprocess.run([
            'ffmpeg', '-hide_banner', '-nostats', '-i', str(mp3_path),
            '-af', 'ebur128=peak=true', '-f', 'null', '-',
        ], capture_output=True, text=True, check=True)

    lufs, true_peak_db = None, None
    for line in eb.stderr.splitlines():
        s = line.strip()
        if s.startswith('I:') and 'LUFS' in s:
            lufs = float(s.split()[1])
        elif s.startswith('Peak:') and 'dBFS' in s:
            true_peak_db = float(s.split()[1])

    # Measure crescendo RMS across quarters (0..15s, 15..30s, 30..loopStart, loopStart..loopEnd)
    db_rms = lambda x: round(20.0 * math.log10(float(np.sqrt(np.mean(x ** 2))) + 1e-12), 2)
    s1_db = db_rms(dec[:int(15 * SR)])
    s2_db = db_rms(dec[int(15 * SR):int(30 * SR)])
    s3_db = db_rms(dec[int(30 * SR):n_start])
    peak_db = db_rms(dec[n_start:n_end])

    # Measure decoded MP3 loop seam residual (comparing continuation past loopEnd with loopStart)
    mp3_loop_residual = float(np.max(np.abs(dec[n_end - 1] - dec[n_start - 1]))) if n_end < len(dec) else -1.0
    mp3_tail_rms_err = float(np.sqrt(np.mean((dec[n_end:n_end + 4096] - dec[n_start:n_start + 4096]) ** 2))) if n_end + 4096 <= len(dec) else -1.0

    # Spectral energy distribution on Peak Loop (mono sum -> check phone speaker readiness & non-stridency)
    mono_pk = dec[n_start:n_end].mean(axis=1)
    spec = np.abs(np.fft.rfft(mono_pk)) ** 2
    freqs = np.fft.rfftfreq(len(mono_pk), 1.0 / SR)
    tot_e = float(np.sum(spec)) + 1e-12
    band_pct = lambda lo, hi: round(100.0 * float(np.sum(spec[(freqs >= lo) & (freqs < hi)])) / tot_e, 1)
    spectrum = {
        'sub_lt100Hz_pct': band_pct(20, 100),
        'phone_bass_100_300Hz_pct': band_pct(100, 300),
        'warm_mid_300_2500Hz_pct': band_pct(300, 2500),
        'presence_2500_6000Hz_pct': band_pct(2500, 6000),
        'air_gt6000Hz_pct': band_pct(6000, 20000),
    }

    size_bytes = mp3_path.stat().st_size
    info = {
        'id': f'{style.upper()}-{tune}',
        'style': style.upper(),
        'tune': tune,
        'path': str(mp3_path.relative_to(ROOT)),
        'sizeBytes': size_bytes,
        'sizeKB': round(size_bytes / 1024.0, 1),
        'durationSec': round(len(dec) / SR, 3),
        'loopStartSec': round(n_start / SR, 4),
        'loopEndSec': round(n_end / SR, 4),
        'loopLengthSec': round(L_samp / SR, 4),
        'startBpm': start_bpm,
        'peakBpm': peak_bpm,
        'lufsIntegrated': lufs,
        'truePeakDbFS': true_peak_db,
        'decodedPeakLinear': round(float(np.max(np.abs(dec))), 4),
        'crescendoRmsDb': {'0_15s': s1_db, '15_30s': s2_db, '30s_loop': s3_db, 'peak_loop': peak_db,
                           'liftDb': round(peak_db - s1_db, 2)},
        'pcmEntranceStep': round(entrance_step, 5),
        'pcmLoopStep': round(loop_step, 5),
        'pcmLoopResidual': round(loop_residual, 5),
        'mp3LoopResidual': round(mp3_loop_residual, 5),
        'mp3TailRmsErr': round(mp3_tail_rms_err, 5),
        'peakSpectrum': spectrum,
    }
    print(f"[{info['id']:11s}] {info['sizeKB']:6.1f} KB | {info['durationSec']:5.2f} s "
          f"(loop {info['loopStartSec']:.2f}-{info['loopEndSec']:.2f}s = {info['loopLengthSec']:.2f}s) | "
          f"LUFS {lufs} | TP {true_peak_db} dB | lift +{info['crescendoRmsDb']['liftDb']} dB "
          f"({s1_db} -> {s2_db} -> {s3_db} -> {peak_db}) | res pcm={info['pcmLoopResidual']:.5f} mp3={info['mp3LoopResidual']:.4f}")
    return info


def main():
    parser = argparse.ArgumentParser(description='Render Mulassa Lane crescendo music proposals.')
    parser.add_argument('--style', choices=['m1', 'm2', 'm3'])
    parser.add_argument('--tune', choices=['mulassa', 'bou'])
    args = parser.parse_args()

    styles = [args.style] if args.style else ['m1', 'm2', 'm3']
    tunes = [args.tune] if args.tune else ['mulassa', 'bou']

    results = []
    for st in styles:
        for tn in tunes:
            results.append(render_track(st, tn))

    manifest_path = OUT_DIR / 'manifest.json'
    manifest_path.write_text(json.dumps({'bitrate': BITRATE, 'sampleRate': SR, 'tracks': results}, indent=2) + '\n')
    print(f'Wrote {len(results)} tracks + {manifest_path.relative_to(ROOT)}')


if __name__ == '__main__':
    main()
