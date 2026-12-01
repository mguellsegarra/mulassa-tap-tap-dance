# The MULASSA logo (the owner's pick, 29 Nov 2026: Fable's 1): red Baloo 2 ExtraBold letters, a cream ring that follows them above and
# below with the gaps between letters closed and smoothed, a thin dark line around it and a dark volume under it that follows
# the letters too. The letters are the font's own outlines; the ring, the line and the volume are traced from a raster of them.
# Every shape sits in the old SVG lockup's units: MULASSA centred on x 154.3, baseline y 60, 300 wide (font-size 77,
# letter-spacing -5.5, textLength 300), so the pages keep their viewBoxes. Writes (generated: never hand-edit):
#   src/brand/mulassa.svg, src/brand/m.svg   the lockup and the M alone (the app icon's mark, tools/brand/icons.py)
#   src/brand/logo.js                        the same paths for the canvas splash (src/hud/title.js)
#   ios/.../mulassa_logo.imageset, android/.../drawable/mulassa_logo.xml   the apps' launcher logo
#   src/brand/mulassa-<game>.svg             the lockup with each game's word under it, for anything a game needs it in
#                                            (stores, press, videos): TAP TAP DANCE, POP and GAMES (the app)
#   index.html, jocs/index.html, pop/index.html   every <g class="ml-logo"> and the glint's <path class="ml-lletres">
#   uv run --with fonttools --with brotli --with uharfbuzz --with numpy --with scipy --with pillow --with resvg-py \
#     python tools/brand/logo.py          (needs potrace: brew install potrace)
import io, pathlib, re, subprocess, tempfile
import numpy as np, resvg_py, uharfbuzz as hb
from fontTools.ttLib import TTFont
from fontTools.varLib.instancer import instantiateVariableFont
from fontTools.pens.svgPathPen import SVGPathPen
from fontTools.pens.transformPen import TransformPen
from PIL import Image
from scipy import ndimage as nd

ROOT = pathlib.Path(__file__).resolve().parents[2]
OUT = ROOT / 'src' / 'brand'
PAGES = ['index.html', 'jocs/index.html', 'pop/index.html', 'jocs/lane/index.html', 'jocs/memory/index.html']
RED, CREAM, INK = '#e8382f', '#fff3d6', '#2a1a10'
DARK = '#000'  # the logo's line and volume: black (the owner, 29 Nov 2026); INK stays the words' outline
K = 13.5  # raster px per logo unit: the letters' cap height comes out near the 705 px the shapes were tuned at

def baloo():
    f = TTFont(ROOT / 'public' / 'fonts' / 'baloo-2-latin.woff2')
    f.flavor = None
    f = instantiateVariableFont(f, {'wght': 800})
    buf = io.BytesIO(); f.save(buf)
    return f, buf.getvalue()

def letters(text='MULASSA', first=False, size=77, spacing=-5.5, length=300, cx=154.3, base=60):
    """SVG path of the text's glyph outlines in logo units, shaped with the font's kerning, like the old <text> lockup;
    first: only its first letter, where it sits in the lockup (the icon's M)."""
    font, data = baloo()
    face = hb.Face(data); hf = hb.Font(face)
    buf = hb.Buffer(); buf.add_str(text); buf.guess_segment_properties(); hb.shape(hf, buf, {'kern': True})
    upm, gs, order = font['head'].unitsPerEm, font.getGlyphSet(), font.getGlyphOrder()
    s = size / upm
    x, placed = 0.0, []
    for info, pos in zip(buf.glyph_infos, buf.glyph_positions):
        placed.append((order[info.codepoint], x + pos.x_offset * s))
        x += pos.x_advance * s + spacing
    sx = length / x if length else 1  # textLength + spacingAndGlyphs: the whole run, glyphs included, stretched to the length
    pen = SVGPathPen(gs, ntos=lambda v: f'{v:.2f}'.rstrip('0').rstrip('.'))
    for name, gx in placed[:1] if first else placed:
        gs[name].draw(TransformPen(pen, (s * sx, 0, 0, -s, cx - (length or x) / 2 + gx * sx, base)))
    return pen.getCommands()

def raster(d, box):
    x0, y0, x1, y1 = box
    w, h = int((x1 - x0) * K), int((y1 - y0) * K)
    svg = f'<svg xmlns="http://www.w3.org/2000/svg" width="{w}" height="{h}" viewBox="{x0} {y0} {x1 - x0} {y1 - y0}"><path d="{d}" fill="#000"/></svg>'
    png = Image.open(io.BytesIO(bytes(resvg_py.svg_to_bytes(svg_string=svg)))).convert('RGBA')
    return np.array(png)[..., 3] > 127

grow = lambda m, r: nd.distance_transform_edt(~m) <= r
close = lambda m, r: nd.distance_transform_edt(grow(m, r)) > r
smooth = lambda m, s: nd.gaussian_filter(m.astype(float), s) > 0.5
def sweep_down(m, d):
    out = m.copy()
    for i in range(1, d + 1): out[i:] |= m[:-i]
    return out

