"""The land beyond the ground of the stage, out to the horizon -> public/assets/bealach/{hills.pack, hills_maps.avif, hills_sea.avif}. Drawn by src/render/hills.ts and src/render/sea.ts.
   FILM_DIR=pipeline/bealach STAGE_DIR=bealach BUILD_DIR=... SIM_DIR=... python pipeline/bealach/make_hills.py [only=sea|trees|rock] [again=1]

land.pack ends 135 m beside the road. Here one mesh goes on from there: a square of 16 km with 4 m cells, thinned out so that no place of it is wrong by more than about a pixel seen from the road (triangles that
are halved as long as the error is larger than ERROR * distance to the road; the errors are handed on so that there are no cracks). It needs no levels of detail: the viewer never leaves the road.
Colour and light do not depend on this mesh, they come from two sets of maps: 2 m texels in a square of 4 km around the stage, 8 m texels for all of it.
Behind the planes at the start and the finish the land follows the mirror image of the stage (src/world/ends.ts) and turns into its own between 360 and about 1000 m behind them."""
import ctypes, json, os, subprocess, sys, time
HERE = os.path.dirname(os.path.abspath(__file__)); ROOT = os.path.join(HERE, "..", ".."); sys.dont_write_bytecode = True; sys.path[:0] = [os.path.join(HERE, "assets"), os.path.join(HERE, "..", "lib")]
import numpy as np
from scipy.ndimage import distance_transform_edt, gaussian_filter, map_coordinates, zoom
import cover, rockface, route as R, suns, terrain as T
from pack import write_pack
from route import sst
from terrain import BEDS, fbm, gnoise
OUT = os.path.join(ROOT, "public", "assets", os.environ.get("STAGE_DIR", "bealach")); T0 = time.time(); F = np.float32
N, CELL, X0, Y0 = 4096, 4.0, -12000.0, -7000.0                                                             # the square of the mesh
MAPS = [dict(x0=-2700.0, y0=-1748.0, texel=2.0, n=2048), dict(x0=X0, y0=Y0, texel=8.0, n=2048)]            # texel i covers x0 + texel i ... x0 + texel (i + 1)
SEA = [dict(x0=-1800.0, y0=-900.0, texel=2.0, n=1024), dict(x0=X0, y0=Y0, texel=16.0, n=1024)]
ERROR = .0026; HOLE = 122.0; MIRROR = 290.0; SHAPE = "7"                                                    # SHAPE: count up when wide() or beds() change
AT = {1: R.xy(np.zeros(1), np.zeros(1))[0], 2: R.xy(np.array([R.L]), np.zeros(1))[0]}; DIR = {1: -np.array([np.sin(R.HEAD[0]), np.cos(R.HEAD[0])]), 2: np.array([np.sin(R.HEAD[-1]), np.cos(R.HEAD[-1])])}


def say(*a): print(f"{time.time() - T0:6.1f} s ", *a, flush=True)
def over(P, end): return (P - AT[end]) @ DIR[end]
def image(P, end): return P - 2 * over(P, end)[:, None] * DIR[end]


def fold(P):
    """For places behind a plane: their originals, how much of the land there is its own (0 = mirror image .. 1), metres behind the plane."""
    Q, own, far = P.copy(), np.zeros(len(P)), np.zeros(len(P))
    for end in (1, 2):
        o = over(P, end); k = o > 0; side = np.abs((P[k] - AT[end]) @ np.array([DIR[end][1], -DIR[end][0]])); Q[k] = image(P[k], end); wave = 330 * fbm(P[k, 0] / 420, P[k, 1] / 420, 531, 3) * sst(360, 560, o[k]); own[k] = np.maximum(sst(360, 1080, np.maximum(o[k] + wave, np.minimum(o[k], 360))), sst(300, 850, side)); far[k] = o[k]
    return Q, own, far


def roads():
    """The road with the first 300 m of its mirror images."""
    from scipy.spatial import cKDTree
    return cKDTree(np.concatenate([T.LINE, image(T.LINE, 1)[R.S < 300], image(T.LINE, 2)[R.S > R.L - 300]])[::8])


