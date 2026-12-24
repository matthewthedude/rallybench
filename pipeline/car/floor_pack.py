"""Underbody for the game, step 8: the files of the set `floor` (docs/ASSETS.md). Plain Python with numpy, scipy and Pillow (AVIF).

Reads mesh.npz, cut.npz, bake_*.exr, prt_*.exr, below.exr; writes into BUILD_DIR/floor/out: floor.raw.pack (squeeze it with pipeline/lib/squeeze.mjs), floor_base / nrm / orm / prt0...7.avif, and exterior_below.avif for the atlas of the outside.
    FILM_DIR=... BUILD_DIR=... python pipeline/car/floor_pack.py -- work=floor what=geo,base,nrm,orm,prt,below"""
import json, os, sys; sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from out_lib import *
from concurrent.futures import ThreadPoolExecutor
from scipy import ndimage as nd
from PIL import Image
from exr import read_exr
import pack as PK

o_ = args(what="geo,base,nrm,orm,prt,below", q=85, size=2048, prt=1024, speed=4, filter=2); S = int(o_["size"]); OUT = path("out"); os.makedirs(OUT, exist_ok=True); WHAT = o_["what"].split(",")
m = {k: v for k, v in np.load(path("mesh.npz")).items()}; names = [base_name(str(n)) for n in m["names"]]; V, N, uv, I0, I1, O0, O1 = (m[k] for k in ("V", "N", "uv", "I0", "I1", "O0", "O1")); V, N = V.astype(float), N.astype(float); N /= np.linalg.norm(N, axis=1, keepdims=True) + 1e-20
# lids that floor_cut.py found: as dark as those of floor_lod.py. They lie a hair behind the sheet they were made from, those of the cabin 4 mm, for the liners of the arches wave as much, and those of the end of its floor 40 mm: it is lower than the top of the silencer and would cut it in two. The game draws them in the level of the outside: so they never look out past its edges
if "geo" in WHAT:
    dark = uv[I0[np.nonzero(O0 == names.index("LID"))[0][0], 0]]; who = np.array([names.index("LID"), len(names), len(names) + 1]); names += ["LID_NOSE", "LID_TAIL", "OPEN"]; c = np.load(path("cut.npz")); I, O = [I0, I1], [O0, O1]; shade = np.zeros(len(V))
    for l in (0, 1):
        # what one sees from behind once the front is open gets a second side. It shares the light of the first one, less what the engine bay hides (shade: 0 all of it, 1 none)
        w, first, t = np.unique(I[l][c[f"open{l}"]][:, ::-1], return_index=True, return_inverse=True); shade = np.append(shade, 1 - np.clip(.7 * c[f"sky{l}"][:, ::-1].ravel()[first], 0, 1)); I[l] = np.vstack([I[l], t.reshape(-1, 3) + len(V)]).astype(np.int32); O[l] = np.append(O[l], [len(names) - 1] * (len(t.ravel()) // 3)); V, N, uv = np.vstack([V, V[w]]), np.vstack([N, -N[w]]), np.vstack([uv, uv[w]])
        q, t = np.unique(np.round(c[f"lid{l}"].reshape(-1, 3), 5), axis=0, return_inverse=True); t = t.reshape(-1, 3); g = np.cross(q[t[:, 1]] - q[t[:, 0]], q[t[:, 2]] - q[t[:, 0]]); n = np.zeros(q.shape); [np.add.at(n, t[:, k], g) for k in range(3)]; n /= np.linalg.norm(n, axis=1, keepdims=True) + 1e-20; deep = np.full(len(q), .0003); v = t[c[f"lid{l}_rooms"]].ravel(); deep[v] = np.where((q[v, 1] < -1.60) & (q[v, 2] < .34) & (n[v, 2] < -.9), .040, .004)
        I[l] = np.vstack([I[l], t + len(V)]).astype(np.int32); O[l] = np.append(O[l], who[c[f"lid{l}_leaves"]]); V, N, uv = np.vstack([V, q - n * deep[:, None]]), np.vstack([N, n]), np.vstack([uv, np.tile(dark, (len(q), 1))]).astype(uv.dtype); shade = np.append(shade, np.zeros(len(q)))
    (I0, I1), (O0, O1) = I, O
# once the rear bumper is off, the set `under` shows the same things from behind: these then make room for it
TAIL = ("TAIL_CEILING", "PIPE_TAIL", "BUMPER_BEAM", "BEAM_BRACKET", "TAIL_PANEL", "SILENCER", "SILENCER_RUBBER", "SILENCER_STRAP", "SHIELD_REAR", "BUMPER_LINER")


# ---------------------------------------------------------------- geometry
def tangents(T, n):
    """Tangent per vertex (direction of growing u along the surface) and handedness: cross(N, T) * h points to growing v (down in the picture)."""
    e1, e2 = V[T[:, 1]] - V[T[:, 0]], V[T[:, 2]] - V[T[:, 0]]; t = uv.astype(float); a, b = t[T[:, 1]] - t[T[:, 0]], t[T[:, 2]] - t[T[:, 0]]; sg = np.sign(a[:, 0] * b[:, 1] - a[:, 1] * b[:, 0])[:, None]; w = np.sqrt(np.linalg.norm(np.cross(e1, e2), axis=1))[:, None]
    tu = (e1 * b[:, 1:2] - e2 * a[:, 1:2]) * sg; tv = (e2 * a[:, 0:1] - e1 * b[:, 0:1]) * sg; tu = tu / np.maximum(np.linalg.norm(tu, axis=1, keepdims=True), 1e-20) * w; tv = tv / np.maximum(np.linalg.norm(tv, axis=1, keepdims=True), 1e-20) * w; A, B = np.zeros((n, 3)), np.zeros((n, 3))
    for k in range(3): np.add.at(A, T[:, k], tu); np.add.at(B, T[:, k], tv)
    A -= N * (A * N).sum(1, keepdims=True); l = np.linalg.norm(A, axis=1, keepdims=True); alt = np.cross(N, np.where(np.abs(N[:, 2:3]) < .9, (0, 0, 1), (1, 0, 0))); A = np.where(l > 1e-12, A / np.maximum(l, 1e-20), alt / np.maximum(np.linalg.norm(alt, axis=1, keepdims=True), 1e-20)); return A, np.where((np.cross(N, A) * B).sum(1) >= 0, 1, -1)


def oct_decode(q): z = 1 - np.abs(q).sum(1); s = np.where(q >= 0, 1.0, -1.0); xy = np.where(z[:, None] < 0, (1 - np.abs(q[:, ::-1])) * s, q); v = np.concatenate([xy, z[:, None]], 1); return v / np.linalg.norm(v, axis=1, keepdims=True)


def morton(c):
    c = c - c.min(0); q = (c / max(c.max(), 1e-9) * 1023).astype(np.uint64); o = np.zeros(len(c), np.uint64)
    for b in range(10):
        for a in range(3): o |= ((q[:, a] >> np.uint64(b)) & np.uint64(1)) << np.uint64(3 * b + a)
    return np.argsort(o, kind="stable")


def sst(a, b, x): t = np.clip((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t)


def bends(p):
    """How a crash bends the points, one byte for `cabin` in dent.wgsl: 6 bits = room in steps of 8 mm, as far as the bodywork beside them goes (cage() in hurt.py) or until they touch a tyre on its way up and round; above them 2 = like the skin, without creases."""
    d = np.full(len(p), 9.0)
    for x in (-.78, .78):
        for y, turns in ((1.23, (-.5, -.25, 0, .25, .5)), (-1.23, (0,))):
            for a in turns:
                for up in (0, .05, .1): q = p - (x, y, .325 + up); c, s = np.cos(a), np.sin(a); d = np.minimum(d, np.hypot(np.maximum(np.abs(q[:, 0] * c + q[:, 1] * s) - .102, 0), np.maximum(np.hypot(q[:, 1] * c - q[:, 0] * s, q[:, 2]) - .327, 0)))
    return np.clip(np.minimum(d - .012, .19 + .32 * np.maximum(sst(.80, 1.30, p[:, 1]), sst(-1.20, -1.55, p[:, 1]))) / .008, 1, 63).astype(int) + 128


def blows():
    """Blows of posts and walls against every side of the car, about as deep as they get: place, way, depth, radius of the obstacle. The last four draw in the corners, as src/damage/model.ts does it."""
    L = []
    for r in (.15, 2.0):
        for x in np.arange(-.8, .81, .2): L += [((x, 2.02), (0, -1), .62 - .21 * sst(.35, .75, abs(x)), r), ((x, -1.95), (0, 1), .48 - .22 * sst(.4, .8, abs(x)), r)]
        for y in np.arange(-1.7, 1.71, .2): L += [((s * .83, y), (-s, 0), .24, r) for s in (1, -1)]
    return L + [((s * .806, y), (-s * .8, -.6 * np.sign(y)), .3, .4) for s in (1, -1) for y in (1.832, -1.662)]


def pushed(p, room, at, n, depth, r):
    """How far a blow pushes the points along its way: press(), reach() and the end of it in src/damage/field.ts and dent.wgsl."""
    w = p[:, :2] - at; a = w @ n; b = np.abs(w[:, 0] * n[1] - w[:, 1] * n[0]); f = 1 - np.minimum(b / (.30 + .95 * depth + .35 * min(r, .6)), 1); T = np.maximum(depth * f * np.sqrt(np.sqrt(f)), np.where(b < r, depth - r + np.sqrt(np.maximum(r * r - b * b, 0)), 0)); wheel = sst(.42, .62, np.abs(p[:, 0])) * (1 - sst(.64, .84, p[:, 2])); S = (1.15 - .69 * wheel if n[1] < 0 else .75 - .45 * wheel) * n[1] ** 2 + .42 * n[0] ** 2
    l = np.where(T <= 0, 0, np.where(a <= 0, T - .85 * a * np.minimum(1, T / .03), T * np.maximum(1 - a / S, 0) ** 1.15)); return l * (1 + (l / room) ** 4) ** -.25


def finer(A, T, O, off):
    """Halves the edges whose middle would stand more than `off` beside the bent metal after one of the blows: a long triangle does not follow a dent and would come out of the bodywork. The two ends of an edge decide, so both sides of a seam are cut alike. A: place, normal, tangent, handedness, atlas, shade of the points."""
    room = lambda p: (bends(p) - 128) * .008; B = blows(); n0 = len(T)
    for r in range(8):
        e = np.sort(np.stack([T, np.roll(T, -1, 1)], 2), 2); u, inv = np.unique(e[..., 0].astype(np.int64).ravel() * (1 << 32) + e[..., 1].ravel(), return_inverse=True); a, b = u >> 32, u & 0xffffffff; k = np.nonzero(np.linalg.norm(A[0][a] - A[0][b], axis=1) > .03)[0]; p, q = A[0][a[k]], A[0][b[k]]; c = (p + q) / 2; R = room(p), room(q), room(c); x = np.zeros(len(k))
        for w in B: x = np.maximum(x, np.abs(pushed(c, R[2], *w) - (pushed(p, R[0], *w) + pushed(q, R[1], *w)) / 2))
        k = k[x > off]
        if not len(k): break
        new = np.full(len(u), -1); new[k] = len(A[0]) + np.arange(len(k)); a, b = a[k], b[k]; unit = lambda v: v / np.maximum(np.linalg.norm(v, axis=1, keepdims=True), 1e-20); A = [np.concatenate([x, f(x[a], x[b]).astype(x.dtype)]) for x, f in zip(A, (lambda x, y: (x + y) / 2, lambda x, y: unit(x + y), lambda x, y: unit(x + y), lambda x, y: x, lambda x, y: (x + y) / 2, lambda x, y: (x + y) / 2))]
        W = new[inv].reshape(-1, 3); cut = W >= 0; n = cut.sum(1); TT, src = [T[n == 0]], [np.nonzero(n == 0)[0]]; P = A[0]
        for m_ in (1, 2, 3):
            i = np.nonzero(n == m_)[0]
            if not len(i): continue
            # turned so that with one cut it is edge 0, with two the whole edge is edge 2
            s = np.zeros(len(i), int) if m_ == 3 else np.argmax(cut[i], 1) if m_ == 1 else (np.argmin(cut[i], 1) + 1) % 3; g = lambda M, j: M[i, (s + j) % 3]; t0, t1, t2, w0, w1, w2 = g(T, 0), g(T, 1), g(T, 2), g(W, 0), g(W, 1), g(W, 2)
            if m_ == 1: tri = [(t0, w0, t2), (w0, t1, t2)]
            elif m_ == 3: tri = [(t0, w0, w2), (w0, t1, w1), (w2, w1, t2), (w0, w1, w2)]
            else: short = np.linalg.norm(P[t0] - P[w1], axis=1) < np.linalg.norm(P[w0] - P[t2], axis=1); tri = [(w0, t1, w1), (t0, w0, np.where(short, w1, t2)), (np.where(short, t0, w0), w1, t2)]
            for q in tri: TT.append(np.stack(q, 1)); src.append(i)
        T, O = np.concatenate(TT), O[np.concatenate(src)]
    log("finer for the dents: triangles", n0, "->", len(T)); return A, T, O


FRONT = int(m["front"]); TAN, HAND = tangents(np.vstack([I0, I1]), len(V)); QN, QT = np.round(PK.oct_encode(N) * 32767).astype(np.int16), np.round(PK.oct_encode(TAN) * 127).astype(np.int8)      # second sides and the dark lids (floor_lod.py) come last and share the texels of the front
sc = json.load(open(path("scales.json"))) if os.path.exists(path("scales.json")) else {}


def geometry():
    T, draws, at = [], [], 0; tail = np.array([n in TAIL for n in names]); A = [V, N, TAN, HAND, uv, shade]
    for lod, (I, O) in enumerate(((I0, O0), (I1, O1))):
        A, I, O = finer(A, I, O, (.010, .018)[lod]); V_ = A[0]; c = V_[I].mean(1); back = tail[O] | (np.array([n.startswith("fast_") for n in names])[O] & (c[:, 1] < -1.44) & (c[:, 0] > .25))
        lid, nose, end, open_ = (np.array([n == x for n in names])[O] for x in ("LID", "LID_NOSE", "LID_TAIL", "OPEN")); back &= ~open_
        for name, k in (("floor", ~back & ~lid & ~nose & ~end & ~open_), ("floor_tail", back), ("floor_lid", lid), ("floor_lid_nose", nose), ("floor_lid_tail", end), ("floor_open", open_)): t = I[k]; t = t[morton(V_[t].mean(1))]; draws.append(dict(kind="floor", first=at * 3, count=len(t) * 3, lod=lod, name=name + ("_far" if lod else ""))); T.append(t); at += len(t)
    T = np.concatenate(T); used, first = np.unique(T.ravel(), return_index=True); used = used[np.argsort(first)]; new = np.full(len(A[0]), -1); new[used] = np.arange(len(used)); T = new[T].astype(np.uint32); p, n, t, hand, w, dim = (x[used] for x in A); lo, size = p.min(0), p.max(0) - p.min(0); r = lambda a: [round(float(x), 6) for x in a]
    vb = PK.interleave(np.column_stack([PK.unorm((p - lo) / size, 16), PK.unorm(dim, 16)]), np.round(PK.oct_encode(n) * 32767).astype(np.int16), np.round(PK.oct_encode(t) * 127).astype(np.int8), np.column_stack([hand * 127, bends(p)]).astype(np.int16).astype(np.int8), PK.unorm(w, 16)); cut = np.load(path("cut.npz")); over = [cut["over0"], cut["over1"]]
    meta = dict(set="floor", atlas=S, bare=True, **sc, over=[[0, len(over[0]) * 3], [len(over[0]) * 3, len(over[1]) * 3]], triangles=[sum(d["count"] // 3 for d in draws if d["lod"] == l) for l in (0, 1)], nodes=[dict(name="floor", parent=None, draws=draws, lo=r(lo), size=r(size), pivot=[0, 0, 0], axes=[[1, 0, 0], [0, 1, 0], [0, 0, 1]])],
        note="Underbody. bare: the light maps are baked without a ground under the car, the game works out what the ground hides. floor_tail makes room for the tail of `under` when the rear bumper is gone. floor_lid* close the slots of an empty car, _nose and _tail leave with bonnet and bumpers, the others stay for eyes below the floor only; they throw no shadow. floor_open: second side of what one sees from behind through the open front, there the fourth value of the place = share of the light that the engine bay takes away. cut_*: numbers of triangles in the index buffers of exterior, hurt and under that the underbody replaces. over: sheets of the engine bay in `under` that the underbody has too, drawn only for eyes above the floor (indices of points of `under`; first and count per level).")
    PK.write_pack(os.path.join(OUT, "floor.raw.pack"), meta, dict(vb=vb, ib=T.reshape(-1), over=np.concatenate(over).reshape(-1).astype(np.uint32), **{"cut_" + k: cut[k] for k in ("exterior", "hurt", "under")}), dict(vb="vertex", ib="index", over="index")); log("geometry", len(p), "vertices", vb.shape, "draws", {d["name"]: d["count"] // 3 for d in draws}, "extent", lo.round(3), (lo + size).round(3))


# ---------------------------------------------------------------- pictures
def srgb(x): x = np.clip(x, 0, 1); return np.where(x <= .0031308, x * 12.92, 1.055 * np.maximum(x, 1e-9) ** (1 / 2.4) - .055)


def save(name, a): p = os.path.join(OUT, name + ".avif"); Image.fromarray(np.round(np.clip(a, 0, 1) * 255).astype(np.uint8)).save(p, quality=int(o_["q"]), subsampling="4:4:4", speed=int(o_["speed"])); log(name, a.shape, round(os.path.getsize(p) / 1e6, 2), "MB")


def fill(a, ok, near=6):
    """Colours of the charts run on into the gaps: the nearest texel first, further away a smooth mean."""
    d, i = nd.distance_transform_edt(~ok, return_indices=True); b = a[i[0], i[1]]; far = d > near
    if not far.any(): return b
    c, w = np.where(far[..., None], 0, b).astype(np.float32), (~far).astype(np.float32)[..., None]; lv = []
    while c.shape[0] > 1: lv.append((c, w)); h = c.shape[0] // 2; c = c.reshape(h, 2, h, 2, -1).sum((1, 3)); w = w.reshape(h, 2, h, 2, 1).sum((1, 3)); c, w = np.where(w > 0, c / np.maximum(w, 1e-9), 0), np.minimum(w, 1)
    for c0, w0 in reversed(lv): c = np.repeat(np.repeat(c, 2, 0), 2, 1); c = np.where(w0 > 0, c0, c)
    return np.where(far[..., None], c, b)


def cover(size, grow):
    """Which triangle of level 0 lies on every texel: (triangle or -1, b1, b2). Texels just outside get the nearest edge."""
    t, b = np.full((size, size), -1, np.int32), np.zeros((size, size, 2), np.float32); o = np.r_[int(m["plate"]):FRONT, 0:int(m["plate"])]; P = uv[I0[o]] * size      # the plates of floor_lod.py first: they only count where there is no sheet
    for g in (grow, 0.0):
        for i, x, y, b1, b2 in raster(P, size, size, grow=g): t[y, x] = o[i]; b[y, x, 0] = b1; b[y, x, 1] = b2
    return t, b


def at(q, t, b): i = I0[t]; return q[i[:, 0]] * (1 - b[:, :1] - b[:, 1:]) + q[i[:, 1]] * b[:, :1] + q[i[:, 2]] * b[:, 1:]


if {"base", "nrm", "orm"} & set(WHAT): base = read_exr(path("bake_base.exr")); ok = base[..., 3] > .2
if "base" in WHAT: save("floor_base", srgb(fill(base[..., :3], ok)))
if "orm" in WHAT: a = read_exr(path("bake_orm.exr"))[..., :3].copy(); a[..., 0] = 0; save("floor_orm", fill(a, ok))
if "nrm" in WHAT:
    tri, bar = cover(S, 2.0); k = (tri >= 0) & ok; t, b = tri[k], bar[k]; g = at(oct_decode(QN / 32767.0), t, b); g /= np.linalg.norm(g, axis=1, keepdims=True); q = at(oct_decode(QT / 127.0), t, b); q -= g * (q * g).sum(1, keepdims=True); q /= np.linalg.norm(q, axis=1, keepdims=True) + 1e-20; w = np.cross(g, q) * HAND[I0[t, 0]][:, None]
    v = (read_exr(path("bake_nrm.exr"))[..., :3] * 2 - 1)[k]; l = np.linalg.norm(v, axis=1, keepdims=True); v = np.where(l > .2, v / np.maximum(l, 1e-9), g); x, y, z = (v * q).sum(1), (v * w).sum(1), (v * g).sum(1); bad = z < .12; f = np.where(bad, .992 / np.maximum(np.hypot(x, y), 1e-6), 1); r3 = np.zeros((S, S, 3), np.float32); r3[k] = np.stack([x * f * .5 + .5, y * f * .5 + .5, np.ones(len(x))], 1)
    log("normals against the mesh: mean angle", round(float(np.degrees(np.arccos(np.clip(z, -1, 1))).mean()), 2), "deg, turned away", round(float(bad.mean()), 5))
    # hollows: what the coarser light maps do not know
    ao = np.clip(read_exr(path("bake_ao.exr"))[..., 0], 0, 1); ao = np.where(ok, fill(ao[..., None], ao > 0, 99)[..., 0], 0); p = int(o_["prt"]); f = S // p; s = lambda x: x.reshape(p, f, p, f).sum((1, 3)); lo = s(ao) / np.maximum(s(ok.astype(np.float32)), 1); lo = nd.zoom(lo, f, order=1, grid_mode=True, mode="nearest"); r3[..., 2] = np.clip(ao / np.maximum(lo, .05), 0, 1); save("floor_nrm", fill(r3, k))


# ---------------------------------------------------------------- light
def smooth(a, ok, P, G, rounds):
    """Noise of the light maps: mean over neighbours on the same surface (position and normal weigh). a (h, w, 3)."""
    for r in range(rounds):
        s = 1 << r; acc, ws = a * 1.0, np.ones(a.shape[:2] + (1,), np.float32)
        for dy in (-1, 0, 1):
            for dx in (-1, 0, 1):
                if not dx and not dy: continue
                sh = lambda x: np.roll(x, (dy * s, dx * s), (0, 1)); q = sh(P) - P; w = np.exp(-(q * q).sum(-1) / (2 * (.0034 * s) ** 2)) * np.clip((sh(G) * G).sum(-1), 0, 1) ** 24 * (ok & sh(ok)); w = w[..., None].astype(np.float32); acc += sh(a) * w; ws += w
        a = acc / ws
    return a


if "prt" in WHAT:
    p = int(o_["prt"]); t, b = cover(p, 1.5); k = t >= 0; Pm, Gm = np.zeros((p, p, 3), np.float32), np.zeros((p, p, 3), np.float32); Pm[k] = at(V, t[k], b[k]); Gm[k] = at(N, t[k], b[k]); Gm /= np.linalg.norm(Gm, axis=-1, keepdims=True) + 1e-9; Pm[~k] = 99
    def one(i): a = read_exr(path(f"prt_{i}.exr")); good = (a[..., 3] > .5) & k; return smooth(a[..., :3].astype(np.float32), good, Pm, Gm, int(o_["filter"])), good
    with ThreadPoolExecutor(4) as ex: R = list(ex.map(one, range(9)))
    w, good = R.pop(); s = sum(r[0].sum(-1) for r in R); log("sum of the lobes against the white world: mean", round(float(s[good].mean() / w[..., 0][good].mean()), 4), "rms of the difference", round(float(np.sqrt(((s - w[..., 0])[good] ** 2).mean())), 4))
    sc["prtScale"] = [round(float(np.percentile(R[i // 3][0][R[i // 3][1]][:, i % 3], 99.99)) * 1.02 + 1e-4, 5) for i in range(24)]; json.dump(sc, open(path("scales.json"), "w"))
    def two(i): a, good = R[i]; save(f"floor_prt{i}", np.sqrt(np.clip(fill(a, good, 4) / np.array(sc["prtScale"][i * 3:i * 3 + 3]), 0, 1)))
    with ThreadPoolExecutor(4) as ex: list(ex.map(two, range(8)))
if "below" in WHAT: a = read_exr(path("below.exr")); save("exterior_below", np.sqrt(np.clip(fill(a[..., :3], a[..., 3] > .5, 4), 0, 1)))
if "geo" in WHAT: geometry()
