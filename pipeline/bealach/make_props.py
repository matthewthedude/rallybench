"""props.pack of this stage: start, finish and stop boards, tape, arrow boards, marker posts, snow poles and sheep fence. The things themselves are those of the first stage (public/assets/stage/props.pack, made by pipeline/stage/make_props.py),
taken out of its pack and put up again here; the pictures stay the same files.

    FILM_DIR=pipeline/bealach STAGE_DIR=bealach BUILD_DIR=... SIM_DIR=... python pipeline/bealach/make_props.py        writes SIM_DIR/solids_props.npz; then pipeline/stage/make_track.py; then this again, it needs the numbers of the solids"""
import os, subprocess, sys
sys.dont_write_bytecode = True; HERE = os.path.dirname(os.path.abspath(__file__)); ROOT = os.path.join(HERE, "..", ".."); sys.path[:0] = [os.path.join(HERE, "assets"), os.path.join(HERE, "..", "lib")]
import numpy as np
from scipy.spatial import cKDTree
from pack import read_pack, write_pack, oct_encode, snorm
import route as R, terrain as T, solids

A = os.path.join(ROOT, "public", "assets"); raw = lambda n: os.path.join(T.SIM, f"{n}_raw.pack"); unit = lambda v: v / np.maximum(np.linalg.norm(v, axis=-1, keepdims=True), 1e-12)
def unpacked(src, name): p = raw(name); (os.path.exists(p) and name != "own_track") or subprocess.run(["node", os.path.join(HERE, "unpack.mjs"), src, p], check=True); return read_pack(p)
M, D = unpacked(os.path.join(A, "stage/props.pack"), "props"); FS = unpacked(os.path.join(A, "stage/track.pack"), "forest_track")[1]["solids"]; TYPE = M["pieceTypes"]; PIECES = D["pieces"].astype(float); NODE = 50.0; KINDS = ("opaque", "thin", "tape", "wire")
def oct_decode(e): e = np.maximum(e, -1.0); n = np.c_[e, 1 - np.abs(e).sum(1)]; t = np.maximum(-n[:, 2], 0); n[:, 0] += np.where(n[:, 0] >= 0, -t, t); n[:, 1] += np.where(n[:, 1] >= 0, -t, t); return unit(n)


# ---------------------------------------------------------------- the things of the first stage, piece by piece
PARTS = {}                                                                                  # piece -> [(kind, lod, V, N, T, sign, r, uv, q, mip, faces)] in the world of the first stage; WHERE: piece -> its s, d there
WHERE = {}; vb, wh, ib = D["vb"], D["wh"], D["ib"].astype(np.int64)
for node in M["nodes"]:
    for g in node["draws"]:
        I = ib[g["first"]:g["first"] + g["count"]].reshape(-1, 3); pi = (vb[:, 6:8].copy().view("<u2").reshape(-1) >> 6)[I[:, 0]]
        for k in np.unique(pi):
            u, inv = np.unique(I[pi == k], return_inverse=True); b = vb[u]; V = np.array(node["lo"]) + b[:, :6].copy().view("<u2").reshape(-1, 3) / 65535.0 * np.array(node["size"]); t = b[:, 12:16].copy().view("i1").reshape(-1, 4)
            PARTS.setdefault(int(k), []).append((g["kind"], g["lod"], V, oct_decode(b[:, 8:12].copy().view("<i2").reshape(-1, 2) / 32767.0), oct_decode(t[:, :2] / 127.0), t[:, 2], t[:, 3], b[:, 16:20], (b[:, 6:8].copy().view("<u2").reshape(-1) & 63), wh[u, 3], inv.reshape(-1, 3))); WHERE.setdefault(int(k), []).append(wh[u, :2])
WHERE = {k: np.median(np.concatenate(v), 0) / (20, 200) for k, v in WHERE.items()}
of = lambda kind: [k for k in sorted(WHERE) if k and TYPE[int(PIECES[k - 1, 4])] == kind]


