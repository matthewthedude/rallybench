"""Tracer for the light of the stage (called by make_light.py): soft light of the closed and of the evening sky in the volume and on the ground, how open the land is, and where the two suns shine.

For every direction of the sky the stage is drawn from there as a map of depths (trace.cpp), with the real plants, walls and houses; every place then looks up what stands between it and the sky. Light thrown back by the ground, by plants and by walls
is added from the share of the view that they take and the light that falls on them (two rounds)."""
import glob, os, subprocess, sys, time, ctypes as C
import numpy as np, route as R, terrain as T, hdr, evening as EV, film_light as F
from evening_grid import S0, NODES
from grid import Grid
from pack import read_pack
from side_plan import CLASSES, WILD
import suns; suns.evening(EV, F)

HERE = os.path.dirname(os.path.abspath(__file__)); ROOT = os.path.join(HERE, "..", ".."); T0 = time.time(); TEXEL, HALF = .125, 15.0
say = lambda *a: print(*a, round(time.time() - T0, 1), "s", flush=True); fp = lambda a: a.ctypes.data_as(C.POINTER(C.c_float)); dp = lambda a: a.ctypes.data_as(C.POINTER(C.c_double)); ip = lambda a: a.ctypes.data_as(C.POINTER(C.c_int32)); lp = lambda a: a.ctypes.data_as(C.POINTER(C.c_int64))
GROUND, LEAF, WHITE, STONE = np.array([.085, .078, .048]), np.array([.075, .080, .035]), np.array([.62, .60, .56]), np.array([.20, .18, .16])                     # what throws the light back, linear


def library():
    so = os.path.join(T.SIM, "trace.so"); src = os.path.join(HERE, "trace.cpp")
    if not os.path.exists(so) or os.path.getmtime(so) < os.path.getmtime(src): subprocess.run(["clang++", "-O3", "-march=native", "-std=c++17", "-shared", "-fPIC", src, "-o", so], check=True)
    return C.CDLL(so)


# ---------------------------------------------------------------- the scene
def lattice(x0, y0, x1, y1, step, z):
    """Triangles of a height field; cells without a height are left out."""
    nx, ny = int(np.ceil((x1 - x0) / step)) + 1, int(np.ceil((y1 - y0) / step)) + 1; X, Y = np.meshgrid(x0 + np.arange(nx) * step, y0 + np.arange(ny) * step); P = np.stack([X.ravel(), Y.ravel()], 1); H = z(P); i = np.arange(nx * ny).reshape(ny, nx); a, b, c, d = i[:-1, :-1].ravel(), i[:-1, 1:].ravel(), i[1:, 1:].ravel(), i[1:, :-1].ravel()
    F_ = np.concatenate([np.stack([a, b, c], 1), np.stack([a, c, d], 1)]); ok = np.isfinite(H); return np.c_[P, np.where(ok, H, 0)].astype(np.float32), F_[ok[F_].all(1)].astype(np.int32)


def ground_mesh():
    """The land as the light sees it: 1 m cells near the road, 6 m further out, both a little below the true ground so that nothing shades itself."""
    lo, hi = np.array([R.X.min(), R.Y.min()]), np.array([R.X.max(), R.Y.max()])
    def near(P): d = T._tree.query(P, workers=-1)[0]; m = d < 62; z = np.full(len(P), np.nan); s, dd = T.project(P[m]); z[m] = T.height(P[m], s, dd) - .05; return z
    def far(P): d = T._tree.query(P, workers=-1)[0]; z = np.full(len(P), np.nan); m = (d > 52) & (d < 700); s, dd = T.project(P[m]); z[m] = np.maximum(T.height(P[m], s, dd), 0) - .6; return z
    return [lattice(*(lo - 66), *(hi + 66), 1.0, near), lattice(*(lo - 420), *(hi + 420), 7.0, far)]