def shapes(F, R=60):
    """Fable's 1 (volum): the cream ring, then a dark line round it stretched straight down into a volume."""
    cream = smooth(nd.binary_fill_holes(close(grow(F, 80), R)), 18) if R else smooth(grow(F, 66), 8)
    return cream, sweep_down(grow(cream, 30), 64)

def trace(mask, box):
    """potrace the mask, its path rewritten in absolute logo units (potrace writes 0.1 px, y up, relative steps)."""
    x0, y0 = box[0], box[1]
    with tempfile.TemporaryDirectory() as t:
        Image.fromarray(((~mask) * 255).astype(np.uint8)).convert('1').save(f'{t}/m.bmp')
        subprocess.run(['potrace', f'{t}/m.bmp', '-s', '-o', f'{t}/m.svg', '--flat', '-t', '50', '-a', '1.3', '-u', '10'], check=True)
        svg = pathlib.Path(f'{t}/m.svg').read_text()
    H = mask.shape[0]
    X = lambda v: f'{x0 + v / 10 / K:.1f}'.rstrip('0').rstrip('.')
    Y = lambda v: f'{y0 + (H - v / 10) / K:.1f}'.rstrip('0').rstrip('.')
    out = []
    for d in re.findall(r' d="([^"]+)"', svg):
        cx = cy = 0.0
        for cmd, args in re.findall(r'([MmLlCcZz])([^MmLlCcZz]*)', d):
            n = [float(v) for v in args.split()]
            if cmd == 'M': cx, cy = n; out.append(f'M{X(cx)} {Y(cy)}')
            elif cmd == 'm': cx += n[0]; cy += n[1]; out.append(f'M{X(cx)} {Y(cy)}')
            elif cmd in 'lc':
                step = 2 if cmd == 'l' else 6
                for i in range(0, len(n), step):
                    seg = n[i:i + step]
                    pts = [(cx + seg[j], cy + seg[j + 1]) for j in range(0, step, 2)]
                    out.append(('L' if cmd == 'l' else 'C') + ' '.join(f'{X(px)} {Y(py)}' for px, py in pts))
                    cx, cy = pts[-1]
            elif cmd in 'Zz': out.append('Z')
    return ''.join(out)

def build(first=False):
    d = letters(first=first)
    box = (-30.0, -20.0, 120.0 if first else 340.0, 110.0)
    F = nd.binary_fill_holes(raster(d, box))
    cream, dark = shapes(F, 0 if first else 60)  # the M alone keeps its notch and the gap between its legs
    unit = lambda v: round(v / K, 1)
    ys, xs = np.nonzero(dark)
    m = 1.0  # a hair of room round the dark line
    view = [round(box[0] + unit(xs.min()) - m, 1), round(box[1] + unit(ys.min()) - m, 1),
            round(unit(xs.max() - xs.min()) + 2 * m, 1), round(unit(ys.max() - ys.min()) + 2 * m, 1)]
    ly, lx = np.nonzero(F)
    ink = [round(box[0] + unit(lx.min()), 1), round(box[1] + unit(ly.min()), 1), round(box[0] + unit(lx.max()), 1), round(box[1] + unit(ly.max()), 1)]
    return dict(view=view, ink=ink, dark=trace(dark, box), cream=trace(cream, box), red=d)

def js_object(o, width=180):
    """A JS object literal with every long string cut into '…' + '…' pieces, no line over 200 characters (tests/build/modules.mjs)."""
    import json
    out = []
    for k, v in o.items():
        if isinstance(v, str) and len(v) > width:
            parts = [json.dumps(v[i:i + width]) for i in range(0, len(v), width)]
            out.append(f'  {k}:\n    ' + ' +\n    '.join(parts))
        else: out.append(f'  {k}: {json.dumps(v)}')
    return '{\n' + ',\n'.join(out) + '\n}'

def g(L):
    return f'<path fill="{DARK}" d="{L["dark"]}"/><path fill="{CREAM}" d="{L["cream"]}"/><path fill="{RED}" d="{L["red"]}"/>'

def svg(L):
    return f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="{" ".join(map(str, L["view"]))}">{g(L)}</svg>\n'

