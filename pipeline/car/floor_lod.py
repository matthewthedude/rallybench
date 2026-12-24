"""Underbody for the game, step 4: levels 0 and 1 from the thinned full mesh with its atlas coordinates, in the way of out_lod.py. Plain Python with numpy and scipy.

    step=prepare (writes lod_in.pack), then node pipeline/car/out_lod.mjs lod_in.pack lod_out.pack, then step=finish (writes mesh.npz)
    FILM_DIR=... BUILD_DIR=... python pipeline/car/floor_lod.py -- work=floor step=prepare"""
import collections, os, re, sys; sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from out_lib import *
import out_lod as L
from pack import read_pack
from scipy.spatial import cKDTree

# allowed error in millimetres: level 0, level 1
ERR = [(r"PAN|LEG$|RAIL_REAR", .8, 6), (r"LEG_FRONT|SUBFRAME|BUMPER_BEAM|TAIL_PANEL|GEARBOX_BEAM", .6, 5), (r"SUMP_GUARD|NOSE_TRAY|GUARD_|TANK", .9, 6), (r"SKID", .5, 4), (r"SHIELD|TAIL_CEILING|SUMP$|BAY_DARK", 2.0, 9), (r"BUMPER_LINER|ARCH_BACK|ARCH_BOX|SILL_END", 1.0, 6), (r"TRANSAXLE|FINAL_DRIVE", 1.1, 7), (r"PIPE_FRONT|PIPE_TAIL|PROPSHAFT|RESONATOR|SILENCER$|FLEX", .5, 4), (r"fast_", .55, 9), (r"FUEL_LINE|BRAKE_LINE|HANDBRAKE|BATTERY|CLUTCH_PIPE|FUEL_HOSE|SHIFT_ROD", .5, 4)]


# dark plates above everything, against the light that would fall through slots and gaps of an empty car: x, y from, y to, z
def down(x0, x1, y0, y1, z): return [(x0, y0, z), (x0, y1, z), (x1, y1, z), (x1, y0, z)]
def side(s, x, y0, y1, z0, z1): return [(s * x, y0, z0), (s * x, y0, z1), (s * x, y1, z1), (s * x, y1, z0)][::s]
LIDS = [down(-.785, .785, -.836, .833, .445), down(-.458, .458, .800, 1.760, .470)] + [q for s in (1, -1) for q in (down(s * .585 - .085, s * .585 + .085, -1.320, -1.165, .7640), side(s, .4660, .790, .935, .236, .474), down(s * .4592 - .0073, s * .4592 + .0073, .795, .935, .471), down(s * .530 - .075, s * .530 + .075, 1.668, 1.800, .470), down(s * .420 - .036, s * .420 + .036, -1.612, -1.470, .450), down(s * .451 - .019, s * .451 + .019, -1.650, -1.605, .516))]


def tip(k):
    """The end of the exhaust from inside. The tube of the outside has no inner wall, one saw the road through it: a black one behind its edge, closed 8 cm in, and a ring where the thinner pipe comes in from the front. Corners, normals, triangles."""
    a = np.linspace(0, 2 * np.pi, k, endpoint=False); V, N, T = [], [], []; at = lambda y: (.4132 - .0114 * (y + 1.857), .3119 + .0229 * (y + 1.857)); out = np.stack([np.cos(a), -.0229 * np.sin(a), np.sin(a)], 1)
    def ring(y, r, n): x, z = at(y); V.append(np.array([x, y, z]) + out * r); N.append(np.broadcast_to(n, (k, 3))); return sum(len(v) for v in V) - k
    def band(p, q): j = np.arange(k); i = (j + 1) % k; T.append(np.concatenate([np.stack([p + j, q + j, p + i], 1), np.stack([p + i, q + j, q + i], 1)]))
    wall = [ring(y, r, -out) for y, r in ((-1.8545, .0345), (-1.8500, .0331), (-1.7715, .0327))]; [band(p, q) for p, q in zip(wall, wall[1:])]; e = ring(-1.7715, .0327, (0, -1, 0)); T.append(np.array([(e, e + j, e + j + 1) for j in range(1, k - 1)])); band(ring(-1.7472, .0360, (0, 1, 0)), ring(-1.7472, .0275, (0, 1, 0)))
    return np.concatenate(V), np.concatenate(N), face(np.concatenate(V), np.concatenate(N), np.concatenate(T))