class Shapes:
    """Shapes of the plant library in one of their levels of detail, for draw_many."""
    def __init__(o, packs): o.packs = [read_pack(p) for p in packs]; o.V, o.F, o.at, o.nv, o.nf = [], [], {}, 0, 0
    def get(o, name, lod):
        key = (name, lod)
        if key not in o.at:
            o.at[key] = None
            for m, a in o.packs:
                v = m["variants"].get(name)
                if v is None: continue
                l = v["lods"][min(lod, len(v["lods"]) - 1)]; I = np.concatenate([a["ib"][p["first"]:p["first"] + p["count"]] for p in l["parts"]]).astype(np.int64); u, inv = np.unique(I, return_inverse=True); q = a["vb"][u][:, :8].copy().view("<u2").reshape(-1, 4)[:, :3] / 65535.0
                P = (np.array(v["lo"]) + q * np.array(v["size"])).astype(np.float32); f = inv.reshape(-1, 3).astype(np.int32); o.at[key] = (o.nv, len(P), o.nf, len(f)); o.V.append(P); o.F.append(f); o.nv += len(P); o.nf += len(f)
        return o.at[key]


def matrices(p, rot, scale):
    cx, sx, cy, sy, cz, sz = (g(rot[:, k]) for k in range(3) for g in (np.cos, np.sin)); M = np.empty((len(p), 3, 4)); M[:, 0, 0], M[:, 0, 1], M[:, 0, 2] = cz * cy, cz * sy * sx - sz * cx, cz * sy * cx + sz * sx; M[:, 1, 0], M[:, 1, 1], M[:, 1, 2] = sz * cy, sz * sy * sx + cz * cx, sz * sy * cx - cz * sx
    M[:, 2, 0], M[:, 2, 1], M[:, 2, 2] = -sy, cy * sx, cy * cx; M[:, :, :3] *= scale[:, None, None]; M[:, :, 3] = p; return M.astype(np.float32)


SKIP = ("moss", "stone", "stick", "leaf")                                                  # too low to take light from anything
SMALL = ("heather", "bracken", "deer_grass", "grass_tall", "grass_short", "moor_short", "berry", "fern", "sedge")
def instances(shapes, lod_big, lod_small, near=1e9, only=None):
    """(shape number, matrix) of all plants: big ones and small ones apart. near: small plants only so far beside the road."""
    big, small = [], []; packs = [os.path.join(T.SIM, "env_scatter.npz"), os.path.join(os.environ["BUILD_DIR"], "stage", "litter.npz")]
    for path in packs:
        z = np.load(path)
        for c in sorted({k.split("|")[0] for k in z.files if "|" in k}):
            if c in SKIP or c.startswith("litter"): continue
            names = {**CLASSES, **WILD}[c]; p, rot, sc, pick, d = (z[f"{c}|{k}"] for k in ("p", "rot", "scale", "pick", "d")); is_small = c in SMALL; m = np.abs(d) < near if is_small else np.ones(len(d), bool)
            if only is not None: m &= only(p)
            if not m.any(): continue
            lod = lod_small if is_small else lod_big; at = [shapes.get(n, lod if c not in ("crag", "wall", "cut", "rock") else min(lod, 1)) for n in names]; w = pick[m] % len(names); ok = np.array([a is not None for a in at])[w]; (small if is_small else big).append((np.array([list(shapes.at).index((n, lod if c not in ("crag", "wall", "cut", "rock") else min(lod, 1))) for n in names])[w[ok]], matrices(p[m][ok], rot[m][ok], sc[m][ok])))
    join = lambda q: (np.concatenate([a for a, _ in q]).astype(np.int32), np.concatenate([b for _, b in q])) if q else (np.zeros(0, np.int32), np.zeros((0, 3, 4), np.float32)); return join(big), join(small)