# ---------------------------------------------------------------- heights
def beds(x, y, z, sl):
    """Level beds of sandstone in steep ground, the law of terrain.natural for land that lies too far away for it."""
    crag = sst(.24, .52, sl + .20 * fbm(x / 170, y / 170, 331, 2)) * sst(30, 70, z); q = z + 7 * fbm(x / 210, y / 210, 333, 2) + 3 * np.abs(fbm(x / 60, y / 60, 334, 2)); B = np.concatenate([[-60], np.cumsum(np.random.default_rng(8).uniform(9, 34, 90))]); i = np.clip(np.searchsorted(B, q, "right") - 1, 0, len(B) - 2)
    thick = B[i + 1] - B[i]; f = np.clip((q - B[i]) / thick, 0, 1); there = crag * sst(-.2, .3, fbm(x / 240 + i * 13.7, y / 240 - i * 7.1, 335, 2) + .3 * (np.modf(i * .618)[0] - .3)); return z + there * thick * .85 * (sst(.3, .62, f) - f)


RIM = 245.0
def rim(P): """Metres inside the border of the near raster."""; return np.minimum.reduce([P[:, 0] - T.NEAR["x0"], T.NEAR["x0"] + 2800 - P[:, 0], P[:, 1] - T.NEAR["y0"], T.NEAR["y0"] + 2400 - P[:, 1]])