def muffler(k):
    """The rear end of the silencer behind its pipe, .4 mm deeper and up to .81 of its size (floor_rear.py)."""
    a = np.linspace(0, 2 * np.pi, k, endpoint=False); q = np.stack([np.sign(np.cos(a)) * np.abs(np.cos(a)) ** .8 * .0860, np.sign(np.sin(a)) * np.abs(np.sin(a)) ** .8 * .0485], 1); V = np.column_stack([.392 + q[:, 0] * .81, np.full(k, -1.6504), .3085 + q[:, 1] * .81]); N = np.tile((0., -1, 0), (k, 1)); return V, N, face(V, N, np.array([(0, j, j + 1) for j in range(1, k - 1)]))


def outlet(k):
    """The pipe from there into the tip, .7 mm thinner."""
    a = np.linspace(0, 2 * np.pi, k, endpoint=False); n = np.stack([np.cos(a), 0 * a, np.sin(a)], 1); V = np.concatenate([np.array(p) + n * .0293 for p in ((.4107, -1.6500, .3144), (.4110, -1.6700, .3151), (.4115, -1.7000, .3157), (.4120, -1.7350, .3153), (.4125, -1.7690, .3143))]); N = np.tile(n, (5, 1)); j = np.arange(k); i = (j + 1) % k
    return V, N, face(V, N, np.concatenate([np.concatenate([np.stack([m + j, m + k + j, m + i], 1), np.stack([m + i, m + k + j, m + k + i], 1)]) for m in range(0, 4 * k, k)]))


def face(V, N, T): g = np.cross(V[T[:, 1]] - V[T[:, 0]], V[T[:, 2]] - V[T[:, 0]]); return np.where(((g * N[T].sum(1)).sum(1) < 0)[:, None], T[:, ::-1], T)


def caps():
    """Plugs, rivets and washers are only painted onto the sheet below them. Where one sits over a hole there is no sheet: a small plate carries its picture. Returns middle, two directions, normal, middle and both directions in the atlas, object."""
    z = np.load(path("charts.npz")); uvt = np.load(path("atlas.npz"))["uv"]; P = z["V"][z["T"]].astype(float); role, obj, lift, chart = z["role"], z["obj"], z["lift"], z["chart"]; b = role == 0; B, N = P[b], np.cross(P[b][:, 1] - P[b][:, 0], P[b][:, 2] - P[b][:, 0]); N /= np.linalg.norm(N, axis=1, keepdims=True) + 1e-20
    far = np.linalg.norm(B - B.mean(1)[:, None], axis=2).max(1); big = far > .02; tree, wide = cKDTree(B.mean(1)[~big]), np.nonzero(big)[0]; small = np.nonzero(~big)[0]; out, off = [], []; ids = np.array([i for i in np.unique(obj[role == 1]) if not re.search("WELD|SEAM", str(z["names"][i]))]); mid = np.array([P[(obj == i) & (role == 1)].reshape(-1, 3).mean(0) for i in ids]); done = np.zeros(len(ids), bool)
    for a in range(len(ids)):
        if done[a]: continue
        q = np.nonzero(np.linalg.norm(mid - mid[a], axis=1) < .006)[0]; done[q] = True; k = np.isin(obj, ids[q]) & (role == 1); p = P[k].reshape(-1, 3); c = p.mean(0); n = np.cross(P[k][:, 1] - P[k][:, 0], P[k][:, 2] - P[k][:, 0]).sum(0); n /= np.linalg.norm(n) + 1e-30; e = np.cross(n, (0, 1, 0) if abs(n[1]) < .9 else (1, 0, 0)); e /= np.linalg.norm(e); g = np.cross(n, e); r = np.linalg.norm((p - c) - np.outer((p - c) @ n, n), axis=1).max(); at = float(np.median(P[k].mean(1) @ n - lift[k]))
        # its place in the atlas, from the widest of the parts at this place. If that one lies across a border of two charts, the chart with the larger share counts: a plane through both would run across the whole atlas
        s = np.nonzero((obj == ids[q[np.argmax([np.ptp(P[(obj == ids[j]) & (role == 1)].reshape(-1, 3), 0).max() for j in q])]]) & (role == 1))[0]; s = s[chart[s] == np.bincount(chart[s], tri_area(P[s])).argmax()]; x = P[s].reshape(-1, 3) - c; x = np.column_stack([x @ e, x @ g, np.ones(len(x))]); y = uvt[s].reshape(-1, 2); f = np.linalg.lstsq(x, y, rcond=1e-6)[0]; off.append(float(np.abs(x @ f - y).max()))
        near = np.concatenate([small[tree.query_ball_point(c, .035)], wide[np.linalg.norm(B[wide].mean(1) - c, axis=1) < far[wide] + .01]]); t = B[near] - c; hit = 0
        for w in ((0, 0), (.3, 0), (-.3, 0), (0, .3), (0, -.3)):                          # is there sheet under its middle?
            s = np.stack([t @ e - w[0] * r, t @ g - w[1] * r], -1); d = lambda i, j: s[:, i, 0] * s[:, j, 1] - s[:, i, 1] * s[:, j, 0]; m = np.stack([d(0, 1), d(1, 2), d(2, 0)], 1); hit += bool((((m >= 0).all(1) | (m <= 0).all(1)) & (np.abs(m.sum(1)) > 1e-12) & (np.abs(t.mean(1) @ n + c @ n - at) < .004) & (np.abs(N[near] @ n) > .5)).any())
        if hit < 5: out.append((c + n * (at - c @ n + .0002), e * r * 1.03, g * r * 1.03, n, f[2], f[0] * r * 1.03, f[1] * r * 1.03, ids[q[0]])); off[-1] = -off[-1]
    w = np.array([np.hypot(np.linalg.norm(o[5]), np.linalg.norm(o[6])) / np.hypot(np.linalg.norm(o[1]), np.linalg.norm(o[2])) for o in out]) * 2048; log("holes under painted parts", len(out), collections.Counter(base_name(str(z["names"][o[-1]])) for o in out).most_common(), "texels per metre", np.round([w.min(), np.median(w), w.max()]), "largest error of their place", round(-min(off) * 2048, 1), "texels"); return out


