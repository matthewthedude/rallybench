"""Houses of the village: harled or rubble walls with real openings, slate roofs in courses, skews, chimneys, dormers. A house stands in its lot: front wall at y = 0 with its middle at x = 0, y away from the viewer, z = 0 the ground at the front.
lod 0 = beside the road, 1 = from about 40 m, 2 = from about 140 m."""
import numpy as np
from build_mesh import Soup, MATS, frame, rgb, turn_z, unit

STONE, WHITE, DARK, LEAD = rgb("#d8cdb8"), rgb("#f4f2ea"), rgb("#2a2c2e"), rgb("#6e7276"); GLASS = "glass"


class Wall:
    """A wall seen from outside: u to the right, w up, y into the house. o = its lower left corner, x = direction of u."""
    def __init__(s, o, x): s.M = frame(o, x)
    def box(s, S, lo, hi, *a, **k): S.box(lo, hi, *a, M=s.M, **k)
    def quads(s, S, Q, *a, uv=None, **k): Q = np.asarray(Q, float); S.quads(Q @ s.M[:, :3].T + s.M[:, 3], *a, uv=uv, **k)


def walls(S, W, length, top, holes, mat, tint, lod, foot=-.4, reveal=.17, hint=()):
    """top(u) = height of the wall. holes: (u0, u1, w0, w1, …). Cells between all edges, so that the grime can follow the sills."""
    H = [h[:4] for h in holes]; us = {0.0, float(length), *hint}; ws = {foot, .3}; [us.update((a, b)) for a, b, _, _ in H]; [ws.update((c, d)) for _, _, c, d in H]; low = min(top(0.0), top(float(length)))
    if lod == 0:
        ws.update((0.0, .8, low - .3)); [us.update((max(a - .14, 0), min(b + .14, length))) for a, b, _, _ in H]; [ws.update((c - .1, c - .5)) for _, _, c, _ in H]
        g = sorted(us); [us.update(np.linspace(a, b, int(np.ceil((b - a) / 1.3)) + 1)[1:-1]) for a, b in zip(g, g[1:]) if b - a > 1.6]
    us, ws = np.array(sorted(us)), np.array(sorted(w for w in ws if foot <= w < 40)); Q, G = [], []

    def grime(u, w):
        g = .10 + .62 * np.exp(-max(w, 0) / .30) + .26 * np.exp(-max(top(u) - w, 0) / .28)
        for a, b, c, d in H:
            if a - .16 <= u <= b + .16 and w < c - .02: g = max(g, .16 + .60 * np.exp(-(c - w) / .75))
        return min(g, 1)
    for a, b in zip(us, us[1:]):
        if b - a < 1e-6: continue
        ta, tb = top(a), top(b); m = min(ta, tb); lv = [w for w in ws if w < m - 1e-6]; mid = (a + b) / 2
        cells = [((a, p), (b, p), (b, q), (a, q)) for p, q in zip(lv, lv[1:])] + [((a, lv[-1]), (b, lv[-1]), (b, tb), (a, ta))]
        for c in cells:
            w = (c[0][1] + min(c[2][1], c[3][1])) / 2
            if any(h[0] < mid < h[1] and h[2] < w < h[3] for h in H): continue
            Q.append([(u, 0, z) for u, z in c]); G.append([grime(u, z) for u, z in c])
    W.quads(S, Q, mat, tint, np.array(G))
    for a, b, c, d in H:
        r = reveal; W.quads(S, [[(a, 0, c), (a, r, c), (a, r, d), (a, 0, d)], [(b, r, c), (b, 0, c), (b, 0, d), (b, r, d)], [(a, 0, d), (a, r, d), (b, r, d), (b, 0, d)], [(a, 0, c), (b, 0, c), (b, r, c), (a, r, c)]], mat, tint, .2)


def pane(S, W, u0, u1, w0, w1, y, full, look):
    """Glass. full = the whole window (for curtains), look = (kind of curtain, how far they are drawn, light inside), seed."""
    a, b, c, d = full; f = lambda u, w: ((u - a) / (b - a), (w - c) / (d - c)); W.quads(S, [[(u0, y, w0), (u1, y, w0), (u1, y, w1), (u0, y, w1)]], GLASS, look[:3], look[3], uv=[[f(u0, w0), f(u1, w0), f(u1, w1), f(u0, w1)]])


