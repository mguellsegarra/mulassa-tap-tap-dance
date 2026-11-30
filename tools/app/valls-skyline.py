#!/usr/bin/env python3
"""The home's skyline of Valls (ronda 41), the two images the apps cross with the hour: `valls` by day and `valls-nit`
(Android: `valls_nit`) by night.

Not a view from one place: a row of the town's landmarks joined by low roofs, each drawn once, in metres, from photos
(Wikimedia Commons; the bell tower is 74 m). Left to right, the order the owner chose: el Carme, Sant Antoni, Sant Joan
(the tower at the centre, so on a phone it rises between the two columns, and the nave), the Casa de la Vila, the
Monument als Xiquets de Valls and the Biblioteca Popular. Every building keeps its real handedness.

By day, four close near-white tones with no colour of their own: the apps multiply them by the hour's light (a cool
blue in the morning, the midday sun's pale yellow, the sunset's warmth). The owner: strong tints fight the cartridges. By night the same drawing in
night blues, lit as the owner's photos show: the tower from top to bottom, a pool of light in each bay of the nave
between dark buttresses, the front washed, and ground floodlights on the others; windows glow from inside.

  uv run --with pillow --with numpy python tools/app/valls-skyline.py      # needs rsvg-convert (librsvg) on the PATH

The design round, with the other styles tried, is outside the repo (ronda-41 of the app-home designs).
"""
import math, pathlib, random, subprocess

ROOT = pathlib.Path(__file__).resolve().parents[2]
W, H, GROUND = 2700, 880, 838          # 2700 px = 1,35 amplades de pantalla @2x; terra a 42 px del peu
CX = W / 2                             # el campanar de Sant Joan, al centre
PAD = W // 2                           # ronda 43: el poble a la meitat; es dibuixa el doble d'ample (teulades als costats) i es redueix a la meitat


# ---------- geometria (metres, y cap amunt) ----------
def R(x0, y0, x1, y1): return [(x0, y0), (x1, y0), (x1, y1), (x0, y1)]

def arc(cx, cy, rx, ry, a0, a1, n=16):
    return [(cx + rx * math.cos(math.radians(a0 + (a1 - a0) * i / n)),
             cy + ry * math.sin(math.radians(a0 + (a1 - a0) * i / n))) for i in range(n + 1)]

def ell(cx, cy, rx, ry=None, n=28): return arc(cx, cy, rx, ry or rx, 0, 360, n)[:-1]

def round_arch(x0, y0, x1, ys):
    r = (x1 - x0) / 2
    return [(x1, y0)] + arc((x0 + x1) / 2, ys, r, r, 0, 180, 14) + [(x0, y0)]

def pointed(x0, y0, x1, ys, k=1.0):
    """Arc apuntat; k = radi / amplada (1 = equilater)."""
    w = x1 - x0; r = k * w; a = math.degrees(math.acos((r - w / 2) / r))
    return [(x1, y0)] + arc(x1 - r, ys, r, r, 0, a, 8) + arc(x0 + r, ys, r, r, 180 - a, 180, 8) + [(x0, y0)]

def mirror(pts, cx): return [(2 * cx - x, y) for x, y in pts]


class B:
    """Un edifici: llista de peces SVG en pixels a partir de coordenades en metres."""
    def __init__(s, id, ox, sc, cls="bld", label=None, sx=1.0):   # sx: estretor horitzontal
        s.id, s.ox, s.sc, s.cls, s.label, s.it, s.top, s.x0, s.x1, s.sx = id, ox, sc, cls, label, [], 0, 1e9, -1e9, sx

    def _p(s, pts):
        for x, y in pts:
            s.top = max(s.top, y * s.sc); s.x0 = min(s.x0, s.ox + x * s.sc * s.sx); s.x1 = max(s.x1, s.ox + x * s.sc * s.sx)
        return " ".join(f"{s.ox + x * s.sc * s.sx:.1f},{GROUND - y * s.sc:.1f}" for x, y in pts)

    def f(s, pts, mat="stone", c=""):      # massa; c: "sm" ornament menut, "th" ornament de vora fina
        s.it.append(f'<polygon class="f m-{mat} {c}" points="{s._p(pts)}"/>')
    def h(s, pts, win=False, mat=None):    # obertura (finestra, porta, arc)
        c = "h" + (" w" if win else "") + (f" m-{mat}" if mat else "")
        s.it.append(f'<polygon class="{c}" points="{s._p(pts)}"/>')
    def sh(s, pts):                        # cara o franja a l'ombra
        s.it.append(f'<polygon class="s" points="{s._p(pts)}"/>')
    def l(s, pts, w=1.6, cut=False, closed=False):   # linia: cut = estructural, la resta textura
        tag = "polygon" if closed else "polyline"
        s.it.append(f'<{tag} class="l {"cut" if cut else "tx"}" stroke-width="{w}" points="{s._p(pts)}"/>')
    def k(s, pts, w=2.0, mat="iron"):      # massa feta de trac (ferro, pals)
        s.it.append(f'<polyline class="k m-{mat}" stroke-width="{w}" points="{s._p(pts)}"/>')
    def svg(s): return f'<g id="{s.id}" class="{s.cls}">' + "".join(s.it) + "</g>"


