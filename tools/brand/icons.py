# The app icon (the owner's pick, 29 Nov 2026): the logo's M (src/brand/m.svg, tools/brand/logo.py) with a black line and
# volume, on the day sky with two soft clouds; at night on a dark blue sky with stars; tinted: the M's shapes in greys on
# black (iOS tints it by luminance). Writes every copy the apps and the games page use:
#   iOS     Assets.xcassets/AppIcon.appiconset (light, dark, tinted) and AppIcon.icon/Assets/M.svg (Icon Composer: its
#           sky is icon.json's gradient)
#   Android mipmap-*: legacy and round icons, the adaptive icon's foreground, background and monochrome
#   web     public/jocs-icon-180.png and -512.png (Mulassa Games installed from the browser)
#   uv run --with resvg-py --with pillow python tools/brand/icons.py           (--preview: only output/icons/)
import io, pathlib, random, re, sys
import resvg_py
from PIL import Image, ImageChops, ImageDraw

ROOT = pathlib.Path(__file__).resolve().parents[2]
M = (ROOT / 'src' / 'brand' / 'm.svg').read_text()
VIEW = [float(v) for v in re.search(r'viewBox="([^"]+)"', M).group(1).split()]
PATHS = re.findall(r'<path fill="([^"]+)" d="([^"]+)"/>', M)  # dark, cream, red

RED_DY = 2.35  # the red face's centre sits this far (M units) above the box's: the black volume hangs below it

def mark(colours=None, size=706, cy=512):  # the red M as wide as the old icon's (53 %)
    """The M's red face centred at (512, cy), size px wide, its shapes recoloured by colours (dark, cream, red)."""
    x, y, w, h = VIEW
    k = size / w
    fills = colours or [c for c, _ in PATHS]
    body = ''.join(f'<path fill="{c}" d="{d}"/>' for c, (_, d) in zip(fills, PATHS))
    return f'<g transform="translate({512 - size / 2} {cy - h * k / 2 + RED_DY * k}) scale({k}) translate({-x} {-y})">{body}</g>'

def cloud(cx, cy, s, a):
    return (f'<g fill="#fff" opacity="{a}"><ellipse cx="{cx}" cy="{cy}" rx="{70 * s}" ry="{34 * s}"/>'
            f'<circle cx="{cx - 22 * s}" cy="{cy - 26 * s}" r="{34 * s}"/><circle cx="{cx + 24 * s}" cy="{cy - 18 * s}" r="{26 * s}"/></g>')

def stars(seed=7, n=34):
    r = random.Random(seed)
    out = []
    for _ in range(n):
        x, y = r.uniform(30, 994), r.uniform(30, 994)
        if 110 < x < 914 and 130 < y < 900: continue  # none behind the M
        out.append(f'<circle cx="{x:.0f}" cy="{y:.0f}" r="{r.uniform(1.6, 4):.1f}" fill="#fff" opacity="{r.uniform(.45, .95):.2f}"/>')
    return ''.join(out)

def svg(bg, body, px=1024):
    return f'<svg xmlns="http://www.w3.org/2000/svg" width="{px}" height="{px}" viewBox="0 0 1024 1024">{bg}{body}</svg>'

def sky(a, b, id):
    return (f'<defs><linearGradient id="{id}" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="{a}"/>'
            f'<stop offset="1" stop-color="{b}"/></linearGradient></defs><rect width="1024" height="1024" fill="url(#{id})"/>')

BLACK = lambda: ['#000', PATHS[1][0], PATHS[2][0]]  # the dark line and volume black: the logo's brown ink reads brown on the blue
DAY = sky('#2776d2', '#bfe4fa', 'd') + cloud(190, 210, 1.15, .55) + cloud(860, 700, .9, .45)  # icon.json's gradients
NIGHT = sky('#09122b', '#253a70', 'n') + stars()
ICONS = {
    'light': lambda px=1024: svg(DAY, mark(BLACK()), px),
    'dark': lambda px=1024: svg(NIGHT, mark(BLACK()), px),
    'tinted': lambda px=1024: svg('<rect width="1024" height="1024" fill="#000"/>', mark(['#fff', '#000', '#fff']), px),
}
FG = 459  # the adaptive foreground's M: its red as wide as before (a third of the 108 dp canvas, inside the safe circle)
ANDROID = {  # name -> the SVG at px; legacy and round take the whole icon, masked
    'ic_launcher_background': lambda px: svg(DAY, '', px),
    'ic_launcher_foreground': lambda px: svg('', mark(BLACK(), FG), px),
    'ic_launcher': lambda px: svg(DAY, mark(BLACK()), px),
    'ic_launcher_round': lambda px: svg(DAY, mark(BLACK()), px),
}
DENSITY = {'mdpi': 48, 'hdpi': 72, 'xhdpi': 96, 'xxhdpi': 144, 'xxxhdpi': 192}

def png(s, mode='RGB'):
    return Image.open(io.BytesIO(bytes(resvg_py.svg_to_bytes(svg_string=s)))).convert(mode)

def masked(img, round_):
    m = Image.new('L', img.size, 0)
    d = ImageDraw.Draw(m)
    w = img.size[0]
    if round_: d.ellipse([0, 0, w - 1, w - 1], fill=255)
    else: d.rounded_rectangle([0, 0, w - 1, w - 1], radius=w * 0.09, fill=255)
    img.putalpha(m)
    return img

if __name__ == '__main__':
    preview = ROOT / 'output' / 'icons'
    preview.mkdir(parents=True, exist_ok=True)
    for name, f in ICONS.items(): png(f()).save(preview / f'AppIcon-{name}.png')
    if '--preview' in sys.argv: sys.exit()
    ios = ROOT / 'ios' / 'App' / 'App'
    for name, f in ICONS.items(): png(f()).save(ios / 'Assets.xcassets' / 'AppIcon.appiconset' / f'AppIcon-{name}.png')
    (ios / 'AppIcon.icon' / 'Assets' / 'M.svg').write_text(svg('', mark(BLACK())) + '\n')
    res = ROOT / 'android' / 'app' / 'src' / 'main' / 'res'
    for dens, px in DENSITY.items():
        for name, f in ANDROID.items():
            size = px if name in ('ic_launcher', 'ic_launcher_round') else px * 108 // 48
            img = png(f(size), 'RGBA')
            if name in ('ic_launcher', 'ic_launcher_round'): img = masked(img, name.endswith('round'))
            img.save(res / f'mipmap-{dens}' / f'{name}.png')
        # monochrome: the letters and the outer line in white, the cream ring between them left out (the launcher tints it)
        size = px * 108 // 48
        a = [png(svg('', mark([c if i == j else 'none' for j in range(3)], FG), size), 'RGBA').getchannel('A') for i, c in enumerate(['#fff'] * 3)]
        dark, cream, red = a
        alpha = ImageChops.lighter(ImageChops.subtract(dark, cream), red)
        mono = Image.new('RGBA', alpha.size, (255, 255, 255, 0)); mono.putalpha(alpha)
        mono.save(res / f'mipmap-{dens}' / 'ic_launcher_monochrome.png')
    for px in (180, 512): png(ICONS['light'](px)).save(ROOT / 'public' / f'jocs-icon-{px}.png')
    print('iOS, Android and web icons written')