def frame(k):
    """Axes of a piece in the first stage: across, forward, up (columns), and its foot."""
    q = PIECES[k - 1]; z = unit(q[6:9]); x = unit(q[9:12] - z * (q[9:12] @ z)); return np.stack([x, np.cross(z, x), z], 1), q[:3]


# ---------------------------------------------------------------- what is put up here
rng = np.random.default_rng(1984); THINGS = []; ground = lambda P: T.height(np.atleast_2d(P), *T.project(np.atleast_2d(P)))
def upright(s, d, look, lean=(0, 0)):
    c, q = np.cos(look), np.sin(look); a, b = lean; m = np.array([[c, q, 0], [-q, c, 0], [0, 0, 1]]) @ np.array([[1, 0, b], [0, 1, -a], [-b, a, 1]]); m, r = np.linalg.qr(m); m = m * np.sign(np.diag(r)); P = R.xy(np.array([float(s)]), np.array([float(d)]))[0]; return m, np.array([*P, ground(P)[0]])


def put(k, s, d, look, lean=.012, sink=0.0):
    """Piece k of the first stage upright at s, d; its front (-y) towards somebody who comes along the heading `look`."""
    m, foot = upright(s, d, look, rng.normal(0, lean, 2)); foot[2] -= sink; B, f0 = frame(k); W = m @ B.T; THINGS.append((k, [(p[0], p[1], (p[2] - f0) @ W.T + foot, p[3] @ W.T, p[4] @ W.T, *p[5:]) for p in PARTS[k]], foot, W @ PIECES[k - 1, 6:9], W @ PIECES[k - 1, 9:12]))


def chain(ks, P):
    """Posts with something between them (tape, wires): piece ks[i] goes from place P[i] to P[i + 1]; the last one stands alone."""
    z = ground(P); F = np.c_[P, z]
    for i, k in enumerate(ks):
        a0 = PIECES[k - 1, :3]; b0 = PIECES[k, :3] if i + 1 < len(F) else 2 * a0 - PIECES[k - 2, :3]; a, b = (F[i], F[i + 1]) if i + 1 < len(F) else (F[i], F[i] + (F[i] - F[i - 1])); e0, e = b0 - a0, b - a; l0, l = np.linalg.norm(e0[:2]), np.linalg.norm(e[:2]); u0, u = e0[:2] / l0, e[:2] / l; c, q = u0 @ u, u0[0] * u[1] - u0[1] * u[0]; W = np.array([[c, -q, 0], [q, c, 0], [0, 0, 1.0]]); parts = []
        for p in PARTS[k]:
            if i + 1 >= len(F) and p[0] in ("tape", "wire"): continue
            v = p[2] - a0; along = v[:, :2] @ u0 / l0; side = v[:, :2] @ np.array([-u0[1], u0[0]]); far = p[0] in ("tape", "wire"); w = np.empty_like(v)
            if far: w[:, :2] = a[:2] + along[:, None] * (e[:2]) + side[:, None] * np.array([-u[1], u[0]]); w[:, 2] = v[:, 2] - along * e0[2] + a[2] + along * e[2]
            else: w = v @ W.T + a
            parts.append((p[0], p[1], w, p[3] @ W.T, p[4] @ W.T, *p[5:]))
        THINGS.append((k, parts, F[i].copy(), W @ PIECES[k - 1, 6:9], W @ PIECES[k - 1, 9:12]))


head = lambda s: float(np.interp(s, R.S, R.HEAD)); near = lambda kind, s, d=None: min(of(kind), key=lambda k: abs(WHERE[k][0] - s) + (0 if d is None else 5 * abs(WHERE[k][1] - d)))
for s0, s, d in ((17, 17, 3.3), (17, 17, -3.3), (1402, 1402, 3.4), (1402, 1402, -3.4), (1500, 1500, 3.4), (1500, 1500, -3.4), (1603.4, 1603.4, 3.3)): put(near("sign", s0, d), s, d, head(s) + np.sign(d) * np.radians(6))
for side in (1, -1):                                                                        # tape on both sides of the last metres
    ks = [k for k in of("tape") if 1478 < WHERE[k][0] < 1502 and WHERE[k][1] * side > 0]; n = len(ks); s = 1479.6 + np.arange(n) * 5.2 + rng.uniform(-.2, .2, n); chain(ks, R.xy(s, side * (4.9 + rng.uniform(-.12, .12, n))))
