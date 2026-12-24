"""Trees that stand too far away for the plants of the stage (|d| > 118 m, and all others as long as the viewer is more than 300 m away from them, where the plants are no longer drawn): a few dozen triangles each, drawn by src/render/hills.ts."""
import os
import numpy as np
import route as R, terrain as T
from route import sst
from terrain import fbm

KINDS = ("spruce", "pine", "birch"); EDGE = 118.0
lin = lambda c: np.asarray(c, float)


def blob(c, r, squash, rng, n=1, rough=(.72, 1.18)):
    """A lump of leaves: icosahedron with uneven corners."""
    g = (1 + 5 ** .5) / 2; v = np.array([(-1, g, 0), (1, g, 0), (-1, -g, 0), (1, -g, 0), (0, -1, g), (0, 1, g), (0, -1, -g), (0, 1, -g), (g, 0, -1), (g, 0, 1), (-g, 0, -1), (-g, 0, 1)], float); v /= np.linalg.norm(v, axis=1)[:, None]
    f = np.array([(0, 11, 5), (0, 5, 1), (0, 1, 7), (0, 7, 10), (0, 10, 11), (1, 5, 9), (5, 11, 4), (11, 10, 2), (10, 7, 6), (7, 1, 8), (3, 9, 4), (3, 4, 2), (3, 2, 6), (3, 6, 8), (3, 8, 9), (4, 9, 5), (2, 4, 11), (6, 2, 10), (8, 6, 7), (9, 8, 1)])
    if n == 0: v = np.array([(1, 0, 0), (-1, 0, 0), (0, 1, 0), (0, -1, 0), (0, 0, 1), (0, 0, -1)], float); f = np.array([(0, 2, 4), (2, 1, 4), (1, 3, 4), (3, 0, 4), (2, 0, 5), (1, 2, 5), (3, 1, 5), (0, 3, 5)])
    return np.asarray(c) + v * rng.uniform(*rough, (len(v), 1)) * np.array([r, r, r * squash]), f


def cone(tiers, m, wide, z0, rng):
    V, F, n = [], [], 0
    for k in range(tiers):
        u = k / tiers; lo = z0 + (1 - z0) * u ** .92; hi = min(1.0, lo + (1 - z0) * (1.75 / tiers) * (1 - .45 * u)) if k < tiers - 1 else 1.0; r = wide * (1 - u) ** .82 + .012; a = np.arange(2 * m) * np.pi / m + rng.uniform(0, 6); rr = r * np.where(np.arange(2 * m) % 2, .58, 1) * rng.uniform(.80, 1.16, 2 * m)
        ring = np.stack([np.cos(a) * rr, np.sin(a) * rr, lo + np.where(np.arange(2 * m) % 2, .022, -.012) + rng.uniform(-.012, .012, 2 * m)], 1); V.append(np.concatenate([[[0, 0, hi]], ring])); F.append(np.stack([np.zeros(2 * m, int), 1 + np.arange(2 * m), 1 + (np.arange(2 * m) + 1) % (2 * m)], 1) + n); n += 2 * m + 1
    return np.concatenate(V), np.concatenate(F)


def stem(r, z0, z1, lean=0.0): a = np.arange(3) * 2.0944; v = np.concatenate([np.stack([np.cos(a) * r, np.sin(a) * r, 0 * a + z0], 1), np.stack([np.cos(a) * r * .5 + lean, np.sin(a) * r * .5, 0 * a + z1], 1)]); return v, np.array([(0, 1, 4), (0, 4, 3), (1, 2, 5), (1, 5, 4), (2, 0, 3), (2, 3, 5)])