def margin(S, W, h, trim, mat, lod, wide=.14, sill=True):
    a, b, c, d = h; p = -.022
    if lod == 2: W.quads(S, [[(a - wide, -.012, c - .08), (b + wide, -.012, c - .08), (b + wide, -.012, d + wide), (a - wide, -.012, d + wide)]], mat, trim); return
    k = "Y" if lod == 0 else "YzxX"; W.box(S, (a - wide, p, c), (a, 0, d + wide), mat, trim, .22, k); W.box(S, (b, p, c), (b + wide, 0, d + wide), mat, trim, .22, k); W.box(S, (a, p, d), (b, 0, d + wide), mat, trim, .28, "YxX")
    if sill: W.box(S, (a - wide - .02, -.075, c - .085), (b + wide + .02, .10, c), mat, trim, .34, "Y")


def window(S, W, h, trim, look, lod, bars=(2, 1), frame_=WHITE):
    """Sash window: the upper half stands in front of the lower one. bars = panes across, panes up in every half."""
    a, b, c, d = h; full = h
    m = (c + d) / 2; bar = lambda y, *q: W.quads(S, [[(u, y, w), (v, y, w), (v, y, z), (u, y, z)] for u, v, w, z in q], "paint", frame_)
    if lod == 2: bar(-.016, (a, b, c, d)); [pane(S, W, a + .09, b - .09, w, z, -.02, full, look) for w, z in ((c + .11, m - .03), (m + .03, d - .09))]; return                    # the white frame is less than a pixel wide, but without it the house turns darker
    if lod == 1: pane(S, W, a, b, c, d, .14, full, look); bar(.125, (a, a + .09, c, d), (b - .09, b, c, d), (a + .09, b - .09, d - .095, d), (a + .09, b - .09, c, c + .12), (a + .09, b - .09, m - .03, m + .03), *[((a + b) / 2 - .012, (a + b) / 2 + .012, c + .12, d - .095)] * (bars[0] > 1)); return
    f = .055; box = lambda lo, hi, k="Y": W.box(S, lo, hi, "paint", frame_, .14, k)
    box((a, .09, c), (a + f, .17, d), "YxzZ"); box((b - f, .09, c), (b, .17, d), "YXzZ"); box((a + f, .09, d - f), (b - f, .17, d), "YxXZ"); box((a + f, .09, c), (b - f, .17, c + .07), "YxXz")
    for lo, hi, y in ((m, d - f, .105), (c + .07, m, .135)):
        up = lo == m; box((a + f, y, lo - (.022 if up else 0)), (b - f, y + .03, lo + (.022 if up else .055)), "YxX"); box((a + f, y, hi - (.04 if up else .024)), (b - f, y + .03, hi + (0 if up else .02)), "YxX"); box((a + f, y, lo), (a + f + .035, y + .03, hi), "Yx"); box((b - f - .035, y, lo), (b - f, y + .03, hi), "YX")
        nx, ny = bars; [box((x - .010, y + .004, lo), (x + .010, y + .022, hi), "YzZ") for x in np.linspace(a + f, b - f, nx + 1)[1:-1]]; [box((a + f, y + .004, z - .010), (b - f, y + .022, z + .010), "YxX") for z in np.linspace(lo, hi, ny + 1)[1:-1]]; pane(S, W, a + f, b - f, lo, hi, y + .014, full, look)


def door(S, W, h, trim, colour, lod, look=None, half=False):
    a, b, c, d = h; fan = look is not None and d - c > 2.25; t = d - .36 if fan else d
    if lod == 2: W.quads(S, [[(a, -.018, c), (b, -.018, c), (b, -.018, t), (a, -.018, t)]], "boards", colour, .25); return
    e = .06 * lod
    if fan: pane(S, W, a + e, b - e, t + e * .6, d - e, .12, (a, b, c, d), look)
    if lod == 1: W.quads(S, [[(a, .14, c), (b, .14, c), (b, .14, d), (a, .14, d)]], "paint", WHITE, .2); W.quads(S, [[(a + e, .13, c), (b - e, .13, c), (b - e, .13, t - .03), (a + e, .13, t - .03)]], "paint", colour, .25); W.box(S, (a - .3, -.45, -.05), (b + .3, 0, .15), "concrete", STONE, .4, "Yz"); return
    f = .06; w = WHITE; W.box(S, (a, .07, c), (a + f, .17, d), "paint", w, .2, "Yxz"); W.box(S, (b - f, .07, c), (b, .17, d), "paint", w, .2, "YXz"); W.box(S, (a + f, .07, d - f), (b - f, .17, d), "paint", w, .2, "YxX")
    if fan: W.box(S, (a + f, .08, t - .03), (b - f, .17, t + .04), "paint", w, .2, "YxX"); W.box(S, ((a + b) / 2 - .012, .10, t), ((a + b) / 2 + .012, .13, d - f), "paint", w, .1, "Yz")
    a, b = a + f, b - f; t = t - (.03 if fan else f); W.quads(S, [[(a, .125, c), (b, .125, c), (b, .125, t), (a, .125, t)]], "boards" if half else "paint", colour, .30)
    if half: W.box(S, (a, .105, c + 1.02), (b, .125, c + 1.12), "paint", colour, .2, "Y"); [W.box(S, (a, .105, z), (a + .55, .125, z + .04), "paint", DARK, .3, "Y") for z in (c + .25, c + .85, c + 1.3, t - .25)]
    else:
        m = (a + b) / 2
        for x0, x1 in ((a + .10, m - .045), (m + .045, b - .10)):
            for z0, z1 in ((c + .20, c + .80), (c + .98, t - .13)): W.box(S, (x0, .112, z0), (x1, .125, z1), "paint", colour, .2, "Y"); W.box(S, (x0 + .05, .104, z0 + .05), (x1 - .05, .112, z1 - .05), "paint", colour, .15, "Y")
        W.box(S, (m - .11, .118, c + .86), (m + .11, .125, c + .92), "paint", rgb("#b9a262"), .1, "Y")
    q = Soup().lathe([(0.012, 0), (.012, .035), (.030, .045), (.032, .062), (.018, .078), (.001, .08)], "paint", rgb("#b9a262"), 10); K = np.c_[np.stack([[1, 0, 0], [0, 0, 1.0], [0, -1.0, 0]], 1), [b - .09, .12, c + 1.0]]; S.add(Soup().add(q, K), W.M)
    W.box(S, (a - .32, -.50, -.3), (b + .32, 0, .15), "concrete", STONE, .45, "Yz"); W.box(S, (a - .02, -.02, .15), (b + .02, .12, max(c, .17)), "concrete", STONE, .4, "Y")