# ---------- els edificis ----------
def campanar():
    """Campanar de Sant Joan (74 m). Mides de ref/f2.jpg i ref/sj-farigola.jpg: fust 9 m d'ample
    fins a 44,5 m; cos octogonal de 6,2 m; gablets i pinacles a 60-62 m; agulla escatada;
    galeria; cupula de ferro amb la campana; vareta, creu i penell fins a 74 m."""
    b = B("campanar", CX, 8.5, label="Campanar de Sant Joan")
    b.f(R(-4.8, 0, 4.8, 3), "stone2")
    b.f(R(-4.5, 0, 4.5, 44), "stone2")
    y = 3.0; i = 0
    while y < 43.2:                                    # carreus de cantonada, llarg i curt
        wq = 1.25 if i % 2 else 0.75
        b.f(R(-4.5, y, -4.5 + wq, y + 1.3), "trim"); b.f(R(4.5 - wq, y, 4.5, y + 1.3), "trim")
        b.l([(-4.5 + wq, y + 1.3), (4.5 - wq, y + 1.3)], 0.8)
        y += 1.3; i += 1
    b.f(R(-4.85, 26, 4.85, 26.8), "trim"); b.sh(R(-4.5, 25.3, 4.5, 26))            # imposta
    b.f(pointed(-1.55, 10.4, 1.55, 18.6, 1.1), "trim")                              # finestral del fust
    b.h(pointed(-1.05, 10.9, 1.05, 18.7, 1.1), win=True)
    b.f(R(-0.12, 10.9, 0.12, 18.6), "trim", "sm"); b.f(ell(0, 19.0, 0.55, n=14), "trim", "sm"); b.h(ell(0, 19.0, 0.3, n=10))
    b.f(ell(0, 37.6, 1.75), "trim"); b.h(ell(0, 37.6, 1.2), mat="clock")           # ull del rellotge
    b.sh(R(-4.5, 42.2, 4.5, 43.0))
    b.f(R(-4.9, 43.0, 4.9, 44.2), "trim")                                           # cornisa d'arquets
    for j in range(11):
        cx = -4.3 + j * 0.86
        b.l(arc(cx, 43.05, 0.33, 0.6, 0, 180, 6), 1.0)
    b.f(R(-5.15, 44.2, 5.15, 44.8), "trim")
    b.f([(-5.0, 44.8), (5.0, 44.8), (3.35, 46.1), (-3.35, 46.1)], "roof")          # teuladet
    # cos octogonal: tres cares vistes (1,82 | 2,57 | 1,82)
    b.f(R(-3.3, 46.1, 3.3, 47.6), "stone"); b.f([(-3.3, 47.6), (3.3, 47.6), (3.1, 48.2), (-3.1, 48.2)], "trim")
    b.f(R(-3.1, 48.2, 3.1, 60.0), "stone")
    b.sh(R(1.28, 46.1, 3.3, 60.0))
    for x in (-1.28, 1.28): b.l([(x, 48.3), (x, 58.5)], 1.4, cut=True)
    for x0, x1 in ((-0.78, 0.78), (1.72, 2.72), (-2.72, -1.72)):                   # finestrals ogivals
        k = 1.15 if x1 - x0 > 1.2 else 1.6
        b.h(pointed(x0, 49.0, x1, 56.3, k))
        cx = (x0 + x1) / 2; r = (x1 - x0) * 0.36
        b.f(R(cx - 0.07, 49.0, cx + 0.07, 55.6), "trim", "sm")                     # mainell
        b.f(ell(cx, 56.5, r, r * 1.05, 14), "trim", "sm"); b.h(ell(cx, 56.5, r * 0.55, n=8))   # tracat
        b.f(R(x0 - 0.05, 52.3, x1 + 0.05, 52.5), "trim", "sm")
    b.f(R(-3.2, 58.6, 3.2, 58.95), "trim")
    for x0, x1 in ((-1.28, 1.28), (1.28, 3.1), (-3.1, -1.28)):                     # gablets
        b.f([(x0, 59.6), (x1, 59.6), ((x0 + x1) / 2, 62.0)], "stone")
        b.l([(x0, 59.6), ((x0 + x1) / 2, 62.0), (x1, 59.6)], 1.2, cut=True)
    b.f([(-2.0, 59.6), (2.0, 59.6), (1.35, 65.5), (-1.35, 65.5)], "roof")          # agulla escatada, mes estreta que el cos
    b.sh([(0.45, 59.6), (2.0, 59.6), (1.35, 65.5), (0.45, 65.5)])
    for j in range(8):
        yy = 60.3 + j * 0.65; hw = 2.0 - (yy - 59.6) * 0.65 / 5.9
        zig = [(-hw + t * hw / 3, yy + (0.22 if t % 2 else 0)) for t in range(7)]
        b.l(zig, 0.8)
    for x0, x1 in ((-1.28, 1.28), (1.28, 3.1), (-3.1, -1.28)):                     # gablets davant l'agulla
        b.f([(x0 + 0.15, 59.6), (x1 - 0.15, 59.6), ((x0 + x1) / 2, 61.7)], "trim")
    for x in (-3.1, -1.28, 1.28, 3.1):                                              # pinacles
        b.f([(x - 0.24, 58.6), (x + 0.24, 58.6), (x + 0.24, 61.7), (x, 62.9), (x - 0.24, 61.7)], "trim")
    for sgn in (-1, 1):                                                             # gargoles
        b.f([(sgn * 3.1, 59.9), (sgn * 4.15, 60.35), (sgn * 4.15, 60.6), (sgn * 3.1, 60.4)], "trim")
        b.f([(sgn * 3.1, 58.9), (sgn * 3.7, 58.9), (sgn * 3.45, 59.5), (sgn * 3.1, 59.5)], "trim")
    b.f(R(-1.35, 65.5, 1.35, 66.1), "stone"); b.f(R(-1.65, 66.1, 1.65, 66.9), "trim")  # galeria
    b.l([(-1.65, 66.5), (1.65, 66.5)], 0.8)
    b.f([(-0.3, 66.9), (0.3, 66.9), (0.24, 67.7), (-0.24, 67.7)], "iron")          # campana
    for t in (-1, -0.62, -0.22, 0.22, 0.62, 1):                                     # cupula de ferro
        rib = [(t * 1.36 * (math.sin(math.radians(a)) ** 0.75) * (1.12 if a > 50 else 1 + 0.12 * a / 50), 69.4 - 2.5 * (a / 90))
               for a in (0, 15, 30, 45, 60, 75, 90)]
        b.k(rib, 1.5)
    b.k([(-1.36, 66.95), (1.36, 66.95)], 1.6); b.k([(-1.47, 67.7), (1.47, 67.7)], 1.0)
    b.k([(0, 69.3), (0, 74)], 1.5)                                                  # vareta
    b.f([(0, 69.5), (0.36, 70.1), (0, 70.8), (-0.36, 70.1)], "iron")
    b.k([(-0.75, 71.7), (0.75, 71.7)], 1.5)                                         # creu
    b.k([(-1.0, 72.9), (1.15, 72.9)], 1.2)                                          # penell
    b.f([(-1.0, 72.9), (-0.45, 73.25), (-0.45, 72.55)], "iron")
    return b


