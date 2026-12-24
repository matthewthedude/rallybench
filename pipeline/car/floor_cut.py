"""Underbody for the game, step 7: what the finished car has to lose for it, and what is still open then. Writes cut.npz: numbers of triangles in the index buffers of three packs, and lids.

exterior: the rough parts of the film (OLD in floor_mesh.py), both levels
hurt:     the same parts in the triangles of the damaged car
under:    undersides of the engine bay that would hang out below the new underbody once the bonnet is open
over:     pieces of the engine bay that stand where the underbody has its own (corners: numbers of points in under.pack). They are cut out of `under` too, the game draws them for eyes above the floor of the car only
open:     triangles of the underbody that one sees from behind, from above, once bonnet and front bumper are off (numbers in I0 and I1 of mesh.npz), and how much of the sky each of their corners has then
lid:      triangles that close the car against looks from below (corners, and what they leave with: 0 nothing, 1 front bumper or bonnet, 2 rear bumper). Sheets have no back in the game: where one can see one from its back through a gap, and nothing behind it, there would be sky
Reads the packs of the game with plain arrays (pipeline/lib/plain.mjs) from game=<folder>, mesh.npz of the outside from car=<folder> and mesh.npz of the underbody.
    blender -b --python pipeline/car/floor_cut.py -- work=floor game=C:/... car=C:/..."""
import os, subprocess, sys; sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from out_lib import *
import bpy
from mathutils import Vector
from mathutils.bvhtree import BVHTree
from mathutils.kdtree import KDTree
from pack import read_pack
from floor_mesh import OLD

o_ = args(game="", car="", rays=64, pitch=.018, helpers=12, lines=2.0, part=0)
# the search for open ways takes minutes of a processor: this script starts itself some more times for it and goes on meanwhile
helpers = [] if o_["part"] else [subprocess.Popen([bpy.app.binary_path, "-b", "--factory-startup", "--python-exit-code", "1", "--python", os.path.abspath(__file__), "--", *sys.argv[sys.argv.index("--") + 1:], f"part={i + 1}"], stdout=subprocess.DEVNULL) for i in range(o_["helpers"])]