class Scene:
    def __init__(o, lod_big, lod_small, near=1e9, only=None):
        raw = os.path.join(T.SIM, "veg_raw.pack"); lit = os.path.join(T.SIM, "litter_raw.pack"); un = os.path.join(HERE, "unpack.mjs"); A = os.path.join(ROOT, "public", "assets")
        if not os.path.exists(raw): subprocess.run(["node", un, os.path.join(A, "veg/veg.pack"), raw], check=True)
        own = os.path.join(A, os.environ.get("STAGE_DIR", "bealach"), "litter.pack"); packs = [raw]
        if os.path.exists(own): subprocess.run(["node", un, own, lit], check=True); packs.append(lit)
        o.lib = library(); S = Shapes(packs); o.big, o.small = instances(S, lod_big, lod_small, near, only); o.V, o.F = (np.concatenate(S.V), np.concatenate(S.F)) if S.V else (np.zeros((1, 3), np.float32), np.zeros((1, 3), np.int32)); o.table = np.array([a or (0, 0, 0, 0) for a in S.at.values()] or [(0, 0, 0, 0)], np.int64)
        o.ground = ground_mesh(); o.houses = []
        for p in sorted(glob.glob(os.path.join(T.SIM, "mesh_*.npz"))): z = np.load(p); o.houses.append((z["v"].astype(np.float32), np.ascontiguousarray(z["f"].astype(np.int32))))
        o.maps = None; say("scene:", len(o.big[0]), "big,", len(o.small[0]), "small plants,", sum(len(f) for _, f in o.ground), "triangles of land,", sum(len(f) for _, f in o.houses), "of buildings;", int(o.table[o.big[0], 3].sum() + o.table[o.small[0], 3].sum()), "of plants;")

    def view(o, dir, lo, hi, px):
        """Rows world -> pixel x, y, depth for a parallel view against `dir` that shows the box lo .. hi; and its size."""
        z = np.asarray(dir, float); x = np.cross([0, 0, 1.0] if abs(z[2]) < .999 else [0, 1.0, 0], z); x /= np.linalg.norm(x); y = np.cross(z, x); c = np.array([[(lo, hi)[i][0], (lo, hi)[j][1], (lo, hi)[k][2]] for i in (0, 1) for j in (0, 1) for k in (0, 1)]); a, b = c @ x, c @ y; W, H = int(np.ceil(np.ptp(a) / px)) + 2, int(np.ceil(np.ptp(b) / px)) + 2
        return np.array([[*(x / px), 1 - a.min() / px], [*(y / px), 1 - b.min() / px], [*z, 0]]), W, H

    def draw(o, B, W, H, small=True, ground=True):
        n = W * H
        if o.maps is None or len(o.maps[0]) < n: o.maps = [np.empty(n, np.float32) for _ in range(4)]
        L, b = o.lib, dp(np.ascontiguousarray(B)); i64 = C.c_int64
        for m in o.maps: L.clear(fp(m), i64(n))
        if ground:
            for v, f in o.ground: L.draw(fp(v), i64(len(v)), ip(f), i64(len(f)), b, fp(o.maps[0]), W, H)
        for (w, M), m in ((o.big, 1),) + (((o.small, 3),) if small else ()):
            if len(w): L.draw_many(fp(o.V), ip(o.F), lp(o.table), ip(w), fp(M), i64(len(w)), b, fp(o.maps[m]), W, H)
        for v, f in o.houses: L.draw(fp(v), i64(len(v)), ip(f), i64(len(f)), b, fp(o.maps[2]), W, H)
        return o.maps


def spread(n):
    """n directions of the upper half, evenly spread; first those near the horizon."""
    k = np.arange(n) + .5; z = k / n; a = k * 2.399963; q = np.sqrt(1 - z * z); return np.stack([q * np.cos(a), q * np.sin(a), z], 1)


# ---------------------------------------------------------------- the skies
def skies():
    """Radiance of the closed sky and of the evening one as pictures, and their light on open ground (irradiance / pi)."""
    raw = os.path.join(T.SIM, "sky_raw.pack")
    if not os.path.exists(raw): subprocess.run(["node", os.path.join(HERE, "unpack.mjs"), os.path.join(ROOT, "public/assets/sky/sky.pack"), raw], check=True)
    m, a = read_pack(raw); k = next(k for k in a if a[k].ndim == 2 and a[k].dtype.itemsize == 4); rad = hdr.rgb9e5_decode(a[k]); h, w = rad.shape[:2]; d, dw = hdr.directions(h, w); s = F.sky_mix(rad * F.SKY["strength"], d[..., 2]) * (d[..., 2:] > 0); e = EV.sky(d) * (d[..., 2:] > 0); up = hdr.irradiance(s, d, dw, [0, 0, 1]); print("closed sky on open ground", up.round(4), "the game says", np.round(m["openUp"], 4))
    return [(s * (np.array(m["openUp"]) / up)).astype(np.float32), e.astype(np.float32)], [np.array(m["openUp"]), hdr.irradiance(e, d, dw, [0, 0, 1])], d, dw


