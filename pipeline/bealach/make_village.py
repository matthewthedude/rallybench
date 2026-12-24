"""Port Fearna, the fishing village at the end of the stage: houses, kirk, boat shed, quay and pier, boats, gear, lighthouse.
    FILM_DIR=pipeline/bealach STAGE_DIR=bealach BUILD_DIR=... SIM_DIR=... python pipeline/bealach/make_village.py [tex]        tex = the pictures again too (four minutes)
Writes village.pack (shader: src/render/wgsl/village.wgsl) and village_{base,nrm,orm}.avif to public/assets/bealach, mesh_village.npz (what stands in the light) and solids_village.npz (what a car can hit) to SIM_DIR.
Every object is modelled three times with fewer faces: from 0, 70 and 220 m. A vertex carries material, tint, grime and how much of the sky it sees past its own object; the light of the whole place comes from the volumes of the stage."""
import ctypes, os, subprocess, sys, time
import numpy as np
HERE = os.path.dirname(os.path.abspath(__file__)); sys.path[:0] = [os.path.join(HERE, "assets"), os.path.join(HERE, "..", "lib")]
import route as R, terrain as T, solids
from pack import interleave, oct_encode, snorm, unorm, write_pack
from build_mesh import MATS, Soup, frame, mat34, rgb, unit
import build_harbour as K, build_house as B

OUT = os.path.join(HERE, "..", "..", "public", "assets", "bealach"); LOD = (70.0, 220.0); FRONT = 11.3                      # FRONT: distance of the quay's edge from the middle of the road, on the left
UP = np.array([0, 0, 1.0]); QUAY = (1398.0, 1604.0); DECK = 2.86
ahead = lambda s: np.r_[R.ahead(np.array([float(s)]))[0], 0]; right = lambda s: np.r_[R.right(np.array([float(s)]))[0], 0]
xy = lambda s, d: R.xy(np.array([float(s)]), np.array([float(d)]))[0]; ground = lambda s, d: float(T.height(xy(s, d)[None])[0])


def stand(s, d, face="road", z=None, turn=0.0):
    """Matrix of a thing at (s, d) that is seen from the road ("road"), by the driver who arrives ("near"), or from the end ("far"); y of the thing points away from who looks at it."""
    y = dict(road=right(s) * np.sign(d or 1), near=ahead(s), far=-ahead(s))[face]; x = np.cross(y, UP); M = frame(np.r_[xy(s, d), ground(s, d) if z is None else z], x, y); return M if not turn else np.c_[M[:, :3] @ mat34((0, 0, 0), turn)[:, :3], M[:, 3]]


def bend(soup, s0):
    """Things given in the road's own axes: x = metres after s0, y to the left, z = world."""
    for b in soup.b: s, V, N = s0 + b["V"][:, 0], b["V"], b["N"]; a, l = R.ahead(s), -R.right(s); b["V"] = np.c_[R.xy(s, -V[:, 1]), V[:, 2]]; b["N"] = np.c_[a * N[:, :1] + l * N[:, 1:2], N[:, 2]]
    return soup


class Node:
    all = []
    def __init__(s, name, bob=None, image=True): s.name, s.bob, s.image, s.parts = name, bob, image, []; Node.all.append(s)
    def put(s, make, M=None, bent=None, **k): s.parts.append((make, M, bent, k)); return s
    def build(s, lod):
        """(everything, the letters): these are not drawn in the image behind the finish."""
        S, G = Soup(), Soup()
        for make, M, bent, k in s.parts:
            o = make(lod, **k); o, g = o if isinstance(o, tuple) else (o, getattr(o, "signs", None))
            if bent is not None: bend(o, bent)
            S.add(o, M); g is not None and G.add(g, M)
        return S, G


# ---------------------------------------------------------------- the quay
def quay(lod, start, long, seed=0, first=False):
    S = Soup(); r = np.random.default_rng(seed); st = 3.43 if lod < 2 else long; x = np.linspace(0, long, max(1, round(long / st)) + 1); sl = list(zip(x, x[1:])); F = FRONT
    S.quads([[(a, 7.15, DECK), (a, F - .7, DECK), (b, F - .7, DECK), (b, 7.15, DECK)][::-1] for a, b in sl], "concrete", np.array([np.array([.80, .77, .72]) * r.uniform(.86, 1.1) for _ in sl]), np.array([r.uniform(.2, .6) for _ in sl])); S.quads([[(0, 7.15, DECK - .3), (0, 7.15, DECK), (long, 7.15, DECK), (long, 7.15, DECK - .3)]], "concrete", (.8, .77, .72), .5)
    lv = [(-3.6, F + .30, .9), (-.4, F + .13, .9), (.6, F + .08, .8), (1.5, F + .04, .45), (2.2, F + .01, .40), (2.52, F, .75)] if lod < 2 else [(-.6, F + .13, .9), (2.52, F, .4)]
    S.quads([[(b, y0, z0), (a, y0, z0), (a, y1, z1), (b, y1, z1)] for (z0, y0, _), (z1, y1, _) in zip(lv, lv[1:]) for a, b in sl], "ashlar", (.95, .93, .90), np.array([[g0, g0, g1, g1] for (_, _, g0), (_, _, g1) in zip(lv, lv[1:]) for _ in sl]), uv=np.array([[(b, z0), (a, z0), (a, z1), (b, z1)] for (z0, *_), (z1, *_) in zip(lv, lv[1:]) for a, b in sl]) * [-1, 1])
    z = (T.height(R.xy(start + np.r_[x, x], np.r_[x * 0 - 5.25, x * 0 - 7.1])) + .022).reshape(2, -1); g = r.uniform(.2, .7, len(x)); S.quads([[(b, 5.25, z[0, i + 1]), (b, 7.15, DECK), (a, 7.15, DECK), (a, 5.25, z[0, i])] for i, (a, b) in enumerate(sl)], "rubble", (.88, .86, .84), np.array([[g[i + 1], .7, .7, g[i]] for i in range(len(sl))]), uv=np.array([[(b * 2.1, 11), (b * 2.1, 15), (a * 2.1, 15), (a * 2.1, 11)] for a, b in sl]))                                   # setts between road and quay
    if lod == 2: S.box((0, F - .7, 2.4), (long, F + .06, DECK + .06), "concrete", (.86, .82, .76), .4, "zxX"); S.box((0, 7.32, DECK), (long, 7.60, 3.22), "wood", (.8, .76, .7), .3, "zxX"); return S
    m = max(1, round(long / 1.22)); e = np.r_[0, np.sort(np.arange(1, m) * long / m + r.uniform(-.12, .12, m - 1)), long]                                       # copings
    for a, b in zip(e, e[1:]):
        h, y, t = r.uniform(.03, .075), r.uniform(.03, .085), tuple(np.array([.90, .85, .78]) * r.uniform(.8, 1.12)); a, b = a + .008, b - .008
        if lod: S.box((a, F - .7, 2.5), (b, F + y, DECK + h), "concrete", t, .45, "xXz"); continue
        c = .035; y1, z1 = F + y, DECK + h; S.quads([[(b, y1, 2.5), (a, y1, 2.5), (a, y1, z1 - c), (b, y1, z1 - c)], [(b, y1, z1 - c), (a, y1, z1 - c), (a + c, y1 - c, z1), (b - c, y1 - c, z1)], [(a + c, F - .7 + c, z1), (b - c, F - .7 + c, z1), (b - c, y1 - c, z1), (a + c, y1 - c, z1)], [(a, F - .7, 2.7), (b, F - .7, 2.7), (b - c, F - .7 + c, z1), (a + c, F - .7 + c, z1)], [(a, y1, 2.5), (a, F - .7, 2.5), (a + c, F - .7 + c, z1), (a + c, y1 - c, z1)], [(b, F - .7, 2.5), (b, y1, 2.5), (b - c, y1 - c, z1), (b - c, F - .7 + c, z1)], [(a, y1, 2.5), (b, y1, 2.5), (b, F - .1, 2.5), (a, F - .1, 2.5)]], "concrete", t, np.array([.6, .4, .3, .5, .7, .7, .9]))
    k = max(1, round(long / 5.7))                                                              # timber kerb on blocks, fender piles
    for i in range(k):
        a, b = long * i / k + .17, long * (i + 1) / k - .17; w = r.normal(0, .012, 2); S.box((a, 7.32 + w[0], 2.99), (b, 7.60 + w[0], 3.25 + w[1]), "wood", tuple(np.array([.92, .87, .78]) * r.uniform(.8, 1.1)), .35, lie=True); [S.box((q - .16, 7.30, DECK - .02), (q + .16, 7.62, 2.99), "wood", (.7, .65, .58), .6, "zZ") for q in (a + .5, (a + b) / 2, b - .5)]
        if lod == 0: [S.lathe([(.035, 0), (.035, .02), (.012, .03)], "paint", K.IRON, 8, (q, 7.46, 3.25 + w[1]), .6) for q in (a + .5, (a + b) / 2, b - .5)]
    k = max(1, round(long / 4.9)); [S.box((q - .15, F, -1.6), (q + .15, F + .34, 2.42 + r.uniform(-.1, .1)), "wood", (.62, .56, .48), .8, "yz") for q in (np.arange(k) + .5) * long / k]
    if first: S.quads([[(0, F, 2.5), (0, 7.0, 2.5), (0, 7.0, -.5), (0, F + .25, -.5)][::-1]], "ashlar", (.95, .93, .9), .5); S.box((-.04, 7.0, 2.5), (.7, F, DECK + .05), "concrete", (.88, .84, .77), .4, "z")
    return S