def slates(S, p, x, up, run, long, lod, left=None, right=None, seed=0, moss=.2, tint=(1, 1, 1)):
    """A slope of slates: p = lower left corner, x along the eaves, up the slope. run = its width, long = its length; left(t), right(t): borders for slopes that are cut at an angle."""
    x, up = unit(x), unit(up); n = np.cross(x, up); left = left or (lambda t: 0.0); right = right or (lambda t: run); P = lambda u, t, h: p + x * u + up * t + n * h
    if lod: S.quads([[P(left(0), 0, .02), P(right(0), 0, .02), P(right(long), long, .02), P(left(long), long, .02)]], "slate", tint, moss, uv=[[(left(0), 0), (right(0), 0), (right(long), long), (left(long), long)]]); S.quads([[P(left(0), 0, -.05), P(right(0), 0, -.05), P(right(0), 0, .02), P(left(0), 0, .02)]], "slate", tint, .5) if lod == 1 else None; return
    r = np.random.default_rng(seed); k = int(round(long / .2)); st = long / k; Q, U, G = [], [], []; bend = r.normal(0, .007, (9, 9)); from numpy import interp
    def wave(u, t): a, b = np.clip(u / max(run, .1), 0, 1) * 7.99, np.clip(t / long, 0, 1) * 7.99; i, j = int(a), int(b); f, g = a - i, b - j; return (bend[i, j] * (1 - f) + bend[i + 1, j] * f) * (1 - g) + (bend[i, j + 1] * (1 - f) + bend[i + 1, j + 1] * f) * g
    for i in range(k):
        t0, t1 = i * st, (i + 1) * st; a0, b0, a1, b1 = left(t0), right(t0), left(t1), right(t1); m = max(1, int(np.ceil((b0 - a0) / 1.25)))
        for j in range(m):
            f, g = j / m, (j + 1) / m; q = [(a0 + (b0 - a0) * f, t0, .021), (a0 + (b0 - a0) * g, t0, .021), (a1 + (b1 - a1) * g, t1, .006), (a1 + (b1 - a1) * f, t1, .006)]; h = [wave(u, t) for u, t, _ in q]; Q.append([P(u, t, z + w) for (u, t, z), w in zip(q, h)]); U.append([(u, i * .2 + (.2 if e > 1 else 0)) for e, (u, t, _) in enumerate(q)]); G.append([moss + .25 * np.exp(-t / .5)for _, t, _ in q])
            Q.append([P(q[0][0], t0, -.004 + h[0]), P(q[1][0], t0, -.004 + h[1]), Q[-1][1], Q[-1][0]]); U.append([(q[0][0], i * .2 + .012), (q[1][0], i * .2 + .012), (q[1][0], i * .2 + .022), (q[0][0], i * .2 + .022)]); G.append([.7] * 4)
    S.quads(Q, "slate", tint, np.array(G), uv=np.array(U))