def nau():
    """Nau de Sant Joan: flanc amb contraforts i capelles, i la facana llisa amb el roseto i la
    portalada renaixentista (ref/f3.jpg, ref/sj-sudest.jpg). Mateixa escala que el campanar."""
    b = B("nau", CX, 8.5, label="Sant Joan (nau)")
    b.f(R(4.5, 0, 25.5, 20.5), "stone"); b.sh(R(4.5, 0, 25.5, 20.5))               # flanc, enretirat: set trams
    for i in range(7):
        cx = 6.0 + i * 3.0
        b.h(pointed(cx - 0.42, 11.2, cx + 0.42, 15.6, 1.3), win=True)
    for i in range(6):                                                              # contraforts
        cx = 7.5 + i * 3.0
        b.f([(cx - 0.6, 0), (cx + 0.6, 0), (cx + 0.6, 18.2), (cx - 0.6, 19.9)], "stone")
        b.l([(cx - 0.6, 14.0), (cx + 0.6, 14.0)], 0.9)
    b.f([(4.5, 0), (25.5, 0), (25.5, 8.4), (4.5, 9.6)], "stone")                    # capelles
    b.f([(4.5, 9.6), (25.5, 8.4), (25.5, 8.9), (4.5, 10.1)], "tile")
    for i in range(7): b.h(round_arch(5.65 + i * 3.0, 4.2, 6.35 + i * 3.0, 6.0))
    b.ox += 8 * b.sc                                                                # la facana, 8 m mes enlla
    b.f([(17.5, 0), (40, 0), (40, 24.4), (28.75, 25.7), (17.5, 24.4)], "stone")     # facana
    b.f([(17.3, 24.4), (28.75, 25.7), (40.2, 24.4), (40.2, 24.95), (28.75, 26.25), (17.3, 24.95)], "trim")
    for x0 in (17.5, 38.1):                                                         # contraforts de cantonada
        b.f([(x0, 0), (x0 + 1.9, 0), (x0 + 1.9, 22.2), (x0 + 0.95, 23.3), (x0, 22.2)], "trim")
        b.l([(x0, 14.5), (x0 + 1.9, 14.5)], 0.9); b.l([(x0, 7.5), (x0 + 1.9, 7.5)], 0.9)
    for yy in (4.2, 8.4, 12.6, 16.8, 21.0): b.l([(19.4, yy), (38.1, yy)], 0.7)
    b.f(ell(28.75, 17.4, 3.5), "trim"); b.h(ell(28.75, 17.4, 2.95), win=True)       # roseto
    for a in range(0, 360, 30):
        ca, sa = math.cos(math.radians(a)), math.sin(math.radians(a))
        b.f([(28.75 + 0.9 * ca - 0.09 * sa, 17.4 + 0.9 * sa + 0.09 * ca), (28.75 + 2.95 * ca - 0.09 * sa, 17.4 + 2.95 * sa + 0.09 * ca),
             (28.75 + 2.95 * ca + 0.09 * sa, 17.4 + 2.95 * sa - 0.09 * ca), (28.75 + 0.9 * ca + 0.09 * sa, 17.4 + 0.9 * sa - 0.09 * ca)], "trim", "sm")
    b.f(ell(28.75, 17.4, 1.0, n=16), "trim", "sm"); b.h(ell(28.75, 17.4, 0.55, n=12), win=True)
    b.f(R(24.9, 0, 32.6, 7.6), "trim")                                              # portalada
    b.f(R(24.6, 7.6, 32.9, 8.3), "trim"); b.f([(24.6, 8.3), (32.9, 8.3), (28.75, 10.3)], "trim")
    b.h(round_arch(26.75, 0, 30.75, 4.3), mat="wood")
    for x in (25.6, 31.9): b.l([(x, 0), (x, 7.6)], 1.2, cut=True)
    b.h(R(28.25, 8.5, 29.25, 9.3))
    for cx in (21.6, 35.9): b.h(round_arch(cx - 0.35, 9.6, cx + 0.35, 11.4))
    return b


