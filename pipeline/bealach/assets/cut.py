"""Rock beside the road: level beds of sandstone that follow the land where the road is cut into the hill below the crag (s 286 ... 412) and, lower, along the shore road (s 1086 ... 1310).
The road runs downhill and the beds stay level, so they rise out of the verge one after the other. Every bed is one strip of rock: underside, front with its thin layers, ledge. Upright cracks run through several beds, blocks between two cracks have moved a little or are gone, weak thin beds stand back,
and where the land carries grass the bed dives into the hill. make_shapes.py makes shapes of 14 m out of the strips, each of which stands in one place only; walls.py puts them there, with what a car can hit of them and the grass on the ledges."""
import functools
import numpy as np, route as R, terrain as T
from route import sst

PIECE = 14.0; FACES = ((286.0, 412.0, 27.0, .80, 1.0), (1086.0, 1310.0, 11.0, .52, .70))      # from s, to s, how far from the road, usual thickness of a bed, how much of the bare ground shows rock
PARTS = [(a + i * PIECE, a + (i + 1) * PIECE, n) for n, (a, b, *_) in enumerate(FACES) for i in range(int(np.ceil((b - a) / PIECE)))]; NAMES = [f"cut_{i:02d}" for i in range(len(PARTS))]; DS = .2
def origin(i): s = np.array([(PARTS[i][0] + PARTS[i][1]) / 2]); return np.array([*R.xy(s, np.array([6.0]))[0], float(R._i(s, R.Z)[0])])
def _soft(v, m): from scipy.ndimage import gaussian_filter1d as g; w = g(m.astype(float), 1.3 / DS); return np.where(w > 1e-3, g(np.where(m, v, 0.0), 1.3 / DS) / np.maximum(w, 1e-3), np.nan)


@functools.lru_cache(None)
def beds(n):
    """The beds of a face from below: level and thickness, and along s (every 20 cm) the place of the front, how much of it shows (0 = in the hill, 1 = bare), the cracks and what has happened to the blocks between them."""
    a, b, far, thick, share = FACES[n]; r = np.random.default_rng(4100 + n); s = np.arange(a - 6, b + 6, DS); d = np.arange(4.3, far, .08); S, D = np.meshgrid(s, d, indexing="ij"); P = R.xy(S.ravel(), D.ravel()); z, rock, _ = T.height(P, *T.project(P), full=True); Z = np.maximum.accumulate(z.reshape(S.shape), 1); rock = rock.reshape(S.shape)
    W = .42 * T.fbm(s / 15 + 31 * n, s * 0 + 2.5, 365, 2) + .12 * T.fbm(s / 4.1, s * 0 + 7.5 + n, 366, 2); out = []; level, weak = Z.min() - .5, True                                  # the beds rise and fall a little, all together
    master = np.cumsum(np.concatenate([[a - 8], np.clip(np.exp(r.normal(np.log(2.7 * (thick / .8) ** .5), .5, 400)), .9, 7.0)])); master = master[master < b + 8]
    while level < Z.max():
        u = r.random(); weak = not weak and u < .34; h = thick * (r.uniform(.26, .44) if weak else r.uniform(1.25, 2.3) if u < .72 else r.uniform(.6, 1.15)); at = (Z < (level + .42 * h + W)[:, None]).sum(1); ok = (at > 0) & (at < len(d)); i = np.clip(at, 0, len(d) - 1); line = _soft(d[i], ok); line = np.where(np.isfinite(line), line, far + 3)
        bare = np.max([rock[np.arange(len(s)), np.clip(i + o, 0, len(d) - 1)] for o in (-3, 2, 7, 12)], 0) * ok; bare = np.nan_to_num(_soft(bare, np.ones(len(s), bool))); show = sst(.20, .58, bare + .62 * T.fbm(s / 4.6, s * 0 + level / 2.1, 361, 3) - (1 - share) * .55) * sst(a - .5, a + 4, s) * sst(b + .5, b - 4, s)
        bay = T.fbm(s / 8.0, s * 0 + level / 7.0 + 9.0 * n, 362, 3) * 1.5 * (thick / .8); proud = (-.16 if weak else .10 + .15 * h) + np.clip(bay, -.55, .95); front = line + (.30 + .36 * h) * (1 - show) - proud * show; front = np.maximum(front, 4.70 + .10 * T.fbm(s / 2.2, s * 0 + level, 364, 2))
        # cracks: most of the upright ones go on from the bed below, some are its own
        q = master + .35 * T.fbm(master * 3.1, master * 0 + level / 3.0, 367, 2); q = q[r.random(len(q)) < (.45 if weak else .74)]; own = a - 8 + np.cumsum(np.clip(np.exp(r.normal(np.log(2.2 * h + 1.0), .55, 500)), .4, 8.0)); q = np.sort(np.concatenate([q, own[(own < b + 8) & (r.random(500) < .45)]])); keep = [0]
        for k in range(1, len(q)):
            if q[k] - q[keep[-1]] > .30 + .30 * h: keep.append(k)
        q = q[keep]; m = len(q); luck = r.random(m); wide = np.where(luck < .10, r.uniform(.07, .20, m), .012 + .045 * r.random(m) ** 2); hole = r.random(m)
        out.append(dict(level=level, h=h, thin=thick < .6, weak=weak, s=s, W=W, front=front, show=show, x=q, gap=wide, deep=r.uniform(.10, .30, m) + 1.3 * wide, off=r.normal(0, .045 + .02 * h, m) + np.where(hole < .08, r.uniform(.08, .20, m), 0) - np.where(hole > .93, r.uniform(.04, .10, m), 0), tilt=r.normal(0, .030, m), drop=np.where(r.random(m) < .16, r.uniform(.10, .38, m) * h, r.uniform(0, .03, m)),
                        chip=np.minimum(r.random((m, 2)) ** 3 * .6, .5 * h), tone=r.uniform(.84, 1.10, m), lam=np.cumsum(r.uniform(.09, .30, 40)), push=r.normal(0, .024, 41), number=len(out), seed=int(r.integers(1 << 30)))); level += h
    top = lambda i: out[min(i, len(out) - 1)]["front"]
    for i, q in enumerate(out): q["back"] = np.clip(np.maximum(top(i + 1), top(i + 2)) + .45 - q["front"], .55, 3.6) if i + 1 < len(out) else q["front"] * 0 + 1.6
    return out