def chimney(S, x, y, z0, z1, a, b, mat, tint, lod, pots=2, seed=0):
    """Stack of a x b metres around (x, y), coping and pots."""
    S.box((x - a / 2, y - b / 2, z0), (x + a / 2, y + b / 2, z1), mat, tint, .28 if lod else .34, "zZ"); S.box((x - a / 2 - .06, y - b / 2 - .06, z1 - .13), (x + a / 2 + .06, y + b / 2 + .06, z1), "concrete", STONE, .45, "Z" if lod < 2 else "zZ"); S.box((x - a / 2 - .02, y - b / 2 - .02, z1), (x + a / 2 + .02, y + b / 2 + .02, z1 + .07), "concrete", STONE, .5, "z")
    r = np.random.default_rng(seed); n = (14, 7, 4)[lod]
    for k in range(pots):
        q = (k - (pots - 1) / 2) * min(.42, (b - .3) / max(pots - 1, 1)) if pots > 1 else 0; h = r.uniform(.42, .72); c = rgb(("#a9674a", "#b58a5c", "#9c5a44", "#c2a171")[r.integers(4)]); prof = [(.125, 0), (.13, .04), (.115, .08), (.10, h - .1), (.125, h - .06), (.125, h), (.09, h), (.085, h - .2)] if lod == 0 else [(.12, 0), (.105, h * .8), (.125, h)] if lod == 1 else [(.11, 0), (.11, h)]
        S.lathe(prof, "paint" if lod == 2 else "concrete", tuple(min(1, v * 1.45) for v in c), n, (x, y + q, z1 + .06), .4)


def skews(S, L, W, He, a, lod, tint=STONE, ends=(-1, 1)):
    """Copings of the gables, laid on the slope, with a block at the eaves."""
    ln = (W / 2 + .10) / np.cos(a)
    for e in ends:
        for back in (0, 1):
            up = np.array([0, (-1 if back else 1) * np.cos(a), np.sin(a)]); o = np.array([e * L / 2, W + .10 if back else -.10, He - .10 * np.tan(a)]); M = frame(o, up, [(1.0 if back else -1.0), 0, 0])
            ys = sorted((M[0, 1] * e * .045, -M[0, 1] * e * .20)); k = max(1, int(ln / .85)) if lod == 0 else 1
            for i in range(k): g = .006 if k > 1 else 0; S.box((ln * i / k + g, ys[0], -.05), (ln * (i + 1) / k - g, ys[1], .125), "concrete", tint, .42, "z", M=M)
            if lod == 0: S.box((e * L / 2 + (-.05 if e < 0 else -.21), (W + .02 if back else -.20), He - .34), (e * L / 2 + (.21 if e < 0 else .05), (W + .20 if back else -.02), He - .06), "concrete", tint, .45)


def ridge(S, x0, x1, y, z, a, lod, colour="#7d6a5f"):
    c = rgb(colour); k = max(1, int((x1 - x0) / .46)) if lod == 0 else 1; w, h = .17, .17 * np.tan(a)
    for i in range(k):
        p, q = x0 + (x1 - x0) * i / k + (.004 if k > 1 else 0), x0 + (x1 - x0) * (i + 1) / k; t = .055; S.quads([[(p, y - w, z - h + t), (q, y - w, z - h + t), (q, y, z + t + .03), (p, y, z + t + .03)], [(q, y + w, z - h + t), (p, y + w, z - h + t), (p, y, z + t + .03), (q, y, z + t + .03)]] + ([[(p, y - w, z - h + t - .03), (q, y - w, z - h + t - .03), (q, y - w, z - h + t), (p, y - w, z - h + t)], [(q, y + w, z - h + t - .03), (p, y + w, z - h + t - .03), (p, y + w, z - h + t), (q, y + w, z - h + t)]] if lod == 0 else []), "concrete", c, .35)


def gutter(S, x0, x1, y, z, lod, colour, down=None, side=-1):
    """Half round gutter in front of the eaves, side = -1 front, 1 back; down = x of the pipe."""
    if lod == 2: return
    if lod == 1: S.box((x0, min(y, y + side * .10), z - .09), (x1, max(y, y + side * .10), z), "paint", colour, .4, "xX")
    else:
        w = np.linspace(np.pi, 2 * np.pi, 7); c = y + side * .06; P = np.stack([np.stack([np.full(7, x), c + .06 * np.cos(w), z + .06 * np.sin(w)], 1) for x in np.linspace(x0, x1, 4)]); S.grid(P, "paint", colour, .4, flip=True); S.quads([[(x0, c - .06, z - .012), (x1, c - .06, z - .012), (x1, c + .06, z - .012), (x0, c + .06, z - .012)]], "paint", (.10, .10, .09), .8)
        for x in np.arange(x0 + .3, x1, .95): S.box((x - .012, min(y, c + side * .062), z - .07), (x + .012, max(y, c + side * .062), z - .058), "paint", colour, .4)
    if down is not None: g = lambda v: v if side < 0 else 2 * y - v; S.tube([(down, y + side * .06, z - .05), (down, y + side * .06, z - .16), (down, y - side * .045, z - .42), (down, y - side * .045, .22), (down, y + side * .03, .08)], .036, "paint", colour, 8 if lod == 0 else 4, .4, caps=False)


