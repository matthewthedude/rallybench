"""litter.pack of this stage: shapes that the plant library does not have, in the same format (docs/ASSETS.md, veg.pack): deer grass and short moor grass in their winter colours, gorse, modules of dry-stone wall, the rock beside the road, outcrops.
   FILM_DIR=pipeline/bealach STAGE_DIR=bealach BUILD_DIR=... SIM_DIR=... python pipeline/bealach/make_shapes.py

The grasses are the plants of the library with other colours; gorse is grown from sprigs of its heather; every stone of the walls and every bed of the rock faces is modelled; outcrops are boulders of the library."""
import json, os, subprocess, sys
sys.dont_write_bytecode = True; HERE = os.path.dirname(os.path.abspath(__file__)); ROOT = os.path.join(HERE, "..", ".."); sys.path[:0] = [os.path.join(HERE, "assets"), os.path.join(HERE, "..", "lib")]
import numpy as np
from pack import read_pack, write_pack, oct_encode, snorm
import terrain as T, cut
SIM = T.SIM; TAU = 2 * np.pi; ROCK, MOSS, TILE = 5, 6, 1.8182
raw = os.path.join(SIM, "veg_raw.pack")
if not os.path.exists(raw): subprocess.run(["node", os.path.join(HERE, "unpack.mjs"), os.path.join(ROOT, "public/assets/veg/veg.pack"), raw], check=True)
VM, VA = read_pack(raw); VB, IB = VA["vb"], VA["ib"]
lin = lambda c: np.where(np.asarray(c, float) <= .04045, np.asarray(c, float) / 12.92, ((np.maximum(np.asarray(c, float), 0) + .055) / 1.055) ** 2.4); srgb = lambda c: np.where(c <= .0031308, np.maximum(c, 0) * 12.92, 1.055 * np.maximum(c, 1e-9) ** (1 / 2.4) - .055)
unit = lambda v: v / np.maximum(np.linalg.norm(v, axis=-1, keepdims=True), 1e-12)
def sst(a, b, x): t = np.clip((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t)
def fbm3(P, s, seed, o=4):
    """Noise in space from three planes, good enough for stone."""
    P = np.asarray(P, float) / s; return (T.fbm(P[:, 0] + .37 * P[:, 2], P[:, 1], seed, o) + T.fbm(P[:, 1] + 17, P[:, 2] + .21 * P[:, 0], seed + 1, o) + T.fbm(P[:, 2] - 9, P[:, 0] + .29 * P[:, 1], seed + 2, o)) / 1.8


# ================================================================ meshes: dict(V, N, F, c = linear colour, r = roughness, ao, t = translucency 0..1 or number of the texture, flex, uv)
def library(name, lod):
    v = VM["variants"][name]; l = v["lods"][min(lod, len(v["lods"]) - 1)]; I = np.concatenate([IB[p["first"]:p["first"] + p["count"]] for p in l["parts"]]).astype(np.int64); u, inv = np.unique(I, return_inverse=True); b = VB[u]; q = b[:, :8].copy().view("<u2").reshape(-1, 4) / 65535.0; o = b[:, 8:10].copy().view("i1").reshape(-1, 2) / 127.0
    n = np.c_[o, 1 - np.abs(o).sum(1)]; m = n[:, 2] < 0; s = np.where(o >= 0, 1.0, -1.0); n[m, :2] = ((1 - np.abs(o[:, ::-1])) * s)[m]; return dict(V=np.array(v["lo"]) + q[:, :3] * np.array(v["size"]), N=unit(n), F=inv.reshape(-1, 3), c=lin(b[:, 12:15] / 255.0), r=b[:, 15] / 255.0, ao=b[:, 10] / 255.0, t=b[:, 11] / 255.0, flex=q[:, 3], uv=np.zeros((len(u), 2)))


def join(ms):
    at = np.cumsum([0] + [len(m["V"]) for m in ms]); return {k: np.concatenate([m[k] + (a if k == "F" else 0) for m, a in zip(ms, at)]) for k in ms[0]}


def moved(m, M, p, scale=1.0): q = dict(m); q["V"] = (m["V"] * scale) @ M.T + p; q["N"] = m["N"] @ M.T; return q
def frame(n, turn): n = unit(np.asarray(n, float)); a = np.cross([0, 1.0, 0] if abs(n[1]) < .9 else [1.0, 0, 0], n); a = unit(a); b = np.cross(n, a); c, s = np.cos(turn), np.sin(turn); return np.stack([a * c + b * s, -a * s + b * c, n], 1)
def solid(V, N, F, c, r, ao, moss, uv): n = len(V); return dict(V=V, N=N, F=F, c=np.broadcast_to(c, (n, 3)).astype(float), r=np.broadcast_to(r, n).astype(float), ao=np.broadcast_to(ao, n).astype(float), t=(ROCK | np.round(np.clip(np.broadcast_to(moss, n), 0, 1) * 31).astype(int) << 3) / 255.0, flex=np.zeros(n), uv=uv)


items = {}
def variant(name, kind, lods, until, mat, vary, far=None, thin=None): items[name] = dict(kind=kind, lods=lods, until=until, mat=mat, vary=vary, far=far, thin=thin)


# ================================================================ grass of the moor
for src, dst, low, high in (("grass_tall", "deer_grass", (1.02, .80, .86), (.86, .82, 1.02)), ("grass_short", "moor_short", (1.02, .84, .90), (.88, .86, 1.0))):
    for k in "abcd":
        lods = []; v = VM["variants"][f"{src}_{k}"]
        for l in range(len(v["lods"])):
            m = library(f"{src}_{k}", l); h = np.clip(m["V"][:, 2] / v["height"], 0, 1)[:, None]; g = m["c"].mean(1, keepdims=True); c = m["c"] * (np.array(low) * (1 - h) + np.array(high) * h); green = np.clip((m["c"][:, 1:2] - m["c"][:, :1]) / np.maximum(g, 1e-4), 0, 1); m["c"] = c * (1 - green) + green * (g * np.array([1.30, .98, .46])); lods.append(m)      # what is green in the library has withered here
        variant(f"{dst}_{k}", dst, lods, [q["until"] for q in v["lods"]], "leaf", v["vary"], v.get("far"), v.get("thin"))

# ================================================================ bracken of the library with another third level (13 to 28 m): there its leaflets have 3.4 times the area of those of the plant. The dark wood of the first stage hides that, on an open slope they look like giant leaves
def thinned(m, every):
    """One leaflet out of so many, larger by the root of the number: the plant covers the same ground."""
    from scipy.sparse import coo_matrix; from scipy.sparse.csgraph import connected_components
    u, inv = np.unique(np.round(m["V"], 5), axis=0, return_inverse=True); f = inv.reshape(-1)[m["F"]]; e = np.concatenate([f[:, :2], f[:, 1:]]); n, piece = connected_components(coo_matrix((np.ones(len(e)), (e[:, 0], e[:, 1])), shape=(len(u), len(u))), directed=False); of = piece[inv.reshape(-1)]
    mid = np.stack([np.bincount(of, m["V"][:, a], n) for a in range(3)], 1) / np.maximum(np.bincount(of, minlength=n), 1)[:, None]; F = m["F"][piece[f[:, 0]] % every == 0]; v, i = np.unique(F, return_inverse=True); q = {k: a[v] for k, a in m.items() if k != "F"}; q["V"] = mid[of[v]] + (q["V"] - mid[of[v]]) * every ** .5; q["V"][:, 2] = np.maximum(q["V"][:, 2], 0); q["F"] = i.reshape(-1, 3); return q


for name in ("bracken_a", "bracken_b", "bracken_c"):
    v = VM["variants"][name]; lods = [library(name, l) for l in range(len(v["lods"]))]; lods[2] = thinned(lods[1], 3)
    for m in lods: g = m["c"].mean(1, keepdims=True); green = .75 * np.clip((m["c"][:, 1:2] - m["c"][:, :1]) / np.maximum(g, 1e-4), 0, 1); m["c"] = m["c"] * (1 - green) + green * g * np.array([1.42, .94, .40])      # late in the year it is brown
    variant(name, "bracken", lods, [q["until"] for q in v["lods"]], "leaf", v["vary"], v.get("far"), v.get("thin"))

# ================================================================ gorse: a dome of spiny sprigs, dark green, with some flowers even in winter
for k, (n, R_, H) in dict(a=(15, .62, .95), b=(11, .46, 1.25)).items():
    r = np.random.default_rng(700 + ord(k)); a = np.arange(n) * 2.39996 + r.uniform(-.3, .3, n); u = (np.arange(n) + .5) / n; el = np.arcsin(np.clip(1 - u * .92, 0, 1)); D = np.stack([np.cos(el) * np.cos(a), np.cos(el) * np.sin(a), np.sin(el)], 1); lods = []; which = r.integers(0, 3, n); sc = r.uniform(1.05, 1.5, n) * (1.0 if k == "a" else .9); tw = r.uniform(0, TAU, n)
    for l in range(4):
        parts = []
        for i in range(n):
            m = library("heather_" + "abc"[which[i]], l + 1); h = np.clip(m["V"][:, 2] / .5, 0, 1); d = D[i]; p = d * np.array([R_, R_, H * .62]) * .62 + [0, 0, .05]; q = moved(m, frame(d + [0, 0, .55], tw[i]), p, sc[i]); tip = sst(.62, .95, h); luck = r.random(len(h)) if l < 3 else np.full(len(h), .5); flower = (luck < .20 * (r.random() < .75)) * tip
            g = np.array([.030, .047, .014]) * (1 - h[:, None]) + np.array([.078, .118, .030]) * h[:, None]; q["c"] = g * (1 - flower[:, None]) + np.array([.62, .40, .015]) * flower[:, None]; q["r"] = np.full(len(h), .62); out = np.linalg.norm(q["V"] / [R_ + .45, R_ + .45, H], axis=1); q["ao"] = m["ao"] * (.35 + .65 * sst(.35, 1.0, out)); q["flex"] = m["flex"] * .35; parts.append(q)
        lods.append(join(parts))
    variant("gorse_" + k, "gorse", lods, [9, 20, 46, 400], "leaf", dict(tint0=[1.08, 1.0, .92], tint1=[.86, .98, .95], bright=[.8, 1.2]), 400, 0)


# ================================================================ dry-stone wall: modules of 2 m along y whose ends fit each other, also when one of them is turned round
BOTTOM, UPPER, SUM = .33, .205, 1.01; FLAT = 1.75; BAND = .30; batter = lambda z: BOTTOM + (UPPER - BOTTOM) * np.clip(z / SUM, 0, 1)      # half the thickness at the foot and below the cope, height; stones are wider than high; the strip at both ends that all modules share
def facets(P, F):
    """Triangles with vertices of their own; normals between those of the facet and those of the round stone."""
    a, b, d = P[F].transpose(1, 0, 2); fn = np.cross(b - a, d - a); N = np.zeros_like(P); [np.add.at(N, F[:, k], fn) for k in range(3)]; N = unit(N); return P[F].reshape(-1, 3), unit(np.repeat(unit(fn), 3, 0) * .60 + N[F].reshape(-1, 3) * .65)


def middles(r, y0, y1):
    """Middles of the stones of one face: rows that wander, thick ones at the foot, and here and there a stone as high as two of them."""
    out, z = [], -.12
    while z < SUM - .05:
        h = np.interp(z, [0, SUM], [.235, .125]) * r.uniform(.88, 1.12); y = y0 - r.uniform(0, .3)
        while y < y1: w = h * r.uniform(1.0, 2.7); out.append((y + w / 2, z + h * r.uniform(.22, .78), h)); y += w
        z += h
    q = np.array(out); return q[r.random(len(q)) > .10]


def cells(r, side):
    """The face cut into stones: every place belongs to the middle that is nearest, heights counted FLAT times. Returns the polygons (y, z)."""
    near = middles(np.random.default_rng(77), -BAND, BAND); near = near[np.abs(near[:, 0]) < BAND]; near = near * [side, 1, 1]; M = np.concatenate([near - [1, 0, 0], near + [1, 0, 0]]); q = middles(r, -1 + BAND * .8, 1 - BAND * .8); q = q[np.abs(q[:, 0]) < 1 - BAND]; S = np.array([1, FLAT])
    far = np.linalg.norm((q[:, None, :2] - M[None, :, :2]) * S, axis=2) / (q[:, None, 2] + M[None, :, 2]); M = np.concatenate([M, q[far.min(1) > .62]]); out = []
    for i, (y, z, h) in enumerate(M):
        if not -1 <= y < 1: continue
        Q = np.array([[y - .6, -.12], [y + .6, -.12], [y + .6, SUM + .02], [y - .6, SUM + .02]]); v = (M[:, :2] - [y, z]) * S; dist = np.linalg.norm(v, axis=1)
        for j in np.argsort(dist)[1:22]:                                                 # cut with the line half way to every neighbour
            g = ((Q - [y, z]) * S) @ v[j] / dist[j] - dist[j] / 2; keep = []
            for k in range(len(Q)):
                m = (k + 1) % len(Q)
                if g[k] <= 0: keep.append(Q[k])
                if (g[k] <= 0) != (g[m] <= 0): keep.append(Q[k] + (Q[m] - Q[k]) * g[k] / (g[k] - g[m]))
            Q = np.array(keep)
            if len(Q) < 3: break
        if len(Q) >= 3 and np.ptp(Q[:, 0]) > .05 and np.ptp(Q[:, 1]) > .04: out.append(Q)
    return out


def face_stone(Q, side, r, detail, deep):
    """One stone of the face from its polygon. detail 2: broken corners, rough front; 1: front with a bevel; 0: front only. deep = how far its sides go in."""
    e = np.linalg.norm(np.roll(Q, -1, 0) - Q, axis=1); Q = Q[e > .012]; c = Q.mean(0); push, ty, tz = np.clip(r.normal(.002, .011), -.02, .026), *r.normal(0, [.045, .07]); bevel = r.uniform(.012, .026); bulge = r.uniform(.002, .016); share = r.uniform(.07, .24, (64, 2)); rough = r.normal(0, 1, 200)
    if detail == 2: Q = np.stack([Q + (np.roll(Q, 1, 0) - Q) * share[:len(Q), :1], Q + (np.roll(Q, -1, 0) - Q) * share[:len(Q), 1:]], 1).reshape(-1, 2)
    n = len(Q); v = Q - c; far = np.maximum(np.linalg.norm(v, axis=1, keepdims=True), 1e-6); ring = lambda f, w: c + v * np.maximum(1 - w / far, .25) * f; out = lambda q, x: np.stack([side * (batter(q[:, 1]) + push + ty * (q[:, 0] - c[0]) + tz * (q[:, 1] - c[1]) + x), q[:, 0], q[:, 1]], 1); at = lambda k: (np.arange(n) + k * n, np.roll(np.arange(n), -1) + k * n); F = []
    def band(k):                                                                         # between ring k and ring k + 1, which lies further in
        a, b = at(k); d, e_ = at(k + 1); F.extend([np.stack([a, b, e_], 1), np.stack([a, e_, d], 1)])
    if detail == 2:                                                                      # the middle of the back closes it: only seen where the wall has fallen
        P = [out(Q, -deep), out(ring(1, .006), -bevel), out(ring(1, .006 + bevel * .9), .0025 * rough[:n]), out(ring(.55, 0), bulge + .004 * rough[n:2 * n]), out(c[None], bulge * 1.2)]; band(0); band(1); band(2); a, b = at(3); F.append(np.stack([a, b, np.full(n, 4 * n)], 1))
        if deep > .1: P.append(out(c[None], -deep)); a, b = at(0); F.append(np.stack([b, a, np.full(n, 4 * n + 1)], 1))
    elif detail == 1: P = [out(ring(1, .003), -bevel), out(ring(1, .003 + bevel), 0 * rough[:n]), out(c[None], bulge)]; band(0); a, b = at(1); F.append(np.stack([a, b, np.full(n, 2 * n)], 1))
    else: P = [out(Q, 0 * rough[:n])]; F.append(np.stack([np.zeros(n - 2, int), np.arange(1, n - 1), np.arange(2, n)], 1))
    P, F = np.concatenate(P), np.concatenate(F); return facets(P, F if side > 0 else F[:, ::-1])


def lump(w, d, h, r, detail):
    """A flat stone standing on edge, round on top: w along y, d across, h high, its foot at 0."""
    n = 7 if detail == 2 else 5; a = np.linspace(-.12, np.pi + .12, n); e = np.stack([d * np.cos(a) * r.uniform(.86, 1.05, n), h * np.sign(np.sin(a)) * np.abs(np.sin(a)) ** .62 * r.uniform(.86, 1.08, n)], 1); P, F = [], []
    for f, y in ((.84, -.5), (1, -.30), (1, .30), (.84, .5)): q = e * f; P.append(np.stack([q[:, 0], np.full(n, y * w) + r.normal(0, .06 * w, n) * (f < 1), q[:, 1]], 1))
    P.append(np.array([[0, -.52 * w, h * .42], [0, .52 * w, h * .42]])); i = np.arange(n); j = (i + 1) % n
    for k in range(3): a, b = k * n, (k + 1) * n; F += [np.stack([i + a, i + b, j + b], 1), np.stack([i + a, j + b, j + a], 1)]
    F += [np.stack([i, j, np.full(n, 4 * n)], 1), np.stack([j + 3 * n, i + 3 * n, np.full(n, 4 * n + 1)], 1)]; F = np.concatenate(F); P = np.concatenate(P); a, b, c = P[F].transpose(1, 0, 2); mid = np.array([0, 0, h * .4])
    if (np.cross(b - a, c - a) * ((a + b + c) / 3 - mid)).sum() < 0: F = F[:, ::-1]
    return facets(P, F)


PALETTE = lin(np.array([[250, 238, 228], [255, 224, 206], [226, 222, 220], [255, 250, 236], [234, 204, 190], [208, 204, 199], [255, 246, 240]]) / 255.0)           # the picture of the rock is dark: albedo = this times .2 (scatter_shade.wgsl)
JOINTS = .68                                                                             # how bright a wall with its joints is in the sun, compared with stones that touch each other as in the simple levels
def wall(seed, detail, ruin=False):
    r = np.random.default_rng(seed); ms = []; top = lambda y: np.minimum(SUM, .26 + .85 * np.abs(y) ** 1.3) if ruin else np.full(np.shape(y), SUM)
    for side in (-1, 1):
        for Q in cells(np.random.default_rng(seed * 2 + (side > 0)), side):
            q = np.random.default_rng(r.integers(1 << 30)); c = Q.mean(0)
            if c[1] > top(c[0]) + q.uniform(-.06, .05): continue
            V, N = face_stone(Q, side, q, detail, .17 if ruin else .07); ms.append((V, N, PALETTE[q.integers(len(PALETTE))] * q.uniform(.58, 1.0), side, q.uniform(0, 1, 2)))
    y = -1.0; q = np.random.default_rng(seed + 9)                                        # the cope: flat stones on edge, leaning
    while y < 1.0 - 1e-6:
        w = q.uniform(.07, .17); w = 1.0 - y if 1.0 - y - w < .06 else w; hh, hw, shade, k, off, seed_ = q.uniform(.15, .24), UPPER * q.uniform(.86, 1.12), q.uniform(.62, 1.0), q.integers(len(PALETTE)), q.uniform(0, 1, 2), q.integers(1 << 30)
        if not (ruin and abs(y) < .92): V, N = lump(w * 1.02, hw, hh, np.random.default_rng(seed_), detail); V = V + [0, y + w / 2, SUM - .035]; V[:, 1] += (V[:, 2] - SUM) * .16; ms.append((V, N, PALETTE[k] * shade, 0, off))
        y += w
    if ruin:
        q = np.random.default_rng(seed + 11)
        for _ in range(13):
            size = q.uniform([.15, .10, .10], [.34, .20, .20]); p = np.array([q.choice([-1, 1]) * q.uniform(.40, .95), q.uniform(-.9, .9), -.03]); a = q.uniform(0, TAU); M = np.array([[np.cos(a), -np.sin(a), 0], [np.sin(a), np.cos(a), 0], [0, 0, 1]]); V, N = lump(size[0], size[1], size[2], np.random.default_rng(q.integers(1 << 30)), detail); ms.append((V @ M.T + p, N @ M.T, PALETTE[q.integers(len(PALETTE))] * q.uniform(.62, 1.0), 0, q.uniform(0, 1, 2)))
        for y in np.linspace(-.86, .86, 21): size = q.uniform([.07, .05, .06], [.17, .10, .12]); V, N = lump(size[0], size[1], size[2], np.random.default_rng(q.integers(1 << 30)), 1); a = q.uniform(0, TAU); M = np.array([[np.cos(a), -np.sin(a), 0], [np.sin(a), np.cos(a), 0], [0, 0, 1]]); ms.append((V @ M.T + [q.uniform(-.17, .17), y, top(y) - .08], N @ M.T, PALETTE[q.integers(len(PALETTE))] * q.uniform(.55, .9), 0, q.uniform(0, 1, 2)))      # the small stones that filled it
    out = []
    for V, N, col, side, off in ms:
        if side and not detail: col = col * JOINTS
        if side: ao = .16 + .84 * sst(-.030, .000, np.abs(V[:, 0]) - batter(V[:, 2])) if detail else np.ones(len(V))
        else: ao = .45 + .55 * sst(-.02, .10, V[:, 2] - SUM) if V[:, 2].max() > SUM else .5 + .5 * sst(-.02, .10, V[:, 2])
        ao = ao * (.62 + .38 * sst(-.05, .35, V[:, 2])); up = np.abs(N[:, 0]) < .7; uv = np.where(up[:, None], np.stack([V[:, 1], V[:, 0]], 1), np.stack([V[:, 1], V[:, 2]], 1)) / TILE + off; n = fbm3(V + off[0] * 9, .35, 71, 3)
        lichen = sst(.10, .34, fbm3(V + [3, 0, 7], .55, 75, 3))[:, None]; c = np.clip(col * (1 + .18 * n[:, None]) * (1 - .5 * lichen) + lichen * .5 * lin(np.array([252, 252, 236]) / 255.0), 0, 1); moss = np.clip(sst(.35, .9, N[:, 2]) * (.30 + .9 * fbm3(V, .7, 81, 3)) + .45 * sst(.30, 0, V[:, 2]) * (.3 + fbm3(V, .5, 85, 2)), 0, .8); out.append(solid(V, N, np.arange(len(V)).reshape(-1, 3), c, .74, ao, moss, uv))
    y = np.linspace(-1, 1, 13 if ruin else 2); z = top(y) - (.05 if ruin else .0); x = batter(z) - .045; o = np.full(len(y), BOTTOM - .045); P = np.concatenate([np.stack([a, y, b], 1) for a, b in ((-o, y * 0 - .12), (-x, z), (x, z), (o, y * 0 - .12))]); n = len(y); i = np.arange(n - 1); F = []                      # the filling: dark, so that nobody sees through the joints
    for k in range(3): a, b = i + k * n, i + (k + 1) * n; F += [np.stack([a, a + 1, b + 1], 1), np.stack([a, b + 1, b], 1)]
    ends = np.array([[0, n, 2 * n], [0, 2 * n, 3 * n], [n - 1, 3 * n - 1, 2 * n - 1], [n - 1, 4 * n - 1, 3 * n - 1]]); F = np.concatenate(F + [ends]); a, b, c = P[F].transpose(1, 0, 2); F[(np.cross(b - a, c - a) * ((a + b + c) / 3 - [0, 0, .3])).sum(1) < 0] = F[(np.cross(b - a, c - a) * ((a + b + c) / 3 - [0, 0, .3])).sum(1) < 0][:, ::-1]
    V, N = facets(P, F); out.append(solid(V, N, np.arange(len(V)).reshape(-1, 3), PALETTE.mean(0) * (.55 if ruin else .35), .85, .45 if ruin else .22, .25 if ruin else 0, np.stack([V[:, 1], V[:, 2] + V[:, 0]], 1) / TILE)); return join(out)


def slab():
    """The wall from far away: a trapezium with the mean colour."""
    P = np.array([[x * w, y, z] for y in (-1, 1) for x, w, z in ((-1, BOTTOM, -.12), (1, BOTTOM, -.12), (1, UPPER, SUM + .16), (-1, UPPER, SUM + .16))]); Q = [(1, 5, 6, 2), (4, 0, 3, 7), (3, 2, 6, 7)]; V, N, F = [], [], []
    for a, b, c, d in Q: n = unit(np.cross(P[b] - P[a], P[c] - P[a])); i = len(V); V += [P[a], P[b], P[c], P[d]]; N += [n] * 4; F += [(i, i + 1, i + 2), (i, i + 2, i + 3)]
    V, N, F = np.array(V), np.array(N), np.array(F); return solid(V, N, F, PALETTE.mean(0) * .80 * JOINTS, .8, .95, .18, np.stack([V[:, 1], V[:, 2]], 1) / TILE)


for i, k in enumerate("abcd"): variant("wall_" + k, "wall", [wall(300 + i, 2, k == "d"), wall(300 + i, 2 if k == "d" else 1, k == "d"), wall(300 + i, 1 if k == "d" else 0, k == "d"), slab()], [13, 34, 85, 400], "rock", dict(tint0=[1.05, 1.0, .96], tint1=[.95, .98, 1.02], bright=[1.10, 1.42]), 520, 0)


# ================================================================ Torridon sandstone beside the road: assets/cut.py says where every bed lies, here it gets its colour
SAND = lin(np.array([250, 214, 196]) / 255.0) * .70; LICHEN = lin(np.array([246, 248, 240]) / 255.0) * .78           # as bright as the bare rock of the land (moor.wgsl)
def rocks(part, detail):
    o = cut.origin(part); ms = []
    for q, m in cut.part(part, detail):
        b = np.random.default_rng(q["seed"]); tone = SAND * b.uniform(.66, .98) * np.array([1, b.uniform(.94, 1.04), b.uniform(.90, 1.08)]) * (.86 if q["weak"] else 1); W = m["V"] - o; w = W + o * [.01, .01, 1]; k = m["kind"]; pick = lambda *v: np.array(v, float)[k]; s, z = m["along"], m["z"]                              # kinds: front, ledge, crack, underside
        n = fbm3(w, .8, 391, 3) if detail else np.zeros(len(W)); streak = sst(.08, .42, T.fbm(s * 1.5, z * .20 + 7 + q["number"] * .3, 392, 3)) * pick(.55, 0, .5, 0); pale = sst(.05, .32, fbm3(w + [5, 0, 0], .60, 395, 3) if detail else np.zeros(len(W))) * pick(.46, .60, 0, 0)
        ao = np.select([k == 0, k == 1, k == 2], [(.42 + .58 * sst(-.02, .34, z)) * (.72 + .28 * sst(0, .10, m["end"])) * (1 - .15 * m["side"]), 1 - .55 * sst(.45, 1.0, m["ledge"]), np.full(len(W), .20)], .22); moss = (pick(.02, .42, 0, 0) + pick(.5, 1.0, .1, 0) * (fbm3(w, .9, 397, 3) if detail else 0)) * sst(-.35, .5, m["N"][:, 2] + .25) + .30 * sst(.22, 0, z) * (k == 0)
        c = tone * (m["tone"] * (1 + .26 * n))[:, None] * (1 - .55 * streak)[:, None]; c = np.clip(c * (1 - pale[:, None]) + pale[:, None] * LICHEN * .92, 0, 1); ms.append(solid(W, m["N"], m["F"], c, .76 - .20 * streak, ao, np.clip(moss, 0, .92), np.stack([s / TILE - np.floor(cut.PARTS[part][0] / TILE) + np.modf(np.abs(np.sin(m["block"] * 12.9898 + q["number"] * 4.1)) * 43758.5453)[0], (m["run"] + q["number"] * .37) / TILE], 1)))         # every block has its own piece of the picture; whole tiles off: places in the picture are stored as half floats, 680 would have steps of half a tile
    return join(ms) if ms else None


for i, name in enumerate(cut.NAMES):
    lods = [rocks(i, l) for l in (2, 1)]                                               # 65,000 triangles for the whole crag from afar: anything simpler looks like a pile of planks
    reach = 640 if cut.PARTS[i][2] else 150                                             # 150 = the crag above the road: scatter_shade.wgsl lets it sink into the slope between 35 and 80 m (SINKS), because from further away its beds look like masonry
    if all(m is not None for m in lods): variant(name, "cut", lods, [26, min(reach, 420)], "rock", dict(tint0=[1, 1, 1], tint1=[1, 1, 1], bright=[1, 1]), reach, 0)


# ================================================================ rock that the ice has rounded: outcrops on the moor and on the shore, put together from the boulders of the library; and the boulders themselves with less moss, for open ground
def boulder(k, lod, moss=1.0, scale=(1, 1, 1), turn=0.0, at=(0, 0, 0)):
    m = library("boulder_" + k, lod); u = VM["variants"]["boulder_" + k]["lods"]; l = u[min(lod, len(u) - 1)]; I = np.concatenate([IB[p["first"]:p["first"] + p["count"]] for p in l["parts"]]); b = VB[np.unique(I)]; S = np.array(scale, float); c, s = np.cos(turn), np.sin(turn); M = np.array([[c, -s, 0], [s, c, 0], [0, 0, 1.0]]); byte = np.round(m["t"] * 255).astype(int); w = (byte >> 3) / 31 * moss
    g = m["c"].mean(1, keepdims=True); m["c"] = np.clip((m["c"] * .45 + g * .55) * np.array([1.24, 1.10, 1.02]) * (1 + .25 * (1 - moss)), 0, 1); m["t"] = ((byte & 7) | np.round(np.clip(w, 0, 1) * 31).astype(int) << 3) / 255.0; m["uv"] = b[:, 16:20].copy().view("<f2").reshape(-1, 2).astype(float) * float(np.prod(S) ** (1 / 3)); m["V"] = (m["V"] * S) @ M.T + at; m["N"] = unit(m["N"] / S) @ M.T; return m


for k in "abcde": variant("rock_" + k, "rock", [boulder(k, l, .30) for l in range(3)], [12, 30, 420], "rock", dict(tint0=[1.05, 1.0, .95], tint1=[.94, .99, 1.04], bright=[.88, 1.24]), 420, 0)
OUTCROPS = dict(a=(("e", (1.9, 1.5, 1.6), .2, (-.9, .3, -.35)), ("d", (2.1, 1.7, 1.8), 2.0, (1.9, -.1, -.3)), ("c", (1.9, 1.5, 1.4), .9, (-3.0, -.6, -.2))), b=(("e", (2.5, 1.8, .95), .1, (-1.2, .1, -.25)), ("e", (1.9, 1.6, .85), 3.3, (2.3, .5, -.25)), ("c", (2.0, 1.6, 1.1), 1.2, (1.0, -1.4, -.2))),
                c=(("e", (1.35, 1.35, 2.0), .6, (0, .2, -.5)), ("d", (1.6, 1.4, 1.3), 2.6, (1.3, -.8, -.2))), d=(("d", (2.0, 1.8, 1.05), .3, (-.4, 0, -.2)), ("c", (1.8, 1.5, 1.1), 2.2, (1.7, -.4, -.1))),
                e=(("e", (2.0, 1.6, 1.35), .1, (-1.5, 0, -.3)), ("e", (1.6, 1.5, 1.45), 1.8, (1.6, .5, -.35)), ("d", (1.7, 1.5, 1.2), 3.9, (.3, -1.5, -.2))), f=(("e", (1.8, 1.5, 2.1), 2.9, (-.3, .3, -.55)), ("e", (1.35, 1.3, 1.4), .9, (1.7, -.7, -.3)), ("d", (1.7, 1.4, 1.4), 4.4, (-2.0, -.6, -.2))))
for k, parts in OUTCROPS.items(): variant("crag_" + k, "crag", [join([boulder(b, l, .42, s, t, at) for b, s, t, at in parts]) for l in range(3)], [16, 42, 420], "rock", dict(tint0=[1.05, 1.0, .95], tint1=[.94, .99, 1.04], bright=[.86, 1.20]), 600, 0)

# ================================================================ what lies on a road: leaves, grit, twigs, the first blades at the edge. The shapes of the first stage (pipeline/stage/make_litter.py) as they are
raw = os.path.join(SIM, "road_litter_raw.pack")
if not os.path.exists(raw): subprocess.run(["node", os.path.join(HERE, "unpack.mjs"), os.path.join(ROOT, "public/assets/stage/litter.pack"), raw], check=True)
SMALL, SA = read_pack(raw); SMALL = SMALL["variants"]


# ================================================================ the pack
vb, ib, meta, nv, ni = [], [], {}, 0, 0
for name, q in items.items():
    P = np.concatenate([m["V"] for m in q["lods"]]); lo = P.min(0) - 1e-3; size = np.maximum(P.max(0) + 1e-3 - lo, 1e-3); lods = []
    for m, until in zip(q["lods"], q["until"]):
        n = len(m["V"]); b = np.zeros((n, 20), np.uint8); b[:, :8] = np.round(np.clip(np.c_[(m["V"] - lo) / size, m["flex"]], 0, 1) * 65535).astype("<u2").view(np.uint8).reshape(n, 8); b[:, 8:10] = snorm(oct_encode(m["N"]), 8).view(np.uint8); b[:, 10] = np.round(np.clip(m["ao"], 0, 1) * 255); b[:, 11] = np.round(np.clip(m["t"], 0, 1) * 255); b[:, 12:15] = np.round(np.clip(srgb(m["c"]), 0, 1) * 255); b[:, 15] = np.round(np.clip(m["r"], 0, 1) * 255); b[:, 16:20] = np.ascontiguousarray(m["uv"], "<f2").view(np.uint8).reshape(n, 4)
        w, inv = np.unique(b, axis=0, return_inverse=True); F = inv.reshape(-1)[m["F"]]; F = F[(F[:, 0] != F[:, 1]) & (F[:, 1] != F[:, 2]) & (F[:, 0] != F[:, 2])]; z = m["V"][:, 2]; part = dict(mat=q["mat"], zlo=round(float(z.min()), 3), zhi=round(float(z.max()), 3), first=ni, count=int(F.size)); part.update(dict(tex=ROCK, tex2=MOSS) if q["mat"] == "rock" else {}); vb.append(w); ib.append(F.reshape(-1).astype(np.uint32) + nv); nv += len(w); ni += F.size; lods.append(dict(tris=len(F), until=until, parts=[part]))
    if q["mat"] == "rock": P = q["lods"][0]["V"]
    meta[name] = dict(kind=q["kind"], height=round(float(P[:, 2].max()), 3), radius=round(float(np.linalg.norm(P, axis=1).max()), 3), lo=lo.round(5).tolist(), size=size.round(5).tolist(), lods=lods, impostor=None, vary=q["vary"], **({} if q["far"] is None else dict(far=q["far"])), **({} if not q["thin"] else dict(thin=q["thin"]))); print(name, [l["tris"] for l in lods], q["until"], "height", meta[name]["height"])
at_v, at_i = nv, ni; vb.append(SA["vb"]); ib.append(SA["ib"].astype(np.uint32) + nv); nv += len(SA["vb"]); ni += len(SA["ib"])
for name, q in SMALL.items(): assert name not in meta; q = json.loads(json.dumps(q)); [p.update(first=p["first"] + at_i) for l in q["lods"] for p in l["parts"]]; meta[name] = q
tmp = os.path.join(SIM, "litter_new.pack"); out = os.path.join(ROOT, "public/assets", os.environ.get("STAGE_DIR", "bealach"), "litter.pack"); write_pack(tmp, dict(variants=meta, doc="shapes of this stage alone, format of veg/veg.pack; made by pipeline/bealach/make_shapes.py"), dict(vb=np.concatenate(vb), ib=np.concatenate(ib)), dict(vb="vertex", ib="index"))
subprocess.run(["node", os.path.join(HERE, "..", "lib", "squeeze.mjs"), tmp, out], check=True); os.remove(tmp); print(nv, "vertices", ni // 3, "triangles")
