"""Every plant, stone, tree and piece of wall of the stage -> SIM_DIR/env_scatter.npz, BUILD_DIR/stage/litter.npz, SIM_DIR/solids_plants.npz; then pipeline/stage/make_scatter.py packs them.
   FILM_DIR=pipeline/bealach STAGE_DIR=bealach BUILD_DIR=... SIM_DIR=... python pipeline/bealach/make_plants.py

Places are drawn on jittered grids of the world, not of the road, so that nothing stands twice inside of the hairpins. What grows is decided by cover.field, the same fields that colour the ground.
Nothing grows where a wall or a house stands (SIM_DIR/mesh_*.npz)."""
import glob, os, sys, time
from concurrent.futures import ThreadPoolExecutor
sys.dont_write_bytecode = True; HERE = os.path.dirname(os.path.abspath(__file__)); sys.path[:0] = [os.path.join(HERE, "assets"), os.path.join(HERE, "..", "stage")]
import numpy as np, route as R, terrain as T, cover, solids
from route import sst
from side_plan import CLASSES, LITTER, WILD

T0 = time.time(); rng = np.random.default_rng(12); TAU = 2 * np.pi; OUT = {}; L = R.L
C0 = 4.0; X0, Y0 = R.X.min() - 160, R.Y.min() - 160; NX, NY = int((np.ptp(R.X) + 320) / C0) + 1, int((np.ptp(R.Y) + 320) / C0) + 1
AWAY = T._tree.query(np.stack(np.meshgrid(X0 + (np.arange(NX) + .5) * C0, Y0 + (np.arange(NY) + .5) * C0), -1).reshape(-1, 2), workers=-1)[0].reshape(NY, NX)       # metres to the road, for a first choice