def dormer(S, xc, He, a, wall, trim, lod, look, w=1.35, h=1.12, sill=.17, seed=0, cheeks="slate", frame_=WHITE):
    """Window under its own small roof, flush with the front wall, its sill just above the eaves."""
    b = np.radians(44); z1 = He + sill + h + .22; yb = lambda z: max((z - He) / np.tan(a), 0); zr = z1 + w / 2 * np.tan(b); mat, tint = wall; W = Wall((xc - w / 2, -.004, 0), (1, 0, 0)); hole = (.24, w - .24, He + sill, He + sill + h); top = lambda u: z1 + min(u, w - u) * np.tan(b)
    walls(S, W, w, top, [hole] if lod < 2 else [], mat, tint, lod, foot=He + sill - .02, hint=(w / 2,)); margin(S, W, hole, trim[1], trim[0], lod, .11); window(S, W, hole, trim, look, lod, frame_=frame_)
    for e in (-1, 1): x = xc + e * w / 2; q = [(x, 0, He), (x, 0, z1), (x, yb(z1), z1)]; S.poly(q if e < 0 else q[::-1], cheeks if lod == 0 else "slate", (1, 1, 1), .3)
    ov = .10; ln = (w / 2 + ov) / np.cos(b); z0 = z1 - ov * np.tan(b)
    for e in (-1, 1):
        up = np.array([-e * np.cos(b), 0, np.sin(b)]); f = lambda t: yb(z0 + t * np.sin(b)) + .13
        if e < 0: slates(S, np.array([xc - w / 2 - ov, yb(zr) + 0.0, z0]), (0, -1, 0), up, yb(zr) + .13, ln, lod, left=lambda t: yb(zr) + .0 - (f(t) - .13), right=lambda t: yb(zr) + .13, seed=seed, moss=.25)
        else: slates(S, np.array([xc + w / 2 + ov, -.13, z0]), (0, 1, 0), up, yb(zr) + .13, ln, lod, left=lambda t: 0.0, right=lambda t: f(t), seed=seed + 1, moss=.25)
        if lod < 2: M = frame((xc + e * (w / 2 + ov), -.13, z0), up, [0, 1.0, 0] if e > 0 else [0, 1.0, 0]); S.quads(np.array([[(xc + e * (w / 2 + ov), -.135, z0 - .11), (xc, -.135, zr - .11), (xc, -.135, zr + .03), (xc + e * (w / 2 + ov), -.135, z0 + .03)]])[:, ::(1 if e < 0 else -1)], "paint", trim[2], .25)
    if lod < 2: S.tube([(xc, -.14, zr + .035), (xc, yb(zr), zr + .035)], .05, "paint", LEAD, 6, .3)


