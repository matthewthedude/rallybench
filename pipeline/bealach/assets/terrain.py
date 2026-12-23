"""The land of Bealach na Mara as one function of the world: height(P) for points (n, 2), and what the ground there is made of.

    macro()     two rasters, 4 m cells around the road and 40 m cells out to the horizon -> SIM_DIR/terrain.npz: spot heights drawn by hand, water that erodes them, the burn, the lochan
    natural(P)  the land without a road: raster + ledges of sandstone + small shapes
    height(P)   the same with the road cut into it

Everything is in metres; the sea stands at z = 0. Behind the planes at the start and the finish the land is its own mirror image for some hundred metres (src/world/ends.ts), then it goes its own way."""
import ctypes, os, sys
import numpy as np
from scipy.interpolate import RBFInterpolator
from scipy.ndimage import distance_transform_edt, gaussian_filter, map_coordinates
from scipy.spatial import cKDTree
import route as R
from route import sst

SIM = os.environ.get("SIM_DIR") or os.path.join(os.environ.get("BUILD_DIR", "build"), "bealach", "sim"); os.makedirs(SIM, exist_ok=True)
NEAR = dict(x0=-2000.0, y0=-900.0, cell=4.0, w=701, h=601); FAR = dict(x0=-13000.0, y0=-9000.0, cell=40.0, w=551, h=551)
LINE = np.stack([R.X, R.Y], 1); _tree = cKDTree(LINE)

# ---------------------------------------------------------------- drawn by hand
# the shore from the harbour to the open sea in the south-east; the sea lies on the right of this line. Beside the quay the shore is given by the road itself
SHORE = [(-926, 259), (-905, 243), (-893, 232), (-874, 226), (-846, 222), (-822, 217), (-797, 226), (-772, 227), (-748, 217), (-727, 213), (-700, 206), (-676, 203), (-652, 207), (-628, 214), (-606, 212), (-580, 196), (-548, 176), (-505, 158), (-462, 128), (-425, 88), (-382, 42),
         (-346, 2), (-322, -40), (-306, -96), (-286, -160), (-262, -220), (-228, -290), (-170, -370), (-96, -450), (0, -540), (120, -640), (300, -760), (480, -900)]
