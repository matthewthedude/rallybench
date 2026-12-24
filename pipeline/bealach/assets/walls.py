"""Dry-stone walls along the road and across the fields, the rock beside the road, outcrops on the moor and on the shore. Called by make_plants.py; the shapes are in make_shapes.py.

plan(T, R) -> things (class -> p, rot, scale, pick, s, d), solids (x, y, radius, top, type), and the places that are taken: nothing grows there."""
import numpy as np, solids, cut
from route import sst

# along the road: from s, to s, d, size, gaps. Low parapets above the drops, so that the eye goes over them; outside of the hairpins; along the shore road with openings to the beach
ROAD = [(226, 402, -4.15, .74, ((258, 263), (297, 311), (344, 349), (371, 383))), (407, 513, 4.25, .80, ((458, 470),)), (518, 640, -4.2, .78, ((556, 561), (583, 598))), (641.2, 651.4, 3.45, .84, ()), (641.2, 651.4, -3.45, .84, ()),
        (1078, 1336, -4.25, .74, ((1106, 1121), (1160, 1164), (1196, 1214), (1263, 1269), (1300, 1318)))]
# the head dyke between the moor and the wood, field walls above the shore road and behind the village: polylines of s, d
FIELD = [((604, -5.2), (606, -22), (611, -46), (608, -72)), ((603, 5.4), (602, 17), (598, 29)), ((1092, 8.7), (1120, 8.9), (1160, 8.6), (1200, 8.9), (1250, 8.7), (1300, 8.8), (1344, 9.5)), ((1092, 9.8), (1088, 28), (1090, 52), (1084, 78)), ((1176, 9.9), (1180, 30), (1177, 55), (1182, 86)),
         ((1262, 9.8), (1259, 32), (1263, 60), (1258, 92)), ((1346, 11), (1350, 30), (1347, 58), (1352, 90)), ((1084, 78), (1130, 81), (1182, 86), (1220, 88), (1258, 92), (1305, 90), (1352, 90)), ((1503, 30), (1507, 55), (1502, 84)), ((1352, 90), (1420, 84), (1502, 84), (1560, 86), (1602, 85))]
MODULE = 2.0; RUIN = 3                                                                      # length of a module; number of the fallen one (side_plan.WILD)