def house(lod, L=9.0, W=6.2, He=2.75, pitch=43, mat="harl", tint=WHITE, trim="#3b4046", trim_mat="paint", door_colour="#7a2422", front=(), back=(), left=(), right=(), dormers=(), stacks=(-1, 1), skew=True, foot=-.4, seed=0, lit=(), pipes="#33383c", gut=True, aerial=False, slate=(1, 1, 1), bars=(2, 1), frame_=WHITE, sign=None, moss=.2, stack=(.62, 1.15, .95)):
    """front, back, left, right: openings (kind, middle, width, sill, height) with kind w = window, d = door, D = boarded double door, s = shop window; the middle counts from the middle of the wall. lit: numbers of the windows with light."""
    S = Soup(); r = np.random.default_rng(900 + seed); a = np.radians(pitch); T = (trim_mat, rgb(trim) if isinstance(trim, str) else trim, WHITE); pc = rgb(pipes); no = [0]
    def look():
        k = no[0]; no[0] += 1; return (float(r.choice([.15, .45, .75, .95])), float(r.uniform(.12, .9)), float(k in lit) * r.uniform(.6, 1), float(r.uniform(.02, .98)))
    sides = ((front, Wall((-L / 2, 0, 0), (1, 0, 0)), L), (right, Wall((L / 2, 0, 0), (0, 1, 0)), W), (back, Wall((L / 2, W, 0), (-1, 0, 0)), L), (left, Wall((-L / 2, W, 0), (0, -1, 0)), W))
    for i, (ops, w, ln) in enumerate(sides):
        gable = i in (1, 3); top = (lambda u: He + min(u, W - u) * np.tan(a)) if gable else (lambda u: He); H = [(ln / 2 + c - b / 2, ln / 2 + c + b / 2, z, z + h) for _, c, b, z, h in ops]; walls(S, w, ln, top, H if lod < 2 else [], mat, tint, lod, foot, hint=(W / 2,) if gable else ())
        for (kind, *_), h in zip(ops, H):
            if T[0] != "none": margin(S, w, h, T[1], T[0], lod, .14 if kind != "s" else .10, kind in "ws")
            if kind in "ws": window(S, w, h, T, look(), lod, bars if kind == "w" else (3, 1), frame_)
            elif kind == "D": door(S, w, h, T, rgb(door_colour), lod, None, True)
            else: door(S, w, h, T, rgb(door_colour), lod, look())
        if mat == "rubble" and lod == 0 and T[0] != "none":                                 # dressed quoins
            for z in np.arange(0, He - .2, .30): q = .34 if int(z / .3) % 2 else .20; [w.box(S, (u0, -.014, z + .008), (u1, 0, z + .292), "concrete", STONE, .35, "Y") for u0, u1 in ((0, q), (ln - q, ln))]
    over = .13; ln = (W / 2 + over) / np.cos(a); z0 = He - over * np.tan(a); inset = .17 if skew else -.09; up = np.array([0, np.cos(a), np.sin(a)]); dn = np.array([0, -np.cos(a), np.sin(a)]); run = L - 2 * inset
    slates(S, np.array([-L / 2 + inset, -over, z0]), (1, 0, 0), up, run, ln, lod, seed=seed, moss=moss, tint=slate); slates(S, np.array([L / 2 - inset, W + over, z0]), (-1, 0, 0), dn, run, ln, lod, seed=seed + 7, moss=moss + .1, tint=slate); zr = He + W / 2 * np.tan(a)
    if skew: skews(S, L, W, He, a, lod)
    elif lod == 0: [S.quads([[(e * (L / 2 + .09), y0, z0 - .06), (e * (L / 2 + .09), W / 2, zr - .04), (e * (L / 2 + .09), W / 2, zr + .02), (e * (L / 2 + .09), y0, z0 + .01)]][::1] if (e < 0) == (y0 > 0) else [[(e * (L / 2 + .09), y0, z0 + .01), (e * (L / 2 + .09), W / 2, zr + .02), (e * (L / 2 + .09), W / 2, zr - .04), (e * (L / 2 + .09), y0, z0 - .06)]], "paint", T[2], .3) for e in (-1, 1) for y0 in (-over, W + over)]
    if lod < 2: ridge(S, -L / 2 + inset, L / 2 - inset, W / 2, zr, a, lod)
    for k, e in enumerate(stacks): sa, sb, sh = stack; chimney(S, e * (L / 2 - sa / 2 - .02), W / 2, zr - .75, zr + sh, sa, sb, mat, tint, lod, 2 + (seed + k) % 2, seed * 3 + k)
    for k, x in enumerate(dormers): dormer(S, x, He, a, (mat, tint), T, lod, look(), seed=seed + 20 + k, frame_=frame_)
    if gut:
        gutter(S, -L / 2 + inset, L / 2 - inset, -over + .02, z0 + .005, lod, pc, L / 2 - inset - .12); gutter(S, -L / 2 + inset, L / 2 - inset, W + over - .02, z0 + .005, lod, pc, None, 1)
    if aerial and lod == 0:
        x, y = stacks[0] * (L / 2 - .3) if stacks else 0, W / 2 - .3; z = zr + stack[2]; S.tube([(x, y - .35, z - .5), (x, y - .35, z + 1.5)], .014, "paint", LEAD, 6, thin=True); S.tube([(x - .55, y - .35, z + 1.4), (x + .6, y - .35, z + 1.4)], .008, "paint", LEAD, 4, thin=True); [S.tube([(x + q, y - .35 - w, z + 1.4), (x + q, y - .35 + w, z + 1.4)], .005, "paint", LEAD, 4, thin=True) for q, w in zip(np.linspace(-.5, .55, 7), np.linspace(.30, .16, 7))]
    return S