boards, isl = of("board"), M["islands"]
# which of the arrow boards point to the left is seen from the island of the atlas that their front uses
def points(k):
    uv = np.concatenate([p[7].copy().view("<u2").reshape(-1, 2) / 65535.0 * M["atlas"] for p in PARTS[k]]); inside = lambda n: ((uv[:, 0] > isl[n][0] - 1) & (uv[:, 0] < isl[n][0] + isl[n][2] + 1) & (uv[:, 1] > isl[n][1] - 1) & (uv[:, 1] < isl[n][1] + isl[n][3] + 1)).sum(); return "left" if inside("board_left") > inside("board_right") else "right"
SIDE = {w: [k for k in boards if points(k) == w] for w in ("left", "right")}
for s, d, w, back in ((322, 3.5, "left", 24), (421, 3.45, "left", 17), (431, 3.45, "left", 17), (441, 3.45, "left", 17), (530, -3.45, "right", 17), (540, -3.45, "right", 17), (550, -3.45, "right", 17), (1090, 3.55, "left", 22), (1164, -3.55, "right", 22)): put(SIDE[w][int(s) % len(SIDE[w])], s, d, head(s - back))
poles, posts = of("pole"), of("post")                                                      # snow poles on the pass, both sides; further down only where the hill is; marker posts above the drops that have no wall
for i, s in enumerate(np.arange(9, 226, 13.5)):
    for d in (3.75, -3.75): put(poles[(i * 2 + (d > 0)) % len(poles)], s + rng.uniform(-1.2, 1.2) + (4 if d > 0 else 0), d + rng.uniform(-.2, .2), rng.uniform(0, 6.28), .035)
for i, s in enumerate(np.arange(238, 404, 19)): put(poles[(i + 60) % len(poles)], s + rng.uniform(-1.5, 1.5), 3.8 + rng.uniform(-.15, .15), rng.uniform(0, 6.28), .035)
for i, (s, d) in enumerate([(s, -3.45) for s in (260.5, 301, 307, 346.5, 374, 380, 560, 588, 594, 634, 655, 1108, 1113, 1118.5, 1162, 1198.5, 1205, 1211.5, 1266, 1303, 1309, 1315)] + [(s, 3.45) for s in (461, 467, 524, 543, 634, 655)] + [(s, -3.5) for s in np.arange(690, 1070, 27)]): put(posts[i % len(posts)], s, d, head(s) + rng.normal(0, .05), .03)
fence = of("fence"); runs = []                                                              # runs of the first stage: posts whose wires go on to the next one
for k in fence:
    if runs and k == runs[-1][-1] + 1 and np.linalg.norm(PIECES[k - 1, :2] - PIECES[k - 2, :2]) < 6: runs[-1].append(k)
    else: runs.append([k])
runs = [q for q in runs if len(q) > 5]; pick = [k for q in runs for k in q[:-1]]; n = 0
for s0, s1, d in ((664, 742, -4.75), (756, 838, -4.7), (996, 1068, 4.9)):
    s = np.arange(s0, s1, 2.9); ks = [pick[(n + i) % len(pick)] for i in range(len(s))]; n += len(s); chain(ks, R.xy(s, d + .12 * np.sin(s / 6.0) + rng.uniform(-.05, .05, len(s))))