BURN = [(-60, 640), (-105, 575), (-150, 520), (-188, 470), (-214, 420), (-226, 372), (-232, 320), (-236, 268), (-238, 217), (-246, 170), (-262, 120), (-286, 74), (-316, 34), (-344, 0)]                  # crosses the road at s = 646
LOCHAN = dict(x=-53.0, y=96.0, rx=21.0, ry=46.0, level=113.1)
#        x, y, z: the land beside the road
SPOTS = [(40, 0, 128), (78, 40, 146), (130, 100, 186), (220, 60, 262), (320, 180, 372), (52, 110, 134), (62, 180, 142), (28, 200, 122), (24, 262, 131), (4, 322, 151), (70, 340, 204), (-22, 336, 140), (-20, 306, 124), (-68, 311, 121), (-95, 317, 119), (-122, 322, 115), (-148, 328, 112), (-176, 336, 106), (-66, 334, 129), (-118, 342, 123), (-168, 352, 114), (-66, 356, 140), (-118, 364, 134), (-172, 372, 127), (-128, 440, 186), (-60, 430, 206), (30, 460, 262),
         (-46, 60, 112.4), (-55, 100, 111.6), (-52, 140, 112.2), (-90, 20, 119), (-98, 62, 119.5), (-100, 104, 117.5), (-92, 150, 114.2), (-78, 184, 111), (-76, 220, 104), (-132, 60, 100), (-140, 120, 93), (-128, 168, 88), (-176, 100, 77), (-220, 60, 57), (-262, 10, 38), (-300, -30, 14),
         (-252, 420, 146), (-280, 372, 116), (-262, 330, 98), (-300, 320, 82), (-330, 372, 88), (-250, 272, 77), (-300, 440, 146), (-220, 500, 214), (-150, 560, 262), (-380, 400, 88), (-400, 344, 58), (-440, 420, 96), (-470, 350, 54), (-520, 370, 52), (-560, 440, 92), (-566, 352, 41), (-610, 350, 42), (-640, 410, 78), (-650, 318, 32),
         (-690, 288, 25), (-700, 360, 62), (-740, 296, 25), (-760, 370, 66), (-800, 292, 21), (-820, 360, 58), (-846, 296, 15), (-880, 340, 32), (-906, 312, 11), (-930, 390, 46), (-944, 322, 5.0), (-985, 345, 4.4), (-1000, 420, 42), (-1010, 384, 17), (-1034, 374, 4.6), (-1078, 402, 4.6), (-1062, 440, 24), (-1100, 500, 56), (-1130, 440, 9),
         (-240, 150, 53), (-300, 190, 50), (-330, 130, 29), (-300, 80, 19), (-356, 220, 35), (-380, 120, 15), (-420, 220, 28), (-440, 160, 13), (-480, 230, 23), (-520, 200, 11), (-540, 250, 22), (-580, 240, 14), (-190, 150, 58), (-200, 40, 58),
         (-300, 620, 262), (-330, 900, 560), (-420, 1010, 690), (-250, 1040, 560), (-90, 880, 400), (20, 690, 372), (130, 780, 590), (210, 880, 740), (330, 700, 560), (420, 520, 480), (360, 330, 470), (560, 260, 720), (640, 80, 640), (300, 40, 330), (460, 0, 470),
         (-460, 620, 200), (-560, 820, 300), (-560, 980, 410), (-700, 560, 160), (-760, 760, 330), (-840, 900, 520), (-930, 1000, 600), (-900, 600, 170), (-1040, 820, 290), (-1100, 700, 190), (-1180, 930, 360), (-1290, 1040, 510), (-1500, 960, 330), (-1300, 640, 90), (-1700, 900, 180), (0, 1250, 520), (-600, 1300, 480), (-1200, 1300, 430), (-1900, 1300, 260),
         (100, -60, 170), (0, -200, 150), (160, -260, 250), (60, -380, 110), (300, -300, 380), (300, -560, 200), (560, -300, 610), (640, -430, 700), (620, -700, 360)]
# deep water further out, metres
DEEP = [(-934, 262, -1.6), (-957, 275, -2.8), (-982, 290, -3.2), (-1008, 306, -3.4), (-1034, 322, -3.5), (-1060, 338, -3.6), (-1086, 354, -3.7), (-1112, 370, -3.8), (-1010, 262, -4.2), (-960, 225, -4.6), (-1090, 300, -5), (-1180, 340, -6), (-880, 170, -5.5), (-780, 150, -7), (-680, 140, -8), (-560, 90, -9), (-440, 10, -10), (-380, -120, -14), (-330, -330, -18), (-150, -560, -20), (60, -760, -22), (-700, -50, -18), (-1100, 150, -9), (-1300, 300, -9), (-1500, 100, -20), (-900, -300, -26), (-1700, 480, -9), (-1900, -200, -30), (-1000, -800, -36), (-400, -800, -34), (-1900, -800, -40)]
# hills on the horizon: x, y, half axes, turn (deg), height. The range under the evening sun is the reason why the road looks west
HILLS = [(-9800, 1500, 2600, 900, 62, 820), (-10900, -900, 1900, 1100, 20, 940), (-8600, 3400, 1500, 700, 40, 420), (-5600, 1650, 1900, 330, 70, 210), (-6900, -3600, 1700, 800, -30, 560), (-4200, 4600, 2600, 1300, 35, 640), (-2600, 3400, 1700, 900, 20, 620), (-2300, 1500, 900, 380, 65, 190), (800, 2600, 2600, 1500, 10, 900), (3000, 400, 1900, 2600, 0, 980),
         (2600, -3200, 1700, 2300, 25, 860), (900, -4900, 1500, 1200, -20, 620), (-2600, -7000, 2600, 900, 80, 520), (5200, 4500, 3200, 3200, 0, 1000), (-900, 6500, 3600, 1800, 0, 880)]