def pavement(lod, start, long, seed=0, d0=5.55, d1=10.6):
    """Stone flags with a kerb along the houses, five centimetres above the ground."""
    S = Soup(); r = np.random.default_rng(800 + seed); x = np.linspace(0, long, (13, 5, 2)[lod]); ds = np.array([d0 + .17, 7.4, d1]); z = T.height(R.xy(start + np.tile(x, 3), np.repeat(ds, len(x)))).reshape(3, -1) + .05; g = r.uniform(.1, .75, z.shape); n = [(i, j) for i in range(2) for j in range(len(x) - 1)]
    S.quads([[(x[j], -ds[i], z[i, j]), (x[j], -ds[i + 1], z[i + 1, j]), (x[j + 1], -ds[i + 1], z[i + 1, j + 1]), (x[j + 1], -ds[i], z[i, j + 1])] for i, j in n], "ashlar", (.86, .85, .82), np.array([[g[i, j], g[i + 1, j], g[i + 1, j + 1], g[i, j + 1]] for i, j in n]), uv=np.array([[(ds[i] * 1.2, x[j] * .7), (ds[i + 1] * 1.2, x[j] * .7), (ds[i + 1] * 1.2, x[j + 1] * .7), (ds[i] * 1.2, x[j + 1] * .7)] for i, j in n]))
    m = round(long / .95) if lod < 2 else 1; e = np.linspace(0, long, m + 1); zk = np.interp((e[1:] + e[:-1]) / 2, x, z[0]); [S.box((a + .006 * (m > 1), -d0 - .17, k - .16), (b - .006 * (m > 1), -d0 + r.uniform(-.008, .008), k + r.uniform(.012, .026)), "concrete", tuple(np.array([.88, .85, .80]) * r.uniform(.8, 1.12)), .4, "z" if lod else "zy") for a, b, k in zip(e, e[1:], zk)]; return S


def pier(lod, long=39.0):
    """Stone pier from the quay out to sea; x = along the road from its middle."""
    S = Soup(); y0, y1, w, z = FRONT - .2, FRONT + long, 2.4, 2.60; r = np.random.default_rng(5); k = 11 if lod < 2 else 2; ys = np.linspace(y0, y1, k + 1); zd = lambda y: z + (DECK + .02 - z) * np.clip((y0 + 4 - y) / 4, 0, 1); n = list(zip(ys, ys[1:]))
    S.quads([[(w - .5, a, zd(a)), (w - .5, b, zd(b)), (-w + .5, b, zd(b)), (-w + .5, a, zd(a))] for a, b in n], "ashlar", (.98, .94, .88), np.array([r.uniform(.2, .6) for _ in n]))
    for e in (-1, 1):
        lv = [(-6.8, w + .55, .9), (-.4, w + .16, .9), (.6, w + .11, .8), (1.5, w + .06, .5), (2.28, w, .6)]; Q = [[(e * p0, a, h0), (e * p0, b, h0), (e * p1, b, h1), (e * p1, a, h1)][::e] for (h0, p0, _), (h1, p1, _) in zip(lv, lv[1:]) for a, b in n]; S.quads(Q, "ashlar", (.95, .93, .90), np.array([[g0, g0, g1, g1][::e] for (_, _, g0), (_, _, g1) in zip(lv, lv[1:]) for _ in n]))
        m = round(long / 1.25) if lod < 2 else 1; q = np.linspace(y0, y1, m + 1); g = .008 if m > 1 else 0; [S.box((min(e * (w - .52), e * (w + .05)), a + g, 2.25), (max(e * (w - .52), e * (w + .05)), b - g, float(zd((a + b) / 2)) + (r.uniform(.02, .06) if lod < 2 else .04)), "concrete", tuple(np.array([.90, .85, .78]) * r.uniform(.82, 1.1)), .45, "z") for a, b in zip(q, q[1:])]
    S.quads([[(w + p0 - w, y1 + p0 - w, h0), (-p0, y1 + p0 - w, h0), (-p1, y1 + p1 - w, h1), (p1, y1 + p1 - w, h1)] for (h0, p0), (h1, p1) in (((-6.8, w + .55), (.6, w + .11)), ((.6, w + .11), (2.6, w)))], "ashlar", (.95, .93, .9), .7); S.box((-w, y1 - .55, 2.2), (w, y1 + .05, 2.66), "concrete", (.9, .85, .78), .4, "z")
    S.box((w - .55, y0 + 5, z), (w - .02, y1, z + .92), "ashlar", (1, .97, .92), .45, "zZ"); S.box((w - .62, y0 + 4.95, z + .92), (w + .04, y1 + .04, z + 1.06), "concrete", (.9, .85, .78), .4, "")
    if lod < 2: [S.box((min(e * (w + .02), e * (w + .30)), q - .14, -1.8), (max(e * (w + .02), e * (w + .30)), q + .14, 2.3), "wood", (.62, .56, .48), .8, "z") for e in (-1, 1) for q in np.linspace(y0 + 4, y1 - 2, 8)]
    return S


def slip(lod):
    S = Soup(); y = np.array([5.5, 7.4, 10, 14, 18, 22, 26, 31]); z = np.array([2.85, 2.70, 2.25, 1.56, .95, .32, -.45, -1.4]); w = 2.3; n = list(zip(range(7), range(1, 8))); S.quads([[(w, y[i], z[i]), (w, y[j], z[j]), (-w, y[j], z[j]), (-w, y[i], z[i])] for i, j in n], "ashlar", (.88, .86, .80), np.array([.3, .3, .4, .5, .75, .95, 1]))
    for e in (-1, 1): S.quads([[(e * w, y[i], z[i] - 1.5), (e * w, y[j], z[j] - 1.5), (e * w, y[j], z[j]), (e * w, y[i], z[i])][::e] for i, j in n], "ashlar", (.9, .87, .82), .7); [S.box((min(e * w, e * (w - .3)), y[i], 0), (max(e * w, e * (w - .3)), y[j], .1), "concrete", (.9, .86, .8), .4, "z", M=np.array([[1, 0, 0, 0], [0, 1, 0, 0], [0, (z[j] - z[i]) / (y[j] - y[i]), 1, z[i] - y[i] * (z[j] - z[i]) / (y[j] - y[i])]])) for i, j in n if lod < 2]
    return S