def biblioteca(ox):
    """Biblioteca Popular (ref/bib-044.jpg, frontal): dos cossos laterals amb fornicula ovalada,
    portic de columnes joniques en dos grups de tres, entaulament, fronto corb i dos templets
    rodons amb cupula. Escala propia (x1,7) perque es un edifici baix."""
    b = B("biblioteca", ox, 0.9 * 14.5, label="Biblioteca Popular")
    for x in (7.9, 9.1): b.k([(x, 9.6), (x, 14.4)], 1.4, "white")                   # pals de bandera
    b.h(R(3.6, 0.9, 13.4, 6.5), mat="vest")                                         # vestibul
    b.f(R(7.3, 0.9, 9.7, 4.9), "trim"); b.h(R(7.6, 0.9, 9.4, 4.6), win=True)        # porta
    for i, (x0, x1) in enumerate(((3.1, 13.9), (3.4, 13.6), (3.7, 13.3))):          # graons
        b.f(R(x0, i * 0.3, x1, i * 0.3 + 0.3), "trim")
    for x0 in (0, 13.4):                                                            # cossos laterals
        b.f(R(x0, 0, x0 + 3.6, 8.0), "white")
        b.f(R(x0 - 0.15, 0, x0 + 3.75, 1.0), "trim")
        b.f(ell(x0 + 1.8, 4.3, 0.62, 0.86, 18), "trim"); b.h(ell(x0 + 1.8, 4.3, 0.4, 0.62, 14))
        b.sh(R(x0, 7.5, x0 + 3.6, 8.0))
        b.f(R(x0 - 0.25, 8.0, x0 + 3.85, 8.5), "trim")
    b.sh(R(15.6, 0, 17, 8.0))
    for cx in (4.25, 5.45, 6.65, 10.35, 11.55, 12.75):                              # columnes
        b.f(R(cx - 0.34, 1.1, cx + 0.34, 6.05), "white"); b.sh(R(cx + 0.1, 1.1, cx + 0.34, 6.05))
        b.f(R(cx - 0.45, 0.9, cx + 0.45, 1.2), "trim")
        b.f(R(cx - 0.52, 6.05, cx + 0.52, 6.45), "trim")
        for sgn in (-1, 1): b.f(ell(cx + sgn * 0.5, 6.18, 0.17, n=8), "trim", "sm")   # volutes
    b.f(R(3.4, 6.45, 13.6, 7.35), "white"); b.sh(R(3.6, 6.45, 13.4, 6.7))
    b.f(R(3.2, 7.35, 13.8, 7.7), "trim"); b.f(R(3.0, 7.7, 14.0, 8.0), "trim")
    for j in range(24): b.l([(3.45 + j * 0.44, 7.38), (3.45 + j * 0.44, 7.62)], 1.0)   # denticles
    seg = arc(8.5, 2.9, 7.5, 7.5, 90 - 47.2, 90 + 47.2, 24)                         # fronto corb (corda 11, fletxa 2,4)
    b.f(seg, "trim")
    inner = arc(8.5, 2.9, 6.95, 6.95, 90 - 42, 90 + 42, 22)
    b.f([p for p in inner if p[1] >= 8.3] + [(3.95, 8.3), (13.05, 8.3)][::-1], "white")
    b.sh([p for p in inner if p[1] >= 9.0])
    for cx in (5.2, 11.8):                                                          # boles sobre pedestal
        b.f(R(cx - 0.3, 9.2, cx + 0.3, 10.15), "trim"); b.f(ell(cx, 10.5, 0.36, n=14), "trim")
    for cx in (3.3, 13.7): b.f(ell(cx, 8.8, 0.3, n=12), "trim")
    for cx in (1.8, 15.2):                                                          # templets
        b.f(R(cx - 1.55, 8.5, cx + 1.55, 9.0), "white"); b.f(R(cx - 1.4, 9.0, cx + 1.4, 9.2), "trim")
        for o in (-0.34, 0.34): b.f(R(cx + o - 0.07, 9.2, cx + o + 0.07, 11.3), "stone2")   # columnes del darrere
        for o in (-1.14, -0.66, 0, 0.66, 1.14):
            b.f(R(cx + o - 0.11, 9.2, cx + o + 0.11, 11.2), "white")
            b.f(R(cx + o - 0.17, 11.2, cx + o + 0.17, 11.35), "trim")
        b.f(R(cx - 1.42, 11.35, cx + 1.42, 11.85), "white"); b.f(R(cx - 1.55, 11.85, cx + 1.55, 12.02), "trim")
        b.f(arc(cx, 12.02, 1.32, 1.22, 0, 180, 18), "dome")
        b.sh(arc(cx, 12.02, 1.32, 1.22, 0, 62, 8) + arc(cx - 0.75, 12.02, 1.32, 1.22, 62, 0, 8))
        b.f(R(cx - 0.06, 13.2, cx + 0.06, 13.4), "trim"); b.f(ell(cx, 13.53, 0.17, n=10), "trim")
    return b


def monument(ox):
    """Monument als Xiquets de Valls (ref/mon-004.jpg, ref/mon-castell.jpg): pilar de pedra que
    s'aprima, amb un castell esculpit en relleu pis a pis, sobre un socol amb l'escut. 11 m."""
    b = B("monument", ox, 17.5, label="Monument als Xiquets")
    hw = lambda y: 1.12 - (y - 2.0) * 0.80 / 9.0                                    # mitja amplada del pilar
    b.f(R(-2.0, 0, 2.0, 0.35), "stone2"); b.f(R(-1.45, 0.35, 1.45, 2.0), "stone")
    b.f([(-0.3, 1.5), (0.3, 1.5), (0.3, 0.95), (0, 0.7), (-0.3, 0.95)], "trim")     # escut
    b.f([(-hw(2), 2.0), (hw(2), 2.0), (hw(11), 11.0), (0, 12.3), (-hw(11), 11.0)], "stone")
    b.sh([(0.15, 2.0), (hw(2), 2.0), (hw(11), 11.0), (0, 12.3)])
    tiers = [(2.0, 4), (3.75, 3), (5.25, 3), (6.6, 2), (7.8, 2), (8.85, 2), (9.75, 1), (10.4, 1)]
    for i, (y, n) in enumerate(tiers):                                              # pinya i pisos, en relleu
        hgt = (tiers[i + 1][0] - y) if i + 1 < len(tiers) else 0.6
        w = hw(y + hgt * 0.5); r = min(0.15, w / n * 0.45)
        for sgn in (-1, 1):                                                         # caps que surten del perfil
            b.f(ell(sgn * hw(y + hgt * 0.84), y + hgt * 0.84, 0.1, 0.13, 8), "stone", "sm")
        for j in range(n):                                                          # un casteller: cos, cames i cap
            cx = -w + (j + 0.5) * 2 * w / n; bw = min(0.2, w / n * 0.72)
            b.l([(cx - bw, y + 0.06), (cx - bw, y + hgt * 0.64), (cx - bw * 0.55, y + hgt * 0.71), (cx + bw * 0.55, y + hgt * 0.71),
                 (cx + bw, y + hgt * 0.64), (cx + bw, y + 0.06)], 1.0)
            b.l([(cx, y + 0.06), (cx, y + hgt * 0.36)], 0.8)
            b.l(ell(cx, y + hgt * 0.85, r, r, 8), 1.0, closed=True)
        if i: b.l([(-hw(y), y), (hw(y), y)], 1.2, cut=True)
    return b