# ---------------------------------------------------------------- solids, and their numbers in track.pack
rows = []
for k, _, foot, top, _ in THINGS: q = FS[int(PIECES[k - 1, 3])]; rows.append((foot[0], foot[1], q[2], foot[2] + top[2], solids.KIND[TYPE[int(PIECES[k - 1, 4])]]))
solids.save("props", rows); print(len(THINGS), "things:", {t: sum(1 for q in THINGS if TYPE[int(PIECES[q[0] - 1, 4])] == t) for t in TYPE if any(TYPE[int(PIECES[q[0] - 1, 4])] == t for q in THINGS)})
own = unpacked(os.path.join(A, os.environ.get("STAGE_DIR", "bealach"), "track.pack"), "own_track")[1]["solids"]; number = np.full(len(rows), -1)
for t in {r[4] for r in rows}:
    at = np.nonzero(own[:, 4] == t)[0]; i = [j for j, r in enumerate(rows) if r[4] == t]
    if len(at): dist, w = cKDTree(own[at, :2]).query([rows[j][:2] for j in i]); number[i] = np.where(dist < .02, at[w], -1)
if (number < 0).any() or len(set(number.tolist())) != len(rows): print((number < 0).sum(), "things are not in track.pack yet: run pipeline/stage/make_track.py, then this script again"); sys.exit(0)

# ---------------------------------------------------------------- the pack
groups, pieces = {}, []
for i, (k, parts, foot, top, across) in enumerate(THINGS):
    pieces.append((*foot, number[i], PIECES[k - 1, 4], PIECES[k - 1, 5], *top, *across))
    for kind, lod, V, N, TT, sign, r, uv, q, mip, F in parts:
        s, d = T.project(V[:, :2]); g = ground(V[:, :2]); a = np.zeros((len(V), 20), np.uint8); a[:, 6:8] = (((i + 1) << 6) | q).astype("<u2").view(np.uint8).reshape(-1, 2); a[:, 8:12] = snorm(oct_encode(N), 16).astype("<i2").view(np.uint8).reshape(-1, 4); a[:, 12:14] = snorm(oct_encode(TT), 8).view(np.uint8); a[:, 14] = sign.view(np.uint8); a[:, 15] = r.view(np.uint8); a[:, 16:20] = uv
        W = np.stack([np.round(s * 20), np.round(d * 200), np.round(np.clip(V[:, 2] - g, 0, 300) * 100), mip], 1).astype(np.int16); groups.setdefault((int(np.median(s) // NODE), kind, lod), []).append((V, a, W, F))
nodes, VB, WH, IB = [], [], [], []; nv = first = 0; tri = [0, 0]
for node in sorted({k[0] for k in groups}):
    P = np.concatenate([v for (n_, _, _), e in groups.items() if n_ == node for v, *_ in e]); lo = P.min(0) - .02; size = P.max(0) + .02 - lo; draws = []
    for kind in KINDS:
        for lod in (0, 1):
            e = groups.get((node, kind, lod))
            if not e: continue
            start = first
            for V, a, W, F in e: a[:, :6] = np.round((V - lo) / size * 65535).astype("<u2").view(np.uint8).reshape(-1, 6); VB.append(a); WH.append(W); IB.append(F.reshape(-1).astype(np.uint32) + nv); nv += len(a); first += F.size; tri[lod] += len(F)
            draws.append(dict(kind=kind, lod=lod, first=start, count=first - start))
    nodes.append(dict(name=f"s{int(node * NODE):04d}", parent=None, lo=lo.round(5).tolist(), size=size.round(5).tolist(), draws=draws))
meta = {**M, "nodes": nodes, "triangles": tri}; tmp = os.path.join(T.SIM, "props_new.pack"); out = os.path.join(A, os.environ.get("STAGE_DIR", "bealach"), "props.pack")
write_pack(tmp, meta, dict(vb=np.concatenate(VB), wh=np.concatenate(WH), ib=np.concatenate(IB), pieces=np.array(pieces, np.float32)), dict(vb="vertex", wh="vertex", ib="index", pieces="vertex")); subprocess.run(["node", os.path.join(HERE, "..", "lib", "squeeze.mjs"), tmp, out], check=True); os.remove(tmp); print(len(nodes), "nodes,", nv, "vertices, triangles", tri)