def plan(T, R):
    out, rows, taken = {}, [], []; r = np.random.default_rng(88); high = lambda P: T.height(P, *T.project(P))

    def put(name, p, rot, scale, pick):
        p, rot = np.atleast_2d(p), np.atleast_2d(rot); s, d = T.project(p[:, :2]); k = (s > .3) & (s < R.L - .3); n = len(p); out.setdefault(name, []).append(dict(p=p[k], rot=rot[k], scale=np.broadcast_to(np.asarray(scale, float), n)[k], pick=np.broadcast_to(np.asarray(pick), n)[k].astype(np.int64), s=s[k], d=d[k]))

    def wall(P, size, ruin):
        """Modules along the polyline P (dense points), each laid on the ground between its ends."""
        L = np.concatenate([[0], np.cumsum(np.linalg.norm(np.diff(P, axis=0), axis=1))]); z = high(P); step = MODULE * size; at = 0.0; n = 0
        while at < L[-1] - .4 * step:
            q = lambda l: np.array([np.interp(l, L, P[:, 0]), np.interp(l, L, P[:, 1])]); a = q(at); g = (np.interp(at + step, L, z) - np.interp(at, L, z)) / step; run = step * np.cos(np.arctan(g)); b = q(at + run); m = (a + b) / 2; v = b - a; slope = np.arctan2(np.interp(at + run, L, z) - np.interp(at, L, z), max(np.linalg.norm(v), 1e-6)); side = np.array([v[1], -v[0]]) / max(np.linalg.norm(v), 1e-6)
            low = high(np.stack([m, m + side * .3 * size, m - side * .3 * size])); zz = min(low.min() + .03, low[0]) - .015; fallen = r.random() < ruin; flip = r.random() < .5; turn = np.arctan2(-v[0], v[1]) + (np.pi if flip else 0); put("wall", [*m, zz], [np.clip(-slope if flip else slope, -.31, .28), 0, turn], size, RUIN if fallen else r.integers(0, 3) + 4 * r.integers(0, 9))
            for f in (-.375, -.125, .125, .375): c = m + v * f; rows.append((*c, .30 * size, zz + (.45 if fallen and abs(f) < .3 else 1.08) * size, solids.KIND["stack"]))
            taken.append((m, v / max(np.linalg.norm(v), 1e-6), step / 2 + .08, .42 * size + (.35 if fallen else 0))); at += run; n += 1
        return n

    total = 0
    for a, b, d, size, gaps in ROAD:
        cuts = [a] + [q for g in gaps for q in g] + [b]
        for u, w in zip(cuts[::2], cuts[1::2]): s = np.linspace(u, w, max(int((w - u) / .2), 3)); wob = .10 * np.sin(s / 7.1 + d) + .06 * np.sin(s / 2.9); total += wall(R.xy(s, d + np.sign(d) * np.abs(wob)), size, .0 if abs(d) < 4 else .09)
    for line in FIELD:
        q = np.array(line, float); P = R.xy(q[:, 0], q[:, 1]); t = np.concatenate([[0], np.cumsum(np.linalg.norm(np.diff(P, axis=0), axis=1))]); u = np.linspace(0, t[-1], max(int(t[-1] / .25), 8)); P = np.stack([np.interp(u, t, P[:, k]) for k in (0, 1)], 1); w = np.hanning(33); w /= w.sum()
        if len(P) > 60: pad = np.concatenate([np.repeat(P[:1], 16, 0), P, np.repeat(P[-1:], 16, 0)]); P = np.stack([np.convolve(pad[:, k], w, "valid") for k in (0, 1)], 1)
        total += wall(P, .92, .13)
    print("walls:", total, "modules,", round(sum(2 * q["scale"].sum() for q in out["wall"])), "m")

    # ---- the rock beside the road: shapes that fit in one place only (cut.py), what a car can hit of them, and what grows on the ledges
    for i in range(len(cut.PARTS)): put("cut", cut.origin(i), [0, 0, 0], 1.0, i)
    plants, stops = cut.ledges(r); rows.extend((*q, solids.KIND["boulder"]) for q in stops)
    for s, x, y, z, room in plants:
        c = r.choice(["moor_short", "deer_grass", "heather", "fern"], p=[.40, .22, .28, .10]) if s < 1000 else r.choice(["grass_short", "moor_short", "heather", "grass_tall"], p=[.40, .26, .20, .14]); put(c, [x, y, z], [r.normal(0, .06), r.normal(0, .06), r.uniform(0, 6.28)], r.uniform(.5, .95) * min(.7 + room * .4, 1.1), r.integers(0, 12))

    # ---- outcrops that the ice has rounded: length, depth and height of the shapes, make_shapes.OUTCROPS
    B = np.array([(7.0, 3.6, 2.4), (8.4, 4.2, 1.4), (4.0, 3.2, 2.7), (4.6, 2.8, 1.1), (7.2, 4.2, 2.0), (5.8, 3.4, 3.0)]); kept = []
    def outcrop(P, k, scale, sink, near=5.6):
        P = np.asarray(P, float); X, Y, H = B[k] * scale; e = 1.5; gx, gy = ((high(np.array([P + v, P - v])) @ [1, -1]) / (2 * e) for v in (np.array([e, 0]), np.array([0, e]))); g = np.hypot(gx, gy); down = -np.array([gx, gy]) / g if g > .06 else np.array([np.cos(q := r.uniform(0, 6.28)), np.sin(q)])
        a = r.normal(0, .25); down = np.array([down[0] * np.cos(a) - down[1] * np.sin(a), down[0] * np.sin(a) + down[1] * np.cos(a)]); along = np.array([-down[1], down[0]]); edge = np.array([P + along * X * f + down * Y * q for f in (-.42, 0, .42) for q in (-.4, 0, .4)]); s, d = T.project(edge)
        if np.abs(d).min() < near or any(np.hypot(*(P - q)) < .42 * (X + w) for q, w in kept): return False
        foot = np.sort(high(edge))[2] - sink * H; put("crag", [*P, foot], [r.normal(0, .02), r.normal(0, .03), np.arctan2(along[1], along[0])], scale, k + 6 * r.integers(0, 9)); kept.append((P, X)); taken.append((P, along, X * .40, Y * .38))
        if np.abs(d).min() < 26: rows.extend((*(P + along * X * f), .36 * Y, foot + H * .8, solids.KIND["boulder"]) for f in np.linspace(-.32, .32, max(int(X / 1.6), 2)))
        return True

    for s0, s1, d0, d1, n, sizes, sink in ((8, 225, 10, 95, 30, (.6, 1.4), .30), (30, 225, -80, -12, 14, (.5, 1.1), .30), (404, 560, 7, 26, 5, (.5, .9), .25), (455, 600, -45, -8, 12, (.6, 1.3), .18), (1085, 1345, 14, 95, 16, (.5, 1.2), .28), (700, 800, 8, 40, 12, (.7, 1.4), .15), (1096, 1390, -46, -7.5, 46, (.40, 1.0), .24)):
        got = 0; shore = s0 > 1000 and d1 < 0
        for _ in range(n * 9):
            if got >= n: break
            P = R.xy(np.array([r.uniform(s0, s1)]), np.array([r.uniform(d0, d1)]))[0]; s, d = T.project(P[None]); z, rock, beach = (q[0] for q in T.height(P[None], s, d, full=True)); like = rock * 1.0 + (.12 if not shore else 0) + (.35 if s0 == 8 and abs(d[0]) > 40 else 0)
            if not s0 <= s[0] <= s1 or z < .7 or r.random() > like: continue
            c, size = P, r.uniform(*sizes)
            for j in range(r.integers(1, 4)):                                                             # some lie together
                if outcrop(c, r.choice(6, p=[.17, .26, .07, .24, .20, .06]), size * r.uniform(.6, 1.0) if j else size, sink): got += 1
                a = r.uniform(0, 6.28); c = c + np.array([np.cos(a), np.sin(a)]) * 4.5 * size
    print("rock:", len(plants), "plants on the ledges beside the road,", len(stops), "places a car can hit,", sum(len(q["s"]) for q in out["crag"]), "outcrops"); return out, rows, taken


def footprint(taken):
    """Function: does a place (x, y) lie on one of the rectangles? grow = metres added all around."""
    from scipy.spatial import cKDTree
    c = np.array([q[0] for q in taken]); a = np.array([q[1] for q in taken]); l, w = (np.array([q[k] for q in taken]) for k in (2, 3)); tree = cKDTree(c); far = float(np.hypot(l, w).max())
    def inside(P, grow=.05):
        k = min(8, len(c)); dist, i = tree.query(P, k=k, distance_upper_bound=far + .5, workers=-1 if len(P) > 4000 else 1); hit = np.zeros(len(P), bool)
        for j in range(k): ok = np.isfinite(dist[:, j]); q = np.where(ok, i[:, j], 0); v = P - c[q]; u = np.abs((v * a[q]).sum(1)); t = np.abs(v[:, 0] * a[q][:, 1] - v[:, 1] * a[q][:, 0]); hit |= ok & (u < l[q] + grow) & (t < w[q] + grow)
        return hit
    return inside