def points(meta, a, lod):
    """Places of all points in car space, the triangles of one level and their numbers."""
    q = a["vb"].reshape(-1, 20)[:, :6].copy().view("<u2").reshape(-1, 3).astype(float); ib = a["ib"].reshape(-1, 3).astype(np.int64); P = np.zeros((len(q), 3)); who, draw = [], []
    for n in meta["nodes"]:
        for x in n["draws"]:
            if (x.get("lod") or 0) != lod or x["kind"] != "opaque": continue
            t = np.arange(x["first"] // 3, (x["first"] + x["count"]) // 3); v = np.unique(ib[t]); P[v] = np.array(n["lo"]) + np.array(n["size"]) * q[v] / 65535; who.append(t); draw += [x["name"]] * len(t)
    who = np.concatenate(who); return P, ib[who], who, np.array(draw)


raw = {n: read_pack(os.path.join(o_["game"], n + ".raw.pack")) for n in ("exterior", "hurt", "under")}; c = dict(np.load(os.path.join(o_["car"], "mesh.npz"))); old = np.array([base_name(str(n)) in OLD for n in c["names"]]); cut, sheets = {}, None
def cage(P, T):
    """Strips of the old exhaust that go on forward from the inside of its tip: they would stand around the new pipe like a cage (the inside of the tip is made in floor_lod.py)."""
    p = P[T]; y = p[..., 1]; r = np.hypot(p[..., 0] - .4132 + .0114 * (y + 1.857), p[..., 2] - .3119 - .0229 * (y + 1.857)); g = np.cross(p[:, 1] - p[:, 0], p[:, 2] - p[:, 0]); return (r < .0358).all(1) & (y > -1.8545).all(1) & (y < -1.70).all(1) & (y.max(1) > -1.8495) & (np.abs(g[:, 1]) < .3 * np.linalg.norm(g, axis=1))


# the outside: triangles are known by their middles
gone, flag = [], np.zeros(len(raw["exterior"][1]["vb"]), bool)
for lod in (0, 1):
    P, T, who, _ = points(*raw["exterior"], lod); is_old = old[c[f"O{lod}"]]; m = c["V"][c[f"I{lod}"][is_old]].mean(1); tree = KDTree(len(m)); [tree.insert(p, i) for i, p in enumerate(m.tolist())]; tree.balance(); mid = P[T].mean(1); k = np.zeros(len(T), bool); low = np.nonzero(mid[:, 2] < .6)[0]; k[low] = [tree.find(p)[2] < 3e-4 for p in mid[low].tolist()]
    flag[T[k].ravel()] = True; bars = cage(P, T); gone.append(who[k | bars]); log("level", lod, int(k.sum()), "old triangles of", len(m), "- others that use their points", int(flag[T[~k]].any(1).sum()), "and strips in the end of the exhaust", int((bars & ~k).sum())); assert k.sum() > .98 * len(m)
    if lod == 0: sheets = P, T[~(k | bars)]
cut["exterior"] = np.sort(np.concatenate(gone))
# the damaged car has the same points, then some more, then the middles of edges
h = raw["hurt"][1]; f = np.concatenate([flag, np.zeros(raw["hurt"][0]["base"] - len(flag) if raw["hurt"][0]["base"] > len(flag) else h["extra"].size // 20, bool)]); n0 = len(f); f = np.concatenate([f, np.zeros(len(h["mid"]), bool)])
box = next(n for n in raw["exterior"][0]["nodes"] if n["name"] == "body"); at = lambda v: np.array(box["lo"]) + np.array(box["size"]) * v.reshape(-1, 20)[:, :6].copy().view("<u2").reshape(-1, 3) / 65535; Q = np.zeros((len(f), 3)); Q[:n0] = np.vstack([at(raw["exterior"][1]["vb"]), at(h["extra"])])[:n0]
for i, (a, b) in enumerate(h["mid"].tolist()): f[n0 + i] = f[a] and f[b]; Q[n0 + i] = (Q[a] + Q[b]) / 2
hT = h["ib"].reshape(-1, 3).astype(np.int64); cut["hurt"] = np.nonzero(f[hT].all(1) | cage(Q, hT))[0]; log("strips in the end of the damaged exhaust", int((cage(Q, hT) & ~f[hT].all(1)).sum())); log("damaged car: points", len(f), "parts", h["part"].size, "triangles", len(cut["hurt"])); assert len(f) == h["part"].size
z = dict(np.load(path("mesh.npz")))


def solid(name, lod, leave=()):
    """Corners of all triangles of a pack that are drawn and cannot be looked through, and the part they belong to (numbers of hurt.pack; -1: wheels, arms and flaps, which move)."""
    meta, a = raw[name] if name in raw else read_pack(os.path.join(o_["game"], name + ".raw.pack")); q = a["vb"].reshape(-1, 20)[:, :6].copy().view("<u2").reshape(-1, 3) / 65535; ib = a["ib"].reshape(-1, 3); C, of = [], []
    for n in meta["nodes"]:
        for x in n["draws"]:
            if x["kind"] in ("glass", "print", "visor") or (x.get("lod") or 0) != (lod if any((y.get("lod") or 0) == lod for y in n["draws"]) else 0): continue
            t = np.arange(x["first"] // 3, (x["first"] + x["count"]) // 3); t = t[~np.isin(t, leave)]; C.append((np.array(n["lo"]) + np.array(n["size"]) * q)[ib[t]]); of.append(np.full(len(t), -1) if n["name"] != "body" else h["part"][ib[t, 0]].astype(int) if name == "exterior" else np.zeros(len(t), int))
    C, of = np.concatenate(C), np.concatenate(of); g = np.cross(C[:, 1] - C[:, 0], C[:, 2] - C[:, 0]); l = np.linalg.norm(g, axis=1); ok = l > 1e-10; return C[ok], of[ok], g[ok] / l[ok, None]


tree_of = lambda C: BVHTree.FromPolygons(C.reshape(-1, 3).tolist(), np.arange(3 * len(C)).reshape(-1, 3).tolist(), epsilon=0)


def looks(turn):
    """Rays from below through the whole car, out of 91 directions: start, direction."""
    s = float(o_["pitch"])
    for up in (85, 70, 55, 40, 27, 15, 6):
        for a in range(1 if up == 85 else 15):
            e, a = math.radians(up), math.radians(a * 24 + turn); d = Vector((-math.sin(a) * math.cos(e), -math.cos(a) * math.cos(e), math.sin(e))); r = Vector((math.cos(a), -math.sin(a), 0)); u = r.cross(d); o = Vector((0, .05, .35)) - 5 * d
            for y in np.arange(-1.5, 1.5, s):
                for x in np.arange(-2.2, 2.2, s): yield o + r * x + u * y, d


def meet(tree, g, p, d, backs=None):
    """Place and number of the first sheet that turns its front to a ray (None: there is none). Those that it met from behind until then go into backs."""
    while True:
        q, _, k, _ = tree.ray_cast(p, d)
        if q is None or g[k][0] * d.x + g[k][1] * d.y + g[k][2] * d.z < 0: return q, k
        if backs is not None: backs.append((q, k))
        p = q + d * 1e-4


def lines(seed):
    """Random ways from below through the lowest half metre of the car: start, direction. A way along the whole underbody threads one narrow gap after the other: out of 91 directions one misses it, a camera does not."""
    rng = np.random.default_rng(seed)
    for _ in range(int(o_["lines"] * 10)):
        n = 100000; up, a = rng.uniform(-.03, 1, n), rng.uniform(0, 2 * np.pi, n); c = np.sqrt(1 - up * up); d = np.stack([c * np.sin(a), c * np.cos(a), up], 1); p = rng.uniform((-.92, -1.95, .08), (.92, 2.10, .60), (n, 3)) - 6 * d
        for q, w in zip(p.tolist(), d.tolist()): yield Vector(q), Vector(w)


def open_ways(floor, outside, seed):
    """Where ways from below through the whole car meet nothing but backs: place and normal of the first sheet that stays where it is."""
    own = z["V"][z[f"I{floor}"]].astype(float); g = np.cross(own[:, 1] - own[:, 0], own[:, 2] - own[:, 0]); C, of, n = map(np.concatenate, zip((own, np.full(len(own), -1), g), solid("exterior", outside, cut["exterior"]), solid("cabin", 1))); tree = tree_of(C); found = []; g, of = n.tolist(), of.tolist()
    for p, d in lines(seed):
        backs = []; q, _ = meet(tree, g, p, d, backs); first = next((b for b in backs if of[b[1]] >= 0), None)
        if q is None and first: found.append((*first[0], *g[first[1]]))
    return np.array(found, np.float32).reshape(-1, 6)


LEVELS = ((0, 0), (1, 0), (1, 1))                                                                                                   # of the underbody, of the outside
if o_["part"]: np.savez(path(f"ways{o_['part']}.npz"), **{f"{a}{b}": open_ways(a, b, [o_["part"], a, b]) for a, b in LEVELS}); sys.exit()


# what lies under the bodywork: seen from below past everything else?
P, T, who, draw = points(*raw["under"], 0); E, F_ = sheets; tree = BVHTree.FromPolygons([tuple(p) for p in np.vstack([z["V"], E, P]).tolist()], [tuple(t) for t in np.vstack([z["I0"], F_ + len(z["V"]), T + len(z["V"]) + len(E)]).tolist()]); m = P[T].mean(1); g = np.cross(P[T[:, 1]] - P[T[:, 0]], P[T[:, 2]] - P[T[:, 0]]); g /= np.maximum(np.linalg.norm(g, axis=1, keepdims=True), 1e-20); n = int(o_["rays"]); w = [-(i + .5) / n for i in range(n)]; rays = [Vector((math.sqrt(1 - a * a) * math.cos(i * 2.3999632), math.sqrt(1 - a * a) * math.sin(i * 2.3999632), a)) for i, a in enumerate(w)]
low = (draw == "bay") & (m[:, 2] < .28) & ((g[:, 2] < -.2) | (m[:, 2] < .2)); seen = np.zeros(len(T), bool)
for i in np.nonzero(low)[0]: p, q = Vector(m[i]), Vector(g[i]); seen[i] = any(tree.ray_cast(p + q * 4e-4, d, 4.0)[0] is None for d in rays if d.dot(q) > .05)
P1, T1, who1, draw1 = points(*raw["under"], 1); m1 = P1[T1].mean(1); g1 = np.cross(P1[T1[:, 1]] - P1[T1[:, 0]], P1[T1[:, 2]] - P1[T1[:, 0]]); g1 /= np.maximum(np.linalg.norm(g1, axis=1, keepdims=True), 1e-20); far = np.nonzero((draw1 == "bay_far") & (m1[:, 2] < .28) & ((g1[:, 2] < -.2) | (m1[:, 2] < .2)))[0]; box = np.zeros(len(T1), bool); near = KDTree(max(int(seen.sum()), 1)); [near.insert(m[i], int(i)) for i in np.nonzero(seen)[0]]; near.balance(); box[far] = [near.find(m1[i])[2] < .05 for i in far]
cut["under"] = np.sort(np.concatenate([who[seen], who1[box]])); log("under: hanging out", int(seen.sum()), "near,", int(box.sum()), "far, of", int(low.sum()), "low ones")


def pieces(C):
    """Which triangles hang together: a number for every one."""
    _, w = np.unique(np.round(C.reshape(-1, 3), 4), axis=0, return_inverse=True); w = w.reshape(-1, 3); up = np.arange(w.max() + 1)
    while True:
        new = up.copy(); np.minimum.at(new, w.ravel(), np.repeat(up[w].min(1), 3)); new = new[new]
        if (new == up).all(): return up[w[:, 0]]
        up = new


def doubles(lod, turn):
    """Pieces of the old engine bay (it shows once bonnet or front bumper are open) that the new car has elsewhere: numbers of their triangles, corners as numbers of points.
    Its bottom can only be seen from above, so from below one looks into it, and there bulkhead, gearbox and legs stand before those of the underbody: behind them comes the underbody or an arm in most looks. The long walls beside the wheels are taken along, the whole car has none and shows its arms there."""
    P, T, who, draw = points(*raw["under"], lod); k = np.char.startswith(draw, "bay"); T, who = T[k], who[k]; C = P[T]; of = pieces(C); S, part, _ = solid("exterior", lod, cut["exterior"]); new = np.concatenate([z["V"][z[f"I{lod}"]].astype(float), S[part < 0]]); rest = np.concatenate([new, S[np.isin(part, (0, 64))]])
    whole = np.concatenate([C, rest]); g = np.cross(whole[:, 1] - whole[:, 0], whole[:, 2] - whole[:, 0]).tolist(); n = len(C); behind = g[n:]; first, second = tree_of(whole), tree_of(rest); met, hides, out = np.zeros(n), np.zeros(n), np.zeros(n, bool)
    for p, d in looks(turn):
        q, k = meet(first, g, p, d)
        if q is None or k >= n: continue
        met[k] += 1; q, j = meet(second, behind, q + d * 1e-4, d); hides[k] += q is not None and j < len(new)
    for p in np.unique(of):
        k = of == p; lo, hi = C[k].min((0, 1)), C[k].max((0, 1)); share = hides[k].sum() / max(met[k].sum(), 1)
        if met[k].sum() > 100 and share > .7 or lo[2] < .3 and hi[1] - lo[1] > .8: out |= k; log("level", lod, "only from above:", int(k.sum()), "triangles", lo.round(2).tolist(), hi.round(2).tolist(), "hides the new ones in", round(100 * share), "% of", int(met[k].sum()), "looks")
    return who[out], T[out]


def backs(lod):
    """Triangles of the underbody that turn their back to somebody who looks into the open front from above: number in the mesh, and for the corners the share of the light from above that comes in there. Without a second side the road would show through the trays under the engine."""
    own = z["V"][z[f"I{lod}"]].astype(float); S, part, _ = solid("exterior", lod, cut["exterior"]); P, T, who, draw = points(*raw["under"], lod); over = P[cut[f"over{lod}"].astype(int)]; k = np.char.startswith(draw, "bay") | np.char.startswith(draw, "nose"); C = np.concatenate([own, S[np.isin(part, (-1, 0, 64))], P[T[k & ~np.isin(who, cut["under"])]], over, solid("cabin", 1)[0]]); g = np.cross(C[:, 1] - C[:, 0], C[:, 2] - C[:, 0]); tree = tree_of(C); near = tree_of(own); n = g[:len(own)] / np.maximum(np.linalg.norm(g[:len(own)], axis=1, keepdims=True), 1e-20); G, seen, s = g.tolist(), np.zeros(len(own), bool), .012; places = []
    for up in (2, 6, 12, 20, 32, 48, 68, 86):
        for a in range(0, 360, 15):
            e, a = math.radians(up), math.radians(a); d = Vector((-math.sin(a) * math.cos(e), -math.cos(a) * math.cos(e), -math.sin(e))); r = Vector((math.cos(a), -math.sin(a), 0)); u = r.cross(d); o = Vector((0, 1.35, .45)) - 5 * d
            for y in np.arange(-.75, .75, s):
                for x in np.arange(-1.05, 1.05, s):
                    p = o + r * x + u * y
                    while True:
                        q, _, k, _ = tree.ray_cast(p, d)
                        if q is None or G[k][0] * d.x + G[k][1] * d.y + G[k][2] * d.z < 0: break
                        if k < len(own): seen[k] = True; places.append((q, k)); break
                        p = q + d * 1e-4
    met = int(seen.sum()); trays = np.array([base_name(str(n)) in ("NOSE_TRAY", "SUMP_GUARD", "GUARD_TAB") for n in z["names"]]); seen |= trays[z[f"O{lod}"]]                  # those lie there open to the front and bend a lot: all of them
    for q, k in places: seen[[i for _, _, i, _ in near.find_nearest_range(q, .012) if n[i] @ n[k] > .5]] = True
    log("level", lod, "seen from behind through the open front", met, "with their neighbours", int(seen.sum()), "of", len(own)); k = np.nonzero(seen)[0]; v, inv = np.unique(z[f"I{lod}"][k], return_inverse=True); at, m = z["V"][v].astype(float), -z["N"][v].astype(float); m /= np.linalg.norm(m, axis=1, keepdims=True); f = np.arange(64) + .5; h, w = np.sqrt(1 - f / 64), f * 2.3999632; ball = np.stack([np.sqrt(1 - h * h) * np.cos(w), np.sqrt(1 - h * h) * np.sin(w), h], 1); sky = np.zeros(len(v))
    for i in range(len(v)):
        e = np.cross(m[i], (0, 1, 0) if abs(m[i, 1]) < .9 else (1, 0, 0)); e /= np.linalg.norm(e); p = Vector(at[i] + m[i] * .003); rays = ball @ np.stack([e, np.cross(m[i], e), m[i]]); sky[i] = sum((1 if d[2] > 0 else .3) * (tree.ray_cast(p, Vector(d), 6.0)[0] is None) for d in rays) / 64
    log("light from above at their corners", np.percentile(sky, (5, 25, 50, 75, 95)).round(3).tolist()); return k, sky[inv.reshape(-1, 3)].astype(np.float32)


def covered(tree, g, p, d):
    """Does something hide this place from the side it looks to, less than 12 mm before it?"""
    q = p + d * 3e-4; left = .012
    while left > 0:
        q, _, j, l = tree.ray_cast(q, d, left)
        if q is None: return False
        if g[j][0] * d.x + g[j][1] * d.y + g[j][2] * d.z > 0: return True
        q, left = q + d * 1e-5, left - l - 1e-5
    return False


for lod in (0, 1): w, t = doubles(lod, 4); k = ~np.isin(w, cut["under"]); cut[f"over{lod}"] = t[k]; cut["under"] = np.sort(np.concatenate([cut["under"], w[k]]))
sky = {}
for lod in (0, 1): cut[f"open{lod}"], sky[f"sky{lod}"] = backs(lod)
# the sheets at and beside these places serve as lids, turned over: for each level those that are drawn then, or their edges would show. A neighbour that lies close behind another sheet is none, it would only come through it when a crash bends both
assert not any([h.wait() for h in helpers]); found = [np.load(path(f"ways{i + 1}.npz")) for i in range(len(helpers))]; near, both, far = (np.concatenate([f[f"{a}{b}"] for f in found]) for a, b in LEVELS); log("open from below: underbody and outside near, coarse and near, both coarse", len(near), len(both), len(far), "of", round(len(helpers) * o_["lines"]), "million ways each"); parts = raw["hurt"][0]["parts"]; go = dict(body=0, whole=0, bumperF=1, bonnet=1, bumperR=2); cut = {a: b.astype(np.uint32) for a, b in cut.items()}
for lod, found in enumerate((np.concatenate([near, both]), np.concatenate([both, far]))):
    skin, rooms = solid("exterior", lod, cut["exterior"]), solid("cabin", 1); S, of, n = map(np.concatenate, zip(skin, rooms)); leaves = np.array([go.get(p, -1) for p in parts] + [-1])[np.where(of >= 64, of - 64, of)]; tree = tree_of(S); k, met = np.zeros(len(S), bool), np.zeros(len(S), bool); met[[tree.find_nearest(p)[2] for p in found[:, :3].tolist()]] = True; _, some = np.unique(np.round(np.hstack([found[:, :3] / .004, found[:, 3:] * 4])), axis=0, return_index=True)
    for q in found[some]: k[[i for _, _, i, d in tree.find_nearest_range(q[:3].tolist(), .025) if n[i] @ q[3:] > .3 and n[i, 2] > -.2]] = True
    k &= leaves >= 0; own = z["V"][z[f"I{lod}"]].astype(float); C = np.concatenate([S[of >= 0], own]); g = np.cross(C[:, 1] - C[:, 0], C[:, 2] - C[:, 0]); before, all_ = tree_of(C), int(k.sum())
    for i in np.nonzero(k & ~met)[0]: c, m, d = S[i], S[i].mean(0), Vector(-n[i]); k[i] = not all(covered(before, g, Vector(p), d) for p in (m, *(m * .15 + c * .85)))
    log("candidates", all_); cut[f"lid{lod}"], cut[f"lid{lod}_leaves"] = S[k][:, ::-1].astype(np.float32), leaves[k].astype(np.uint8); cut[f"lid{lod}_rooms"] = np.nonzero(k)[0] >= len(skin[0]); log("level", lod, "lids that stay, that leave with the front, with the rear bumper", np.bincount(leaves[k]).tolist())
np.savez(path("cut.npz"), **cut, **sky); log("cut", {a: len(b) for a, b in cut.items()})