# ---------------------------------------------------------------- a few buildings that are not cottages
def shed(lod, L=11.0, W=8.4, He=3.3, pitch=27, seed=0):
    """Boat shed of rusty corrugated iron on a rubble base, big doors of boards in the gable (at y = 0; the ridge goes away from the viewer)."""
    S = Soup(); a = np.radians(pitch); b = .75; K = turn_z(0)
    for o, x, ln, g in (((-W / 2, 0, 0), (1, 0, 0), W, 1), ((W / 2, 0, 0), (0, 1, 0), L, 0), ((W / 2, L, 0), (-1, 0, 0), W, 1), ((-W / 2, L, 0), (0, -1, 0), L, 0)):
        w = Wall(o, x); top = (lambda u: He + min(u, W - u) * np.tan(a)) if g else (lambda u: He); gate = [(W / 2 - 2.0, W / 2 + 2.0, .0, 3.25)] if g and o[1] == 0 else [(ln / 2 - .55, ln / 2 + .55, 1.35, 2.35)] if not g else []
        walls(S, w, ln, lambda u: b, [(c, d, e, b) for c, d, e, f in gate if e < b] if lod < 2 else [], "rubble", (1, 1, 1), lod, -.8, .3); iron = Wall(np.array(o, float) + np.cross([0, 0, 1.0], x) * .03, x); us = sorted({0, ln, *([ln / 2] if g else []), *[q for h in gate for q in h[:2]]}); Q = []
        for p, q in zip(us, us[1:]):
            m = (p + q) / 2; h = [h for h in gate if h[0] < m < h[1]]; zz = [(b - .06, top(p), top(q))] if not h else ([(b - .06, h[0][2], h[0][2])] if h[0][2] > b else []) + [(h[0][3], top(p), top(q))]; Q += [[(p, 0, z0), (q, 0, z0), (q, 0, zq), (p, 0, zp)] for z0, zp, zq in zz]
        iron.quads(S, Q, "iron", (1, 1, 1), .35)
        for c, d, e, f in gate:
            if g:
                for x0, x1 in ((c - .04, ln / 2 - .02), (ln / 2 + .02, d + .04)):
                    w.box(S, (x0, -.07, .06), (x1, -.01, f + .05), "boards", rgb("#4d6470"), .5, "Y")
                    if lod == 0: [w.box(S, (x0 + .05, -.10, z), (x1 - .05, -.07, z + .14), "wood", (.8, .8, .8), .4, "Y") for z in (.35, 1.6, 2.85)]
                if lod == 0: w.box(S, (c - 2.0, -.12, f + .06), (d + .3, -.04, f + .12), "iron", (.6, .6, .6), .5)
            else: window(S, w, (c, d, e, f), None, (.5, .0, 0, .3), max(lod, 1))
    ov = .22; ln = (W / 2 + ov) / np.cos(a); z0 = He - ov * np.tan(a)
    for e in (-1, 1):
        up = np.array([-e * np.cos(a), 0, np.sin(a)]); o = np.array([e * (W / 2 + ov), -.25 if e > 0 else L + .25, z0]); x = np.array([0, e * 1.0, 0]); n = np.cross(x, up); long = L + .5; ps = np.linspace(0, long, 2 if lod else 7); r = np.random.default_rng(seed + (e > 0))
        for p, q in zip(ps, ps[1:]):
            h = 0 if lod else r.uniform(0, .02); c = [o + x * u + up * t + n * (h + .03) for u, t in ((p, 0), (q + .0, 0), (q + .0, ln), (p, ln))]; S.quads([c], "iron", tuple(np.full(3, 1 if lod else r.uniform(.8, 1.1))), .4, uv=[[(p, 0), (q, 0), (q, ln), (p, ln)]]); S.quads([[c[3] - n * .05, c[2] - n * .05, c[1] - n * .05, c[0] - n * .05]], "iron", (.5, .45, .4), .6)
    zr = He + W / 2 * np.tan(a); S.tube([(0, -.26, zr + .05), (0, L + .26, zr + .05)], .10, "iron", (.8, .8, .8), 8 if lod == 0 else 4, .5); return S