def shapes():
    """Three levels: near, a few lumps for the middle distance, and a dozen triangles for trees of 30 pixels and less. Lumps must overlap, or crowns fall apart into floating diamonds.
    [kind][form][level] -> vertices (n, 8: place, colour, shade, free), triangles"""
    out = []; r = np.random.default_rng(11)
    leaf = {"spruce": lin((.034, .046, .021)), "pine": lin((.044, .058, .028)), "birch": lin((.118, .108, .030))}
    for kind in KINDS:
        for form in range(3):
            for level in range(3):
                parts = []
                if kind == "spruce": v, f = cone((8, 4, 2)[level], (6, 4, 2)[level], (.150, .175, .135)[form], .05, r); parts.append((v, f, leaf[kind] * (1, .86, 1.12)[form], None))
                elif kind == "pine":
                    top = (.40, .30, .35)[form]; parts.append((*stem(.011, -.02, .90, .03), lin((.060, .036, .024)), .55))
                    for k in range(9 if level == 0 else 0): a = k * 2.4 + r.uniform(-.5, .5); u = (k + .5) / 9; q = .150 * (1 - .8 * u) + .02; parts.append((*blob((np.cos(a) * q, np.sin(a) * q, top + (1 - top) * (.06 + .84 * u)), (.150 - .066 * u) * r.uniform(.85, 1.2), .66, r, 1, (.45, 1.40)), leaf[kind] * r.uniform(.9, 1.08), None))
                    for z, w, squash in ((), ((.30, .185, .80), (.70, .125, 1.30)), ((.50, .165, 1.75),))[level]: parts.append((*blob((r.uniform(-.04, .04), r.uniform(-.04, .04), top + (1 - top) * z), w, squash, r, 2 - level, (.55, 1.35)), leaf[kind] * r.uniform(.9, 1.08), None))
                else:
                    parts.append((*stem(.010, -.02, .85, .02), lin((.34, .33, .30)), .9))
                    for k in range(8 if level == 0 else 0): a = r.uniform(0, 6.28); u = (k + .5) / 8; q = .135 * np.sin(np.pi * min(1, u * .8 + .18)); parts.append((*blob((np.cos(a) * q, np.sin(a) * q, .30 + .62 * u), r.uniform(.085, .13) * (1.15 - .45 * u), 1.15, r), leaf[kind] * r.uniform(.8, 1.2), None))
                    for z, w, squash in ((), ((.50, .165, 1.15), (.75, .115, 1.45)), ((.60, .150, 2.1),))[level]: parts.append((*blob((r.uniform(-.03, .03), r.uniform(-.03, .03), z), w, squash, r, 2 - level), leaf[kind] * r.uniform(.85, 1.15), None))
                V, F, n = [], [], 0
                for v, f, c, sh in parts: z = v[:, 2]; ax = np.hypot(v[:, 0], v[:, 1]); s = np.full(len(v), sh) if sh else np.clip(.30 + .45 * z + 2.2 * ax, .25, 1); V.append(np.concatenate([v, np.repeat(c[None], len(v), 0), s[:, None], np.zeros((len(v), 1))], 1)); F.append(f + n); n += len(v)
                out.append((np.concatenate(V), np.concatenate(F)))
    return out


def scattered(C, D, ad):
    """Places from the map of the trees: a jittered grid that grows coarser with the distance from the road."""
    import make_hills as H
    rng = np.random.default_rng(77); out = []
    for step, near, far_ in ((5.6, 0, 420), (8.0, 420, 900), (13.0, 900, 2100)):
        x, y = np.meshgrid(np.arange(-3300, 1500, step), np.arange(-1700, 2300, step)); P = np.stack([x.ravel(), y.ravel()], 1) + rng.uniform(-.46, .46, (x.size, 2)) * step; i, j = (np.round((P[:, k] - (H.X0, H.Y0)[k]) / H.CELL).astype(int) for k in (0, 1)); d = D[j, i]; k = (d >= near) & (d < far_); P, a = P[k], ad[j[k], i[k]]
        m0, m1 = H.MAPS; q = P - [m0["x0"], m0["y0"]]; inside = ((q > 4) & (q < 4090)).all(1)
        def read(which):
            f = lambda k: C[k][0][which] if isinstance(which, int) else C[k][3]
            u0 = np.clip((q / 2).astype(int), 0, 2047); u1 = np.clip(((P - [m1["x0"], m1["y0"]]) / 8).astype(int), 0, 2047); return np.where(inside, f(0)[u0[:, 1], u0[:, 0]], f(1)[u1[:, 1], u1[:, 0]])
        t, h, rock, wet = read(4), read("h"), read(2), read(1); size = step / 5.6; keep = rng.random(len(P)) < np.clip(t * 1.25 - .10 - .5 * rock - .4 * wet, 0, .96); keep &= (h > 2.5) & (np.min([np.hypot(P[:, 0] - q[0], P[:, 1] - q[1]) for q in T.SKERRIES], 0) > 230); P, h, a, t = P[keep], h[keep], a[keep], t[keep]; b = fbm(P[:, 0] / 90, P[:, 1] / 90, 621, 3); u = rng.random(len(P)); edge = 1 - sst(.35, .8, t); high = sst(35, 110, h)
        birch = u < np.clip(.10 + .55 * edge + .30 * high + .5 * b, .04, .95); pine = ~birch & (rng.random(len(P)) < np.clip(.45 + .9 * b + .25 * high, .1, .9)); kind = np.where(birch, 2, np.where(pine, 1, 0)); tall = np.where(birch, rng.uniform(6, 12, len(P)), np.where(pine, rng.uniform(10, 18, len(P)), rng.uniform(9, 19, len(P)))) * (1 - .3 * high) * (1 - .25 * edge) * min(size, 1.35); out.append(np.stack([P[:, 0], P[:, 1], h - .25, tall, kind, a], 1))
    return np.concatenate(out)