SKERRIES = [(-1690, 372, 62, 26, 70, 13), (-1905, 505, 40, 20, 40, 8), (-1480, 236, 26, 12, 80, 4.5), (-2420, 120, 120, 48, 75, 22), (-1330, -260, 34, 18, 20, 6), (-3100, 620, 210, 80, 65, 38)]      # low islands before the harbour; the light stands on the first one
LIGHT = (-1690.0, 372.0)


def gnoise(x, y, seed=0):
    """Gradient noise, about -1..1: smoother than vnoise and without its squares."""
    ix, iy = np.floor(x).astype(np.int64), np.floor(y).astype(np.int64); fx, fy = x - ix, y - iy; u, v = fx * fx * fx * (fx * (fx * 6 - 15) + 10), fy * fy * fy * (fy * (fy * 6 - 15) + 10)

    def g(a, b): q = ((ix + a) * 374761393 + (iy + b) * 668265263 + seed * 2246822519) & 0xFFFFFFFF; q = ((q ^ (q >> 13)) * 1274126177) & 0xFFFFFFFF; w = (q ^ (q >> 16)) * (2 * np.pi / 4294967296.0); return np.cos(w) * (fx - a) + np.sin(w) * (fy - b)
    return ((g(0, 0) * (1 - u) + g(1, 0) * u) * (1 - v) + (g(0, 1) * (1 - u) + g(1, 1) * u) * v) * 1.5


def fbm(x, y, seed=0, oct=4, gain=.5):
    v, a, t = 0, 1.0, 0
    for o in range(oct): v = v + a * gnoise(x, y, seed + o * 17); t += a; a *= gain; x, y = 1.62 * x + 1.22 * y + 5.7, 1.62 * y - 1.22 * x + 9.1
    return v / t


def coords(g): return g["x0"] + g["cell"] * np.arange(g["w"]), g["y0"] + g["cell"] * np.arange(g["h"])
def grid(g): return np.stack(np.meshgrid(*coords(g)), -1).reshape(-1, 2)                                 # rows = y
def lerp(a, g, P, order=1): return map_coordinates(a, [(P[:, 1] - g["y0"]) / g["cell"], (P[:, 0] - g["x0"]) / g["cell"]], order=order, mode="nearest", prefilter=False)


def many(P): return -1 if len(P) > 4000 else 1                 # starting threads takes longer than a small question


def project(P):
    """(s, signed d) of points: nearest place of the centre line; d + = right."""
    dist, i = _tree.query(P, workers=many(P)); t, r, v = R.ahead(R.S[i]), R.right(R.S[i]), P - LINE[i]; return np.clip(R.S[i] + (v * t).sum(1), 0, R.L), np.where((v * r).sum(1) >= 0, 1, -1) * dist


def polyline(P, line):
    """Distance to a line of points, share of its length at the nearest place, and the side (> 0: to the right of it)."""
    A = np.asarray(line, float); seg = np.linalg.norm(np.diff(A, axis=0), axis=1); at = np.concatenate([[0], np.cumsum(seg)]); u = np.arange(0, at[-1], 2.0); Q = np.stack([np.interp(u, at, A[:, k]) for k in (0, 1)], 1); d, i = cKDTree(Q).query(P, workers=many(P)); t = np.gradient(Q, axis=0)[i]; v = P - Q[i]; return d, u[i] / at[-1], np.sign(v[:, 0] * t[:, 1] - v[:, 1] * t[:, 0])


def erode(z, g, steps, dt, K, creep, lift=None, hard=None, sea=None, m=.45, least=0.0):
    lib = ctypes.CDLL(os.environ.get("ERODE", os.path.join(SIM, "erode.so"))); z = np.ascontiguousarray(z, np.float64).copy(); one = np.ones_like(z); area = np.zeros_like(z); p = lambda a, t=ctypes.c_double: a.ctypes.data_as(ctypes.POINTER(t)); lift = np.zeros_like(z) if lift is None else np.ascontiguousarray(lift, np.float64); hard = one if hard is None else np.ascontiguousarray(hard, np.float64); sea = np.ascontiguousarray(z <= 0 if sea is None else sea, np.uint8)
    lib.erode(p(z), p(lift), p(hard), p(sea, ctypes.c_uint8), z.shape[1], z.shape[0], ctypes.c_double(g["cell"]), ctypes.c_double(dt), steps, ctypes.c_double(K), ctypes.c_double(m), ctypes.c_double(creep), ctypes.c_double(least), p(area)); return z, area