def built():
    """Map of what is built: 1 where a wall or a house stands on a cell of 25 cm, grown by a little."""
    from scipy.ndimage import binary_dilation
    c = .25; w, h = int(NX * C0 / c), int(NY * C0 / c); m = np.zeros((h, w), bool)
    for p in glob.glob(os.path.join(T.SIM, "mesh_*.npz")):
        z = np.load(p); v, f = z["v"].astype(np.float32), z["f"]; long = np.max([np.linalg.norm(v[f[:, i]] - v[f[:, j]], axis=1) for i, j in ((0, 1), (1, 2), (2, 0))], axis=0); rank = np.clip(np.ceil(np.log2(np.maximum(long / .18, 1))), 0, 7).astype(int)
        for k in np.unique(rank):                                                        # as many points on a triangle as it needs to leave no cell out
            n = 1 << k; u = (np.arange(n) + .5) / n; U, W = (e.ravel() for e in np.meshgrid(u, u)); U, W = np.where(U + W > 1, 1 - U, U).astype(np.float32), np.where(U + W > 1, 1 - W, W).astype(np.float32); g = f[rank == k]; many = max(1, 300000 // (n * n))
            for i in range(0, len(g), many):
                a, b, q = v[g[i:i + many]].transpose(1, 0, 2); P = (a[:, None] * (1 - U - W)[None, :, None] + b[:, None] * U[None, :, None] + q[:, None] * W[None, :, None]).reshape(-1, 3); x, y = ((P[:, 0] - X0) / c).astype(int), ((P[:, 1] - Y0) / c).astype(int); ok = (x >= 0) & (y >= 0) & (x < w) & (y < h) & (P[:, 2] > -50); m[y[ok], x[ok]] = True
    m = binary_dilation(m, iterations=1); return lambda P: m[np.clip(((P[:, 1] - Y0) / c).astype(int), 0, h - 1), np.clip(((P[:, 0] - X0) / c).astype(int), 0, w - 1)]


import walls
WALLS, HARD, TAKEN = walls.plan(T, R); ON_WALL = walls.footprint(TAKEN); HOUSES = built(); BUILT = lambda P: HOUSES(P) | ON_WALL(P)


class Spots:
    """Candidates of one jittered grid, with everything that is known about their places."""
    def __init__(o, step, d0, d1, seed, jitter=.92):
        r = np.random.default_rng(seed); k = int(np.ceil(C0 / step)); st = C0 / k; j, i = np.nonzero((AWAY < d1 + 3) & (AWAY > d0 - 3)); a, b = (q.ravel() for q in np.meshgrid(np.arange(k), np.arange(k))); x = X0 + (i[:, None] * C0 + (a + .5) * st).ravel(); y = Y0 + (j[:, None] * C0 + (b + .5) * st).ravel()
        P = np.stack([x, y], 1) + r.uniform(-.5, .5, (len(x), 2)) * st * jitter; s, d = T.project(P); ad = np.abs(d); m = (ad >= d0) & (ad < d1) & (s > .6) & (s < L - .6); P, s, d = P[m], s[m], d[m]; z, rock, beach = T.height(P, s, d, full=True); m = (z > .35) & ~BUILT(P) & (R.street_paved(s, d) < .5); o.P, o.s, o.d, o.z, o.rock, o.beach = P[m], s[m], d[m], z[m], rock[m], beach[m]
        o.a, o.side, o.r, o.area = np.abs(o.d), np.sign(o.d), r, st * st; o.f = cover.field(o.P, o.s, o.d, o.z, o.rock, o.beach); o.clear, o.dens, o.deep, o.birch = R.zone(o.s, o.side); o.u = r.uniform(0, 1, len(o.s)); o.free = np.ones(len(o.s), bool)
        q = np.where(o.side > 0, R.edge(o.s, 1), R.edge(o.s, -1)); o.verge = o.a - np.abs(q)               # metres from the edge of the tarmac

    def take(o, density):
        """Those that a density (per m2) picks and that no earlier class has taken."""
        k = o.free & (o.r.uniform(0, 1, len(o.s)) < density * o.area); o.free &= ~k; return np.nonzero(k)[0]

    def share(o, cover, half, **w):
        """At most one plant in every cell: with the chance `cover` where much wants to grow, half of it where the weights add up to `half`; its class by weight. Returns class -> places."""
        W = np.stack([np.clip(np.broadcast_to(v, len(o.s)), 0, None) for v in w.values()]); sum_ = W.sum(0); k = o.r.uniform(0, 1, len(o.s)) < cover * sum_ / (sum_ + half); i = (o.r.uniform(0, 1, len(o.s)) * sum_ > np.cumsum(W, 0)).sum(0); return {c: np.nonzero(k & (i == j))[0] for j, c in enumerate(w)}


# The carpets: size of a cell, from d, to d, seed, how full, size of the plants. As many as in the wood of the first stage: 10 things per m2 on the first 9 m beside the road, 5 up to 20 m; below them the painted ground has to do
UPPER = ((.50, 2.95, 9, 41, .96, .90), (.66, 9, 20, 42, .92, 1.0), (1.0, 20, 48, 43, .74, 1.2), (2.0, 48, 105, 44, .45, 1.5)); LOWER = ((.40, 2.60, 9, 51, .96, .90), (.57, 9, 22, 52, .88, 1.06), (1.0, 22, 46, 53, .62, 1.45))
FLOOR = (.8, 3.3, 34, 61); PEBBLES = ((.34, 2.55, 7, 32, 1.0), (.8, 7, 30, 33, .55)); LONE = ((3.1, 4.5, 124, 21, .95), (4.2, 5.2, 90, 23, .95), (2.2, 4.6, 60, 24, .95), (1.5, 3.9, 70, 31, .95), (1.9, 5.4, 60, 62, .95))
POOL = ThreadPoolExecutor(5); JOBS = {a: POOL.submit(Spots, *a) for a in [*LONE, *(q[:4] for q in (*UPPER, *LOWER, *PEBBLES)), FLOOR]}; spots = lambda *a: JOBS.pop(a).result()


def lean(P, s, d, turn, share):
    """Tilt about the plant's own x and y so that it stands across the slope; share 0 = upright, 1 = as the ground."""
    e = .35; h = lambda q: T.height(q, *T.project(q)); gx = (h(P + [e, 0]) - h(P - [e, 0])) / (2 * e); gy = (h(P + [0, e]) - h(P - [0, e])) / (2 * e); gx, gy = np.clip(gx * share, -1.2, 1.2), np.clip(gy * share, -1.2, 1.2); n = np.stack([-gx, -gy, np.ones_like(gx)], 1); n /= np.linalg.norm(n, axis=1, keepdims=True)
    c, q = np.cos(turn), np.sin(turn); x, y = n[:, 0] * c + n[:, 1] * q, -n[:, 0] * q + n[:, 1] * c; return -np.arcsin(np.clip(y, -1, 1)), np.arctan2(x, n[:, 2])


def put(name, o, k, scale, sink=0.0, share=.8, wob=.05, pick=None, turn=None):
    if not len(k): return
    r = o.r; n = len(k); turn = r.uniform(0, TAU, n) if turn is None else turn; tx, ty = lean(o.P[k], o.s[k], o.d[k], turn, share) if share else (np.zeros(n), np.zeros(n)); rot = np.stack([tx + r.normal(0, wob, n), ty + r.normal(0, wob, n), turn], 1); lo, hi = scale
    sc = (r.uniform(lo, hi, n) if np.isscalar(lo) else lo[k] + (hi[k] - lo[k]) * r.uniform(0, 1, n)); sink = sink * sc; OUT.setdefault(name, []).append(dict(p=np.c_[o.P[k], o.z[k] - sink], rot=rot, scale=np.minimum(sc, 2.55), pick=r.integers(0, 1 << 20, n) if pick is None else pick, s=o.s[k], d=o.d[k]))


# ---------------------------------------------------------------- trees
o = spots(*LONE[0]); f = o.f; wood = o.dens * sst(-1.0, 3.5, o.a - o.clear) * (1 - f["town"]) * (o.z > 1.6) * (1 - .9 * sst(.35, .7, o.rock)); inner = sst(4, 16, o.a - o.clear)
glade = T.fbm(o.P[:, 0] / 23, o.P[:, 1] / 23, 611, 3); wood = wood * sst(-.55, -.12, glade + .5 * o.dens) * np.where((o.s > 1062) & (o.side < 0), 0, 1); wind = np.interp(o.z, [2, 14, 60, 80, 110], [.62, .85, 1, .8, .5])      # small on the shore and up on the hill
con = 1 - o.birch; keep = np.random.default_rng(22).uniform(0, 1, len(o.s))
k = o.take(.118 * wood * o.birch); put("birch", o, k, (.62 * wind, 1.12 * wind), .05, 0, .035)
k = o.take(.100 * wood * con * (.72 - .45 * inner * o.deep)); put("pine", o, k, (.66 * wind, 1.06 * wind), .05, 0, .022)
k = o.take(.105 * wood * con * (.20 + .15 * (1 - inner))); put("spruce_edge", o, k, (.60 * wind, 1.10 * wind), .06, 0, .012)
k = o.take(.135 * wood * con * inner * o.deep); put("spruce_deep", o, k, (.68 * wind, 1.08 * wind), .06, 0, .012)
# single trees out on the open ground: rowans and birches where the sheep cannot reach, along the burn, above the shore and behind the houses
o = spots(*LONE[1]); f = o.f; near_burn = np.exp(-(T.polyline(o.P, T.BURN)[0] / 9) ** 2) * (o.s > 380); open_ = (1 - f["town"]) * (o.z > 2.2) * (1 - sst(.5, .8, o.rock)); glen = np.interp(o.s, [420, 560, 640, 1000, 1100, 1604], [.0, .5, 1, 1, .55, .5]); lee = np.where(o.side > 0, 1, np.where(o.s < 1062, 1, 0))
k = o.take(.0075 * open_ * lee * (.25 * glen + 2.2 * near_burn)); put("rowan", o, k, (.7, 1.25), .04, 0, .06)
k = o.take(.010 * open_ * lee * (.35 * glen + 1.8 * near_burn) * (o.a > 6.5)); put("small_birch", o, k, (.7, 1.5), .04, 0, .07)
k = o.take(.006 * open_ * lee * glen * (1 - o.dens)); put("shrub", o, k, (.55, 1.1), .05, .2, .05)
o = spots(*LONE[2]); w = o.dens * (1 - o.f["town"]) * (o.z > 2.5) * (1 - o.rock) * (1 + 1.3 * sst(15, 10, o.a))              # the light of the road lets more of them come up
k = o.take(.020 * w * (1 - .6 * o.birch) * sst(-3, 1, o.a - o.clear)); put("young_spruce", o, k, (.6, 1.45), .03, 0, .02)
k = o.take(.022 * w * sst(-3.5, 0, o.a - o.clear)); put("sapling", o, k, (.8, 1.5), .02, .3, .05); k = o.take(.010 * w * (o.a > 6)); put("shrub", o, k, (.5, 1.0), .05, .2, .05)
k = o.take(.012 * w * sst(0, 4, o.a - o.clear)); put("stump", o, k, (.7, 1.3), .06, .5, .04); k = o.take(.0065 * w * sst(1, 5, o.a - o.clear)); put("log", o, k, (.7, 1.25), .10, .95, .02)
print("trees", {k: sum(len(q["s"]) for q in v) for k, v in OUT.items()}, round(time.time() - T0, 1), "s")

# ---------------------------------------------------------------- stones: scree below the crags, blocks on the moor, the bed of the burn, the rocky shore
o = spots(*LONE[3]); f = o.f; shore = f["shore"] * (1 - f["town"]); crag = sst(.35, .8, o.rock); den = .010 * f["moor"] * (.35 + 1.6 * sst(.1, .5, T.fbm(o.P[:, 0] / 19, o.P[:, 1] / 19, 621, 3))) + .10 * f["burn"] + .055 * crag * (1 - shore) + .10 * shore * (o.beach < .3) + .016 * f["trees"]
h_ = lambda q: T.height(q, *T.project(q)); steep = np.hypot((h_(o.P + [.8, 0]) - h_(o.P - [.8, 0])) / 1.6, (h_(o.P + [0, .8]) - h_(o.P - [0, .8])) / 1.6)
den *= sst(.9, 1.9, o.verge) * (1 - f["town"]) * (1 - .6 * (o.beach > .3)) * (1 - sst(.55, .95, steep)); k = o.take(den); size = o.r.beta(1.6, 3.4, len(k)); size = size * np.where(o.a[k] < 5.6, .55, 1) * np.where(f["moor"][k] > .5, 1.15, 1); pick = np.clip((size * 6.2).astype(int), 0, 4); far = o.a[k] > 7
put("boulder", o, k, (.8, 1.0), 0, .6, .22, pick=pick); b = OUT["boulder"][-1]; b["scale"] = np.clip(np.where(far, .9 + 1.5 * size, .8 + .5 * size), .5, 2.5); r_ = np.array([.23, .48, .72, .98, 1.49])[pick] * b["scale"]; b["p"][:, 2] -= .26 * r_
wild = ((f["moor"] > .4) | (shore > .3) | (o.rock > .4))[k]; OUT["boulder"][-1] = {q: v[~wild] for q, v in b.items()}; OUT["rock"] = [{q: v[wild] for q, v in b.items()}]                    # out in the open they carry lichen instead of moss
for step, d0, d1, seed, g in PEBBLES:
    o = spots(step, d0, d1, seed); f = o.f; k = o.take(g * (3.4 * sst(1.2, .1, o.verge) * R.tidy(o.s) + (1.0 * sst(3.4, .8, o.verge) + .10) * (1 - f["town"]) + 1.6 * f["stones"] + 1.2 * f["bare"] * (1 - f["town"]) + .5 * (o.beach > .2) + .5 * f["shore"] * (1 - f["town"]))); size = .26 + 2.1 * o.r.beta(1.1, 6.5, len(o.s)) + .5 * f["stones"]; put("stone", o, k, (size * .9, size * 1.1), .012, .9, .35)
print("stones", round(time.time() - T0, 1), "s")

# ---------------------------------------------------------------- the carpet: one plant of the upper layer per cell, short grass and moss below it. Finer near the road
for step, d0, d1, seed, g, big in UPPER:
    o = spots(step, d0, d1, seed); f = o.f; low = sst(.45, 1.7, o.verge); road = sst(.25, .9, o.verge); dry = (1 - f["bare"]) * (1 - f["mud"]) * (1 - .92 * sst(.3, .7, o.rock)) * (1 - f["stones"]) * (1 - f["town"]); sun_ = 1 - f["trees"] * (.55 + .4 * o.deep); shade = f["trees"]; coast = f["coast"]; small = np.where(o.verge < 1.6, .70, 1) * big; near = float(d0 < 40)
    k = o.share(g * dry * road, .20, heather=.80 * f["heather"] * low, bracken=.62 * f["bracken"] * low * np.where(coast > .5, .8, 1), deer_grass=.70 * f["moor"] * f["grass"] * (.55 + .45 * low), grass_tall=(.55 * (1 - f["moor"]) * f["grass"] * (1 - .85 * coast) * sun_ + .15 * coast * sst(3.5, 6, o.z) + .12 * shade * near) * (.35 + .65 * low),
                berry=near * .75 * shade * low * (1 - .55 * f["heather"]) * (.4 + .6 * o.deep + .3 * (1 - o.birch)), fern=near * .34 * shade * low * (.4 + .6 * o.birch), sedge=near * (.5 * np.exp(-((o.verge - 1.5) / .55) ** 2) * (f["moor"] + shade) + .3 * f["wet"]) * road)
    for c, (lo, hi), sink, share, wob in (("heather", (.75, 1.35), .03, .8, .07), ("bracken", (.62, 1.12), .02, .5, .08), ("deer_grass", (.60, 1.10), .02, .75, .10), ("grass_tall", (.55, 1.0), .02, .6, .09), ("berry", (.75, 1.35), .02, .7, .08), ("fern", (.7, 1.2), .02, .5, .08), ("sedge", (.5, .85), .02, .6, .08)): q = small if c in ("deer_grass", "grass_tall") else np.full(len(o.s), big); put(c, o, k[c], (lo * q, hi * q), sink, share, wob)
for step, d0, d1, seed, g, big in LOWER:
    o = spots(step, d0, d1, seed); f = o.f; road = sst(.02, .5, o.verge); dry = (1 - .9 * f["bare"]) * (1 - f["mud"]) * (1 - .9 * sst(.35, .75, o.rock)) * (1 - f["stones"]); garden = f["town"] * f["turf"]; size = np.where(o.verge < 1, .72, 1) * big
    k = o.share(g * dry * road, .16, grass=.80 * f["grass"] * (1 - .40 * f["moor"]) + .75 * garden + .45 * f["trees"] * sst(12, 6, o.a) * (1 - .5 * o.deep), moss=(.85 * f["moss"] + .10 * f["moor"] * (1 - f["town"])) * sst(.4, 1.3, o.verge))
    brown = o.r.uniform(0, 1, len(o.s)) < 1.15 * f["moor"] - .12; [put(name, o, q, (.7 * size, 1.25 * size), .015, .9, .09) for name, q in (("moor_short", k["grass"][brown[k["grass"]]]), ("grass_short", k["grass"][~brown[k["grass"]]]))]; put("moss", o, k["moss"], (.8 * big, 1.6 * big), .02, .95, .06)
o = spots(*FLOOR); f = o.f; k = o.take(.62 * f["trees"] * (1 - f["bare"])); put("stick", o, k, (.6, 1.5), .005, .95, .05); k = o.take(1.1 * f["trees"] * o.birch * (1 - f["bare"]) * sst(16, 8, o.a)); put("leaf", o, k, (.7, 1.15), 0, .95, .03)
# gorse on the bank above the shore and below the wood, in thickets
o = spots(*LONE[4]); f = o.f; q = sst(.02, .30, T.fbm(o.P[:, 0] / 13, o.P[:, 1] / 13, 631, 3)); k = o.take(.20 * q * np.interp(o.s, [1040, 1090, 1330, 1604], [0, 1, 1, .7]) * (1 - f["town"]) * (1 - sst(.4, .7, o.rock)) * (o.z > 3.2) * (o.dens < .7) * np.where(o.side > 0, 1, .5)); put("gorse", o, k, (.6, 1.35), .08, .5, .08)
print("carpet", round(time.time() - T0, 1), "s")

# ---------------------------------------------------------------- what lies on the road and at its edge: grit, leaves and twigs below the trees, the first blades between the stones. The height is that of the finished road, for things of two centimetres
from ground import Ground
TOP = Ground().top


def strewn(name, most, share, scale, lie, seed, reach=4.2):
    """Small things, `most` per m2 at the fullest place; share(s, d, a, e, r) = how full it is at a place: a = |d|, e = metres from the edge of the tarmac."""
    r = np.random.default_rng(900 + seed); n = r.poisson(most * 2 * reach * (L - 2)); s, d = r.uniform(1, L - 1, n), r.uniform(-reach, reach, n); a = np.abs(d); e = a - np.abs(np.where(d > 0, R.edge(s, 1), R.edge(s, -1))); k = r.uniform(0, 1, n) < share(s, d, a, e); s, d = s[k], d[k]; P = R.xy(s, d); k = ~BUILT(P); s, d, P = s[k], d[k], P[k]; n = len(s)
    h = .05; z = TOP(s, d); gs = (TOP(s + h, d) - TOP(s - h, d) + R._i(s + h, R.Z) - R._i(s - h, R.Z)) / (2 * h); gd = (TOP(s, d + h) - TOP(s, d - h)) / (2 * h); g = np.clip(R.ahead(s) * gs[:, None] + R.right(s) * gd[:, None], -.6, .6); N = np.c_[-g, np.ones(n)]; N /= np.linalg.norm(N, axis=1, keepdims=True); turn = r.uniform(0, TAU, n); c, q = np.cos(turn), np.sin(turn)
    rot = np.stack([-np.arcsin(-N[:, 0] * q + N[:, 1] * c) + r.normal(0, lie, n), np.arctan2(N[:, 0] * c + N[:, 1] * q, N[:, 2]) + r.normal(0, lie, n), turn], 1); OUT[name] = [dict(p=np.c_[P, R._i(s, R.Z) + z], rot=rot, scale=np.clip(np.exp(r.normal(*scale, n)), .4, 2.5), pick=r.integers(0, 1 << 20, n), s=s, d=d)]


swept = lambda a: .22 + .78 * (1 - np.exp(-((a - .80) / .42) ** 2)); patch = lambda s, d, f, seed: sst(-.30, .35, T.fbm(s / f, d / f * 1.6, seed, 3)); wood_ = lambda s, d: R.zone(s, np.sign(d)); village = lambda s: 1 - R.tidy(s)                 # where the wheels run nothing stays
strewn("litter_stone", 9.5, lambda s, d, a, e: np.where(e < 0, .20 * swept(a) * (.45 + 1.6 * sst(-.8, 0, e)) * (.4 + 1.0 * patch(s, d, 1.7, 901)), (1 - .78 * sst(.30, 1.2, e)) * (.55 + .45 * patch(s, d, .9, 902))) * (1 - .86 * village(s)), (-.12, .36), .22, 1)
strewn("litter_leaf", 5.0, lambda s, d, a, e: np.clip(wood_(s, d)[1] * (.30 + 1.0 * wood_(s, d)[3]) + .02, 0, 1) * np.where(e < 0, .75 * (.35 + .65 * swept(a)), 1) * (.35 + .9 * patch(s, d, 2.1, 903)), (0, .13), .10, 2)
strewn("litter_twig", .8, lambda s, d, a, e: wood_(s, d)[1] * np.where(e < 0, .24, .75), (0, .16), .04, 3); strewn("litter_spray", .3, lambda s, d, a, e: wood_(s, d)[1] * (1 - wood_(s, d)[3]) * np.where(e < 0, .22, .7), (0, .16), .05, 4)
strewn("litter_sprout", 3.4, lambda s, d, a, e: np.where(e < 0, .05 * sst(-.35, 0, e) + .09 * np.exp(-(d / .22) ** 2) * patch(s, d, 3.1, 904), np.exp(-((e - .22) / .42) ** 2)) * (1 - .8 * village(s)), (.05, .2), .10, 5)
strewn("litter_moss", .6, lambda s, d, a, e: np.where(e < 0, .30 * swept(a) * sst(-1.0, 0, e) + .35 * np.exp(-(d / .3) ** 2), .5) * patch(s, d, 2.6, 905) * (1 - .7 * village(s)), (.08, .2), .04, 6)
strewn("litter_crumb", .14, lambda s, d, a, e: np.where(e < 0, .35, .8) * (1 - .8 * village(s)), (0, .2), .12, 7); strewn("litter_mud", .16, lambda s, d, a, e: np.where(e < 0, .40 * sst(-1.3, 0, e) + .1, .6) * (1 - village(s)) * (s < 1080), (.03, .2), .04, 8)
print("on the road", round(time.time() - T0, 1), "s")

for name, q in WALLS.items(): OUT.setdefault(name, []).extend(q)                          # walls of dry stone and blocks of sandstone: assets/walls.py
solids.save("walls", HARD)

# ---------------------------------------------------------------- lists
ALL = {k: {q: np.concatenate([a[q] for a in v]) for q in v[0]} for k, v in OUT.items()}; print({k: len(v["s"]) for k, v in ALL.items()}, "=", sum(len(v["s"]) for v in ALL.values()))
np.savez(os.path.join(T.SIM, "env_scatter.npz"), **{f"{c}|{k}": a for c, v in ALL.items() if c in CLASSES for k, a in v.items()})
wild = [c for c in WILD if c in ALL]; os.makedirs(os.path.join(os.environ["BUILD_DIR"], "stage"), exist_ok=True); tilt = dict(wall=.04, crag=.02, **{c: .085 for c in LITTER}); z = dict(classes=np.array(wild))
for c in wild: z.update({f"{c}|{k}": a for k, a in ALL[c].items()}); z[c + "|variants"] = np.array(WILD[c]); z[c + "|tilt"] = tilt.get(c, .04)
np.savez(os.path.join(os.environ["BUILD_DIR"], "stage", "litter.npz"), **z)
rows = []; H = dict(spruce_edge=([15.5, 9.6, 18.5], .0084), spruce_deep=([17, 20, 13.2], .0065), pine=([18.9, 15.1], .0095), birch=([12.8, 8.4, 10.8, 6.6], .0064), rowan=([5.1, 3.5], .008), small_birch=([3.6, 2.3], .008))
for c, (h, q) in H.items():
    if c in ALL: v = ALL[c]; t = np.array(h)[v["pick"] % len(h)] * v["scale"]; m = (np.abs(v["d"]) < 30.5) & (t > 2.6); rows += [(*p[:2], t_ * q + .004, p[2] + min(t_, 6), solids.KIND["tree"]) for p, t_ in zip(v["p"][m], t[m])]
for v in (ALL["boulder"], ALL["rock"]): h, r_ = np.array([.26, .40, .68, .92, 1.28])[v["pick"] % 5] * v["scale"], np.array([.23, .48, .72, .98, 1.49])[v["pick"] % 5] * v["scale"]; m = (np.abs(v["d"]) < 30.5) & (h - .26 * r_ > .22); rows += [(*p[:2], .72 * q, p[2] + .92 * t, solids.KIND["boulder"]) for p, q, t in zip(v["p"][m], r_[m], h[m])]
for c, r0, h0 in (("shrub", .5, 1.6), ("gorse", .75, 1.2), ("young_spruce", .35, 1.5)):
    if c in ALL: v = ALL[c]; m = np.abs(v["d"]) < 14; rows += [(*p[:2], r0 * q, p[2] + h0 * q, solids.KIND["bush"]) for p, q in zip(v["p"][m], v["scale"][m])]
for c, r0, h0 in (("stump", .30, .4), ("log", .22, .35)):
    v = ALL[c]; m = np.abs(v["d"]) < 16
    for p, q, t in zip(v["p"][m], v["scale"][m], v["rot"][m, 2]): rows += [(p[0] + np.cos(t) * a, p[1] + np.sin(t) * a, r0 * q, p[2] + h0 * q, solids.KIND[c]) for a in ((0,) if c == "stump" else np.arange(-1.2, 1.3, .4) * q)]
solids.save("plants", rows); print(len(rows), "solids", round(time.time() - T0, 1), "s")