def look(sky, dirs, blur):
    """Mean radiance around every direction (cone of `blur` radians), so that a few hundred directions see the whole sky."""
    from scipy.ndimage import uniform_filter
    h, w = sky.shape[:2]; k = max(1, int(blur / np.pi * h)); q = uniform_filter(sky, (k, k, 1), mode=("nearest", "wrap", "nearest")); u = (.5 - np.arctan2(dirs[:, 1], dirs[:, 0]) / (2 * np.pi)) % 1; v = .5 - np.arcsin(np.clip(dirs[:, 2], -1, 1)) / np.pi; return q[np.clip((v * h).astype(int), 0, h - 1), np.clip((u * w).astype(int), 0, w - 1)]


def openness(scene):
    """Share of the sky's light that arrives 1.5 m above the ground, on a 3 m grid with a border of 1: drives the light of the fog."""
    step = 3.0; x0, y0 = R.X.min() - 150, R.Y.min() - 150; w, h = int((np.ptp(R.X) + 300) / step) // 4 * 4 + 4, int((np.ptp(R.Y) + 300) / step) // 4 * 4 + 4; X, Y = np.meshgrid(x0 + (np.arange(w) + .5) * step, y0 + (np.arange(h) + .5) * step); P = np.stack([X.ravel(), Y.ravel()], 1); s, d = T.project(P); return x0, y0, step, w, h, np.c_[P, np.maximum(T.height(P, s, d), 0) + 1.6].astype(np.float32), np.abs(d)


def mend(v, bad):
    """Places inside of a wall or a rock have no light, but the game looks there for the light on their faces: they get that of the open places around them. v = (nodes ..., values), bad = (nodes ...)"""
    from scipy.ndimage import uniform_filter
    w = (~bad).astype(float); f = v.reshape(bad.shape + (-1,)) * w[..., None]
    for _ in range(8):
        n = uniform_filter(w, 3, mode="nearest"); hole = (w == 0) & (n > 1e-6)
        if not hole.any(): break
        for k in range(f.shape[-1]): f[..., k][hole] = (uniform_filter(f[..., k], 3, mode="nearest")[hole] / n[hole])
        w[hole] = 1
    return f.reshape(v.shape)