def far_land():
    """Mountains, islands and sea bed out to the horizon."""
    P = grid(FAR); x, y = P.T; w = 420 * fbm(x / 1500, y / 1500, 301, 4), 420 * fbm(x / 1500 + 9, y / 1500, 302, 4); e = np.full(len(P), -1.0)
    for hx, hy, a, b, turn, top in HILLS: c, s = np.cos(np.radians(turn)), np.sin(np.radians(turn)); u, v = x + w[0] - hx, y + w[1] - hy; q = np.hypot((u * s + v * c) / a, (u * c - v * s) / b); e = np.maximum(e, top / 900 * (1.25 - q))
    inland = sst(-900, 900, x + .9 * y - 300 + w[0]) * 1.1 - .25; e = np.maximum(e, inland); e = e.reshape(FAR["h"], FAR["w"]); sea = e <= 0; lift = np.clip(e, 0, 1.2) * (1 + .5 * fbm(x / 900, y / 900, 303, 3).reshape(e.shape)); z = np.where(sea, 0, np.maximum(1, 30 + 40 * e + 30 * fbm(x / 700, y / 700, 304, 5).reshape(e.shape)))
    z, _ = erode(z, FAR, 260, 1.0, .045, 70.0, lift * 4.0, sea=sea); z = gaussian_filter(z, .6); bed = -np.clip(distance_transform_edt(sea) * FAR["cell"] / 45, 0, 60); return np.where(sea, bed, z * 860 / np.percentile(z[~sea], 99.7))


def near_land(far):
    """The land that the driver sees from close by, 4 m cells."""
    P = grid(NEAR); shape = (NEAR["h"], NEAR["w"]); dist, i = _tree.query(P, workers=-1)
    s = np.arange(0, R.L + 1, 22.0); road = np.concatenate([R.xy(s, 0 * s), R._i(s, R.Z)[:, None]], 1); A = np.array(SHORE, float); coast = np.concatenate([A, np.full((len(A), 1), .3)], 1); n = np.array(SPOTS + DEEP, float); C = np.concatenate([road, coast, n]); f = RBFInterpolator(C[:, :2] / 100, C[:, 2], kernel="thin_plate_spline", smoothing=.0)
    z = f(P / 100).reshape(shape); x, y = P.T; D = dist.reshape(shape); far_ = lerp(far, FAR, P).reshape(shape); up = np.clip(z, 0, 400)
    # spurs and gullies: ridged noise on warped places, growing with height and distance from the road
    wx, wy = 70 * fbm(x / 330, y / 330, 314, 3), 70 * fbm(x / 330 + 7, y / 330, 315, 3); ridge = lambda l, seed: (1 - 2 * np.abs(fbm((x + wx) / l, (y + wy) / l, seed, 3))).reshape(shape); hill = sst(25, 300, up)
    z = z + (hill * (84 * ridge(520, 311) + 36 * ridge(210, 312)) + sst(8, 90, up) * 9 * ridge(95, 316)) * sst(50, 330, D) * .8 + (2.2 * fbm(x / 60, y / 60, 313, 4).reshape(shape) + 1.2 * ridge(34, 317)) * sst(16, 90, D) * sst(0, 12, up)
    # over the border of the raster the land becomes that of the horizon
    X, Y = x.reshape(shape), y.reshape(shape); rim = np.minimum.reduce([X - X.min(), X.max() - X, Y - Y.min(), Y.max() - Y]); k = sst(20, 230, rim); z = z * k + far_ * (1 - k)
    e, area = erode(z, NEAR, 90, 1.0, .006, .9, sea=z <= .2, least=900.0); keep = sst(26, 120, D); z = z + (e - z) * keep; print("erosion: deepest", round(float((e - z).min()), 1), "m, mean beside the road", round(float(np.abs(e - z)[D < 200].mean()), 2))
    # the burn: a cut that is deepest above the road, where it falls over the ledges
    d, u, _ = polyline(P, BURN); d = d.reshape(shape); u = u.reshape(shape); wide = 9 + 9 * sst(.25, .7, u); depth = 5.5 * sst(0, .2, u) * (1 - .45 * sst(.55, .9, u)); z = z - depth * np.exp(-(d / wide) ** 2) * sst(0, 6, z)
    # low islands before the harbour
    for sx, sy, a, b, turn, top in SKERRIES: c, q = np.cos(np.radians(turn)), np.sin(np.radians(turn)); U, V = X - sx, Y - sy; r = np.hypot((U * q + V * c) / a, (U * c - V * q) / b) + .22 * fbm(x / 34, y / 34, 321, 4).reshape(shape); z = np.where(r < 2.2, np.maximum(z, (top + 9) * (1 - sst(0, 1.55, r)) - 9 + 1.6 * fbm(x / 15, y / 15, 322, 3).reshape(shape) * (r < 1)), z)
    l = LOCHAN; r = np.hypot((X - l["x"]) / l["rx"], (Y - l["y"]) / l["ry"]) + .16 * fbm(x / 22, y / 22, 323, 3).reshape(shape); z = np.where(r < 1.5, z * sst(.9, 1.5, r) + (l["level"] + .9 - 3.2 * (1 - sst(.2, 1.12, r))) * (1 - sst(.9, 1.5, r)), z); return z, area