def lifted(P, far_z):
    """The near raster falls to the height of the far one within its last 230 m: a wall of up to 300 m. Here that strip is not used; what the near land is higher (or lower) at its inner edge runs out over the next two kilometres."""
    x0, y0, x1, y1 = T.NEAR["x0"] + RIM, T.NEAR["y0"] + RIM, T.NEAR["x0"] + 2800 - RIM, T.NEAR["y0"] + 2400 - RIM; a, b = np.arange(x0, x1 + 1, 20.0), np.arange(y0, y1 + 1, 20.0); Q = np.concatenate([np.stack([a, 0 * a + y0], 1), np.stack([a, 0 * a + y1], 1), np.stack([0 * b + x0, b], 1), np.stack([0 * b + x1, b], 1)])
    diff = (T.lerp(gaussian_filter(T.rasters()["near"], 5), T.NEAR, Q) - T.lerp(T.rasters()["far"], T.FAR, Q)).astype(F); d = np.hypot(np.maximum(np.maximum(x0 - P[:, 0], P[:, 0] - x1), 0), np.maximum(np.maximum(y0 - P[:, 1], P[:, 1] - y1), 0)); o = np.zeros(len(P)); k = np.nonzero(d < 2300)[0]
    for i in np.array_split(k, max(1, len(k) // 40000)): q = P[i].astype(F); w = 1 / ((q[:, None, 0] - Q[None, :, 0].astype(F)) ** 2 + (q[:, None, 1] - Q[None, :, 1].astype(F)) ** 2 + 900) ** 1.6; o[i] = (w * diff).sum(1) / w.sum(1)
    n = int(round(len(P) ** .5)); dry = gaussian_filter(sst(-6, 0, far_z).reshape(n, n), 17).ravel(); dry = sst(.12, .95, dry)            # soft: the coast of the far raster is a staircase of 40 m
    return o * (1 - sst(0, 2300, d)) * np.maximum(dry, 1 - sst(0, 260, d))


def wide():
    """The mountains, 8 m cells: the raster of 40 m with ridges, gullies and ledges that it is too coarse for."""
    n = N // 2 + 1; x, y = np.meshgrid(X0 + 8.0 * np.arange(n), Y0 + 8.0 * np.arange(n)); P = np.stack([x.ravel(), y.ravel()], 1); far = T.rasters()["far"]; g = T.FAR; h, w = far.shape
    away = sst(0, 320, RIM - rim(P)); from scipy.ndimage import spline_filter; soft = spline_filter(far, 3)
    wx, wy = 26 * fbm(P[:, 0] / 150, P[:, 1] / 150, 501, 3) * away, 26 * fbm(P[:, 0] / 150 + 5, P[:, 1] / 150, 502, 3) * away; Q = P + np.stack([wx, wy], 1); z = T.lerp(soft, g, Q, 3)
    z = z + lifted(P, T.lerp(far, g, P)); gy, gx = np.gradient(gaussian_filter(z.reshape(n, n), 5), 8.0); sl = np.hypot(gx, gy).ravel(); land = z > 1; X, Y, Z, S, W = (a[land] for a in (P[:, 0], P[:, 1], z, sl, away)); up = sst(5, 60, Z) * W
    ridge = lambda l, seed, oct=3: 1 - 2 * np.abs(fbm(X / l, Y / l, seed, oct)); Z = Z + up * (np.clip(S, .06, .7) * (84 * ridge(330, 511) + 44 * ridge(120, 512)) + 4.5 * fbm(X / 45, Y / 45, 513, 3)); Z = np.where(W > 0, beds(X, Y, np.maximum(Z, .3), S * 1.1) * W + Z * (1 - W), Z); z[land] = np.maximum(Z, .3); return z.reshape(n, n)


def ground(P):
    """Height, bare rock and beach at places in the square of the fine maps, mirror image included."""
    Q, own, _ = fold(P); z, rock, beach = T.height(Q, full=True); k = own > 0
    if k.any(): z2, r2, b2 = T.height(P[k], full=True); w = own[k]; z[k] = z[k] * (1 - w) + z2 * w; rock[k] = rock[k] * (1 - w) + r2 * w; beach[k] = beach[k] * (1 - w) + b2 * w
    return z, rock, beach


def heights():
    """Z of the mesh (N + 1, N + 1), and the fine square with 2 m cells: heights, rock, beach at the texel centres' corners."""
    f = os.path.join(T.SIM, "hills_z.npz"); stamp = str([os.path.getmtime(p) for p in (os.path.join(T.SIM, "terrain.npz"), T.__file__)]) + SHAPE
    if os.path.exists(f) and "again=1" not in sys.argv:
        q = np.load(f)
        if "stamp" in q and str(q["stamp"]) == stamp: return q["Z"], q["fine"], q["rock"], q["beach"]
    w8 = wide(); say("mountains", w8.min().round(1), w8.max().round(1)); Z = zoom_linear(w8)
    M = MAPS[0]; n = M["n"] + 1; x, y = np.meshgrid(M["x0"] + 2.0 * np.arange(n), M["y0"] + 2.0 * np.arange(n)); P = np.stack([x.ravel(), y.ravel()], 1); fine = map_coordinates(w8, [(P[:, 1] - Y0) / 8, (P[:, 0] - X0) / 8], order=1).astype(np.float64); rock, beach = np.zeros(len(P)), np.zeros(len(P))
    inner = rim(P); isle = np.min([np.hypot(P[:, 0] - q[0], P[:, 1] - q[1]) for q in T.SKERRIES], 0); use = np.maximum.reduce([sst(RIM + 5, RIM + 330, inner + 170 * fbm(P[:, 0] / 260, P[:, 1] / 260, 541, 3)), 1 - sst(190, 260, isle), 1 - sst(230, 480, roads().query(P, workers=-1)[0])]) * (inner > 10); k = use > 0; z, r, b = ground(P[k]); w = use[k]; fine[k] = fine[k] * (1 - w) + z * w; rock[k], beach[k] = r * w, b * w
    fine, rock, beach = (a.reshape(n, n).astype(F) for a in (fine, rock, beach)); say("land around the stage"); i0, j0 = int(round((M["x0"] - X0) / CELL)), int(round((M["y0"] - Y0) / CELL)); m = M["n"] // 2 + 1; Z[j0:j0 + m, i0:i0 + m] = fine[::2, ::2]
    np.savez(f, Z=Z.astype(F), fine=fine, rock=rock, beach=beach, stamp=stamp); return Z.astype(F), fine, rock, beach


def zoom_linear(a): n = a.shape[0]; b = np.empty((2 * n - 1, 2 * n - 1)); b[::2, ::2] = a; b[1::2, ::2] = (a[1:] + a[:-1]) / 2; b[:, 1::2] = (b[:, 2::2] + b[:, :-2:2]) / 2; return b


# ---------------------------------------------------------------- mesh
def errors(Z, tol):
    """For every vertex: error of the mesh where it is left out, and of everything that hangs on it, in units of tol."""
    E = np.zeros_like(Z); h = 1
    while h < N:
        s = 2 * h
        for r, c in ((0, h), (h, 0)):                                                                      # middles of the sides of squares of the size s
            a = Z[r::s, c::s]; e = np.abs((Z[r::s, 0:-1:s] + Z[r::s, s::s]) / 2 - a) if r == 0 else np.abs((Z[0:-1:s, c::s] + Z[s::s, c::s]) / 2 - a); e = e / tol[r::s, c::s]
            if h > 1:
                q = h // 2; yy, xx = np.arange(r, N + 1, s), np.arange(c, N + 1, s)
                for dy in (-q, q):
                    for dx in (-q, q): Y, X = yy + dy, xx + dx; oy, ox = (Y >= 0) & (Y <= N), (X >= 0) & (X <= N); e[np.ix_(oy, ox)] = np.maximum(e[np.ix_(oy, ox)], E[np.ix_(Y[oy], X[ox])])
            E[r::s, c::s] = e
        a = Z[h::s, h::s]; m = len(a); odd = (np.add.outer(np.arange(m), np.arange(m)) & 1) == 1; c00, c11, c10, c01 = Z[0:-1:s, 0:-1:s], Z[s::s, s::s], Z[0:-1:s, s::s], Z[s::s, 0:-1:s]; e = np.abs(np.where(odd, (c10 + c01) / 2, (c00 + c11) / 2) - a) / tol[h::s, h::s]
        E[h::s, h::s] = np.maximum.reduce([e, E[0:-1:s, h::s], E[s::s, h::s], E[h::s, 0:-1:s], E[h::s, s::s]]); h = s
    return E


def triangles(E):
    a = np.array([[0, 0], [N, N]]); b = np.array([[N, N], [0, 0]]); c = np.array([[0, N], [N, 0]]); out = []     # x, y; counter-clockwise from above: a, b, c
    while len(a):
        m = (a + b) // 2; can = np.abs(a - b).max(1) > 1; split = can & (E[m[:, 1], m[:, 0]] > 1); k = ~split; out.append(np.stack([a[k], b[k], c[k]], 1)); a, b, c, m = a[split], b[split], c[split], m[split]; a, b, c = np.concatenate([c, b]), np.concatenate([a, c]), np.concatenate([m, m])
    return np.concatenate(out)


def mesh(Z):
    """The ground of the stage is drawn up to 900 m away only (far of the views). So the strip along the road is here too, coarse and 3 m lower; these triangles (under) are drawn where that ground is too far away."""
    x, y = np.meshgrid(X0 + CELL * np.arange(N + 1), Y0 + CELL * np.arange(N + 1)); P = np.stack([x.ravel(), y.ravel()], 1); D = roads().query(P, workers=-1)[0].reshape(Z.shape)
    Q, own, behind = fold(P); near = np.abs(P[:, 0]) < 3000; ad = np.full(len(P), 1e4); k = (D.ravel() < 400); s, d = T.project(Q[k]); ad[k] = np.abs(d); ad[behind > MIRROR] = 1e4; ad = ad.reshape(Z.shape)
    z = np.maximum(Z, -4.0).astype(np.float64); tol = ERROR * np.maximum(D, 80); tol = np.where((Z < -1.5) & (gaussian_filter((Z > -1.5).astype(F), 2) < .01), 1e3, tol); seam = (ad > HOLE - 8) & (ad < 146); tol = np.where(seam, np.minimum(tol, .07), np.where(ad <= HOLE - 8, 1.1, tol)); E = errors(z, tol); t = triangles(E); i = t[..., 1].astype(np.int64) * (N + 1) + t[..., 0]; e = np.sort(np.concatenate([i[:, [0, 1]], i[:, [1, 2]], i[:, [2, 0]]]), 1); u, c = np.unique(e[:, 0] * (N + 1) ** 2 + e[:, 1], return_counts=True); say("triangles", len(t), "edges with one side only", int((c == 1).sum()), "with more than two", int((c > 2).sum()))
    z = z - (3.0 * (1 - sst(HOLE, 133, ad)) + .28 * (1 - sst(132, 141, ad))) * (ad < 1e3); i = t[..., 1] * (N + 1) + t[..., 0]; A, W = ad.ravel()[i], Z.ravel()[i]; t, A = t[~(W < -3.2).all(1)], A[~(W < -3.2).all(1)]; under = (A < HOLE).all(1); say("left", len(t), "of them under the ground of the stage", int(under.sum())); return z, t, D, ad, under


def pack_mesh(z, t, D, under):
    mid = t.mean(1); d = D[np.clip(mid[:, 1].astype(int), 0, N), np.clip(mid[:, 0].astype(int), 0, N)]; size = np.where(d < 900, 64, np.where(d < 2600, 192, 768)); tile = np.stack([size, mid[:, 0] // size, mid[:, 1] // size], 1).astype(np.int64); key = under.astype(np.int64) << 60 | tile[:, 0] << 40 | tile[:, 1] << 20 | tile[:, 2]
    order = np.argsort(key, kind="stable"); t, key = t[order], key[order]; first = np.concatenate([[0], np.nonzero(np.diff(key))[0] + 1, [len(t)]]); flat = t.reshape(-1, 2); ids = flat[:, 1].astype(np.int64) * (N + 1) + flat[:, 0]; u, where = np.unique(ids, return_index=True); rank = np.argsort(np.argsort(where)); u = u[np.argsort(where)]; idx = rank[np.searchsorted(np.sort(u), ids)] if False else None
    lookup = np.full((N + 1) ** 2, -1, np.int32); lookup[u] = np.arange(len(u)); idx = lookup[ids].astype(np.uint32); gx, gy = u % (N + 1), u // (N + 1); zz = z.ravel()[u]; lo, hi = float(zz.min()) - .01, float(zz.max()) + .01; q = np.round((zz - lo) / (hi - lo) * 65535)
    vb = np.stack([gx, gy, q, np.zeros(len(u))], 1).astype(np.uint16); C = []
    for a, b in zip(first[:-1], first[1:]): v = t[a:b].reshape(-1, 2); h = z[v[:, 1], v[:, 0]]; C.append([a * 3, (b - a) * 3, X0 + v[:, 0].min() * CELL, Y0 + v[:, 1].min() * CELL, h.min(), X0 + v[:, 0].max() * CELL, Y0 + v[:, 1].max() * CELL, h.max()])
    return vb, idx, np.array(C, F), dict(x0=X0, y0=Y0, cell=CELL, z0=lo, z1=hi, under=int((key[first[:-1]] < 1 << 60).sum()))


# ---------------------------------------------------------------- what grows there
def far_cover(x, y, z, sl, hollow):
    """Cover of land that no table of the stage knows: by height, slope and shape. heather, wet, rock, green, trees, scree"""
    a, b, c, e = fbm(x / 210, y / 210, 601, 4), fbm(x / 60, y / 60, 602, 3), fbm(x / 700, y / 700, 603, 3), fbm(x / 21, y / 21, 604, 2); high = sst(260, 620, z + 90 * c)
    rock = np.clip(sst(.50, .86, sl + .30 * b + .18 * e + .20 * high) + .5 * high * sst(.0, .35, b + .3 * e), 0, 1); scree = sst(.34, .56, sl + .14 * b) * (1 - rock) * sst(70, 180, z) * sst(-.08, .20, a + .25 * e)
    wet = sst(.10, .45, -c + .3 * a) * (1 - sst(.10, .26, sl)) * (1 - high); heather = np.clip(sst(-.10, .16, a + .45 * b + .1) * (1 - .75 * high) * (1 - rock) * (1 - .8 * wet), 0, 1); green = np.clip((1 - sst(9, 42, z + 16 * b)) * .9 + .55 * sst(.004, .03, hollow) * (1 - high), 0, 1)
    glen = 1 - sst(36, 150, z + 45 * c + 22 * a); trees = glen * sst(.02, .16, c + .55 * a + .10) * sst(2.5, 7, z) * (1 - sst(.75, 1.0, sl)); return heather, wet, rock, green, trees, scree


def maps(Z, fine, rock, beach):
    """The three pictures of both squares: ground (heather, bog, rock, green), normal (x, y, scree and gravel, bracken), light (sky, first sun, second sun, trees)."""
    out = []
    for k, M in enumerate(MAPS):
        n, t = M["n"], M["texel"]; c = np.arange(n) + .5; x, y = np.meshgrid(M["x0"] + t * c, M["y0"] + t * c); H = fine if k == 0 else Z[::2, ::2]; h = (H[1:, 1:] + H[:-1, 1:] + H[1:, :-1] + H[:-1, :-1]).astype(np.float64) / 4; gx, gy = (H[1:, 1:] - H[1:, :-1] + H[:-1, 1:] - H[:-1, :-1]) / (2 * t), (H[1:, 1:] - H[:-1, 1:] + H[1:, :-1] - H[:-1, :-1]) / (2 * t)
        nz = 1 / np.sqrt(1 + gx * gx + gy * gy); sl = np.hypot(*np.gradient(gaussian_filter(h, 16 / t), t)); hollow = gaussian_filter(h, 60 / t) - gaussian_filter(h, 10 / t); hollow = hollow / 60; X, Y = x.ravel(), y.ravel(); C = [a.reshape(n, n) for a in far_cover(X, Y, h.ravel(), sl.ravel(), hollow.ravel())]; bracken = np.clip(sst(.0, .22, fbm(X / 44, Y / 44, 611, 3).reshape(n, n) + .1) * (1 - sst(90, 170, h)) * sst(4, 12, h) * (1 - C[2]), 0, 1); say("cover", k)
        if k == 0:
            P = np.stack([X, Y], 1)[::1]; q4 = np.stack([a[1::2, 1::2].ravel() for a in (x, y)], 1) - 1.0; Q, own, _ = fold(q4); s, d = T.project(Q); near = np.abs(d) < 520; m = n // 2; small = lambda a: ((a[1::2, 1::2] + a[::2, 1::2] + a[1::2, ::2] + a[::2, ::2]) / 4).ravel(); r4, b4 = (small((a[1:, 1:] + a[:-1, 1:] + a[1:, :-1] + a[:-1, :-1]) / 4).astype(np.float64) for a in (rock, beach)); f = cover.field(Q[near], s[near], d[near], small(h)[near], r4[near], b4[near])
            w = np.zeros(m * m); w[near] = (1 - sst(170, 500, np.abs(d[near]) + 60 * fbm(q4[near, 0] / 70, q4[near, 1] / 70, 612, 2))) * (1 - own[near]); w = np.maximum(w, 0); big = lambda a: zoom_centre(a.reshape(m, m)); W = big(w)
            put = lambda a: (lambda v: (v.__setitem__(near, a), big(v))[1])(np.zeros(m * m)); green = np.clip(f["coast"] * .95 + .5 * f["bare"] * f["burn"], 0, 1); own_trees = C[4]
            for i, a in ((0, f["heather"]), (1, np.maximum(f["wet"], f["mud"])), (3, green), (5, np.maximum(f["burn"], f["stones"] * .7))): C[i] = C[i] * (1 - W) + put(a) * W
            fine_rock = (rock[1:, 1:] + rock[:-1, 1:] + rock[1:, :-1] + rock[:-1, :-1]) / 4; there = sst(RIM, RIM + 90, rim(np.stack([X, Y], 1)).reshape(n, n)); C[2] = C[2] * (1 - there) + np.maximum(fine_rock, C[2] * .35 * (1 - W)) * there; bracken = bracken * (1 - W) + put(f["bracken"]) * W; C[4] = np.maximum(own_trees * (1 - W), put(f["trees"]) * W); C[5] = np.maximum(C[5], big(b4) * .9)
        trees = C[4]; out.append((C, bracken, np.stack([-gx * nz, -gy * nz], -1), h, trees)); say("maps", k)
    return out


def zoom_centre(a):
    """Twice the size, linear between the centres."""
    n = a.shape[0]; c = np.clip((np.arange(2 * n) + .5) / 2 - .5, 0, n - 1); i = np.minimum(c.astype(int), n - 2); u = c - i; b = a[i] * (1 - u)[:, None] + a[i + 1] * u[:, None]; return b[:, i] * (1 - u) + b[:, i + 1] * u


def light(Z, fine):
    so = os.path.join(T.SIM, "hill_light.so"); src = os.path.join(HERE, "assets", "hill_light.cpp")
    if not os.path.exists(so) or os.path.getmtime(so) < os.path.getmtime(src): subprocess.run(["clang++", "-O3", "-march=native", "-std=c++17", "-shared", "-fPIC", src, "-o", so], check=True)
    lib = ctypes.CDLL(so); p = lambda a: a.ctypes.data_as(ctypes.POINTER(ctypes.c_float)); f = ctypes.c_float; sun = np.array([[np.radians(q["azimuth"]), np.radians(q["elevation"]), np.radians(.9)] for q in suns.SUNS], F); A, B = np.ascontiguousarray(fine[::2, ::2], F), np.ascontiguousarray(Z[::4, ::4], F); out = []
    for k, m in ((0, A), (1, B)): o = np.empty((m.shape[0], m.shape[0], 3), F); lib.light(p(A), f(MAPS[0]["x0"]), f(MAPS[0]["y0"]), f(4), A.shape[0], p(B), f(X0), f(Y0), f(16), B.shape[0], k, p(sun), 2, 14, f(float(Z.max())), p(o)); out.append(o); say("light", k, o.reshape(-1, 3).mean(0).round(3))
    return [np.stack([sample(o[..., i], M["n"], 2 if k == 0 else 2) for i in range(3)], -1) for k, (o, M) in enumerate(zip(out, MAPS))]


def sample(a, n, per): u = (np.arange(n) + .5) / per; i = np.minimum(u.astype(int), a.shape[0] - 2); w = (u - i).astype(F); b = a[i] * (1 - w)[:, None] + a[i + 1] * w[:, None]; return b[:, i] * (1 - w) + b[:, i + 1] * w


def sea_maps(Z, fine):
    """For the water: distance to the shore (.5 = shore, 0 = 24 m out, 1 = 24 m inland), depth (square root, 36 m), how sheltered it is, height of the land (square root, 400 m)"""
    out = []
    for k, M in enumerate(SEA):
        n, t = M["n"], M["texel"]; c = np.arange(n) + .5; H = fine if k == 0 else Z; g = (MAPS[0]["x0"], MAPS[0]["y0"], 2.0) if k == 0 else (X0, Y0, 4.0); x, y = M["x0"] + t * c, M["y0"] + t * c; j, i = np.meshgrid((y - g[1]) / g[2], (x - g[0]) / g[2], indexing="ij"); h = map_coordinates(H if k == 0 else gaussian_filter(H, 1.6), [j, i], order=1); land = h > 0
        up = 4 if k == 0 else 1; hh = map_coordinates(h, np.meshgrid(*[(np.arange(n * up) + .5) / up - .5] * 2, indexing="ij"), order=1) if up > 1 else h; L = hh > 0; dist = np.where(L, distance_transform_edt(L) - .5, .5 - distance_transform_edt(~L)) * t / up; dist = dist.reshape(n, up, n, up).mean((1, 3)) if up > 1 else dist
        s = np.zeros((n, n)); X, Y = np.meshgrid(x, y); P = np.stack([X.ravel(), Y.ravel()], 1); Q, own, _ = fold(P); near = (np.abs(P - [-1050, 300]) < 700).all(1); ss, dd = T.project(Q[near]); q = np.zeros(len(P)); q[near] = sst(1380, 1420, ss) * (1 - sst(70, 170, np.abs(dd))) * (dd < 0) * (1 - own[near]); s = q.reshape(n, n); s = np.maximum(s, .55 * gaussian_filter(land.astype(F), 60 / t) * 2).clip(0, 1); out.append(np.stack([np.clip(.5 + dist / 48, 0, 1), np.sqrt(np.clip(-h, 0, 36) / 36), s, np.sqrt(np.clip(h, 0, 400) / 400)], -1))
    say("sea"); return out


def bytes_of(a): return a if a.dtype == np.uint8 else np.round(np.clip(a, 0, 1) * 255).astype(np.uint8)
def avif(name, layers, quality):
    from PIL import Image
    f = os.path.join(OUT, name + ".avif"); im = Image.fromarray(np.concatenate([bytes_of(a) for a in layers])); im.save(f + ".tmp", "AVIF", quality=quality, subsampling="4:4:4", speed=6); os.replace(f + ".tmp", f); say(name, im.size, round(os.path.getsize(f) / 1e6, 2), "MB")


def maps_file(): avif("hills_maps", [np.load(os.path.join(T.SIM, "hills_maps_raw.npy")), rockface.make()], 78)          # the last layer is no map: a piece of rock wall for all that is steep


def again():
    """New trees on the same land."""
    from pack import read_pack; import hill_trees
    q = np.load(os.path.join(T.SIM, "hills_trees_in.npz")); C = [({4: q[f"t{k}"], 2: q[f"r{k}"], 1: q[f"w{k}"]}, None, None, q[f"h{k}"], None) for k in (0, 1)]; raw = os.path.join(T.SIM, "hills_raw.pack"); meta, a = read_pack(raw); trees, tm = hill_trees.make(C, q["D"], q["ad"], say); a = {k: np.array(v) for k, v in a.items()}; a.update(trees); meta["trees"] = tm; save(raw, {k: v for k, v in meta.items() if k not in ("arrays", "buffers")}, a)


def save(raw, meta, arrays): write_pack(raw, meta, arrays, dict(vb="vertex", ib="index", tree="vertex", tree_vb="vertex", tree_ib="index")); subprocess.run(["node", os.path.join(HERE, "..", "lib", "squeeze.mjs"), raw, os.path.join(OUT, "hills.pack")], check=True); say("done")


def main():
    os.makedirs(OUT, exist_ok=True); Z, fine, rock, beach = heights(); say("heights", Z.min(), Z.max())
    if "only=sea" in sys.argv: return avif("hills_sea", sea_maps(Z, fine), 90)
    if "only=trees" in sys.argv: return again()
    if "only=rock" in sys.argv: return maps_file()
    z, t, D, ad, under = mesh(Z); vb, ib, chunks, meta = pack_mesh(z, t, D, under); say("vertices", len(vb), "chunks", len(chunks)); L = light(Z, fine); C = maps(Z, fine, rock, beach); G, Nn, Li = [], [], []
    for (c, bracken, nrm, h, trees), l in zip(C, L): G.append(np.stack([c[0], c[1], c[2], c[3]], -1)); Nn.append(np.concatenate([nrm * .5 + .5, c[5][..., None], bracken[..., None]], -1)); Li.append(np.concatenate([l, trees[..., None]], -1))
    np.savez(os.path.join(T.SIM, "hills_maps.npz"), trees0=C[0][4].astype(F), trees1=C[1][4].astype(F), h0=C[0][3].astype(F), h1=C[1][3].astype(F), ad=ad.astype(F)); np.save(os.path.join(T.SIM, "hills_maps_raw.npy"), np.concatenate([bytes_of(a) for a in G + Nn + Li])); maps_file(); avif("hills_sea", sea_maps(Z, fine), 90)
    import hill_trees
    trees, tm = hill_trees.make(C, D, ad, say); np.savez(os.path.join(T.SIM, "hills_trees_in.npz"), D=D.astype(F), ad=ad.astype(F), **{f"{n}{k}": C[k][0][i].astype(F) for k in (0, 1) for n, i in (("t", 4), ("r", 2), ("w", 1))}, h0=C[0][3].astype(F), h1=C[1][3].astype(F)); raw = os.path.join(T.SIM, "hills_raw.pack"); meta.update(maps=[dict(M, size=M["n"] * M["texel"]) for M in MAPS], layers=["ground 2 m", "ground 8 m", "normal 2 m", "normal 8 m", "light 2 m", "light 8 m", "rock wall 40 m"], sea=[dict(M, size=M["n"] * M["texel"]) for M in SEA], trees=tm, chunk="first index, indices, lo x y z, hi x y z", note="vb: u16 x, y (cells), z (z0 .. z1), free")
    save(raw, meta, dict(vb=vb.view(np.uint8).reshape(len(vb), 8), ib=ib, chunks=chunks, **trees))


if __name__ == "__main__": main()