def kirk(lod, seed=0):
    """Small kirk of rubble with dressed edges, three pointed windows on each side, bellcote on the gable (at y = 0, seen from the road)."""
    S = Soup(); L, W, He, a = 13.0, 7.2, 4.1, np.radians(52); r = np.random.default_rng(seed); T = STONE; tn = np.tan(a)
    def pointed(w, u, z, b, h, n=5):
        """Lancet window laid into the wall: dressed surround, sunk dark glass."""
        t = np.linspace(0, 1, n); arc = [(b / 2 * (1 - q * q * .0) * np.cos(q * np.pi / 3) * 2 - b / 2, np.sin(q * np.pi / 3) * b) for q in t]; right = [(b / 2, 0)] + [(x, h - b * .866 + y) for x, y in arc]; left = [(-x, y) for x, y in right[::-1]]; o = np.array(right[1:-1] + [(0, h)] + left[1:-1]); poly = np.array([(b / 2, 0)] + list(o) + [(-b / 2, 0)])
        g = [(u + x, -.035, z + y) for x, y in poly]; uv = [((x + b / 2) / b, y / h) for x, y in poly]; S.poly(np.array(g) @ w.M[:, :3].T + w.M[:, 3], GLASS, (.05, 0, .55 if lod < 2 else .3), .5, uv=np.array(uv))
        if lod < 2:
            big = poly * [1.0, 1.0] + np.c_[np.sign(poly[:, 0]) * .13, np.where(poly[:, 1] > .1, .12, -.10)]
            for i in range(len(poly) - 1): p, q, P, Q = poly[i], poly[i + 1], big[i], big[i + 1]; w.quads(S, [[(u + p[0], -.06, z + p[1]), (u + P[0], -.06, z + P[1]), (u + Q[0], -.06, z + Q[1]), (u + q[0], -.06, z + q[1])], [(u + p[0], -.03, z + p[1]), (u + p[0], -.06, z + p[1]), (u + q[0], -.06, z + q[1]), (u + q[0], -.03, z + q[1])], [(u + P[0], -.06, z + P[1]), (u + P[0], 0, z + P[1]), (u + Q[0], 0, z + Q[1]), (u + Q[0], -.06, z + Q[1])]], "concrete", T, .3)
            w.box(S, (u - b / 2 - .16, -.12, z - .13), (u + b / 2 + .16, 0, z - .02), "concrete", T, .45, "Y")
    for o, x, ln, g in (((-W / 2, 0, 0), (1, 0, 0), W, 1), ((W / 2, 0, 0), (0, 1, 0), L, 0), ((W / 2, L, 0), (-1, 0, 0), W, 1), ((-W / 2, L, 0), (0, -1, 0), L, 0)):
        w = Wall(o, x); walls(S, w, ln, (lambda u: He + min(u, W - u) * tn) if g else (lambda u: He), [], "rubble", (1, 1, 1), lod, -4.5, hint=(W / 2,) if g else ())
        if g and o[1] == 0: pointed(w, W / 2, 3.35, 1.0, 2.5); h = (W / 2 - .65, W / 2 + .65, .1, 2.45); margin(S, w, h, T, "concrete", lod, .16, False); w.quads(S, [[(h[0], -.03, h[2]), (h[1], -.03, h[2]), (h[1], -.03, h[3]), (h[0], -.03, h[3])]], "boards", rgb("#5c2a22"), .4)
        elif not g: [pointed(w, u, 1.35, .75, 2.2) for u in (2.6, 6.5, 10.4)]
        if lod == 0:
            for z in np.arange(0, He - .2, .34): q = .42 if int(z / .34) % 2 else .24; [w.box(S, (u0, -.02, z + .008), (u1, 0, z + .332), "concrete", T, .35, "Y") for u0, u1 in ((0, q), (ln - q, ln))]
    ln = (W / 2 + .16) / np.cos(a); z0 = He - .16 * tn; zr = He + W / 2 * tn
    for e in (-1, 1): slates(S, np.array([e * (W / 2 + .16), (.2 if e > 0 else L - .2), z0]), (0, e, 0), (-e * np.cos(a), 0, np.sin(a)), L - .4, ln, lod, seed=seed + e + 1, moss=.45)
    for y in (0, L):
        for e in (-1, 1): up = np.array([-e * np.cos(a), 0, np.sin(a)]); M = frame((e * (W / 2 + .12), y, He - .12 * tn), up, (0, 1.0 if e > 0 else -1.0, 0)); lo, hi = sorted((M[1, 1] * (-.05 if y == 0 else .05), M[1, 1] * (.24 if y == 0 else -.24))); S.box((0, lo, -.05), ((W / 2 + .12) / np.cos(a), hi, .14), "concrete", T, .45, "z", M=M)
    # bellcote
    S.box((-.62, -.05, zr - .55), (.62, .45, zr + .55), "ashlar", (1, 1, 1), .4); [S.box((x0, -.02, zr + .55), (x1, .42, zr + 1.45), "ashlar", (1, 1, 1), .35, "zZ") for x0, x1 in ((-.55, -.28), (.28, .55))]; S.box((-.62, -.06, zr + 1.45), (.62, .46, zr + 1.62), "concrete", T, .4)
    S.quads([[(-.62, -.06, zr + 1.62), (.62, -.06, zr + 1.62), (0, .2, zr + 2.3), (0, .2, zr + 2.3)], [(.62, .46, zr + 1.62), (-.62, .46, zr + 1.62), (0, .2, zr + 2.3), (0, .2, zr + 2.3)], [(.62, -.06, zr + 1.62), (.62, .46, zr + 1.62), (0, .2, zr + 2.3), (0, .2, zr + 2.3)], [(-.62, .46, zr + 1.62), (-.62, -.06, zr + 1.62), (0, .2, zr + 2.3), (0, .2, zr + 2.3)]], "concrete", T, .4)
    if lod < 2: S.lathe([(.19, 0), (.17, .05), (.12, .2), (.09, .30), (.02, .34)], "paint", rgb("#5f6a55"), 14, (0, .2, zr + .85)); S.box((-.3, .17, zr + 1.18), (.3, .23, zr + 1.25), "wood")
    return S