def calm(z, g):
    """Erosion leaves the mountains too close and too steep for a glen (650 m above the road at 600 m, a wall that hides half of the sky). Beyond 150 m from the road the shapes stay, but only half of what stands above the road is left; the far mountains keep their height."""
    P = grid(g); D = _tree.query(P, workers=-1)[0]; k = np.arange(0, len(LINE), 160); w = 1 / (((P[:, None] - LINE[k][None]) ** 2).sum(-1) + 900) ** 2; base = np.maximum((w * R.Z[k]).sum(1) / w.sum(1), 0); q = z.reshape(-1); f = 1 - .52 * sst(150, 430, D) + .52 * sst(1800, 8000, D); return np.where(q > base, base + (q - base) * f, q).reshape(z.shape)


def macro():
    if not os.path.exists(os.path.join(SIM, "erode.so")): import subprocess; subprocess.run(["clang++", "-O3", "-march=native", "-shared", "-fPIC", "-std=c++17", "-o", os.path.join(SIM, "erode.so"), os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "erode.cpp")], check=True)
    far = far_land(); near, area = near_land(far); near, far = calm(near, NEAR), calm(far, FAR); np.savez(os.path.join(SIM, "terrain.tmp.npz"), far=far.astype(np.float32), near=near.astype(np.float32), area=area.astype(np.float32)); os.replace(os.path.join(SIM, "terrain.tmp.npz"), os.path.join(SIM, "terrain.npz")); print("near", near.min().round(1), near.max().round(1), "far", far.min().round(1), far.max().round(1)); return near, far


# ---------------------------------------------------------------- the land from close by
_z = {}
def rasters():
    if not _z:
        q = np.load(os.path.join(SIM, "terrain.npz")); _z.update(near=q["near"].astype(np.float64), far=q["far"].astype(np.float64)); s = gaussian_filter(_z["near"], 1.6); gy, gx = np.gradient(s, NEAR["cell"]); _z["slope"] = np.hypot(gx, gy); _z["near3"] = np.pad(_z["near"], 0); from scipy.ndimage import spline_filter; _z["near3"] = spline_filter(_z["near"], 3)
    return _z


def inside(P, pad=8.0): x, y = P.T; return (x > NEAR["x0"] + pad) & (y > NEAR["y0"] + pad) & (x < NEAR["x0"] + NEAR["cell"] * (NEAR["w"] - 1) - pad) & (y < NEAR["y0"] + NEAR["cell"] * (NEAR["h"] - 1) - pad)


def raw(P):
    """The rasters alone, smooth between their cells."""
    q = rasters(); m = inside(P); z = np.empty(len(P)); z[m] = lerp(q["near3"], NEAR, P[m], 3); z[~m] = lerp(q["far"], FAR, P[~m]); return z