def strip(q, lo, hi, detail):
    """The part of a bed between s = lo and hi. detail 2, 1 -> dict of arrays (rows, columns): V world, N, kind (0 front, 1 ledge, 2 crack, 3 underside), t = height in the bed 0..1, z above its foot, run = way along the cross-section, along = way along the front and round the corner into an open side (side 1 at its inner end), block; F triangles. None if nothing shows."""
    x, gap, m = q["x"], q["gap"], len(q["x"]); step = {2: .34, 1: .95}[detail] * (.5 if q["thin"] else 1); C, K, E = [], [], []                 # columns: s, number of the block (-1 = in a crack), distance to its nearer end
    for k in range(m - 1):
        x0, x1 = x[k] + gap[k] / 2, x[k + 1] - gap[k + 1] / 2
        if x1 < lo or x0 > hi: continue
        w = x1 - x0; edge = [.045, .16] if detail == 2 and w > .7 else [.05] if detail == 1 and w > .4 else []; mid = np.linspace(x0 + (edge[-1] if edge else 0), x1 - (edge[-1] if edge else 0), max(int(np.ceil((w - 2 * (edge[-1] if edge else 0)) / step)), 1) + 1); c = np.concatenate([[x0], x0 + np.array(edge[:-1]), mid, x1 - np.array(edge[:-1][::-1]), [x1]]) if edge else mid
        c = np.unique(np.clip(c, lo, hi)); C.append(c); K.append(np.full(len(c), k)); E.append(np.minimum(c - x0, x1 - c))
        if detail and lo < x[k + 1] < hi: C.append([x[k + 1]]); K.append([-1 - (k + 1)]); E.append([0.0])
    if not C: return None
    C, K, E = (np.concatenate(v) for v in (C, K, E)); at = lambda v: np.interp(C, q["s"], v); show = at(q["show"])
    if show.max() < .12: return None
    crack = K < 0; k = np.where(crack, -K - 2, K); h = q["h"]; mid = (x[k] + x[k + 1]) / 2; left = C < mid; chip = np.where(left, q["chip"][k, 0], q["chip"][k, 1]); f = at(q["front"]) + (q["off"][k] + q["tilt"][k] * (C - mid)) * np.minimum(show * 1.5, 1); z0 = q["level"] + at(q["W"]); z1 = z0 + h - q["drop"][k] - .65 * np.maximum(chip - E, 0) * (E < chip)
    f = f + .045 * sst(.13, 0.0, E) + .30 * np.maximum(chip - E, 0)
    if q["thin"]: u = C / .72 + 7.3 * q["number"] + 1.1 * T.fbm(C / 2.1, C * 0 + 1.9 * q["number"], 374, 2); j = np.floor(u); f = f + (u - j - .5) * (.02 + .05 * np.modf(np.abs(np.sin(j * 12.9898 + 4.1 * q["number"]) * 43758.5453))[0]) * ~crack         # low beds are broken into faces a hand or two wide, or they look like turned wood
    if crack.any(): j = np.flatnonzero(crack); f[j] = np.maximum(f[np.maximum(j - 1, 0)], f[np.minimum(j + 1, len(f) - 1)]) + q["deep"][-K[j] - 1]; z1[j] = np.minimum(z1[np.maximum(j - 1, 0)], z1[np.minimum(j + 1, len(f) - 1)]) - .06
    # a block that stands before its neighbour shows its side (a step above 8 cm at every second crack, above 20 cm at one in ten): one more column where the front of the neighbour meets it, else the whole side would be as black as the crack behind it
    along, side = C.copy(), np.zeros(len(C)); j = np.flatnonzero(crack[1:-1]) + 1; step = f[j - 1] - f[j + 1]; j, step = j[np.abs(step) > .08], step[np.abs(step) > .08]
    if len(j):
        own, at_ = np.where(step > 0, j + 1, j - 1), j + (step > 0); far = np.abs(step) - .01; put = lambda v, new: np.insert(v, at_, new)
        along = put(along, C[own] - np.sign(step) * far); side = put(side, 1.0); f = put(f, f[own] + far); show, z0, z1, k = (put(v, v[own]) for v in (show, z0, z1, k)); E = put(E, 0.0); crack = put(crack, False); C = put(C, (C[own] + C[j]) / 2)
    lean = .10 * h; e = min(1.0, h / .85); big, small = (.20, .04) if q["thin"] else (.30, .11);                                       # low beds are calmer: in the low sun along the shore bumps of 60 cm look like a quilt
    L = np.maximum(at(q["back"]), .5); H = z1 - z0; n1 = lambda t: big * T.fbm(C / 2.4 + q["number"] * 1.7, (z0 + t * H) / 1.25, 371, 3) + small * T.fbm(C / .62, (z0 + t * H) / .30 + q["number"], 372, 3)
    # rows: kind, height 0..1, metres added to the height, way into the hill, share of the ledge, thin layer
    layers = [v / h for v in q["lam"] if v < h - .12] if detail == 2 else []; rows = [(3, 0, 0, .60, 0, 0), (3, 0, 0, .05 * e, 0, 0), (0, 0, .045 * e, 0, 0, 0)]                     # e: the edge of a thin bed is less worn
    for n, t in enumerate(layers): rows += [(0, t - .010 / h, 0, 0, 0, n), (0, t + .010 / h, 0, 0, 0, n + 1)]
    if detail == 1: rows += [(0, .5, 0, 0, 0, 0)]
    n = len(layers); rows += [(0, 1, -.085 * e, 0, 0, n), (0, 1, -.022 * e, .035 * e, 0, n), (1, 1, 0, .115 * e, 0, n), (1, 1, .015, .115 * e, .42, n), (1, 1, .03, 0, 1, n)] if detail == 2 else [(0, 1, -.06 * e, 0, 0, n), (1, 1, 0, .09 * e, 0, n), (1, 1, .03, 0, 1, n)]
    V, kind, tt, zz, run = [], [], [], [], []; way, last = 0.0, None
    for kd, t, dz, dd, sh, ly in rows:
        tilt = np.clip(t, 0, 1); z = z0 + t * H + dz; o = f + lean * tilt + dd + sh * (L - dd) - n1(tilt) * (1 - .6 * (kd == 3)) * (1 - sh) - (q["push"][ly] * (.6 if q["thin"] else 1) if kd == 0 else 0)
        if kd == 1: z = z + (.11 * T.fbm(C / 1.0, o / .8, 373, 3)) * (.35 + .65 * min(sh * 3, 1))
        P = R.xy(C, o); V.append(np.c_[P, z]); kind.append(np.where(crack & (kd == 0), 2, kd)); tt.append(np.full(len(C), t)); zz.append(z - z0); here = np.array([o.mean(), z.mean()]); way += 0 if last is None else float(np.hypot(*(here - last))); last = here; run.append(np.full(len(C), way))
    V = np.array(V); nr, nc = V.shape[:2]; i = np.arange(nr * nc).reshape(nr, nc); seen = np.maximum(show[1:], show[:-1]) > .06; a, b, c, d = i[:-1, :-1][:, seen].ravel(), i[:-1, 1:][:, seen].ravel(), i[1:, 1:][:, seen].ravel(), i[1:, :-1][:, seen].ravel(); G = np.concatenate([np.stack([a, b, c], 1), np.stack([a, c, d], 1)]); v = V.reshape(-1, 3)
    fn = np.cross(v[G[:, 1]] - v[G[:, 0]], v[G[:, 2]] - v[G[:, 0]]); ledge = G[:, 0] // nc >= nr - 2
    if fn[ledge, 2].sum() < 0: G = G[:, ::-1]; fn = -fn
    N = np.zeros_like(v); [np.add.at(N, G[:, j], fn) for j in range(3)]; N /= np.maximum(np.linalg.norm(N, axis=1, keepdims=True), 1e-12); flat = lambda w: np.array(w).ravel(); tile = lambda w: np.tile(w, nr)
    return dict(V=v, N=N, F=G, kind=flat(kind), t=flat(tt), z=flat(zz), run=flat(run), s=tile(C), along=tile(along), side=tile(side), block=tile(k), end=tile(E), tone=tile(q["tone"][k]), show=tile(show), ledge=np.repeat([r_[4] for r_ in rows], nc), d=float(np.median(f)))