def ajuntament(ox):
    """Casa de la Vila (ref/aj-2017.jpg, ref/aj-6.jpg): quatre portes d'arc, pis noble amb balco
    corregut de tres obertures, segon pis amb la placa, cornisa, balustrada amb quatre gerros de
    petxina i coronament amb el rellotge i l'escut."""
    S = 0.86   # la facana fa uns 20,5 m d'ample per 17,5 d'alt: el dibuix esta mesurat a 24 i s'estreny
    b = B("ajuntament", ox, 9.8, label="Casa de la Vila", sx=S)
    b.f(R(0, 0, 24, 16.6), "stone")
    for yy in (1.2, 2.4, 3.6, 4.8): b.l([(0, yy), (24, yy)], 0.7)
    for x in (0, 5.65, 17.65, 23.3): b.f(R(x, 6.3, x + 0.7, 16.6), "trim")
    for cx in (3.3, 9.25, 14.75, 20.7):                                             # portes
        b.f(round_arch(cx - 1.8, 0, cx + 1.8, 3.4), "trim"); b.h(round_arch(cx - 1.38, 0, cx + 1.38, 3.35), mat="wood")
    b.f(R(-0.2, 5.85, 24.2, 6.3), "trim"); b.sh(R(0, 5.45, 24, 5.85))
    for cx in (3.3, 9.3, 12.0, 14.7, 20.7):                                         # pis noble
        b.f(R(cx - 1.0, 6.4, cx + 1.0, 10.2), "trim"); b.f(arc(cx, 10.2, 1.05, 0.75, 0, 180, 10), "trim")
        b.h(R(cx - 0.68, 6.5, cx + 0.68, 9.85), win=True)
    for x0, x1 in ((1.45, 5.15), (7.2, 16.8), (18.85, 22.55)):                      # balcons
        b.f(R(x0 - 0.15, 6.1, x1 + 0.15, 6.4), "trim"); b.f(R(x0, 6.4, x1, 7.45), "trim")
        n = int((x1 - x0) / 0.42)
        for j in range(1, n): b.l([(x0 + j * (x1 - x0) / n, 6.55), (x0 + j * (x1 - x0) / n, 7.2)], 1.0)
    b.f(R(-0.1, 11.25, 24.1, 11.6), "trim")
    for cx in (3.3, 9.3, 14.7, 20.7):                                               # segon pis
        b.f(R(cx - 1.0, 11.9, cx + 1.0, 15.3), "trim"); b.f(arc(cx, 15.3, 1.05, 0.6, 0, 180, 10), "trim")
        b.h(R(cx - 0.68, 12.0, cx + 0.68, 15.0), win=True)
        b.f(R(cx - 1.4, 11.6, cx + 1.4, 12.6), "trim")
        for j in range(1, 6): b.l([(cx - 1.4 + j * 2.8 / 6, 11.75), (cx - 1.4 + j * 2.8 / 6, 12.4)], 1.0)
    b.f(R(10.65, 12.7, 13.35, 14.5), "trim"); b.l(R(10.9, 12.95, 13.1, 14.25), 1.3, cut=True, closed=True)   # «Casa de la Vila»
    b.f(arc(12, 15.6, 1.3, 0.5, 0, 180, 10), "trim")
    b.sh(R(0, 15.9, 24, 16.6))
    b.f(R(-0.3, 16.6, 24.3, 17.1), "trim"); b.f(R(-0.55, 17.1, 24.55, 17.5), "trim")   # cornisa
    b.f(R(0.2, 17.5, 23.8, 18.55), "stone"); b.f(R(0.2, 18.35, 23.8, 18.55), "trim")   # balustrada
    for j in range(1, 52): b.l([(0.2 + j * 23.6 / 52, 17.65), (0.2 + j * 23.6 / 52, 18.3)], 1.0)
    for cx in (0.75, 6.0, 18.0, 23.25):                                             # gerros de petxina
        b.f(R(cx - 0.6, 17.5, cx + 0.6, 18.95), "trim")
        b.f(arc(cx, 18.95, 0.8, 1.0, 0, 180, 12), "trim")
        for a in (50, 70, 90, 110, 130): b.l([(cx, 19.0), (cx + 0.75 * math.cos(math.radians(a)), 19.0 + 0.93 * math.sin(math.radians(a)))], 0.8)
        b.f(ell(cx, 20.1, 0.2, n=8), "trim")
    b.f([(8.6, 17.5), (9.9, 17.5), (9.9, 19.6)] + arc(9.9, 17.5, 1.3, 2.1, 90, 180, 8)[1:-1], "trim")       # aletes
    b.f([(15.4, 17.5), (14.1, 17.5), (14.1, 19.6)] + arc(14.1, 17.5, 1.3, 2.1, 90, 0, 8)[1:-1], "trim")
    b.f(R(9.9, 17.5, 14.1, 20.7), "stone")                                          # cos del rellotge
    for x in (9.9, 13.65): b.f(R(x, 17.5, x + 0.45, 20.7), "trim")
    b.f(ell(12, 19.15, 1.12 / S, 1.12), "trim"); b.h(ell(12, 19.15, 0.82 / S, 0.82), mat="clock")
    b.f(R(9.6, 20.7, 14.4, 21.1), "trim")
    b.f([(9.9, 21.1), (14.1, 21.1), (13.2, 21.7), (10.8, 21.7)], "trim")
    b.f(ell(12, 22.15, 0.75, 0.8, 14), "trim")                                      # escut
    b.f([(11.5, 22.8), (12.5, 22.8), (12.25, 23.3), (12, 23.05), (11.75, 23.3)], "trim")
    return b


def top_antoni(u):   # coronament corb: arc central i contracorbes fins als extrems plans
    if u < 0.5: return 16.4 - 1.6 * (u / 0.5) ** 2
    if u < 0.85: return 13.4 + 1.4 * ((0.85 - u) / 0.35) ** 2
    return 13.4