if __name__ == '__main__':
    import json
    OUT.mkdir(parents=True, exist_ok=True)
    logo, m = build(), build(first=True)
    (OUT / 'mulassa.svg').write_text(svg(logo))
    (OUT / 'm.svg').write_text(svg(m))
    keys = ('view', 'ink', 'dark', 'cream', 'red')
    (OUT / 'logo.js').write_text(
        '// Generated by tools/brand/logo.py: never hand-edit. The MULASSA logo in the old SVG lockup\'s units (baseline 60,\n'
        '// centred on 154.3, font-size 77): view = its box [x, y, w, h], ink = the letters\' [x0, y0, x1, y1], then the dark,\n'
        '// cream and red paths, painted in that order.\n'
        f'export const LOGO = {js_object({k: logo[k] for k in keys})};\n'
        f"export const LOGO_COLOURS = {json.dumps({'dark': DARK, 'cream': CREAM, 'red': RED})};\n")
    # the apps' launcher: an asset-catalog SVG on iOS (Launcher/Logo.swift), a vector drawable on Android (Cartridge.kt Logo)
    ios = ROOT / 'ios' / 'App' / 'App' / 'Assets.xcassets' / 'mulassa_logo.imageset'
    if ios.parent.exists():  # (a checkout with the apps)
      ios.mkdir(exist_ok=True)
      (ios / 'mulassa_logo.svg').write_text(svg(logo))
      (ios / 'Contents.json').write_text(json.dumps({'images': [{'idiom': 'universal', 'filename': 'mulassa_logo.svg'}],
        'info': {'author': 'xcode', 'version': 1}, 'properties': {'preserves-vector-representation': True}}, indent=2) + '\n')
    vx, vy, vw, vh = logo['view']
    paths = ''.join(f'\n        <path android:fillColor="{c}" android:pathData="{logo[k]}"/>' for k, c in (('dark', DARK), ('cream', CREAM), ('red', RED)))
    if (ROOT / 'android').exists(): (ROOT / 'android' / 'app' / 'src' / 'main' / 'res' / 'drawable' / 'mulassa_logo.xml').write_text(
        '<?xml version="1.0" encoding="utf-8"?>\n<!-- Generated by tools/brand/logo.py: never hand-edit. -->\n'
        f'<vector xmlns:android="http://schemas.android.com/apk/res/android" android:width="{vw}dp" android:height="{vh}dp"\n'
        f'    android:viewportWidth="{vw}" android:viewportHeight="{vh}">\n'
        f'    <group android:translateX="{-vx}" android:translateY="{-vy}">{paths}\n    </group>\n</vector>\n')
    # each game's word under the logo, as the pages draw it: Baloo 800 in the game's colour on a dark outline
    WORDS = {  # file: text, colour, font-size, letter-spacing, textLength, baseline, outline width (all in logo units)
        'tap-tap-dance': ('TAP TAP DANCE', '#f5c518', 36.1, 0, 250, 100.5, 6),  # index.html's .sel-logo
        'pop': ('POP', '#ff7ac6', 50, 2.5, None, 113, 8),  # pop/index.html's .pop-word
        'games': ('GAMES', '#f5c518', 37.5, 1.5, None, 105, 7.5),  # jocs/index.html's .games-word
    }
    for file, (text, colour, size, spacing, length, base, ow) in WORDS.items():
        w = letters(text, size=size, spacing=spacing, length=length, base=base)
        x0, y0, vw, vh = logo['view']
        bottom = base + ow  # the outline below the baseline (no descenders in these words)
        word = f'<path d="{w}" fill="{colour}" stroke="{INK}" stroke-width="{ow}" stroke-linejoin="round" paint-order="stroke"/>'
        (OUT / f'mulassa-{file}.svg').write_text(
            f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="{x0} {y0} {vw} {round(bottom + 1 - y0, 1)}">{g(logo)}{word}</svg>\n')
    # the README's header (.github/readme/logo.png, logo-clar.png: GitHub's dark and light themes), transparent: the Tap Tap
    # Dance lockup and the gold «mulassa.cat» pill under it, 1440 × 660
    t = (OUT / 'mulassa-tap-tap-dance.svg').read_text()
    tv = [float(v) for v in re.search(r'viewBox="([^"]+)"', t).group(1).split()]
    k = 1000 / tv[2]
    url = letters('mulassa.cat', size=56, spacing=0, length=None, cx=720, base=535)
    head = (f'<svg xmlns="http://www.w3.org/2000/svg" width="1440" height="660" viewBox="0 0 1440 660">'
            '<defs><linearGradient id="p" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#ffe066"/>'
            '<stop offset=".55" stop-color="#f5c518"/><stop offset="1" stop-color="#dfad13"/></linearGradient></defs>'
            f'<g transform="translate({720 - tv[2] * k / 2} 75) scale({k}) translate({-tv[0]} {-tv[1]})">{t.split(">", 1)[1].rsplit("</svg>", 1)[0]}</g>'
            f'<rect x="545" y="482" width="350" height="78" rx="39" fill="#2a1a10"/><rect x="548" y="475" width="344" height="76" rx="38" fill="url(#p)" stroke="#2a1a10" stroke-width="4"/>'
            f'<path d="{url}" fill="#2a1a10"/></svg>')
    png = Image.open(io.BytesIO(bytes(resvg_py.svg_to_bytes(svg_string=head))))
    for name in ('logo.png', 'logo-clar.png'): png.save(ROOT / '.github' / 'readme' / name)
    for page in PAGES:
        p = ROOT / page
        if not p.exists(): continue  # a game's page not in this checkout yet
        html = p.read_text()
        html, n = re.subn(r'<g class="ml-logo">.*?</g>', lambda _: f'<g class="ml-logo">{g(logo)}</g>', html, flags=re.S)
        html, k = re.subn(r'<path class="ml-lletres" fill="#fff" d="[^"]*"/>', lambda _: f'<path class="ml-lletres" fill="#fff" d="{logo["red"]}"/>', html)
        p.write_text(html)
        print(page, n, 'logo(s),', k, 'glint(s)')
    print('mulassa', logo['view'], logo['ink'], '· m', m['view'], m['ink'])
