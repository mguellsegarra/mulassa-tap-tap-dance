# Link-preview images (og:image): the game's, public/og.jpg (the three figures, 16/11/2026), and the mini-games' pages'
# public/og-jocs.jpg (/jocs/), public/og-pop.jpg (/pop/) public/og-lane.jpg (/jocs/lane/) and public/og-memory.jpg (/jocs/memory/).
# Shared MULASSA lettering and gold mulassa.cat pill over each page's art. The /jocs/ preview uses the approved J1 Fila
# layout: four text-free game icons in a row on a warm dark background, or a 2×2 grid in the square version.
# The other pages use full-bleed art. A new game's page = one more entry in PAGES.
#   python3 tools/social/og/build.py            HTML in output/og/, rendered by headless Chrome, JPEGs into public/
#   python3 tools/social/og/build.py --html     only the HTML, to look at it in a browser
#   python3 tools/social/og/build.py og-lane og-lane-1x1     only those images, the others' bytes untouched
import pathlib, subprocess, sys, tempfile

ROOT = pathlib.Path(__file__).resolve().parents[3]
OUT = ROOT / 'output' / 'og'
P = '../../public'  # the art and fonts, relative to OUT
CHROME = '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome'

CSS = f"""@font-face{{font-family:'Baloo 2';src:url({P}/fonts/baloo-2-latin.woff2) format('woff2');font-weight:400 800}}
@font-face{{font-family:'Jersey 10';src:url({P}/fonts/jersey-10-latin.woff2) format('woff2')}}
*{{box-sizing:border-box;margin:0}}html,body{{width:1200px;height:var(--h);overflow:hidden;background:#15112a}}
.sq .logo{{top:56px}}.sq .logo svg{{width:900px}}.sq .word{{font-size:120px;-webkit-text-stroke:22px #2a1a10}}.sq .word.tap{{font-size:96px}}.sq .pill{{bottom:90px;font-size:56px;padding:10px 60px 8px}}
body{{position:relative;font-family:'Baloo 2',system-ui,sans-serif}}
.bg{{position:absolute;inset:0;background-size:cover}}
.tri .a{{clip-path:polygon(0 0,37% 0,29% 100%,0 100%)}}.tri .b{{clip-path:polygon(37% 0,70% 0,62% 100%,29% 100%)}}.tri .c{{clip-path:polygon(70% 0,100% 0,100% 100%,62% 100%)}}
.tri .bg{{background-repeat:no-repeat}}
.shade{{position:absolute;inset:0;background:linear-gradient(#000a,#0000 45%,#0000 62%,#000a)}}
.logo{{position:absolute;top:34px;left:0;right:0;display:flex;flex-direction:column;align-items:center}}
.logo svg{{display:block;width:520px;height:auto;filter:drop-shadow(0 6px 14px #0008)}}
.word{{margin-top:6px;font:800 76px/1 'Baloo 2';letter-spacing:.06em;-webkit-text-stroke:15px #2a1a10;paint-order:stroke fill;filter:drop-shadow(0 6px 14px #0008)}}
.games,.tap{{color:#f5c518}}.pop{{color:#ff7ac6}}.lane{{color:#ff8a3d;-webkit-text-stroke-color:#000}}.memory{{color:#5ee0a8;-webkit-text-stroke-color:#000}}
.pill{{position:absolute;left:50%;bottom:46px;translate:-50% 0;padding:8px 44px 6px;border-radius:999px;
  background:linear-gradient(180deg,#ffe066 0%,#f5c518 55%,#dfad13 100%);color:#2a1a10;font:800 40px/1.2 'Baloo 2';
  border:3px solid #2a1a10;box-shadow:0 5px 0 #2a1a10,0 12px 28px #000a}}
.jocs-bg{{position:absolute;inset:0;background:radial-gradient(62% 58% at 50% 54%,#3c2414 0%,#22140c 52%,#120b07 100%)}}
.jocs-stage{{position:absolute;left:50%;top:333.5px;translate:-50% -50%;display:flex;gap:24px;
  align-items:center;justify-content:center;--tile:232px;--radius:52px}}
.sq .jocs-stage{{top:638.5px;display:grid;grid-template-columns:repeat(2,var(--tile));gap:32px;--tile:288px;--radius:64px}}
.jocs-tile{{position:relative;overflow:hidden;flex:none;width:var(--tile);height:var(--tile);border-radius:var(--radius);
  background:#1a120d;box-shadow:0 14px 30px #000b,0 3px 0 #0b0705}}
.jocs-tile img{{display:block;width:100%;height:100%;object-fit:cover}}
.jocs-tile::after{{content:'';position:absolute;inset:0;border-radius:inherit;
  box-shadow:inset 0 1.5px 0 #fff3d640,inset 0 0 0 1.5px #fff3d622}}
.jocs-stage ~ .shade{{display:none}}
.jocs-stage ~ .logo svg{{filter:drop-shadow(0 6px 14px #0009)}}"""
# the pages' own lettering (jocs/index.html, pop/index.html)
LOGO = (ROOT / 'src' / 'brand' / 'mulassa.svg').read_text()  # the logo (tools/brand/logo.py)

# the cream lines between the three figures’ slices
CUT2 = '<svg style="position:absolute;inset:0;width:100%;height:100%" viewBox="0 0 100 100" preserveAspectRatio="none"><g stroke="#fff3d6" stroke-width="8" vector-effect="non-scaling-stroke"><line x1="37" y1="0" x2="29" y2="100" vector-effect="non-scaling-stroke"/><line x1="70" y1="0" x2="62" y2="100" vector-effect="non-scaling-stroke"/></g></svg>'
def tri(size, xs, ys):  # the three figures' share photos (public/share/), each on its own slice; xs, ys: each photo's top left
    # (a photo set lower leaves the night sky's colour above it, under the logo)
    figs = ['mulassa-valls', 'drac-valls', 'bou-tradicional-valls']
    return '<div class="tri">' + ''.join(f'<div class="bg {k}" style="background:#15112a url({P}/share/{f}.jpg) no-repeat {x}px {y}px/auto {size}px"></div>'
                                         for k, f, x, y in zip('abc', figs, xs, ys)) + '</div>' + CUT2