def sant_antoni(ox):
    """Sant Antoni Abat (ref/l2.jpg, ref/ant-165.jpg, ref/ant-2.jpg): facana amb coronament corb,
    ull ovalat, fornicula del sant i portal; a la dreta la torre, fust de carreus i cos de mao amb
    una obertura d'arc per cara."""
    b = B("santantoni", ox, 9.0, label="Sant Antoni")
    top = [(6.25 + (i / 30 - 1) * 6.25, top_antoni(abs(i / 30 - 1))) for i in range(61)]
    b.f([(0, 0)] + top + [(12.5, 0)], "cream")
    b.k(top, 0.5 * 9.0, "trim")
    b.f(ell(6.25, 11.2, 1.5, 1.0, 20), "trim"); b.h(ell(6.25, 11.2, 1.15, 0.7, 18), win=True)    # ull
    b.f(R(5.2, 6.3, 7.3, 9.3), "trim"); b.f(arc(6.25, 9.3, 1.05, 0.8, 0, 180, 10), "trim")       # fornicula
    b.h(round_arch(5.65, 6.6, 6.85, 8.7))
    b.f([(6.0, 6.6), (6.5, 6.6), (6.42, 8.0), (6.25, 8.35), (6.08, 8.0)], "trim", "sm")           # el sant
    b.f(R(4.2, 0, 8.3, 5.2), "trim"); b.h(R(4.85, 0, 7.65, 4.5), mat="wood")                      # portal
    b.f([(3.7, 5.2), (8.8, 5.2), (8.8, 5.75), (7.4, 5.75), (6.25, 6.2), (5.1, 5.75), (3.7, 5.75)], "trim")
    for cx in (4.0, 8.5): b.f(ell(cx, 6.15, 0.35, n=10), "trim")
    # torre
    b.f(R(12.5, 0, 18.7, 19.2), "stone2"); b.sh(R(16.3, 0, 18.7, 19.2))
    for j in range(1, 16): b.l([(12.5, j * 1.2), (18.7, j * 1.2)], 0.7)
    b.sh(R(12.5, 18.5, 18.7, 19.2))
    b.f(R(12.2, 19.2, 19.0, 19.9), "trim")
    b.f(R(12.8, 19.9, 18.4, 25.6), "brick2"); b.sh(R(16.5, 19.9, 18.4, 25.6))
    for j in range(1, 14): b.l([(12.8, 19.9 + j * 0.42), (18.4, 19.9 + j * 0.42)], 0.6)
    b.f(round_arch(14.55, 21.4, 16.65, 23.4), "trim"); b.h(round_arch(14.8, 21.4, 16.4, 23.4))
    b.f(R(14.4, 21.1, 16.8, 21.4), "trim")
    b.f(R(12.5, 25.6, 18.7, 26.2), "trim")
    b.f([(12.7, 26.2), (18.5, 26.2), (15.6, 26.8)], "tile")
    return b


def top_carme(u):   # coronament mixtilini: mig punt central, espatlles i contracorbes
    if u < 0.5: return 17.3 + 4.6 * math.sqrt(1 - (u / 0.5) ** 2)
    return 17.3