# ---------------------------------------------------------------- walls of rubble along lines in (s, d)
def wall(lod, pts, h=.95, thick=.46, seed=0, cope=True, back=0.0):
    """World axes. The top follows the ground, smoothed. back: how much higher the ground may be behind it."""
    S = Soup(); r = np.random.default_rng(700 + seed); P = np.array(pts, float); step = (1.6, 3.5, 9.0)[lod]; Q = [P[0]]
    for a, b in zip(P, P[1:]): k = max(1, int(np.ceil(np.linalg.norm(b - a) / step))); Q += [a + (b - a) * (i + 1) / k for i in range(k)]
    Q = np.array(Q); W = R.xy(Q[:, 0], Q[:, 1]); g = T.height(W); t = np.gradient(W, axis=0); t /= np.linalg.norm(t, axis=1, keepdims=True); m = np.stack([t[:, 1], -t[:, 0]], 1); top = np.convolve(np.pad(g, 1, mode="edge"), [.25, .5, .25], "valid") + h; L = np.r_[0, np.cumsum(np.linalg.norm(np.diff(W, axis=0), axis=1))]
    for e in (1, -1):
        o = W + m * e * thick / 2; o2 = W + m * e * thick * .42; lo, hi = np.c_[o, g - .5], np.c_[o2, top]; mid = lo + (hi - lo) * ((g + .35 - lo[:, 2]) / (hi[:, 2] - lo[:, 2]))[:, None]; rng = range(len(W) - 1)
        for A, C, ga, gc in ((lo, mid, .95, .45), (mid, hi, .45, .35)): S.quads([[A[i], A[i + 1], C[i + 1], C[i]][::e] for i in rng], "rubble", (1, .98, .95), np.array([[ga, ga, gc, gc][::e] for _ in rng]), uv=np.array([[(L[i], A[i, 2]), (L[i + 1], A[i + 1, 2]), (L[i + 1], C[i + 1, 2]), (L[i], C[i, 2])][::e] for i in rng]) * [e, 1])
    for i, e in ((0, -1), (len(W) - 1, 1)): a, b = np.r_[W[i] - m[i] * thick / 2, 0], np.r_[W[i] + m[i] * thick / 2, 0]; z0, z1 = UP * (g[i] - .5), UP * top[i]; S.quads([[a + z0, b + z0, b + z1, a + z1][::-e]], "rubble", (1, .98, .95), .5)
    if lod or not cope: S.quads([[np.r_[W[i] + m[i] * thick * .5, top[i] + .08], np.r_[W[i + 1] + m[i + 1] * thick * .5, top[i + 1] + .08], np.r_[W[i + 1] - m[i + 1] * thick * .5, top[i + 1] + .08], np.r_[W[i] - m[i] * thick * .5, top[i] + .08]][::-1] for i in range(len(W) - 1)], "rubble", (.95, .95, .9), .6); lod < 2 and S.quads([[np.r_[W[i] + m[i] * e * thick * .5, top[i] - .02], np.r_[W[i + 1] + m[i + 1] * e * thick * .5, top[i + 1] - .02], np.r_[W[i + 1] + m[i + 1] * e * thick * .5, top[i + 1] + .08], np.r_[W[i] + m[i] * e * thick * .5, top[i] + .08]][::e] for i in range(len(W) - 1) for e in (1, -1)], "rubble", (.9, .9, .85), .5); return S
    x = 0.0
    while x < L[-1] - .1:                                                                       # stones on edge
        w = r.uniform(.13, .30); c = min(x + w / 2, L[-1]); p = np.array([np.interp(c, L, W[:, 0]), np.interp(c, L, W[:, 1]), np.interp(c, L, top) - .04]); i = min(np.searchsorted(L, c), len(W) - 1); hh = r.uniform(.17, .30); a, b, q = w / 2 - .008, thick * r.uniform(.42, .54), r.uniform(.6, .85); M = np.c_[np.stack([np.r_[t[i], 0], np.r_[-m[i], 0], UP], 1) @ mat34((0, 0, 0), r.normal(0, .06), 1, r.normal(0, .06, 2))[:, :3], p]
        lo = np.array([(-a, -b, 0), (a, -b, 0), (a, b, 0), (-a, b, 0)]); up = lo * [r.uniform(.75, .95), q, 1] + UP * hh; f = [(j, (j + 1) % 4) for j in range(4)]; S.quads(np.array([[lo[j], lo[k_], up[k_], up[j]] for j, k_ in f] + [list(up)]) @ M[:, :3].T + M[:, 3], "concrete", tuple(np.array([.74, .70, .64]) * r.uniform(.72, 1.15)), np.array([.5, .5, .5, .5, .7])); x += w
    return S


def skerry(lod, x, y, reach):
    """Rock in the sea around (x, y): the shape is that of the terrain, whose own mesh does not go out so far."""
    S = Soup(); k = (41, 33, 21)[lod]; g = np.linspace(-reach, reach, k); P = np.stack(np.meshgrid(x + g, y + g), -1).reshape(-1, 2); P += np.random.default_rng(int(reach)).uniform(-.3, .3, P.shape) * 2 * reach / k; z = T.height(P); z += np.where(z > 0, T.fbm(P[:, 0] / 11, P[:, 1] / 11, 5) * np.minimum(z, 6) * .28, 0); i = (np.arange(k - 1)[:, None] * k + np.arange(k - 1)).ravel(); F = np.concatenate([np.stack([i, i + 1, i + k + 1], 1), np.stack([i, i + k + 1, i + k], 1)]); F = F[z[F].max(1) > -.4]
    top = np.clip((z - 5) / 3, 0, 1)[:, None]; return S.put(np.c_[P, np.maximum(z, -1.5)], F, P / 5, "concrete", np.array([.50, .46, .41]) * (1 - top) + np.array([.42, .45, .24]) * top, .7)


def wires(lod, ends, n=4):
    """ends: tops of the poles (world) with the direction of their arms; and single wires to the houses."""
    S = Soup()
    if lod == 2: ends = ends[:]
    for a, b, drop in ends: S.tube(K.sag(a, b, drop, 13 if lod == 0 else 7), .015, "paint", (.10, .10, .11), 4, .2, thin=True)
    return S


# ---------------------------------------------------------------- the village
W = lambda c, w=.95, z=.82, h=1.40: ("w", c, w, z, h)
D = lambda c, w=1.02, h=2.35, k="d": (k, c, w, .17, h)
WHITE, CREAM, PINK, OCHRE, BLUEISH, BARE = "#f1eee5", "#eadfc2", "#dfb9ae", "#d9be92", "#bcc8ce", None


