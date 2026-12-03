"""Mulassa Memory's music: the Mulassa's menu tune (the call and answer build_taiko.py and build_games_menu.py play), quiet
enough to think over: no drums, a soft bed, a loop of its 16 bars. Three voicings to choose from (V=caixa|marimba|arpa).

    uv run --python 3.11 --with numpy --with scipy --with lameenc tools/music/build_memory_music.py

Writes tmp/audio/memory-<v>.mp3 for review (all three without V); with OUT=game and one V, src/jocs/games/memory/music.mp3
(Vite hashes its URL) and its loop points, music.json.
"""
import json, os
import numpy as np
import lameenc
from scipy.signal import butter, sosfilt

SR = 44100
hz = lambda m: 440 * 2 ** ((m - 69) / 12)
PC = {'C': 0, 'D': 2, 'E': 4, 'F': 5, 'G': 7, 'A': 9, 'B': 11}
midi = lambda n: 12 * (int(n[-1]) + 1) + PC[n[0]]

# the tune and its chords as build_games_menu.py has them (the same menu tune, so the games sound like one family)
call, answer = 'R:0.5 C4:0.5 E4:1 G4:1 E4:1', 'E4:0.5 D4:0.5 C4:2 R:1'
TUNE = [call, answer, 'R:0.5 C4:0.5 F4:1 F4:1 C4:1', 'C4:1 A3:2 R:1', 'R:0.5 B3:0.5 D4:1 G4:1 D4:1', 'D4:1 B3:2 R:1', call, answer] * 2
CHORDS = [(48, (60, 64, 67, 71)), (45, (60, 64, 67, 69)), (53, (60, 64, 65, 69)), (50, (60, 62, 65, 69)),
          (55, (60, 62, 65, 67)), (55, (59, 62, 65, 69)), (48, (59, 62, 64, 67)), (48, (57, 60, 64, 67))] * 2

def tail(x, secs=.03):
    k = int(secs * SR); x[-k:] *= np.linspace(1, 0, k); return x
def env(n, attack, decay):
    t = np.arange(n) / SR
    return np.minimum(t / attack, 1) * np.exp(-np.maximum(t - attack, 0) / decay)
def partials(m, ring, parts, attack=.003):      # additive: (ratio, level, decay s) per partial, all soft sines
    n = int(ring * SR); t = np.arange(n) / SR; f = hz(m)
    return tail(sum(a * np.sin(2 * np.pi * f * r * t) * np.exp(-t / d) for r, a, d in parts) * np.minimum(t / attack, 1))
box = lambda m: partials(m, 2.2, [(1, 1, .9), (2, .25, .5), (5.4, .12, .12), (8.9, .05, .06)])         # a music box's tine
marimba = lambda m: partials(m, 1.0, [(1, 1, .35), (4, .3, .05), (10, .06, .015)], .002)                # tuned wood
harp = lambda m: partials(m, 2.8, [(1, 1, 1.2), (2, .4, .6), (3, .15, .3), (4, .06, .15)], .004)        # a plucked string
def pad(m, dur):                                 # a felt bed: slow in, slow out, a slight chorus
    n = int((dur + 1) * SR); t = np.arange(n) / SR; f = hz(m)
    x = np.sin(2 * np.pi * f * t) + np.sin(2 * np.pi * f * 1.003 * t) + .2 * np.sin(2 * np.pi * 2 * f * t)
    return tail(x * np.minimum(t / .6, 1) * np.clip((dur + 1 - t) / 1, 0, 1))
def bass(m, dur):
    n = int((dur + .1) * SR); t = np.arange(n) / SR; f = hz(m)
    return tail((np.sin(2 * np.pi * f * t) + .4 * np.sin(2 * np.pi * 2 * f * t)) * env(n, .01, .5))

# v → (tempo, tune's voice and octave, the bed, dB under the tune per layer)
VOICES = {
    'caixa': (84, box, 24, 'pad', dict(tune=0, bed=-9, bass=-12)),
    'marimba': (96, marimba, 12, 'roll', dict(tune=0, bed=-6, bass=-8)),
    'arpa': (72, harp, 12, 'arp', dict(tune=0, bed=-5, bass=-9)),
}

def build(v):
    bpm, voice, up, bed, levels = VOICES[v]
    spb = 60 / bpm; loop = int(round(64 * spb * SR)); rng = np.random.default_rng(1)
    bufs = {k: np.zeros(loop + 8 * SR) for k in levels}
    def put(k, beat, x, vel=1.0, late=0.0):
        i = int(round((beat * spb + late) * SR)); b = bufs[k]; n = min(len(x), len(b) - i); b[i:i + n] += x[:n] * vel
    for bar, line in enumerate(TUNE):
        t = bar * 4
        for tok in line.split():
            n, d = tok.split(':')
            if n != 'R':
                put('tune', t, voice(midi(n) + up), rng.uniform(.8, 1), .01)
                if v == 'marimba' and float(d) >= 2: put('tune', t + 1, voice(midi(n) + up), .5)   # wood can't hold: a long note repeats
            t += float(d)
    for bar, (root, notes) in enumerate(CHORDS):
        b0 = bar * 4
        if bed == 'pad':
            for m in notes: put('bed', b0, pad(m, 4 * spb), .5)
        elif bed == 'roll':                    # the chord's notes as quiet wood, on the off-beats
            for k, at in enumerate((.5, 1.5, 2.5, 3.5)): put('bed', b0 + at, marimba(notes[k % 4]), .5)
        else:                                  # up and down the chord in eighths
            for k, i in enumerate((0, 1, 2, 3, 2, 1, 0, 1)): put('bed', b0 + k / 2, harp(notes[i]), .55)
        put('bass', b0, bass(root, 2.5 * spb)); put('bass', b0 + 2.5, bass(root, 1.2 * spb), .7)
    mix = np.zeros(loop)
    for k, x in bufs.items():
        x = sosfilt(butter(2, 120, 'highpass', fs=SR, output='sos'), sosfilt(butter(2, 7000, fs=SR, output='sos'), x))
        x = x.copy(); x[:len(x) - loop] += x[loop:]   # the tails wrapped round: the loop's end flows into its start
        mix += x[:loop] * 10 ** (levels[k] / 20) / np.sqrt((x[:loop] ** 2).mean())
    mix *= .075 / np.sqrt((mix ** 2).mean())           # the games' menu music's level
    out = np.tanh(mix * 1.3) / 1.3
    assert np.abs(out).max() < .7, np.abs(out).max()
    assert abs(out[-1] - out[0]) < .03, 'loop seam'
    return np.concatenate([out, out[:SR]]), loop        # a second past the loop point, as the other menus' files

game = os.environ.get('OUT') == 'game'
names = [os.environ['V']] if 'V' in os.environ else list(VOICES)
assert not game or len(names) == 1, 'OUT=game needs one V'
for v in names:
    out, loop = build(v)
    enc = lameenc.Encoder(); enc.set_bit_rate(80); enc.set_in_sample_rate(SR); enc.set_channels(1); enc.set_quality(2)
    data = enc.encode((out * 32767).astype(np.int16).tobytes()) + enc.flush()
    path = 'src/jocs/games/memory/music.mp3' if game else f'tmp/audio/memory-{v}.mp3'
    os.makedirs(os.path.dirname(path), exist_ok=True)
    open(path, 'wb').write(data)
    if game: json.dump({'start': 0, 'end': loop / SR}, open('src/jocs/games/memory/music.json', 'w'))
    print(path, f'{len(data) / 1024:.0f} KB', f'loop {loop / SR:.1f} s', 'peak %.2f' % np.abs(out).max())