def carme(ox):
    """El Carme (ref/l1.jpg, ref/car-174.jpg, ref/l7.jpg): facana llisa amb coronament mixtilini i
    la rosassa orlada d'esgrafiat blanc; a la dreta el campanaret: fust blanc, cos octogonal amb
    arcs, balustrada amb gerros, tambor amb ulls i cupuleta de rajola."""
    b = B("carme", ox, 7.3, label="El Carme")
    half = 9.5
    prof = []
    for i in range(0, 22):                                                          # mig punt i espatlla
        u = i / 40; prof.append((u * half, top_carme(u)))
    for t in range(0, 91, 9):                                                       # contracorba
        prof.append(((0.90 - 0.35 * math.cos(math.radians(t))) * half, 17.3 - 3.2 * math.sin(math.radians(t))))
    prof += [(x * half, y) for x, y in ((0.93, 14.6), (0.965, 14.95), (1.0, 14.7), (1.0, 13.9))]   # voluta
    right = [(half + x, y) for x, y in prof]; left = [(half - x, y) for x, y in prof][::-1]
    top = left + right[1:]
    b.f([(0, 0)] + top + [(19, 0)], "plaster")
    b.k(top, 0.55 * 7.3, "trim")
    for a in range(0, 360, 20):                                                     # orla d'esgrafiat de la rosassa
        b.f(ell(9.5 + 2.9 * math.cos(math.radians(a)), 15.0 + 2.9 * math.sin(math.radians(a)), 0.42, n=8), "trim", "th")
    b.f(ell(9.5, 15.0, 2.9), "trim"); b.f(ell(9.5, 15.0, 2.3), "stone2"); b.h(ell(9.5, 15.0, 1.75), win=True)
    for x in (8.9, 9.5, 10.1): b.l([(x, 13.4), (x, 16.6)], 0.8)
    for y in (14.4, 15.0, 15.6): b.l([(7.85, y), (11.15, y)], 0.8)
    b.f(R(8.3, 8.2, 10.7, 11.4), "trim"); b.f(arc(9.5, 11.4, 1.2, 0.95, 0, 180, 10), "trim")     # fornicula
    b.h(round_arch(8.75, 8.6, 10.25, 11.0), mat="niche")
    b.f([(9.2, 8.6), (9.8, 8.6), (9.72, 10.3), (9.5, 10.75), (9.28, 10.3)], "trim", "sm")         # la Mare de Deu
    for cx in (7.5, 11.5): b.f(R(cx - 0.3, 7.2, cx + 0.3, 8.6), "trim"); b.f(ell(cx, 8.95, 0.4, 0.45, 10), "trim")
    b.f([(7.2, 7.2), (11.8, 7.2), (11.0, 8.2), (8.0, 8.2)], "trim")
    b.f(R(6.6, 0, 12.4, 6.5), "trim"); b.f(R(6.2, 6.5, 12.8, 7.2), "trim")                        # portalada
    b.h(R(7.7, 0, 11.3, 6.0), mat="door")
    for cx in (1.5, 17.5):                                                          # finestres barroques
        b.f(R(cx - 0.75, 8.0, cx + 0.75, 10.6), "trim"); b.f(arc(cx, 10.6, 0.75, 0.6, 0, 180, 8), "trim")
        b.h(R(cx - 0.45, 8.3, cx + 0.45, 10.3), win=True)
    # campanaret
    b.f(R(19, 0, 25, 21.5), "white"); b.sh(R(22.8, 0, 25, 21.5))
    for x in (19, 24.45): b.f(R(x, 0, x + 0.55, 21.5), "brick")
    b.f(round_arch(21.0, 15.0, 23.0, 17.9), "brick"); b.h(round_arch(21.3, 15.0, 22.7, 17.9))
    b.sh(R(19, 20.8, 25, 21.5))
    b.f(R(18.7, 21.5, 25.3, 22.2), "trim")
    for cx in (19.15, 24.85): b.f(R(cx - 0.3, 22.2, cx + 0.3, 22.9), "trim"); b.f(ell(cx, 23.2, 0.33, 0.4, 8), "trim")   # gerros
    b.f(R(19.6, 22.2, 24.4, 27.0), "white"); b.sh(R(23.0, 22.2, 24.4, 27.0))        # cos octogonal (2,0 | 2,8... vist 4,8)
    for x in (19.6, 20.85, 22.85, 24.1): b.f(R(x, 22.2, x + 0.3, 27.0), "brick")
    b.f(round_arch(21.25, 22.8, 22.75, 25.3), "brick"); b.h(round_arch(21.45, 22.8, 22.55, 25.3))
    for x0 in (20.05, 23.35): b.h(round_arch(x0, 22.8, x0 + 0.6, 25.3))
    b.f(R(19.3, 27.0, 24.7, 27.55), "trim")
    b.f(R(19.7, 27.55, 24.3, 28.2), "white")                                        # balustrada
    for j in range(1, 12): b.l([(19.7 + j * 4.6 / 12, 27.65), (19.7 + j * 4.6 / 12, 28.1)], 0.8)
    b.f(R(20.3, 27.55, 23.7, 29.9), "white"); b.sh(R(22.7, 27.55, 23.7, 29.9))      # tambor
    for x in (20.3, 21.3, 22.45, 23.45): b.f(R(x, 27.55, x + 0.25, 29.9), "brick")
    b.f(ell(22, 29.0, 0.5, n=12), "brick"); b.h(ell(22, 29.0, 0.32, n=10))
    b.f(R(20.0, 29.9, 24.0, 30.35), "trim")
    b.f([(20.3, 30.35)] + arc(22, 30.35, 1.7, 2.0, 180, 0, 16) + [(23.7, 30.35)], "azulejo")     # cupuleta de rajola
    b.sh(arc(22, 30.35, 1.7, 2.0, 0, 60, 8) + arc(21.1, 30.35, 1.7, 2.0, 60, 0, 8))
    for a in (60, 90, 120): b.l([(22 + 1.7 * math.cos(math.radians(a)) * 0.2, 32.3), (22 + 1.7 * math.cos(math.radians(a)), 30.4)], 0.8)
    b.f(ell(22, 32.6, 0.28, n=8), "trim")
    b.k([(22, 32.6), (22, 34.6)], 1.3); b.k([(21.55, 33.7), (22.45, 33.7)], 1.3)
    return b


def cases(id, x0, x1, seed):
    """Teulades de poble sense nom, baixes i sense detall, per lligar el recull. No son cap edifici concret."""
    b = B(id, 0, 1, cls="far"); rnd = random.Random(seed); x = x0
    while x < x1 - 30:
        w = min(rnd.choice((46, 56, 64, 74, 86)), x1 - x); hgt = rnd.choice((34, 42, 50, 58, 66))
        if rnd.random() < 0.5:
            b.f([(x, 0), (x + w, 0), (x + w, hgt), (x + w / 2, hgt + 11), (x, hgt)], "far")
        else:
            b.f([(x, 0), (x + w, 0), (x + w, hgt), (x, hgt + rnd.choice((0, 7)))], "far")
        x += w
    return b


def serra():
    """La serra de Miramar al fons (nomes als estils amb plans de fondaria)."""
    b = B("serra", 0, 1, cls="serra"); rnd = random.Random(7)
    pts = [(0, 0)]
    for i in range(0, 28):
        x = i * 100; y = 190 + 46 * math.sin(i * 0.55 + 0.8) + 26 * math.sin(i * 1.37) + rnd.uniform(-8, 8)
        pts.append((x, y))
    b.f(pts + [(W, 0)], "serra")
    return b


def model():
    # ronda 41b: l'ordre invertit que ha demanat el propietari (el Carme a l'esquerra, la Biblioteca a la dreta).
    # ronda 43: uns 140 px de teulades baixes entre edificis;
    # les teulades fan tota la tira, darrere de tot
    return [serra(), cases("cases", -PAD, W + PAD, 3),
            carme(670), sant_antoni(995), nau(), campanar(),
            ajuntament(1905), monument(2287), biblioteca(2465)]