BEDS = np.concatenate([[-60], np.cumsum(np.random.default_rng(5).uniform(4, 14, 130))])
BEACH = [(-918, 253), (-905, 243), (-893, 232), (-880, 228)]                                             # shingle between the headland and the harbour, where the boats are drawn up


def natural(P, z=None):
    """The land without a road, and how much bare rock it shows (0..1)."""
    x, y = P.T; z = raw(P) if z is None else z; m = inside(P); sl = np.zeros(len(P)); sl[m] = lerp(rasters()["slope"], NEAR, P[m]); beach = np.exp(-(polyline(P, BEACH)[0] / 17) ** 2)
    # Torridon sandstone lies in level beds of 4 to 14 m: steep ground breaks into cliffs and grassy ledges at the same heights far along the slope. Every bed comes and goes, gullies and fallen corners break it up
    crag = sst(.36, .66, sl + .22 * fbm(x / 70, y / 70, 331, 3)) * sst(12, 28, z); q = z + 5.5 * fbm(x / 95, y / 95, 333, 3) + 2.2 * np.abs(fbm(x / 21, y / 21, 334, 3)) + .5 * fbm(x / 5, y / 5, 330, 2); i = np.clip(np.searchsorted(BEDS, q, "right") - 1, 0, len(BEDS) - 2); thick = BEDS[i + 1] - BEDS[i]; f = np.clip((q - BEDS[i]) / thick, 0, 1)
    there = crag * sst(-.12, .30, fbm(x / 62 + i * 13.7, y / 62 - i * 7.1, 335, 3) + .30 * (np.modf(i * .618)[0] - .35)); lo, hi = .34, .34 + np.clip(2.2 / thick, .16, .34); z = z + there * thick * .90 * (sst(lo, hi, f) - f); face = there * sst(lo - .06, lo + .04, f) * (1 - sst(hi - .03, hi + .07, f))
    # the rocky shore: low beds, broken up by the waves
    shore = sst(-4.5, -1.0, z) * (1 - sst(2.6, 5.5, z + 1.2 * fbm(x / 16, y / 16, 345, 3))) * (1 - beach); b2 = 1.25; q2 = (z + .9 * fbm(x / 21, y / 21, 336, 3) + .35 * fbm(x / 4.2, y / 4.2, 337, 2)) / b2; f2 = q2 - np.floor(q2); z = z + shore * (b2 * .85 * (sst(.28, .66, f2) - f2) + .55 * fbm(x / 7.5, y / 7.5, 338, 3))
    # moor: hummocks of peat; everything a little uneven
    land = sst(1.5, 5, z) * (1 - face); z = z + land * (.42 * fbm(x / 9.5, y / 9.5, 341, 3) + .20 * (1 - 2 * np.abs(fbm(x / 3.4, y / 3.4, 342, 2)))) + face * .7 * fbm(x / 2.1, y / 2.1, 343, 3)
    return z, np.clip(np.maximum(face * 1.25, shore * (.55 + .7 * fbm(x / 9, y / 9, 344, 3)) * 1.1), 0, 1), beach


# ---------------------------------------------------------------- the road in the land. level = the ground beside the tarmac stays level so far (m from the centre line), cut = steepest slope uphill, fill = downhill
#        s, level, cut, fill
SIDE = {-1: [(0, 4.0, .45, .35), (180, 4.0, .45, .40), (222, 5.3, .5, .85), (398, 5.3, .5, .85), (415, 4.2, .8, .6), (450, 4.2, 1.2, .6), (470, 4.4, 1.5, .6), (508, 4.4, 1.4, .6), (520, 5.3, .7, .8), (560, 5.3, .5, .9), (625, 5.0, .5, .8), (665, 4.4, .6, .6), (1050, 4.3, .6, .55), (1082, 5.2, .6, .8), (1170, 5.2, .6, .9), (1225, 5.0, .6, .8), (1330, 5.0, .5, .7),
             (1350, 5.6, .4, .42), (1388, 6.2, .4, .38), (1398, 7.6, .4, 9.0), (1604, 7.6, .4, 9.0)],
        1: [(0, 4.2, .5, .4), (195, 4.3, .6, .5), (225, 4.5, 1.7, .6), (398, 4.5, 1.7, .6), (412, 5.6, 1.0, .7), (448, 5.6, .8, .85), (462, 5.3, .5, .9), (508, 5.3, .5, .9), (522, 4.2, .9, .6), (560, 4.3, 1.1, .6), (625, 4.5, .9, .6), (665, 4.4, .8, .6), (1050, 4.4, .9, .6), (1085, 4.4, 1.5, .6), (1300, 4.5, 1.4, .6), (1330, 5.5, .8, .5), (1352, 17, .7, .4), (1400, 21, .75, .4), (1604, 21, .75, .4)]}