# J1 Fila source tiles, in menu order.
JOCS_TILES = ''.join(
    f'<div class="jocs-tile"><img src="../../tools/social/og/jocs-icons/{game}-512.png" alt=""></div>'
    for game in ('tap', 'pop', 'memory', 'lane')
)
JOCS_ART = f'<div class="jocs-bg"></div><div class="jocs-stage">{JOCS_TILES}</div>'

PAGES = {  # name → (art, word)
    'og': (tri(760, (-393, 65, 605), (0, 77, 0)), 'TAP TAP DANCE'),  # each face in its slice's middle, the Drac's under the logo
    'og-jocs': (JOCS_ART, ''),
    'og-pop': (f"""<div class="bg" style="background-image:url({P}/jocs/menu/hero/pop.jpg);background-position:70% 50%"></div>""", 'POP'),
    # Lane's: the Mulassa side-on in the left lane and the Bou in the right one facing the Gegants, the lit campanar between
    # them with its cross clear of the lettering (tools/social/og/lane-run*.jpg: lane-icon/stage.mjs OG_SHOTS, lane-campanar/all.mjs)
    'og-lane': (f"""<div class="bg" style="background-image:url(../../tools/social/og/lane-run.jpg)"></div>""", 'LANE'),
    # Memory's: a board captured from the game, laid out under the logo (tools/social/og/memory-board*.jpg); no dark foot
    # on its flat board (the shade greyed the cards' names)
    'og-memory': (f"""<div class="bg" style="background-image:url(../../tools/social/og/memory-board.jpg)"></div><style>.shade{{background:linear-gradient(#000a,#0000 45%)}}</style>""", 'MEMORY'),
}
# Google's result thumbnail is square, cut from the middle of og:image: each page also names a 1200×1200 one in its JSON-LD
# image
SQUARE = {
    'og-1x1': (tri(900, (-503, -35, 531), (310, 300, 300)) + '<div class="bg" style="background:linear-gradient(#15112a 300px,#15112a00 460px)"></div>', 'TAP TAP DANCE'),  # under the logo, not behind it
    'og-jocs-1x1': (JOCS_ART, ''),
    'og-pop-1x1': (f"""<div class="bg" style="background-image:url({P}/jocs/menu/hero/pop.jpg);background-position:48% 50%"></div>""", 'POP'),
    'og-lane-1x1': (f"""<div class="bg" style="background-image:url(../../tools/social/og/lane-run-1x1.jpg)"></div>""", 'LANE'),
    'og-memory-1x1': (f"""<div class="bg" style="background-image:url(../../tools/social/og/memory-board-1x1.jpg)"></div><style>.shade{{background:linear-gradient(#000a,#0000 45%)}}</style>""", 'MEMORY'),
}

# Smaller copies of the square compositions for the in-game Novetats sheet.
NEWS_POSTERS = {
    'news-lane': SQUARE['og-lane-1x1'],
    'news-memory': SQUARE['og-memory-1x1'],
}

def page(art, word, h, show_pill):
    pill = '<div class="pill">mulassa.cat</div>' if show_pill else ''
    return f"""<!doctype html><html lang="ca" style="--h:{h}px"><meta charset="utf-8"><style>{CSS}</style><body class="{'sq' if h == 1200 else ''}">{art}<div class="shade"></div>
<div class="logo">{LOGO}{f'<div class="word {word.split()[0].lower()}">{word}</div>' if word else ''}</div>{pill}</body></html>"""

OUT.mkdir(parents=True, exist_ok=True)
SIZES = {**{n: (a, w, 630) for n, (a, w) in PAGES.items()}, **{n: (a, w, 1200) for n, (a, w) in (SQUARE | NEWS_POSTERS).items()}}
ONLY = [a for a in sys.argv[1:] if not a.startswith('--')]
SIZES = {n: v for n, v in SIZES.items() if not ONLY or n in ONLY}
for name, (art, word, h) in SIZES.items():
    (OUT / f'{name}.html').write_text(page(art, word, h, show_pill=name not in NEWS_POSTERS))
if '--html' in sys.argv:
    sys.exit(0)
with tempfile.TemporaryDirectory() as profile:
    for name, (_, _, h) in SIZES.items():
        png = OUT / f'{name}.png'
        # headless: never a window over the owner's (AGENTS.md); the fonts load from files, the budget lets them settle
        subprocess.run([CHROME, '--headless=new', '--hide-scrollbars', f'--user-data-dir={profile}', f'--window-size=1200,{h}',
                        '--virtual-time-budget=3000', f'--screenshot={png}', (OUT / f'{name}.html').as_uri()], check=True, capture_output=True)
        if name in NEWS_POSTERS:
            subprocess.run(['sips', '-z', '540', '540', str(png)], check=True, capture_output=True)
        # shortcut: sips is macOS's (the square at 80: the three figures' at 85 went past 300 KB); on another system convert with any tool at JPEG quality 85
        subprocess.run(['sips', '-s', 'format', 'jpeg', '-s', 'formatOptions', '80' if h == 1200 else '85', str(png), '--out', str(ROOT / 'public' / f'{name}.jpg')], check=True, capture_output=True)
        print(f'public/{name}.jpg')