def flood(im):
    """La il·luminacio de nit, com a les fotos del propietari: el campanar encès de dalt a baix, el flanc de la nau
    amb un bassal de llum a cada tram entre contraforts (que queden foscos), la facana banyada, i als altres
    edificis focus arran de terra, un cada pocs metres, que s'apaguen cap amunt."""
    a = np.asarray(im).astype(np.float32); S = np.zeros(a.shape[:2], np.float32)
    xs = np.arange(a.shape[1], dtype=np.float32)[None, :] - PAD           # x del model; la columna es x + PAD
    def put(x0, x1, top, fn):
        x0, x1 = int(x0) + PAD, int(x1) + 1 + PAD; y0 = int(GROUND - top)
        t = np.clip((GROUND - np.arange(y0, GROUND)) / top, 0, 1)[:, None]
        S[y0:GROUND, x0:x1] = np.maximum(S[y0:GROUND, x0:x1], fn(t, xs[:, x0:x1]))
    m = {b.id: b for b in model()}; px = lambda mt: CX + mt * 8.5
    for b in m.values():
        if not b.label or b.id in ("campanar", "nau"): continue
        n = max(2, round((b.x1 - b.x0) / 60)); step = (b.x1 - b.x0) / n
        put(b.x0, b.x1, b.top, lambda t, x, b=b, step=step:
            0.95 * (1 - t) ** 0.8 * (0.70 + 0.30 * np.cos((x - b.x0 - step / 2) * 2 * np.pi / step)))   # ronda 43: lit higher up
    nau = m["nau"]
    put(px(25.5), nau.x1, nau.top, lambda t, x: 0.62 * (1 - 0.45 * t) + 0 * x)                 # facana
    pools = sum(np.exp(-((xs - px(6.0 + i * 3.0)) / (0.95 * 8.5)) ** 2) for i in range(7))
    put(px(4.5), px(25.5), 20.5 * 8.5, lambda t, x: 0.85 * (1 - t) ** 1.1 * pools[:, int(px(4.5)) + PAD:int(px(25.5)) + 1 + PAD])
    c = m["campanar"]
    put(c.x0, c.x1, c.top, lambda t, x: 0.80 - 0.12 * t + 0 * x)                                # el campanar, tot ell
    S *= a[..., 3] / 255
    rgb_ = a[..., :3]
    for lit in ((223, 233, 255), (255, 226, 160), (255, 243, 207)):       # el que ja fa llum (obertures, rellotge) no es banya
        S[np.abs(rgb_ - np.array(lit, np.float32)).sum(axis=2) < 30] = 0
    lum = (rgb_ @ np.array((0.3, 0.59, 0.11), np.float32)) / 150           # el focus conserva el relleu: clar sobre clar, fosc sobre fosc
    lamp = np.array((255, 206, 138), np.float32)[None, None, :] * np.clip(lum, 0.45, 1.12)[..., None]
    a[..., :3] += (lamp - rgb_) * S[..., None]
    return Image.fromarray(a.clip(0, 255).astype(np.uint8), "RGBA")



# ---------- the style: light and shade in the sky's tones ----------
def hexc(c): return "#%02x%02x%02x" % tuple(c)

def css(night):     # hi (reliefs), lit (walls), shade, dark (openings), far (the roofs with no name)
    hi, lit, shade, dark, far = ((150, 166, 214), (118, 136, 190), (84, 102, 158), (40, 52, 100), (62, 80, 134)) if night else \
                                ((250, 243, 232), (230, 216, 197), (204, 186, 163), (158, 138, 116), (222, 208, 189))   # ronda 43: warm cream, dark enough to read
    tone = lambda sel, c: f"{sel}{{fill:{hexc(c)};stroke:{hexc(c)};stroke-width:.7}}"
    s = ".l,.k{fill:none;stroke-linecap:round;stroke-linejoin:round}" + tone(".f", lit) + tone(".f.m-trim", hi)
    s += tone(".f.m-tile,.f.m-roof,.f.m-iron,.f.m-azulejo,.f.m-brick,.f.m-brick2", shade)
    s += f".k{{stroke:{hexc(dark)}}}.k.m-trim{{stroke:{hexc(hi)}}}.k.m-white{{stroke:{hexc(lit)}}}.s{{fill:{hexc(shade)};opacity:.55}}.h{{fill:{hexc(dark)}}}"
    s += ".tx,.serra,.cut,.f.sm,.f.th{display:none}"   # at 40 pt high only the shapes read: no textures, joints or small ornaments
    s +="" + tone(".far .f", far) + tone(".f.m-ground", shade)
    if night:
        s += ".h.w{fill:#ffe2a0}.h.m-clock{fill:#fff3cf}#campanar .h{fill:#dfe9ff}#campanar .k{stroke:#c9cde0}"
        s += "#campanar .f.m-iron{fill:#c9cde0;stroke:#c9cde0}#campanar .f.m-roof{fill:#aab4d2;stroke:#aab4d2}"
    return s

def svg(night):
    out = [f'<svg xmlns="http://www.w3.org/2000/svg" width="{W + 2 * PAD}" height="{H}" viewBox="{-PAD} 0 {W + 2 * PAD} {H}">', f"<style>{css(night)}</style>"]
    out += [b.svg() for b in model()]
    out.append(f'<g id="terra"><rect class="f m-ground" x="{-PAD - 10}" y="{GROUND}" width="{W + 2 * PAD + 20}" height="{H - GROUND + 10}"/></g></svg>')
    return "\n".join(out)


def main():
    import io
    global np, Image
    import numpy as np
    from PIL import Image
    for night, outs in ((False, ("ios/App/App/Assets.xcassets/valls.imageset/valls.png", "android/app/src/main/res/drawable-nodpi/valls.png")),
                        (True, ("ios/App/App/Assets.xcassets/valls-nit.imageset/valls-nit.png", "android/app/src/main/res/drawable-nodpi/valls_nit.png"))):
        png = subprocess.run(["rsvg-convert"], input=svg(night).encode(), capture_output=True, check=True).stdout
        im = Image.open(io.BytesIO(png)).convert("RGBA")
        if night: im = flood(im)
        im = im.resize((W, H // 2), Image.LANCZOS)   # 2700 x 440: the same width on screen, half the height
        for o in outs: im.save(ROOT / o, optimize=True)


def self_check():
    """The tower stands at the centre, is 74 m and the tallest; the order is the owner's."""
    m = {b.id: b for b in model()}
    c = m["campanar"]
    assert abs((c.x0 + c.x1) / 2 - CX) < 1 and abs(c.top / c.sc - 74) < 0.01, "the tower is off centre or not 74 m"
    assert all(b.top < c.top for b in m.values() if b is not c)
    xs = [(m[i].x0 + m[i].x1) / 2 for i in ("carme", "santantoni", "campanar", "ajuntament", "monument", "biblioteca")]
    assert xs == sorted(xs), "the order is broken"


if __name__ == "__main__":
    self_check(); main()