def village():
    N = Node; r = np.random.default_rng(12); foot = []                                          # foot: outlines of the houses in the road's axes, for the car
    def house(name, s, d, face="road", col=WHITE, z=None, **k):
        L, Wd = k.get("L", 9.0), k.get("W", 6.2); col_ = (1, 1, 1) if col is None else rgb(col); k.setdefault("mat", "rubble" if col is None else "harl"); M = stand(s, d, face, z); N(name).put(B.house, M, tint=col_, **k); foot.append((M, L, Wd)); return M
    upper = lambda *c, z=3.45, h=1.25, w=.92: [W(q, w, z, h) for q in c]
    dark, green, maroon, navy, stone, grey = "#2b2d30", "#23402f", "#5a211f", "#26425e", "#cdbfa6", "#565c60"
    house("cottage 1", 1356, 8.8, L=9.6, W=6.0, He=2.75, front=[W(-3.1), D(-.2), W(2.9)], left=[W(0, .8, 3.0, 1.0)], right=[W(0, .8, 3.0, 1.0)], back=[W(-2), W(2)], dormers=(-2.7, 2.5), trim=dark, door_colour="#1f4a6b", lit=(2, 3), seed=1, aerial=True)
    house("rubble cottage", 1368.4, 8.6 + 4.6, "near", BARE, L=9.2, W=5.8, He=2.55, pitch=45, front=[W(-2.9), D(-.2), W(2.6)], left=[W(0, .95, .8, 1.35), W(0, .7, 3.35, .9)], right=[], back=[W(0)], trim=stone, trim_mat="concrete", door_colour="#54652f", lit=(0, 3), seed=2, moss=.4)
    N("boat shed").put(B.shed, stand(1385, 9.4)); foot.append((stand(1385, 9.4), 8.4, 11.0))
    house("pink house", 1400.4, 9.0, col=PINK, L=9.8, W=6.6, He=5.05, pitch=41, front=[W(-3.1), D(0), W(3.1)] + upper(-3.1, 0, 3.1), left=[W(-1.2), W(-1.2, .9, 3.45, 1.25)], right=[W(-1.3, .9, .85, 1.35), W(1.2, .9, 3.45, 1.25)], back=upper(-2, 2), trim=WHITE, door_colour="#23402f", lit=(1, 4, 7), seed=3, aerial=True)
    house("cottage 2", 1410.1, 9.0, L=9.4, W=6.2, He=2.8, front=[W(-3.0), D(0), W(3.0)], right=[W(0, .8, 3.1, 1.0)], dormers=(-2.6, 2.6), back=[W(0)], trim=maroon, door_colour="#7a2422", lit=(0,), seed=4, stacks=(1,))
    house("cream cottage", 1425.6, 8.4 + 5, "near", CREAM, L=10, W=6.2, He=2.8, pitch=44, front=[W(-3.4), D(-.6), W(2.4)], left=[W(-1.25), W(1.25), W(0, .85, 3.3, 1.1)], right=[], back=[W(-2), W(2)], trim=dark, door_colour="#3b3f42", lit=(0, 2, 5), seed=5)
    inn = house("inn", 1443, 10.0, col=WHITE, L=14.2, W=7.4, He=5.45, pitch=42, front=[W(-5.6, 1.05), W(-3.1, 1.05), D(-.6, 1.15, 2.5), W(1.9, 1.05), W(4.2, 1.05), W(6.0, .8)] + upper(-5.6, -3.1, -.6, 1.9, 4.2), left=[W(-1.7), W(1.7), W(-1.7, .9, 3.5, 1.25), W(1.7, .9, 3.5, 1.25)], right=[W(1.6), W(-1.6, .9, 3.5, 1.25), W(1.6, .9, 3.5, 1.25)], back=upper(-3, 3), trim=green, door_colour="#23402f", lit=(0, 1, 2, 3, 4, 7, 9, 11, 13), seed=6, stack=(.7, 1.6, 1.1))
    house("post office", 1461.4, 8.6, col=CREAM, L=9.6, W=6.4, He=5.0, pitch=40, front=[("s", -2.55, 2.5, .62, 1.75), D(0, 1.0, 2.4), W(2.9, 1.0)] + upper(-3.0, 0, 3.0), left=[W(1.2, .9, 3.45, 1.2)], right=[W(0, .9, 3.45, 1.2)], back=[], trim=maroon, door_colour="#7a2422", lit=(0, 1, 5, 6), seed=7)
    house("cottage 3", 1472.4, 9.6, L=8.6, W=6.0, He=2.7, front=[W(-2.8), D(.1), W(2.8)], left=[W(0, .8, 3.0, 1.0)], dormers=(0,), back=[], trim=navy, door_colour="#26425e", lit=(3,), seed=8, slate=(.92, .95, 1.0))
    house("rubble house", 1489, 9.0, col=BARE, L=10.4, W=6.4, He=3.0, front=[W(-3.5), W(-1.7), D(.3), W(2.2), W(3.9, .8)], left=[W(0, .8, 3.2, 1.0)], right=[W(0, .8, 3.2, 1.0)], dormers=(-2.9, .3, 3.3), trim=stone, trim_mat="concrete", door_colour="#8a5a2a", lit=(0, 5), seed=9, moss=.35)
    house("cottage 4", 1497.6, 8.4 + 4.75, "near", WHITE, L=9.5, W=5.9, He=2.75, front=[W(-3.2), W(-1.2, .8), D(.8), W(3.0)], left=[W(0, 1.0, .8, 1.4), W(0, .8, 3.3, 1.0)], right=[], back=[W(0)], trim=dark, door_colour="#a4531f", lit=(0, 1, 3), seed=10)
    house("ochre house", 1513, 9.8, col=OCHRE, L=11, W=6.8, He=5.15, pitch=41, front=[W(-3.9), W(-1.9), D(0, 1.1, 2.45), W(1.9), W(3.9)] + upper(-3.9, -1.9, 0, 1.9, 3.9), left=[W(-1.4), W(1.4, .9, 3.45, 1.2)], right=[W(0, .9, 3.45, 1.2)], back=[], trim=WHITE, door_colour="#33506a", lit=(1, 6, 8, 10), seed=11, aerial=True)
    house("cottage 5", 1531.6, 8.8, L=9.2, W=6.2, He=2.8, front=[W(-3.0), D(-.1), W(2.9)], left=[W(0, .8, 3.0, 1.0)], right=[W(-1.2), W(0, .8, 3.0, 1.0)], dormers=(-2.5, 2.4), back=[], trim=dark, door_colour="#2b2d30", lit=(0, 3), seed=12, stacks=(-1, 1))
    house("cottage 6", 1540.4, 9.0, col=BLUEISH, L=8.4, W=5.9, He=2.55, pitch=41, front=[W(-2.7), D(0), W(2.7)], right=[W(0, .7, 2.9, .9)], back=[], trim=WHITE, door_colour="#c98f2c", lit=(1,), seed=13, stacks=(1,))
    house("cottage 7", 1556, 9.7, L=10.2, W=6.3, He=2.85, front=[W(-3.6), W(-1.8), D(.2), W(2.1), W(3.8)], left=[W(-1.2), W(0, .8, 3.1, 1.0)], right=[W(0, .8, 3.1, 1.0)], dormers=(-2.7, 2.9), back=[], trim=grey, door_colour="#5a211f", lit=(3, 5), seed=14)
    house("net store", 1567.6, 9.0 + 3.6, "near", BARE, L=7.2, W=5.4, He=2.5, pitch=40, front=[D(0, 1.3, 2.05, "D"), W(2.2, .7, 1.1, .8)], left=[D(0, 1.5, 2.1, "D"), W(0, .7, 2.9, .8)], right=[], back=[], trim="#8a8378", trim_mat="none", door_colour="#3e6170", stacks=(), skew=False, seed=15, moss=.6)
    house("cottage 8", 1584, 9.4, col=CREAM, L=10.4, W=6.4, He=2.85, front=[W(-3.5), D(-.1), W(3.4)], left=[W(1.2), W(0, .8, 3.1, 1.0)], right=[W(0, .8, 3.1, 1.0)], dormers=(-2.8, 2.7), back=[], trim=green, door_colour="#23402f", lit=(0, 3), seed=16)
    for k, (s, d) in enumerate(((1417, 30), (1479, 31), (1531, 29), (1573, 31))): z = max(ground(s, d), ground(s - 4, d), ground(s + 4, d)) + .25; house(f"upper {k}", s, d, col=(WHITE, CREAM, WHITE, PINK)[k], z=z, L=9.4, W=5.8, He=3.0, front=[W(-3), D(0), W(3)], left=[W(0, .8, 3.2, 1.0)], right=[W(0, .8, 3.2, 1.0)], dormers=((-2.4, 2.4), (0,))[k % 2], trim=(dark, maroon, navy, grey)[k], door_colour="#5a211f", lit=((0,), (1, 3), (), (2,))[k], seed=30 + k, foot=-3.8)
    zk = ground(1434, 45) + .1; N("kirk").put(B.kirk, stand(1434, 45, "near", zk)); foot.append((stand(1434, 45, "near", zk), 7.2, 13.0))

    # quay in six pieces, pier, slip
    e = np.linspace(*QUAY, 7); [N(f"quay {k}").put(quay, None, a, start=a, long=b - a, seed=k, first=k == 0) for k, (a, b) in enumerate(zip(e, e[1:]))]; [N(f"pavement {k}").put(pavement, None, a, start=a, long=b - a, seed=k) for k, (a, b) in enumerate(zip(np.linspace(1387, 1604, 7), np.linspace(1387, 1604, 7)[1:]))]; N("pier").put(pier, None, 1475.0); N("slip").put(slip, None, 1391.5)
    apron = lambda s, y, turn=0.0: stand(s, -y, "road", DECK + .005, turn); face = lambda s, z: frame(np.r_[xy(s, -FRONT - .02), z], -ahead(s), right(s))                                    # face: hangs on the wall of the quay, seen from the sea
    Q = [N(f"quay gear {k}") for k in range(6)]; at = lambda s: Q[int(np.clip((s - e[0]) / (e[1] - e[0]), 0, 5))]; bollards = [1404, 1416.5, 1429, 1441.5, 1454, 1466, 1484, 1496.5, 1509, 1521.5, 1534, 1546.5, 1559, 1571.5, 1584, 1596.5]
    for s in bollards: at(s).put(K.bollard, apron(s, 10.1))
    for s in (1411, 1447, 1489, 1527, 1564, 1590): at(s).put(K.ladder, face(s, DECK), top=.08, down=-4.4)
    for s in np.arange(1402, 1600, 6.1): s += r.uniform(-1.4, 1.4); at(s).put(K.tyre, face(s, r.uniform(1.0, 1.5)), drop=DECK - 1.1)
    for i, s in enumerate((1407.3, 1419.8, 1433.5, 1450, 1459.5, 1492.5, 1503.6, 1517, 1530.5, 1551, 1566.5, 1578.9)): at(s).put(K.creels, apron(s, 9.2 + r.uniform(-.3, .3), r.normal(0, .12)), nx=int(r.integers(2, 5)), ny=int(r.integers(1, 3)), nz=int(r.integers(2, 5)), seed=i)
    for i, s in enumerate((1409.8, 1437, 1438, 1456.5, 1486.5, 1499.5, 1514, 1524.6, 1525.6, 1555, 1574, 1588)): at(s).put(K.boxes, apron(s, 8.9 + r.uniform(-.5, .7), r.normal(0, .2)), n=int(r.integers(2, 7)), seed=i)
    for i, s in enumerate((1413.4, 1444.7, 1488.9, 1536.8, 1561.6, 1582.0)): at(s).put(K.heap, apron(s, 9.1, r.uniform(-.4, .4)), a=r.uniform(1.1, 1.7), b=r.uniform(.8, 1.1), h=r.uniform(.45, .75), tint=("#3f7d6a", "#a8683a", "#3b6b8a")[i % 3], seed=i)
    for i, s in enumerate((1405.5, 1424, 1452.2, 1464.2, 1506, 1520, 1543, 1569, 1592.6)): at(s).put(K.rope, apron(s, 9.6 + r.uniform(-.5, .5)), turns=int(r.integers(3, 8)), tint=("#c9b48a", "#4f8fae", "#c2703a", "#5f8f6a")[i % 4], seed=i)
    for i, s in enumerate((1422, 1462.2, 1501, 1540, 1576.4)): at(s).put(K.buoys, apron(s, 8.7), n=int(r.integers(4, 9)), seed=i)
    for s in (1428, 1470.4, 1512, 1548.5, 1586): at(s).put(K.lamp_post, apron(s, 8.1))
    for s in (1402.5, 1468.6, 1545): at(s).put(K.life_ring, apron(s, 8.0))
    P = N("pier gear"); on = lambda ds, y, turn=0.0: np.c_[stand(1475 + ds, -y, "road", 2.605, turn)]
    P.put(K.lamp_post, on(0, FRONT + 37.2), light=(.35, 1.0, .55)); [P.put(K.bollard, on(-1.6, FRONT + q)) for q in (8, 18, 28, 36)]; P.put(K.creels, on(.9, FRONT + 15.5, np.pi / 2), nx=4, ny=1, nz=3, seed=21); P.put(K.rope, on(-.6, FRONT + 24), turns=6, seed=9); P.put(K.boxes, on(.8, FRONT + 26), n=4, seed=9); P.put(K.bench, on(1.2, FRONT + 32, np.pi / 2)); P.put(K.heap, on(.6, FRONT + 21), a=1.2, b=.8, h=.5, seed=8)

    placed = {}
    # boats. where: s, d of the middle; bow along the road (1), against it (-1) or out to sea (0)
    def moor(node, s, d, way, L, Bm, ties=(), **k):
        while way and max(ground(s + a * L * .45, d + b * Bm * .4) for a in (-1, 0, 1) for b in (-1, 1)) > -.75 and d > -20: d -= .25                                # enough water under the keel
        placed[node] = d; x = right(s) * -1 if way == 0 else ahead(s) * way; M = frame(np.r_[xy(s, d), 0], x); inv = lambda p: M[:, :3].T @ (np.asarray(p) - M[:, 3]); H = K.Hull(L, Bm, k.get("draft", 1.3), k.get("free", 1.05), k.get("bow", 1.0), k.get("stern", .18)); lines = []
        for t, (bs, by) in ties: q = inv(np.r_[xy(bs, -by), DECK + .45 if by < FRONT else 3.05]); side = np.sign(q[1]) or 1; z = float(H.sheer(t)); lines.append(((float(H.x(t, z)), side * (float(H.y(t, z)) - .05), z + .05), tuple(q), .35))
        N(node, bob=(x[0], x[1], .035 + .25 / L, float(r.uniform(0, 6.28)))).put(K.boat, M, L=L, B=Bm, lines=lines, **k)
    moor("Mòrag Bheag", 1422.8, -14.7, 1, 13.4, 4.4, [(.95, (1429, 10.1)), (.05, (1416.5, 10.1)), (.7, (1441.5, 10.1))], number="pf84", name="morag", top="#24527c", gantry=True, cabin=.62, seed=1)
    moor("Solan", 1446.5, -14.2, -1, 10.6, 3.7, [(.95, (1441.5, 10.1)), (.05, (1454, 10.1))], number="pf112", name="solan", top="#2c5a45", stripe="#e9e6da", trim="#8a5a30", cabin=.30, seed=2, free=.95, bow=.85)
    moor("Curlew", 1445.0, placed["Solan"] - 4.0, -1, 8.8, 3.1, [(.9, (1441.5, 10.1)), (.08, (1454, 10.1))], number="pf61", name="curlew", top="#e6e3da", stripe="#a8231c", cabin=.58, seed=3, free=.85, bow=.75, draft=1.0)
    moor("Silver Tide", 1469.6, -30.5, 0, 12.2, 4.1, [(.95, (1473.4, FRONT + 28)), (.05, (1473.4, FRONT + 8))], number="pf209", name="silver", top="#8d2a22", cabin=.30, seed=4)
    moor("Northern Lass", 1494.5, -15.2, 1, 16.4, 5.2, [(.95, (1509, 10.1)), (.05, (1484, 10.1)), (.6, (1496.5, 10.1))], number="pf156", name="northern", top="#1f2a35", stripe="#c23a2a", gantry=True, cabin=.64, seed=5, free=1.35, bow=1.25, draft=1.7, trim="#a8752f")
    moor("Eilidh Rose", 1525.5, -14.3, -1, 11.0, 3.8, [(.95, (1521.5, 10.1)), (.05, (1534, 10.1))], number="pf37", name="eilidh", top="#2e6f8a", cabin=.32, seed=6)
    moor("little one", 1556, -27.0, 1, 7.6, 2.8, [], top="#d9d4c4", stripe="#26425e", cabin=.60, seed=7, free=.75, bow=.7, draft=.8, load=False)
    moor("last one", 1580.5, -14.4, 1, 11.6, 3.9, [(.95, (1584, 10.1)), (.05, (1571.5, 10.1))], top="#355e3b", cabin=.30, seed=8)
    for i, (s, d, a) in enumerate(((1433.5, -22.5, .4), (1509, -21, 2.2), (1486.5, -24, 1.2))): x = np.r_[np.cos(a), np.sin(a), 0]; N(f"dinghy {i}", bob=(x[0], x[1], .06, i * 2.1)).put(K.dinghy, frame(np.r_[xy(s, d), 0], x), top=("#3f6f8e", "#c9c3b2", "#7a3a30")[i], oars=i != 1)
    beach = N("beach")
    for i, (s, d, a) in enumerate(((1381.5, -12.6, .25), (1375, -15.2, .1), (1368, -17.4, -.15), (1383.5, -17.2, .5))):
        x = -right(s) * np.cos(a) + ahead(s) * np.sin(a); p, q = xy(s, d) + x[:2] * 1.6, xy(s, d) - x[:2] * 1.6; z0, z1 = float(T.height(p[None])[0]), float(T.height(q[None])[0]); x3 = unit(np.r_[x[:2] * 3.2, z0 - z1]); y = unit(np.cross(UP, x3)); roll = (.24, -.2, .22, -.26)[i]; zz = np.cross(x3, y); y, zz = y * np.cos(roll) + zz * np.sin(roll), zz * np.cos(roll) - y * np.sin(roll); beach.put(K.dinghy, np.c_[np.stack([x3, y, zz], 1), np.r_[xy(s, d), (z0 + z1) / 2 + .30]], top=("#7f2d25", "#e2ddcf", "#2f5f4a", "#2d4d74")[i], L=(4.4, 3.8, 4.8, 4.1)[i], oars=i % 2 == 0)
    beach.put(K.creels, stand(1378.6, -8.4, turn=.3), nx=3, ny=1, nz=2, seed=30); beach.put(K.heap, stand(1372, -9.6), a=1.3, b=.9, h=.5, seed=31); beach.put(K.buoys, stand(1376, -8.2), n=6, seed=32); beach.put(K.rope, stand(1380.4, -9.4), seed=33)
    foot.append((stand(1391.5, -5.6), 0, 0))

    # street: lamp posts, poles, benches, walls, telephone
    ST = [N(f"street {k}") for k in range(9)]; st = lambda s: ST[int(np.clip((s - 1340) / 30, 0, 8))]
    for s in (1363, 1394, 1420, 1451.6, 1480, 1505.5, 1547, 1576): st(s).put(K.lamp_post, stand(s, 6.6))
    poles = [(1346, 8.4), (1378.3, 7.3), (1416.6, 7.2), (1453.2, 7.4), (1481.7, 7.2), (1520.6, 7.2), (1549, 7.3), (1591.6, 7.4)]
    for s, d in poles: st(s).put(K.pole, stand(s, d, "near"))
    tops = [np.array([np.r_[xy(s, d + x), ground(s, d) + z] for z in (7.41, 6.81) for x in (-.65, -.3, .3, .65)]) for s, d in poles]; tops.append(np.array([np.r_[xy(1604, d + x), ground(1600, 7.4) + z - .25] for z in (7.41, 6.81) for x in (-.65, -.3, .3, .65) for d in (7.4,)]))
    drops = {1: [(1381.2, 9.36, 6.1), (1374.25, 9.6, 5.2)], 2: [(1414.85, 11.0, 6.5), (1425.55, 9.2, 5.5)], 3: [(1450.15, 11.5, 8.1), (1456.55, 10.2, 7.8)], 4: [(1476.75, 11.2, 6.3), (1483.75, 10.8, 6.8)], 5: [(1518.55, 11.6, 8.1), (1526.95, 10.6, 6.5)], 6: [(1544.65, 10.6, 6.1), (1550.85, 11.4, 6.6)], 7: [(1589.25, 11.2, 6.6)]}              # ends of the lines on the walls of the houses
    for i, (a, b) in enumerate(zip(tops, tops[1:])): N(f"wires {i}", image=True).put(wires, None, ends=[(a[j], b[j], np.linalg.norm(a[j] - b[j]) * .012 + .05 * (j % 3)) for j in range(8)] + [(a[4 + j], np.r_[xy(s, d), z], .22) for j, (s, d, z) in enumerate(drops.get(i, []))])
    for s, d in ((1439.6, 9.35), (1446.2, 9.35), (1473.6, 8.9), (1491.5, 8.4), (1534.3, 8.15)): st(s).put(K.bench, stand(s, d))
    st(1454).put(K.phone_box, stand(1451.35, 9.3)); st(1467).put(K.pillar_box, stand(1467.3, 7.9)); [st(1451).put(K.barrel, stand(s, d)) for s, d in ((1455.3, 9.2), (1455.95, 9.3), (1435.2, 9.6))]
    st(1347).put(K.board, stand(1344.5, 6.6, "near"), name="name", w=1.9, h=.54, z0=1.25); st(1397).put(K.board, stand(1396.2, -6.3, "near"), name="harbour", w=1.5, h=.84, z0=1.1)
    G = lambda name, w, h, z0: lambda lod: K.board(lod, name, w, h, z0, post=False)
    on_wall = lambda M, x, y=-.035: np.c_[M[:, :3], M @ np.r_[x, y, 0, 1]]
    inn_node = next(n for n in N.all if n.name == "inn"); inn_node.put(G("inn_long", 4.6, .62, 2.78), on_wall(inn, 2.6)); inn_node.put(K.inn_sign, on_wall(inn, 7.0, -.02) + np.array([[0, 0, 0, 0], [0, 0, 0, 0], [0, 0, 0, 4.75]]))
    po = next(n for n in N.all if n.name == "post office"); Mp = stand(1461.4, 8.6); po.put(G("post", 3.1, .43, 2.62), on_wall(Mp, -2.5, -.05)); po.put(G("notice", .75, .5, 1.0), on_wall(Mp, 1.55)); c1 = next(n for n in N.all if n.name == "cottage 1"); c1.put(G("plate", .5, .17, 2.05), on_wall(stand(1356, 8.8), .75))
    for i, (s, d, kw) in enumerate(((1376.6, 8.4, dict(nx=3, ny=1, nz=3)), (1390.7, 8.2, dict(nx=2, ny=2, nz=3)), (1571.5, 8.0, dict(nx=3, ny=1, nz=4)))): st(s).put(K.creels, stand(s, d), seed=40 + i, **kw)
    for i, (s, d) in enumerate(((1391.8, 9.6), (1379.6, 9.9), (1572.4, 9.4), (1504.8, 9.6))): st(s).put(K.boxes, stand(s, d, turn=.2 * i), n=3 + i, seed=50 + i)
    st(1389).put(K.buoys, stand(1389.9, 7.9), n=9, seed=51); st(1379).put(K.heap, stand(1379.8, 8.0), a=1.0, b=.7, h=.5, seed=52)
    lines = [[(1341, 8.2), (1350.6, 8.2)], [(1361.6, 8.5), (1365.2, 8.5)], [(1374.4, 8.3), (1377.6, 8.3)], [(1415.4, 8.4), (1417.2, 8.4), (1417.2, 20), (1416, 27)], [(1422.4, 27), (1422.4, 20), (1422.4, 8.4), (1425, 8.4)], [(1432.4, 8.6), (1435.4, 8.6)], [(1452.6, 9.9), (1456.2, 9.9)], [(1477.2, 8.2), (1483.4, 8.2)], [(1494.6, 8.5), (1497.2, 8.5)], [(1503.9, 8.3), (1507.2, 8.3)], [(1518.9, 8.5), (1519.3, 20), (1519.8, 26)], [(1525.2, 26), (1525.2, 20), (1525.2, 8.5), (1526.6, 8.5)], [(1545, 8.3), (1550.6, 8.3)], [(1561.6, 8.4), (1567.2, 8.4)], [(1573.4, 8.3), (1578.4, 8.3)], [(1589.6, 8.3), (1604, 8.3)]]
    for i, l in enumerate(lines): st(l[0][0]).put(wall, None, pts=l, h=(.95, .8, 1.1)[i % 3], seed=i)
    back = [N(f"back wall {k}") for k in range(5)]; q = np.linspace(1392, 1604, 6); [back[k].put(wall, None, pts=[(a, 22.6), (b, 22.6)], h=1.0, thick=.6, seed=60 + k) for k, (a, b) in enumerate(zip(q, q[1:]))]
    yard = N("kirkyard"); yard.put(wall, None, pts=[(1452, 38.5), (1427.5, 38.5), (1427.5, 53)], h=1.05, seed=70); yard.put(wall, None, pts=[(1452, 38.5), (1452, 53)], h=1.05, seed=71)
    for i, t in enumerate(K.gravestones(18, 3)): s, d = 1429 + (i % 9) * 2.5 + r.uniform(-.5, .5), 39.8 + (i // 9) * 1.4 + r.uniform(-.2, .2); yard.put(lambda lod, t=t: Soup().add(t), np.c_[stand(s, d, "near")[:, :3] @ mat34((0, 0, 0), r.normal(0, .12), 1, r.normal(0, .07, 2))[:, :3], stand(s, d, "near")[:, 3]])
    N("lighthouse", image=False).put(K.lighthouse, np.c_[np.eye(3), np.r_[T.LIGHT, float(T.height(np.array([T.LIGHT]))[0])]]).put(lambda lod: B.house(max(lod, 1), L=9, W=5.4, He=2.6, front=[W(-3), D(0), W(3)], trim=dark, seed=80, foot=-3), np.c_[mat34((0, 0, 0), 2.6)[:, :3], np.r_[T.LIGHT[0] + 9.5, T.LIGHT[1] - 3.5, float(T.height(np.array([[T.LIGHT[0] + 9.5, T.LIGHT[1] - 3.5]]))[0]) + .3]])

    N("skerries", image=False).put(skerry, None, x=-1690.0, y=372.0, reach=88.0).put(skerry, None, x=-1905.0, y=505.0, reach=60.0).put(skerry, None, x=-1480.0, y=236.0, reach=40.0)

    # what the car meets
    rows, fix = [], solids.KIND["stack"]
    def line(a, b, rad, top, gap): n = max(1, int(np.ceil(np.linalg.norm(np.subtract(b, a)) / gap))); rows.extend((*(np.asarray(a) * (1 - i / n) + np.asarray(b) * (i / n)), rad, top, fix) for i in range(n + 1))
    for M, L, Wd in foot:
        if L: c = lambda u, v: (M @ np.r_[u, v, 0, 1])[:2]; h, a = 0.35, L / 2 - .35; z = M[2, 3] + 4; line(c(-a, h), c(a, h), h, z, .5); line(c(a, h), c(a, Wd - h), h, z, .5); line(c(-a, h), c(-a, Wd - h), h, z, .5)
    line(xy(QUAY[0] + .3, -7.52), xy(QUAY[1], -7.52), .17, 3.25, .3); [line(xy(*a), xy(*b), .24, ground(*a) + 1.0, .42) for l in lines for a, b in zip(l, l[1:]) if min(a[1], b[1]) < 24]
    for s, d in poles: rows.append((*xy(s, d), .15, ground(s, d) + 7, fix))
    for s in (1363, 1394, 1420, 1451.6, 1480, 1505.5, 1547, 1576): rows.append((*xy(s, 6.6), .13, ground(s, 6.6) + 3.5, fix))
    for s, d, rad, h in ((1451.35, 9.3, .5, 2.4), (1467.3, 7.9, .26, 1.5), (1455.6, 9.2, .45, .9), (1439.6, 9.35, .4, .9), (1446.2, 9.35, .4, .9), (1343.8, 6.6, .06, 1.8), (1345.2, 6.6, .06, 1.8), (1396.2, -5.8, .06, 1.9), (1396.2, -6.8, .06, 1.9), (1376.6, 8.4, .6, 1.2), (1390.7, 8.2, .6, 1.2), (1571.5, 8.0, .6, 1.5), (1491.5, 8.4, .4, .9), (1389.9, 7.9, .5, .5), (1379.8, 8.0, .6, .5), (1378.6, -8.4, .6, .8), (1381.5, -12.6, 1.0, 1.0), (1375, -15.2, 1.0, 1.0), (1368, -17.4, 1.0, 1.0)): rows.append((*xy(s, d), rad, ground(s, d) + h, fix))
    return Node.all, rows


# ---------------------------------------------------------------- how much of the sky a vertex sees past its own object
def tracer():
    so, src = os.path.join(T.SIM, "trace.so"), os.path.join(HERE, "trace.cpp")
    if not os.path.exists(so) or os.path.getmtime(so) < os.path.getmtime(src): subprocess.run(["clang++", "-O3", "-march=native", "-std=c++17", "-shared", "-fPIC", src, "-o", so], check=True)
    C = ctypes.CDLL(so); p, q, i = ctypes.c_void_p, ctypes.c_int64, ctypes.c_int; C.clear.argtypes = [p, q]; C.draw.argtypes = [p, q, p, q, p, p, i, i]; C.seen.argtypes = [p, q, p, p, p, i, i, p]; return C


def sky(C, objects, fine, n=128):
    """objects: arrays of the meshes. From every direction of the sky all of them are drawn at once, each into its own square of one large map, so that none shades another."""
    X, F, thin, U, W, px, tile, count = [], [], [], [], [], [], [], [len(o["V"]) for o in objects]; at = 0
    for o in objects:
        V, f, N = o["V"], o["F"], o["N"]; k = np.maximum(np.bincount(f.ravel(), minlength=len(V)), 1); c = V[f].mean(1); m = np.stack([np.bincount(f.ravel(), np.repeat(c[:, j], 3), len(V)) for j in range(3)], 1) / k[:, None]; to = m - V; l = np.linalg.norm(to, axis=1, keepdims=True); mid = (V.max(0) + V.min(0)) / 2; size = np.linalg.norm(V.max(0) - V.min(0)); p = max(size / 900, fine); keep = o["R"][f[:, 0]] <= 0
        X.append(V - mid); U.append(V + to * np.minimum(.05 / np.maximum(l, 1e-6), .35) + N * .012 - mid); W.append(N); F.append(f[keep] + at); thin.append(o["R"] > 0); px.append(p); tile.append(int(size / p) + 6); at += len(V)
    order = np.argsort(tile)[::-1]; wide = 8192; place = np.zeros((len(tile), 2)); x = y = row = 0                                         # shelves, the largest squares first
    for j in order:
        if x + tile[j] > wide: x, y, row = 0, y + row, 0
        place[j] = x + tile[j] / 2, y + tile[j] / 2; x += tile[j]; row = max(row, tile[j])
    high = y + row; X, U, N = [np.concatenate(q).astype(np.float32) for q in (X, U, W)]; F = np.ascontiguousarray(np.concatenate(F).astype(np.int32)); thin = np.concatenate(thin); s = np.repeat(1 / np.array(px), count).astype(np.float32); c = np.repeat(place, count, 0).astype(np.float32); D = np.zeros((high, wide), np.float32); M = np.eye(3, 4).astype(np.float64); got, all_, one = np.zeros(len(X)), np.full(len(X), 1e-6), np.zeros(len(X), np.float32); bias = np.full(4, .012, np.float32); ptr = (ctypes.c_void_p * 4)(D.ctypes.data, None, None, None)
    for i in range(n):
        z = np.sqrt((i + .5) / n); a = 2 * np.pi * i / ((1 + 5 ** .5) / 2); w = np.array([np.cos(a) * np.sqrt(1 - z * z), np.sin(a) * np.sqrt(1 - z * z), z]); u = unit(np.cross([0, 0, 1.0] if z < .99 else [1.0, 0, 0], w)); t = np.cross(w, u); B = np.stack([u, t, w], 1).astype(np.float32); cos = np.maximum(N @ w.astype(np.float32), 0) / max(z, .15)
        def seen_from(P): Q = P @ B; Q[:, :2] = Q[:, :2] * s[:, None] + c; return np.ascontiguousarray(Q)
        q, r = seen_from(X), seen_from(U); C.clear(D.ctypes.data, D.size); C.draw(q.ctypes.data, len(q), F.ctypes.data, len(F), M.ctypes.data, D.ctypes.data, wide, high); one[:] = 0; C.seen(r.ctypes.data, len(r), M.ctypes.data, ptr, bias.ctypes.data, wide, high, one.ctypes.data); got += one * cos; all_ += cos
    a = np.where(all_ > .5, got / all_, .55); a[thin] = 1; return np.split(np.clip(a, 0, 1), np.cumsum(count)[:-1])


def main():
    t0 = time.time(); say = lambda *a: print(f"{time.time() - t0:5.0f} s", *a, flush=True)
    if "tex" in sys.argv[1:]: import build_tex; build_tex.build(OUT)
    nodes, rows = village(); C = tracer(); vb, wh, ib, meta, occ, nv, ni, tris = [], [], [], [], [], 0, 0, [0, 0, 0]; part = [[], [], []]
    built = [[tuple(q.arrays() for q in n.build(l)) for l in range(3)] for n in nodes]; say("modelled", [sum(len(b[l][0]["F"]) for b in built) for l in range(3)])
    # along the road: first the row of houses, then the quay with its boats, then the slope, last what has no image behind the finish. Neighbours in the same detail go into one draw (village.ts)
    def where(j): V = np.concatenate([q["V"] for q in built[j][1]]); s, d = T.project((V.min(0) + V.max(0))[None, :2] / 2); return not nodes[j].image, 1 if d[0] < 0 else 0 if d[0] < 21 else 2, float(s[0])
    order = sorted(range(len(nodes)), key=where); nodes, built = [nodes[j] for j in order], [built[j] for j in order]; shade = [sky(C, [b[l][0] for b in built], f) for l, f in enumerate((.014, .025, .05))]; say("shaded")
    for j, n in enumerate(nodes):
        A = built[j]
        V = np.concatenate([a["V"] for a, _ in A] + [b["V"] for _, b in A]); lo, hi = V.min(0) - .001, V.max(0) + .001; size = hi - lo; draws = []
        for l, (a, b) in enumerate(A):
            k = len(a["V"]); o = {q: np.concatenate([a[q], b[q] + (k if q == "F" else 0)]) for q in a}; op = np.r_[shade[l][j], np.ones(len(b["V"]))]
            thin = o["R"][o["F"][:, 0]] > 0; letter = np.arange(len(o["F"])) >= len(a["F"]); F = o["F"]; U = o["U"].copy(); lab = component(o["F"], len(o["V"])); cnt = np.bincount(lab); shift = np.round(np.stack([np.bincount(lab, U[:, j]) / np.maximum(cnt, 1) for j in (0, 1)], 1)); whole = o["M"] < 10; U[whole] -= shift[lab][whole]
            P = o["V"] + o["N"] * .9; P[:, 2] = np.maximum(P[:, 2], o["V"][:, 2] - .3); s, d = T.project(P[:, :2]); g = T.height(P[:, :2]); h = np.maximum(P[:, 2] - np.maximum(g, 0), .05); code = np.clip(np.round(o["R"] / .0005), 0, 127) / 127
            vb.append(interleave(unorm((o["V"] - lo) / size, 16), ((o["M"].astype(np.uint16) << 10) | np.round(op * 1023).astype(np.uint16))[:, None], snorm(oct_encode(o["N"]), 16), snorm(np.c_[oct_encode(o["T"][:, :3]), o["T"][:, 3:], code[:, None]], 8), snorm(U / 32, 16), unorm(o["C"], 8))); wh.append(np.round(np.c_[np.clip(s * 20, 0, 32080), np.clip(d * 200, -32000, 32000), np.clip(h * 100, 0, 32000), np.full(len(s), j)]).astype(np.int16)); part[l].append([F[q] + nv for q in (~thin & ~letter, thin & ~letter, letter)]); draws.append({}); nv += len(o["V"]); tris[l] += len(F)
            if l == 1: f = a["F"][a["R"][a["F"][:, 0]] <= 0]; occ.append((a["V"], f, (a["M"][f[:, 0]] == 0) & (a["C"][f[:, 0], :3].mean(1) > .68)))
        meta.append(dict(name=n.name, lo=lo.tolist(), size=size.tolist(), image=n.image, bob=[float(q) for q in n.bob] if n.bob else [0, 0, 0, 0], draws=draws))
    for l in range(3):
        for k, what in enumerate(("solid", "thin", "sign")):
            for j, n in enumerate(meta): F = part[l][j][k]; ib.append(F.astype(np.uint32).ravel()); n["draws"][l][what] = [ni, 3 * len(F)]; ni += 3 * len(F)
    say(len(nodes), "nodes,", tris, "triangles,", nv, "vertices"); raw = os.path.join(T.SIM, "village_raw.pack"); write_pack(raw, dict(nodes=meta, lodDistance=LOD), dict(vb=np.concatenate(vb), wh=np.concatenate(wh), ib=np.concatenate(ib)), dict(vb="vertex", wh="vertex", ib="index")); out = os.path.join(OUT, "village.pack"); subprocess.run(["node", os.path.join(HERE, "..", "lib", "squeeze.mjs"), raw, out + ".tmp"], check=True, stdout=subprocess.DEVNULL); os.replace(out + ".tmp", out); say("village.pack", round(os.path.getsize(out) / 1e6, 2), "MB")
    at = np.cumsum([0] + [len(v) for v, _, _ in occ[:-1]]); f = np.concatenate([f + a for (_, f, _), a in zip(occ, at)]).astype(np.int32); p = os.path.join(T.SIM, "mesh_village"); np.savez(p + ".tmp.npz", v=np.concatenate([v for v, _, _ in occ]).astype(np.float32), f=f, white=np.concatenate([w for *_, w in occ]).astype(np.uint8)); os.replace(p + ".tmp.npz", p + ".npz"); solids.save("village", rows); say("mesh for the light:", len(f), "triangles;", len(rows), "solids")


def component(F, n):
    """Numbers of the connected pieces of a mesh."""
    from scipy.sparse import coo_matrix
    from scipy.sparse.csgraph import connected_components
    e = np.concatenate([F[:, :2], F[:, 1:]]); return connected_components(coo_matrix((np.ones(len(e), np.int8), (e[:, 0], e[:, 1])), (n, n)), directed=False)[1]


if __name__ == "__main__": main()