def of_the_stage():
    """The trees that the stage has already, or None."""
    p = os.path.join(T.SIM, "env_scatter.npz")
    if not os.path.exists(p): return None
    q = np.load(p); out = []
    for name, kind, tall in (("spruce_edge", 0, 14.5), ("spruce_deep", 0, 16.7), ("pine", 1, 17.0), ("birch", 2, 9.7)):
        if f"{name}|p" in q: P = q[f"{name}|p"]; out.append(np.stack([P[:, 0], P[:, 1], P[:, 2] - .1, tall * q[f"{name}|scale"], np.full(len(P), kind), 0 * P[:, 0]], 1))
    return np.concatenate(out) if out else None


def make(C, D, ad, say):
    import make_hills as H
    t = scattered(C, D, ad); own = of_the_stage(); inner = t[:, 5] < EDGE; say("trees", len(t), "beside the stage", int(inner.sum()), "of the stage", None if own is None else len(own))
    if own is not None: t = np.concatenate([t[~inner], own]); inner = np.concatenate([np.zeros((~inner).sum(), bool), np.ones(len(own), bool)])
    rng = np.random.default_rng(3); n = len(t); form = rng.integers(0, 3, n); shape = t[:, 4].astype(int) * 3 + form; tile = np.where(D[np.clip(((t[:, 1] - H.Y0) / 4).astype(int), 0, H.N), np.clip(((t[:, 0] - H.X0) / 4).astype(int), 0, H.N)] < 900, 200, 800); key = np.stack([inner, tile, t[:, 0] // tile, t[:, 1] // tile, shape], 1).astype(np.int64); order = np.lexsort(key.T[::-1]); t, key, shape, inner = t[order], key[order], shape[order], inner[order]
    w = np.empty((n, 4), np.uint32); w[:, :3] = t[:, :3].astype(np.float32).view(np.uint32); w[:, 3] = np.clip(np.round(t[:, 3] * 10), 0, 255).astype(np.uint32) | rng.integers(0, 256, n).astype(np.uint32) << 8 | rng.integers(0, 256, n).astype(np.uint32) << 16 | inner.astype(np.uint32) << 24
    first = np.concatenate([[0], np.nonzero((np.diff(key, axis=0) != 0).any(1))[0] + 1, [n]]); G = []
    for a, b in zip(first[:-1], first[1:]): q = t[a:b]; lo, hi = q[:, :3].min(0), q[:, :3].max(0); G.append([a, b - a, shape[a], inner[a], *((lo + hi) / 2 + [0, 0, 6]), np.linalg.norm(hi - lo) / 2 + 12])
    V, F, parts, nv, nf = [], [], [], 0, 0
    for v, f in shapes(): V.append(v); F.append(f); parts.append([nf * 3, len(f) * 3, nv]); nv += len(v); nf += len(f)
    V = np.concatenate(V); vb = np.empty((len(V), 4), np.uint32); vb[:, :3] = V[:, :3].astype(np.float32).view(np.uint32); c = np.round(np.clip(np.concatenate([np.sqrt(V[:, 3:6]), V[:, 6:7]], 1), 0, 1) * 255).astype(np.uint32); vb[:, 3] = c[:, 0] | c[:, 1] << 8 | c[:, 2] << 16 | c[:, 3] << 24
    say("tree groups", len(G), "shapes", [p[1] // 3 for p in parts]); return dict(tree=w.view(np.uint8).reshape(n, 16), tree_groups=np.array(G, np.float32), tree_vb=vb.view(np.uint8).reshape(len(vb), 16), tree_ib=np.concatenate(F).astype(np.uint32).ravel()), dict(shapes=parts, note="tree: x y z f32 (foot), u32 height * 10 | turn << 8 | tone << 16 | (1 = beside the stage, only from 300 m on) << 24; tree_groups: first, count, shape, beside the stage, centre, radius; shapes[shape * 3 + level] = first index, indices, first vertex; tree_vb: place f32x3 (height 1), colour (square root) and shade")