def side_of(s, d, k): a = [table3(SIDE[q], s, k) for q in (-1, 1)]; return np.where(d > 0, a[1], a[0])
def table3(rows, s, k): r = np.asarray(rows, float); return np.interp(s, r[:, 0], r[:, k])


def road_top(s, d): return R._i(s, R.Z) + R.surface(s, d)["z"] + R.verge(s, d)                                 # the road mesh, which reaches out to about 4.1 m


def height(P, s=None, d=None, full=False):
    """Final ground. Closer than 2.95 m it stays hidden under the road mesh. full: also bare rock and beach."""
    if s is None: s, d = project(P)
    x, y = P.T; ad = np.abs(d); side = np.sign(d); z, rock, beach = natural(P); near = ad < 150
    if near.any():
        S, D, A, q = s[near], d[near], ad[near], side[near]; X, Y = x[near], y[near]; e, cut, fill = (side_of(S, D, k) for k in (1, 2, 3)); edge = np.minimum(A, e); wob = .5 * fbm(S / 5.5, q * 4.0, 351, 3); zr = R._i(S, R.Z); t = R.tidy(S)
        base = zr + R.verge(S, np.minimum(A, 14) * q) - .018 * np.minimum(A, 3.3) - R._i(S, R.BANK) * np.clip(D, -4.5, 4.5) - (np.clip(np.minimum(A, 6) - R.HALF_W, 0, 9) * .055 * (1 - sst(3.5, 6, A)) + .45 * .055 * sst(3.5, 6, A) + .045) * t - .02 * (1 - t)
        run = np.maximum(A - e - .35 * wob, 0); rough = sst(0, 3, run) * (.35 * fbm(X / 3.1, Y / 3.1, 352, 3) * np.clip(cut, .3, 1.6)); hi = base + run * cut + .18 * run * run / (run + 4) * (cut > 1) + rough * (cut > .75); lo = base - run * fill + rough * .4; n = z[near]
        k = .35 + .10 * run; up = n - hi; n2 = hi + np.where(up > -k, np.where(up < k, -((k - up) ** 2) / (4 * k), 0) * 0 + np.minimum(up, 0) - np.maximum(k - np.abs(up), 0) ** 2 / (4 * k), up); dn = n2 - lo; z2 = lo + np.maximum(dn, 0) + np.maximum(k - np.abs(dn), 0) ** 2 / (4 * k)
        w = 1 - sst(110, 150, A); z[near] = z2 * w + n * (1 - w); bare = sst(.6, 1.0, cut) * np.exp(-(np.maximum(np.abs(n - hi) - 1, 0) / 1.5) ** 2) * sst(.8, 2.0, run) * (n > hi - 1.5) * w; rock[near] = np.maximum(rock[near] * sst(.2, 1.4, run), bare * sst(1.05, 1.5, cut))
        # the burn has worn its way down to the road and goes through under the bridge
        m = A < 4.7
        if m.any(): i = np.nonzero(near)[0][m]; k = sst(4.0, 4.6, A[m]); wob = .20 * fbm(S[m] / 1.6, q[m] * 5.0, 261, 3) * sst(3.35, 3.85, A[m]) * t[m]; z[i] = road_top(S[m], D[m] + q[m] * wob) * (1 - k) + z[i] * k
        z[near] += .03 * sst(2.95, 3.3, A) * (1 - sst(4.1, 4.9, A)) * t
    return (z, rock, beach) if full else z


if __name__ == "__main__": macro()