def main(dirs=640, px=.2, lod=2, small=3):
    from scipy.ndimage import gaussian_filter
    g = Grid(); sky, up, _, _ = skies(); scene = Scene(lod, small, 24.0); L = scene.lib; i64 = C.c_int64
    # ---- receivers: nodes of the volume, picture of the ground, floor of the volume, openness
    S, D, H = g.shape; s, d, h = np.meshgrid(g.s, g.d, g.h, indexing="ij"); xy = R.xy(s[:, :, 0].ravel(), d[:, :, 0].ravel()); near_s, near_d = T.project(xy); own = np.abs(near_d) >= np.abs(d[:, :, 0].ravel()) - .6                    # a node that lies closer to another piece of the road (hairpins) keeps its light, only its place counts
    z0 = np.where(np.abs(near_d) < 3.0, T.road_top(near_s, np.clip(near_d, -4, 4)), T.height(xy, near_s, near_d)); z0 = np.maximum(z0, 0); nodes = np.stack([np.repeat(xy[:, 0], H), np.repeat(xy[:, 1], H), (z0[:, None] + g.h[None]).ravel()], 1).astype(np.float32)
    n_s, n_d = int(R.L / TEXEL) + 1, int(2 * HALF / TEXEL); gs, gd = np.meshgrid((np.arange(n_s) + .5) * TEXEL, -HALF + (np.arange(n_d) + .5) * TEXEL, indexing="ij"); gs = np.minimum(gs, R.L); gxy = R.xy(gs.ravel(), gd.ravel()); ps, pd = T.project(gxy); gz = np.where(np.abs(pd) < 3.0, T.road_top(ps, np.clip(pd, -4, 4)), T.height(gxy, ps, pd)); gz = np.maximum(gz, 0); gp = np.c_[gxy, gz + .035].astype(np.float32); gzz = gaussian_filter(gz.reshape(n_s, n_d), 1.2)
    ax, ay = np.gradient(gzz, TEXEL); hd = R._i(gs, R.HEAD); fwd, rgt = np.stack([np.sin(hd), np.cos(hd)], -1), np.stack([np.cos(hd), -np.sin(hd)], -1); slope = ax[..., None] * fwd + ay[..., None] * rgt; gn = np.concatenate([-slope, np.ones(slope.shape[:2] + (1,))], -1); gn /= np.linalg.norm(gn, axis=-1, keepdims=True); gn = np.ascontiguousarray(gn.reshape(-1, 3), np.float32)
    fp0 = np.c_[xy, z0 + .10].astype(np.float32); fn = np.tile(np.array([[0, 0, 1]], np.float32), (len(fp0), 1)); ox, oy, ostep, ow, oh, op, oad = openness(scene); on = np.tile(np.array([[0, 0, 1]], np.float32), (len(op), 1)); say("receivers:", len(nodes), "nodes,", len(gp), "places on the ground;")
    # ---- horizon of the far land, coarse grid along the road
    q = T.rasters(); ns, naz = 81, 72; hs = np.linspace(0, R.L, ns); P = R.xy(hs, np.zeros(ns)); hn = np.c_[P, R._i(hs, R.Z) + 2].astype(np.float32); hz = np.empty((ns, 1, naz), np.float32); a, b = np.ascontiguousarray(q["near"], np.float32), np.ascontiguousarray(q["far"], np.float32); na, fa = (np.array([k["x0"], k["y0"], k["cell"]], np.float32) for k in (T.NEAR, T.FAR))
    L.skyline(fp(hn), i64(ns), naz, fp(a), fp(na), T.NEAR["w"], T.NEAR["h"], fp(b), fp(fa), T.FAR["w"], T.FAR["h"], C.c_float(380.0), fp(hz)); at = lambda t: np.ascontiguousarray(np.stack([np.clip(t / R.L * (ns - 1), 0, ns - 1), np.zeros(len(t))], 1), np.float32); say("horizon", np.degrees(np.arctan(hz.max(2))).ravel()[::16].round(1), "degrees;")
    # ---- all directions
    N = dirs; V = spread(N); rad = [look(k, V, .8 * np.sqrt(2 * np.pi / N)) for k in sky]; hill = [np.array(u) * .16 for u in up]; W_ = 10
    sets = [(nodes, None, 6, at(s.ravel())), (gp, gn, 1, at(gs.ravel())), (fp0, fn, 1, at(np.repeat(g.s, D))), (op, on, 1, at(T.project(op[:, :2].astype(float))[0]))]; out = [np.zeros((len(p), k, W_), np.float32) for p, _, k, _ in sets]
    lo = np.array([min(nodes[:, 0].min(), op[:, 0].min()), min(nodes[:, 1].min(), op[:, 1].min()), 0.0]); hi = np.array([op[:, 0].max(), op[:, 1].max(), 150.0]); order = np.random.default_rng(1).permutation(N); bias = np.array([.10, .05, .04, .05], np.float32); sun2 = EV.DIR
    for j, i in enumerate(order):
        v = V[i]; B, Wd, Hd = scene.view(v, lo, hi, px); maps = scene.draw(B, Wd, Hd); ptr = (C.POINTER(C.c_float) * 4)(*[fp(m) for m in maps]); bb = np.ascontiguousarray(B); l = np.concatenate([np.concatenate([rad[e][i], hill[e]]) for e in (0, 1)]).astype(np.float32); vv = np.ascontiguousarray(v, np.float32)
        for (p, nn, k, ha), o in zip(sets, out): L.gather(fp(p), fp(nn) if nn is not None else None, i64(len(p)), dp(bb), ptr, fp(bias), Wd, Hd, fp(vv), C.c_float(2 / N), fp(l), 2, fp(hz), fp(ha), ns, 1, naz, C.c_float(1.0 if v[2] < .6 else 0), C.c_uint32(int(i) * 977), fp(o))
        if j in (0, 7) or j % 100 == 99: say(f"  {j + 1} of {N} ({Wd} x {Hd});")
    # ---- light thrown back. Share of the view: ground, things, houses; the lower half of the view sees the ground around
    vol, gr, fl, op_ = out; res = {}; shut = vol[:, :, :3].sum((1, 2)).reshape(S, D, H); shut = shut < .05 * np.quantile(shut, .95); shut2 = (fl[:, 0, :3].sum(1) < .05 * np.sum(up[0])).reshape(S, D); print("nodes inside of something solid:", round(float(shut.mean()), 4), "on the ground:", round(float(shut2.mean()), 4))
    for e, name in enumerate(("", "_evening")):
        floor = fl[:, 0, 3 * e:3 * e + 3].reshape(S, D, 3).astype(np.float64); u = up[e]
        for turn in range(2):                                                                       # light on the ground around, blurred over some metres, twice
            local = gaussian_filter(floor, (2.5, 1.6, 0), mode="nearest"); back = lambda o, k: o[:, k, 6:7] * (local_ * GROUND) + o[:, k, 7:8] * (local_ * LEAF * 1.1) + o[:, k, 8:9] * (local_ * .55 * WHITE + .10 * u * WHITE)
            local_ = local.reshape(-1, 3); floor = (fl[:, 0, 3 * e:3 * e + 3] + back(fl, 0)).reshape(S, D, 3)
        local_ = np.repeat(gaussian_filter(floor, (2.0, 1.3, 0), mode="nearest").reshape(-1, 3), H, 0); v = np.empty((len(nodes), 6, 3)); lower = np.array([.5, .5, .5, .5, 0, 1.0])
        for k in range(6): v[:, k] = vol[:, k, 3 * e:3 * e + 3] + back(vol, k) + lower[k] * local_ * GROUND
        floor = mend(floor, shut2); res["volume" + name] = mend(v.reshape(S, D, H, 6, 3), shut); res["floor" + name] = floor
        i = np.clip(gs.ravel() / g.ds, 0, S - 1.001); jx = g.index(np.zeros(len(gd.ravel())), gd.ravel(), np.zeros(len(gd.ravel())))[:, 1]; i0, j0 = i.astype(int), np.minimum(jx.astype(int), D - 2); f1, f2 = (i - i0)[:, None], (jx - j0)[:, None]; q = gaussian_filter(floor, (1.0, .7, 0), mode="nearest")
        local_ = (q[i0, j0] * (1 - f2) + q[i0, j0 + 1] * f2) * (1 - f1) + (q[np.minimum(i0 + 1, S - 1), j0] * (1 - f2) + q[np.minimum(i0 + 1, S - 1), j0 + 1] * f2) * f1; res["ground" + name] = (gr[:, 0, 3 * e:3 * e + 3] + back(gr, 0)).reshape(n_s, n_d, 3)
    # what lies between the few hundred directions is noise: a soft filter that keeps edges on the ground
    for name in ("ground", "ground_evening"): a = res[name].astype(np.float32); b = gaussian_filter(a, (.9, .9, 0)); res[name] = b
    first = int(round(S0 / g.ds)); ev, fe = res["volume_evening"][first:first + NODES].copy(), res["floor_evening"][first:first + NODES].copy(); k = np.clip(np.arange(NODES) * g.ds / 24, 0, 1); k = (k * k * (3 - 2 * k)); ratio = up[1] / up[0]; ev = ev * k[:, None, None, None, None] + res["volume"][first:first + NODES] * ratio * (1 - k)[:, None, None, None, None]; fe = fe * k[:, None, None] + res["floor"][first:first + NODES] * ratio * (1 - k)[:, None, None]
    share = np.clip(op_[:, 0, :3].mean(1) / np.mean(up[0]), 0, 1); share = np.where(oad > 130, 1, share).reshape(oh, ow); share = gaussian_filter(share, 1.0); share[[0, -1]] = 1; share[:, [0, -1]] = 1
    np.savez(os.path.join(T.SIM, "open.npz"), open=share.astype(np.float32), x0=ox, y0=oy, step=ostep); np.savez(os.path.join(T.SIM, "light.npz"), volume=res["volume"].astype(np.float32), floor=res["floor"].astype(np.float32), ground=res["ground"].astype(np.float32), ground_evening=res["ground_evening"].astype(np.float32), volume_evening=ev.astype(np.float32), floor_evening=fe.astype(np.float32)); say("soft light: middle of the road", (res["floor"][::100, D // 2].mean(1) / np.mean(up[0])).round(2), "of the open sky;")


# ---------------------------------------------------------------- the suns
def suns(lib, px_sun=.05, rays=48):
    """Visibility of the disc of each sun in the boxes of assets/suns.py -> BUILD_DIR/sun/<tag>_<name>_{volume, ground, wide}.npz, read by pipeline/sun/atlas.py."""
    sys.path[:0] = [os.path.join(HERE, "..", "sun")]; os.environ["STAGE_DIR"] = os.environ.get("STAGE_DIR", "bealach"); import frame as K; from scipy.ndimage import gaussian_filter, map_coordinates
    out = os.path.join(os.environ["BUILD_DIR"], "sun"); os.makedirs(out, exist_ok=True); i64 = C.c_int64
    def ground(P): s, d = T.project(P); return np.maximum(np.where(np.abs(d) < 3.0, T.road_top(s, np.clip(d, -4, 4)), T.height(P, s, d)), 0), d
    for S in K.SUNS:
        f = K.Frame(S); az, el = np.radians(S["azimuth"]), np.radians(S["elevation"]); ahead, right = np.array([np.sin(az), np.cos(az)]), np.array([np.cos(az), -np.sin(az)]); xy = lambda u, a: u[..., None] * right + a[..., None] * ahead
        r = np.random.default_rng(3); q = np.sqrt((np.arange(rays) + .5) / rays) * np.radians(K.SIZE / 2); t = np.arange(rays) * 2.399963; dirs = np.stack([np.sin(az + q * np.cos(t) / np.cos(el)) * np.cos(el + q * np.sin(t)), np.cos(az + q * np.cos(t) / np.cos(el)) * np.cos(el + q * np.sin(t)), np.sin(el + q * np.sin(t))], 1)
        boxes = [("volume", K.FINE, S["u"], S["a"])]; boxes.append(("wide", K.WIDE, *f.wide(np.stack([R.X, R.Y], 1))))
        for name, (du, da), (u0, u1), (a0, a1) in boxes:
            fine = name == "volume"; reach = 150 if fine else 500; only = (lambda p: (p[:, :2] @ right > u0 - 14) & (p[:, :2] @ right < u1 + 14) & (p[:, :2] @ ahead > a0 - 14) & (p[:, :2] @ ahead < a1 + reach)); scene = Scene(1 if fine else 2, 2 if fine else 3, 26.0 if fine else 0.0, only); scene.lib = lib
            nu, na = int(round((u1 - u0) / du)), int(round((a1 - a0) / da)); U, A = np.meshgrid(u0 + (np.arange(nu) + .5) * du, a0 + (np.arange(na) + .5) * da); zu, za = (1.0, 1.0) if fine else (4.0, 4.0)
            gu, ga = np.meshgrid(u0 + (np.arange(int(round((u1 - u0) / zu))) + .5) * zu, a0 + (np.arange(int(round((a1 - a0) / za))) + .5) * za); G = ground(xy(gu, ga).reshape(-1, 2))[0].reshape(gu.shape); G = gaussian_filter(G, 1.0 if fine else .8, mode="nearest").astype(np.float32)
            base = map_coordinates(G, [(A - a0) / za - .5, (U - u0) / zu - .5], order=1, mode="nearest"); h = K.height(np.arange(K.LAYERS)); vis = np.zeros((K.LAYERS, na, nu), np.float32); P = np.empty((nu * na, 3), np.float32); true = np.maximum(ground(xy(U, A).reshape(-1, 2))[0].reshape(U.shape), 0) if fine else base
            gvis = None
            if fine: gdu, gda = K.GROUND; gnu, gna = int(round((u1 - u0) / gdu)), int(round((a1 - a0) / gda)); gU, gA = np.meshgrid(u0 + (np.arange(gnu) + .5) * gdu, a0 + (np.arange(gna) + .5) * gda); hu, ha = np.meshgrid(np.arange(u0 - .1, u1 + .3, .2), np.arange(a0 - .125, a1 + .4, .25)); q_ = ground(xy(hu, ha).reshape(-1, 2))[0].reshape(hu.shape); gz = map_coordinates(q_, [(gA - a0 + .125) / .25, (gU - u0 + .1) / .2], order=1, mode="nearest").ravel().astype(np.float32); gvis = np.zeros(gnu * gna, np.float32); gP = np.empty((gnu * gna, 3), np.float32)
            corners = np.array([[u, a] for u in (u0 - 2, u1 + 2) for a in (a0 - 2, a1 + 2)]); cxy = corners[:, :1] * right + corners[:, 1:] * ahead; zlo, zhi = max(float(G.min()) - 1, -1), float(G.max()) + 26; px = px_sun if fine else .4
            for j, v in enumerate(dirs if fine else dirs[:: max(1, rays // 12)]):
                x = np.array([np.cos(np.arctan2(v[0], v[1])), -np.sin(np.arctan2(v[0], v[1])), 0]); y = np.cross(v, x); pts = np.concatenate([np.c_[cxy, np.full(4, z)] for z in (zlo, zhi)]); a_, b_ = pts @ x, pts @ y; W, H = int(np.ptp(a_) / px) + 2, int(np.ptp(b_) / px) + 2; B = np.array([[*(x / px), 1 - a_.min() / px], [*(y / px), 1 - b_.min() / px], [*v, 0]])
                maps = scene.draw(B, W, H, small=fine); ptr = (C.POINTER(C.c_float) * 4)(*[fp(m) for m in maps]); b9 = dp(np.ascontiguousarray(B)); ju, ja = r.uniform(-.5, .5, 2); bias = np.array([.35, .06, .06, .06], np.float32) if fine else np.array([1.5, .4, .4, .4], np.float32); X = xy(U + ju * du, A + ja * da).reshape(-1, 2)
                for k in range(K.LAYERS): P[:, :2] = X; P[:, 2] = (np.maximum(base + h[k], true + .03)).ravel(); q_ = vis[k].reshape(-1); lib.seen(fp(P), i64(len(P)), b9, ptr, fp(bias), W, H, fp(q_))
                if fine: gP[:, :2] = xy(gU + ju * gdu, gA + ja * gda).reshape(-1, 2); gP[:, 2] = gz + .02; lib.seen(fp(gP), i64(len(gP)), b9, ptr, fp(np.array([.25, .03, .03, .03], np.float32)), W, H, fp(gvis))
            n = j + 1; enc = lambda a: np.round(np.clip(a / n, 0, 1) * 65535).astype(np.uint16); box = np.array([[u0, u1], [a0, a1]]); np.savez(os.path.join(out, f"{os.environ['STAGE_DIR']}_{S['name']}_{name}.npz"), v=enc(vis), box=box, n=n, z=G)
            if fine: np.savez(os.path.join(out, f"{os.environ['STAGE_DIR']}_{S['name']}_ground.npz"), v=enc(gvis.reshape(1, gna, gnu)), box=box, n=n, z=G)
            say(f"sun {S['name']} {name}: {nu} x {na} x {K.LAYERS}, {n} rays, map {W} x {H}, mean on the ground {float(vis[0].mean() / n):.2f};"); scene.maps = None