def discs(C, k, at):
    a = np.linspace(0, 2 * np.pi, k, endpoint=False); V, N, uv, ob, I = [], [], [], [], []
    for c, e, g, n, u, ue, ug, i in C: V.append(c + np.outer(np.cos(a), e) + np.outer(np.sin(a), g)); N.append(np.tile(n, (k, 1))); uv.append(u + np.outer(np.cos(a), ue) + np.outer(np.sin(a), ug)); ob += [i] * k; t = np.array([(0, j, j + 1) for j in range(1, k - 1)]) + at; I.append(t if np.cross(e, g) @ n > 0 else t[:, ::-1]); at += k
    return tuple(np.concatenate(x) for x in (V, N, uv)) + (np.array(ob), np.concatenate(I), np.repeat([c[-1] for c in C], k - 2))


def finish():
    h, s = read_pack(path("lod_in.pack")); _, a = read_pack(path("lod_out.pack")); z = np.load(path("charts.npz")); names, nodes = h["names"], h["nodes"]; ids = np.array([g["id"] for g in h["groups"]]); T = [a["lod%d" % l].reshape(-1, 3) for l in (0, 1)]; O = [np.repeat(ids, a["count%d" % l] // 3) for l in (0, 1)]; G, ok = L.smooth_normals(4096); src, NN, I = [], [], []
    for l in T:
        v, nn, t = L.fit(s["nrm"].astype(float), s["uv"], l, s["vid"], G, ok, len(src) == 1); I.append((t + sum(len(q) for q in src)).astype(np.int32)); src.append(v); NN.append(nn)
        if len(src) == 1: G, ok = L.picture(nn, s["uv"][v], t, 4096)
    u = np.concatenate(src); V, N, uv, ob = s["pos"][u], np.concatenate(NN).astype(np.float32), s["uv"][u], s["obj"][u]
    C = caps(); FRONT, PLATE = 0, len(I[0])
    for l, k in ((0, 12), (1, 6)):
        v, n_, u_, o, t, j = discs(C, k, len(V)); V, N, uv, ob = np.vstack([V, v]), np.vstack([N, n_]), np.vstack([uv, u_]), np.append(ob, o); I[l] = np.vstack([I[l], t]).astype(np.int32); O[l] = np.append(O[l], j); FRONT = FRONT or len(I[0])
    for l in (0, 1):                                                                    # open sections show their inner side too
        q = z["back"][O[l]] > 0; w, iv = np.unique(I[l][q], return_inverse=True); I[l] = np.vstack([I[l], iv.reshape(-1, 3)[:, ::-1] + len(V)]).astype(np.int32); O[l] = np.append(O[l], O[l][q]); V = np.vstack([V, V[w] - N[w] * .0006]); N = np.vstack([N, -N[w]]); uv = np.vstack([uv, uv[w]]); ob = np.append(ob, ob[w])
    k = np.array([base_name(n) == "BAY_DARK" for n in names]); q = np.nonzero(k[z["obj"]] & (z["role"] == 0))[0]; d = np.load(path("atlas.npz"))["uv"][q]; e, f = d[:, 1] - d[:, 0], d[:, 2] - d[:, 0]; dark = d[np.argmax(np.abs(e[:, 0] * f[:, 1] - e[:, 1] * f[:, 0]))].mean(0); names = names + ["LID"]; nodes = list(nodes) + ["body"]
    for c in np.array(LIDS):
        t = np.array([(0, 1, 2), (0, 2, 3)]) + len(V); n_ = np.cross(c[1] - c[0], c[2] - c[0]); V = np.vstack([V, c]); N = np.vstack([N, np.tile(n_ / np.linalg.norm(n_), (4, 1))]); uv = np.vstack([uv, np.tile(dark, (4, 1))]); ob = np.append(ob, [len(names) - 1] * 4)
        for l in (0, 1): I[l] = np.vstack([I[l], t]).astype(np.int32); O[l] = np.append(O[l], [len(names) - 1] * 2)
    # The end of the exhaust. What it hides from most sides was taken away with the rest that nobody sees, but through the cut-out of the bumper one saw the ragged holes: a second sheet close behind, in the colour of the one around them
    names, nodes = names + ["PIPE_MOUTH"], nodes + ["body"]; own = {b: next(i for i, n in enumerate(names) if base_name(n) == b) for b in ("SILENCER", "PIPE_TAIL")}; tone = {}
    for b, at, way in (("SILENCER", (.4107, -1.6515, .352), (0, -1, 0)), ("PIPE_TAIL", (.4090, -1.7050, .3450), (0, 0, 1))):
        g = I[0][O[0] == own[b]]; m = V[g].mean(1); n_ = np.cross(V[g[:, 1]] - V[g[:, 0]], V[g[:, 2]] - V[g[:, 0]]); n_ /= np.linalg.norm(n_, axis=1, keepdims=True) + 1e-20; d = np.linalg.norm(m - at, axis=1) + .1 * (1 - n_ @ np.array(way, float)); q = np.argmin(d); tone[b] = uv[g[q]].mean(0); log("colour for the holes of", b, "from", m[q].round(3), "normal", n_[q].round(2))
    for l, k in enumerate((36, 16)):
        for (v, n_, t), w, i in ((tip(k), dark, len(names) - 1), (muffler(k), tone["SILENCER"], own["SILENCER"]), (outlet(k), tone["PIPE_TAIL"], own["PIPE_TAIL"])): I[l] = np.vstack([I[l], t + len(V)]).astype(np.int32); O[l] = np.append(O[l], [i] * len(t)); V, N, uv, ob = np.vstack([V, v]), np.vstack([N, n_]), np.vstack([uv, np.tile(w, (len(v), 1))]), np.append(ob, [i] * len(v))
    V, N, uv = (a.astype(np.float32) for a in (V, N, uv)); np.savez(path("mesh.npz"), V=V, N=N, uv=uv, obj=ob, front=FRONT, plate=PLATE, I0=I[0], I1=I[1], O0=O[0], O1=O[1], hero=np.zeros(len(I[0]), bool), names=np.array(names), nodes=np.array(nodes))
    for l in (0, 1): c = collections.Counter(); [c.update({base_name(names[i]): int(n)}) for i, n in enumerate(np.bincount(O[l], minlength=len(names))) if n]; log("level", l, len(I[l]), "triangles", len(np.unique(I[l])), "vertices", c.most_common(26))


if __name__ == "__main__": o_ = args(step="prepare"); L.prepare(ERR) if o_["step"] == "prepare" else finish()