def part(i, detail):
    """All strips of one shape: far up the hill they are never seen from near."""
    lo, hi, n = PARTS[i]; out = []
    for q in beds(n):
        j = (q["s"] > lo) & (q["s"] < hi); far = float(np.median(q["front"][j])); r = strip(q, lo - .06, hi + .06, min(detail, 1) if far > 10.5 else detail)
        if r is not None: out.append((q, r))
    return out


def ledges(r):
    """Places for plants on the ledges (s, x, y, z, room) and what a car can hit: rows x, y, radius, top."""
    plants, stops = [], []
    for n, (a, b, *_) in enumerate(FACES):
        B = beds(n); q0 = B[0]; s = np.arange(a + .3, b, .45); I = lambda q, k: np.interp(s, q["s"], q[k]); road = R._i(s, R.Z); best = np.full(len(s), 99.0)
        for q in B:
            f, show, z0 = I(q, "front"), I(q, "show"), q["level"] + I(q, "W"); top = z0 + q["h"]; ok = (show > .4) & (r.random(len(s)) < .62); room = np.minimum(I(q, "back") - .45, 1.6); P0 = R.xy(s, f + .10 * q["h"] + .16 + r.random(len(s)) * np.maximum(room - .2, .05)); ground = T.height(P0, *T.project(P0)); ok &= (room > .16) & (ground < top + .10)
            plants += [(s[j], *P0[j], top[j] - .03, room[j]) for j in np.flatnonzero(ok)]; hit = (show > .3) & (f < 8) & (z0 < road + 1.5) & (top > road + .18) & (f < best - .5); hit[1::2] = False; best = np.where(hit, f, best); P1 = R.xy(s, f + .52); stops += [(*P1[j], .52, top[j]) for j in np.flatnonzero(hit)]
    return plants, stops
