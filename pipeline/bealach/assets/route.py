"""Bealach na Mara, the second stage: centre line, height, banking and the surface of the road. numpy only.

The folder pipeline/bealach has the shape of the film project (assets/, sim/), so the scripts of pipeline/road and pipeline/stage build this stage with FILM_DIR=pipeline/bealach. The interface and surface() are those of
the film's route.py (rallybench-film, MIT); line, profile, puddles, washed-out places and verges are this stage's own.

Curvilinear coordinates: s = metres along the centre line, d = metres to the RIGHT of it. x east, y north, z above the sea at half tide."""
import numpy as np

DS = 0.25
HALF_W = 2.45                      # paved half width, modulated by edge(): the car, its splashes and the shaders know this lane
#        length, radius (+ right, - left, 0 straight)
SEG = [(60, 0), (80, -210), (55, 160), (25, 0), (95, -75), (90, 0), (48, -17.5), (62, 0), (50, 19), (60, 0),                           # the pass, the bend round the crag, two hairpins
       (80, 115), (28, 0), (85, -85), (40, 0), (60, 150), (75, 0), (72, -62), (22, 0),                                                 # the wood in the glen, down to the shore
       (80, 70), (45, 0), (70, -160), (75, 98), (247, 0)]                                                                              # along the sea, round the headland, the village
L = float(sum(a for a, _ in SEG)); assert L == 1604                                                                                    # like the first stage: clock, map, light strips and the 16 bit places (s * 20) are made for it
S = np.arange(0, L + DS / 2, DS)
JUMP = 952.0
# gradient: (s, dz/ds). Level at both ends, because the world goes on there as its mirror image
GRADE = [(0, 0), (30, -.010), (80, -.045), (140, -.065), (200, -.080), (250, -.100), (310, -.125), (385, -.115), (415, -.080), (450, -.075), (475, -.130), (505, -.115), (530, -.080), (565, -.080), (600, -.125), (650, -.135), (710, -.115),
         (770, -.080), (830, -.100), (890, -.115), (925, -.060), (942, -.035), (968, -.125), (1010, -.130), (1060, -.105), (1110, -.090), (1160, -.075), (1210, -.055), (1260, -.044), (1320, -.026), (1375, -.006), (1405, 0), (1604, 0)]
OWN_POOLS = OPEN_ENDS = True                   # tells pipeline/stage/film.py not to add the puddles of the film
VERGE_Q, LAND_UNIT = 1024.0, 1e-3    # coarser steps than in the wood: hairpins and cliffs do not fit into 16 m
QUAY = 2.9                         # height of the road in the village


def _smooth(y, metres):
    n = max(3, int(metres / DS) | 1); w = np.hanning(n + 2)[1:-1]; w /= w.sum()
    return np.convolve(np.pad(y, n // 2, mode="edge"), w, mode="valid")


def _build():
    k = np.zeros_like(S); a = 0.0
    for ln, r in SEG:
        if r: k[(S >= a) & (S < a + ln)] = 1.0 / r
        a += ln
    k = _smooth(k, 26.0)
    calm = np.clip(np.minimum(S / 40, (L - S) / 120), 0, 1); k += calm * (0.0010 * np.sin(S * 0.047 + 2.0) + 0.0008 * np.sin(S * 0.083 + 0.7))         # hand-driven roads are never exact arcs; exactly straight at the mirror planes
    h = np.concatenate([[0], np.cumsum((k[1:] + k[:-1]) / 2 * DS)])            # heading, + = clockwise from +Y
    x = np.concatenate([[0], np.cumsum(np.sin((h[1:] + h[:-1]) / 2) * DS)])
    y = np.concatenate([[0], np.cumsum(np.cos((h[1:] + h[:-1]) / 2) * DS)])
    g = _smooth(np.interp(S, *zip(*GRADE)), 30.0); z = np.concatenate([[0], np.cumsum((g[1:] + g[:-1]) / 2 * DS)]); z += QUAY - z[-1]
    wave = np.clip(np.minimum(S / 25, (1420 - S) / 60), .12, 1) * np.clip((L - S) / 30, 0, 1) * np.clip(S / 25, 0, 1)
    z += wave * (0.055 * np.sin(S / 5.3 + 2) * np.sin(S / 37.0 + 1) + 0.035 * np.sin(S / 2.9 + 3) * np.sin(S / 23.0))                                  # long-wave bumps the suspension feels
    z += 0.40 * np.exp(-((S - JUMP) / 8.0) ** 2)                                                                                                        # the crest in the wood
    bank = np.clip(_smooth(k, 12.0) * 3.2, -0.055, 0.055)                                                                                               # + = falls to the right
    return k, h, x, y, z, bank


K, HEAD, X, Y, Z, BANK = _build()
_i = lambda s, a: np.interp(s, S, a)


def centre(s): return np.stack([_i(s, X), _i(s, Y), _i(s, Z)], -1)
def heading(s): return _i(s, HEAD)
def right(s): h = heading(s); return np.stack([np.cos(h), -np.sin(h)], -1)
def ahead(s): h = heading(s); return np.stack([np.sin(h), np.cos(h)], -1)
def xy(s, d): r = right(s); return np.stack([_i(s, X) + r[..., 0] * d, _i(s, Y) + r[..., 1] * d], -1)


# ---------------------------------------------------------------- noise, identical everywhere it is used
def vnoise(x, y, seed=0):
    x = np.asarray(x, float); y = np.asarray(y, float)
    ix, iy = np.floor(x).astype(np.int64), np.floor(y).astype(np.int64); fx, fy = x - ix, y - iy
    fx, fy = fx * fx * fx * (fx * (fx * 6 - 15) + 10), fy * fy * fy * (fy * (fy * 6 - 15) + 10)

    def h(a, b):
        q = (a * 374761393 + b * 668265263 + seed * 2246822519) & 0xFFFFFFFF
        q = ((q ^ (q >> 13)) * 1274126177) & 0xFFFFFFFF; return (q ^ (q >> 16)) / 4294967295.0 * 2 - 1
    return (h(ix, iy) * (1 - fx) + h(ix + 1, iy) * fx) * (1 - fy) + (h(ix, iy + 1) * (1 - fx) + h(ix + 1, iy + 1) * fx) * fy


def fbm(x, y, seed=0, oct=4, gain=0.5):
    v, a, t = 0, 1.0, 0
    for o in range(oct): v = v + a * vnoise(x, y, seed + o * 17); t += a; a *= gain; x = x * 2.03 + 5.7; y = y * 2.03 + 9.1
    return v / t


sst = lambda a, b, x: (lambda t: t * t * (3 - 2 * t))(np.clip((x - a) / (b - a), 0, 1))
def table(rows, s): r = np.asarray(rows, float); return np.interp(s, r[:, 0], r[:, 1])


def edge(s, side):
    """Paved half width on side -1 / +1, broken edge included."""
    return HALF_W + 0.16 * fbm(s / 14.0, side * 3.3, 5, 3) + 0.10 * fbm(s / 1.7, side * 7.7, 6, 3) - 0.05


# ---------------------------------------------------------------- repair patches: (s0, s1, d0, d1, skew)
def _patches():
    r = np.random.default_rng(23); out = []; s = 6.0
    while s < L - 8:
        w = r.uniform(0.7, 2.6); l = r.choice([r.uniform(0.8, 2.5), r.uniform(4, 15)], p=[.55, .45]); d = r.uniform(-2.35, 2.35 - w)
        if r.random() < .3: d = r.choice([-2.5, 2.5 - w])
        out.append((s, s + l, d, d + w, r.uniform(-.12, .12))); s += l * r.uniform(.3, 1.0) + r.exponential(15.0)
    return np.array(out)


PATCH = _patches()


def patch_sd(s, d):
    """Signed distance to the nearest repair patch, negative inside, corners wobble a little."""
    s = np.asarray(s, float); d = np.asarray(d, float); best = np.full(np.broadcast(s, d).shape, 9.0)
    wob = 0.035 * fbm(s * 2.1, d * 2.1, 31, 3)
    for a, b, c, e, k in PATCH:
        m = (s > a - 2) & (s < b + 2)
        if not m.any(): continue
        ss, dd = s[m], d[m] + (s[m] - (a + b) / 2) * k; qx = np.abs(ss - (a + b) / 2) - (b - a) / 2 + .05; qy = np.abs(dd - (c + e) / 2) - (e - c) / 2 + .05
        sd = np.hypot(np.maximum(qx, 0), np.maximum(qy, 0)) + np.minimum(np.maximum(qx, qy), 0) - .05; best[m] = np.minimum(best[m], sd)
    return best + wob


# gravel and sand washed over the road: (s centre, half length, side, strength). At the foot of the slopes, on the inside of the hairpins, at the burn, sand near the beach
WASH = [(108, 12, 1, .7), (205, 14, 1, .9), (287, 10, 1, .6), (352, 11, 1, .8), (430, 13, -1, 1.0), (462, 9, -1, .7), (541, 13, 1, 1.0), (592, 12, 1, .8), (668, 10, 1, .6), (775, 13, -1, .9), (842, 9, 1, .5), (1030, 14, -1, .9), (1126, 13, 1, 1.0), (1196, 10, 1, .6),
        (1262, 14, -1, .9), (1322, 11, 1, .8), (1383, 12, -1, .7)]
# standing water: (s, d, half length, half width, depth m)
POOL = [(26, 1.4, 5.0, .55, .025), (52, -1.3, 5.5, .6, .025), (84, 1.1, 6.0, .6, .03), (121, -1.35, 7, .55, .03), (158, 1.25, 6, .6, .03), (183, -.9, 4.0, .75, .025), (228, 1.4, 7, .55, .03), (262, -1.35, 5, .5, .025), (322, 1.3, 8, .55, .03), (376, -1.1, 6, .6, .025),
        (412, .9, 4, .8, .03), (478, 1.35, 6, .5, .025), (532, -1.0, 5, .8, .03), (584, 1.1, 7, .8, .045), (604, -.9, 6.5, 1.0, .05), (655, 1.35, 6, .55, .025), (722, -1.2, 7, .6, .03), (790, 1.2, 6, .6, .03), (838, -1.0, 6.5, .9, .04), (872, .9, 6, .9, .04),
        (911, -1.25, 6, .6, .03), (985, 1.2, 7, .6, .03), (1052, -1.1, 6, .6, .03), (1112, 1.25, 7, .55, .03), (1172, -.8, 4.5, .7, .034), (1206, 1.0, 5.0, .62, .034), (1248, -1.15, 6, .6, .03), (1306, .95, 5, .62, .03), (1352, -1.2, 5, .6, .03),
        (1398, 1.0, 5.5, .7, .034), (1432, -.65, 5.0, .7, .032), (1466, 1.15, 5.5, .6, .03), (1512, -.9, 5.5, .7, .034), (1548, .8, 6, .6, .03), (1574, -1.1, 4.5, .55, .025)]


def surface(s, d):
    """Road height above the centre line profile Z(s), plus masks. Returns dict of arrays."""
    s, d = np.broadcast_arrays(np.asarray(s, float), np.asarray(d, float)); ad = np.abs(d)
    we = np.where(d < 0, edge(s, -1), edge(s, 1)); over = ad - we                                     # > 0 = off the tarmac
    z = -0.018 * np.sqrt(ad * ad + .16) - _i(s, BANK) * d
    rut = np.exp(-((ad - 0.80) / 0.30) ** 2); rd = 0.010 + 0.008 * fbm(s / 22, np.sign(d) * 2., 41, 2)
    z -= rut * rd
    lump = 0.013 * fbm(s / 2.6, d / 1.5, 42, 3) + 0.006 * fbm(s / .7, d / .6, 43, 2)
    z += lump
    psd = patch_sd(s, d); z += np.where(over < 0, 0.009 * sst(.03, -.05, psd) + .004 * sst(-.02, -.12, psd) * fbm(s * 2.3, d * 2.3, 44, 2), 0)
    pool = np.zeros_like(z)
    for ps, pd, pl, pw, dep in POOL:
        m = np.abs(s - ps) < pl * 1.8
        if m.any():
            q = ((s[m] - ps) / pl) ** 2 + ((d[m] - pd - .12 * np.sin(s[m] / 1.7)) / pw) ** 2; pool[m] = np.maximum(pool[m], dep * np.exp(-q * 1.1))
    z -= pool
    # broken edge, gravel shoulder
    z -= sst(-.12, .08, over) * (.012 + .040 * sst(-.35, .65, fbm(s / 2.4, np.sign(d) * 4., 55, 3))) * tidy(s) + np.clip(over, 0, 9) * .055 * sst(0, .5, over) * tidy(s)
    dirt = sst(-.55, .10, over + .28 * fbm(s / 2.2, d / 1.1, 51, 4) + .10 * fbm(s * 1.7, d * 1.7, 52, 3))
    for ws_, wl, side, st in WASH:
        m = np.abs(s - ws_) < wl * 2
        if m.any():
            ex = np.exp(-((s[m] - ws_) / wl) ** 2); reach = HALF_W + .25 - (2.0 * ex * st) + .5 * fbm(s[m] / 1.9, d[m] / .8, 53, 4)
            dirt[m] = np.maximum(dirt[m], sst(.0, .55, d[m] * side - reach) * ex ** .4)
    z += np.where(over < .3, .010 * dirt * (1 + fbm(s * 2.7, d * 2.7, 54, 3)), 0)
    # water: a plane slightly above the smoothed surface, so ruts and hollows fill first
    level = -.018 * np.sqrt(ad * ad + .16) - _i(s, BANK) * d - .0132 + .0065 * fbm(s / 17, d / 3, 61, 3) + .35 * np.minimum(pool, .02)
    level = level - .050 * sst(-.30, .0, over) + .030 * sst(.25, .75, vnoise(s / 6.5, np.sign(d) * 9., 62)) * sst(-.5, -.05, over)      # the broken edge drains, only here and there water stands along it
    water = np.where(over < .25, level - z, -.03)
    return dict(z=z, over=over, patch=psd, dirt=np.clip(dirt, 0, 1), water=water, pool=pool, rut=rut)


# ---------------------------------------------------------------- what stands beside the road, by section
# s, clear width left / right (m from the centre line to the first trees), tree density left / right (0-1), share of "deep forest" trees, birch share left / right. Trees grow from the burn (590) to the shore only
ZONE = np.array([(0, 60, 60, 0, 0, 0, .8, .8), (560, 40, 40, 0, 0, 0, .9, .9), (600, 15, 11, .15, .30, 0, .9, .9), (640, 9, 7.5, .45, .60, 0, .8, .8), (700, 7, 6.5, .70, .80, .15, .45, .50), (760, 6, 6, .85, .90, .45, .20, .25), (830, 5.6, 5.6, .95, .95, .7, .10, .12),
                 (900, 6, 6, .90, .90, .5, .12, .15), (960, 7, 6.5, .80, .85, .3, .25, .25), (1010, 8, 7, .55, .75, .1, .5, .4), (1060, 13, 8, .22, .55, 0, .7, .6), (1100, 30, 10, .03, .30, 0, .9, .7), (1160, 40, 14, 0, .16, 0, .9, .8), (1240, 40, 17, 0, .12, 0, .9, .9),
                 (1330, 40, 24, 0, .10, 0, .9, .9), (1400, 60, 34, 0, .10, 0, .9, .8), (1604, 60, 34, 0, .12, 0, .9, .8)], float)


def zone(s, side):
    """clear width, density, deep-forest share, birch share for side -1 (left) / +1 (right)."""
    s = np.asarray(s, float); g = lambda c: np.interp(s, ZONE[:, 0], ZONE[:, c]); r = np.asarray(side) > 0
    return np.where(r, g(2), g(1)), np.where(r, g(4), g(3)), g(5), np.where(r, g(7), g(6))


def openness(s):
    """0 = under a closed canopy, 1 = open sky. Drives fog brightness and the exposure curve."""
    return table([(0, 1), (590, 1), (650, .82), (720, .52), (790, .34), (860, .28), (930, .34), (990, .46), (1040, .72), (1090, .95), (1130, 1), (1604, 1)], np.asarray(s, float))


def tidy(s):
    """1 = broken edge and falling shoulder of a hill road, 0 = level ground beside the tarmac: the quay of the village."""
    return 1 - sst(1385, 1410, np.asarray(s, float))



def street_paved(s, d):
    """1 where the ground beside the tarmac of the village is firm: setts and pavement on the right, setts and quay on the left (src/render/wgsl/setts.wgsl, make_village.py)."""
    s, d = np.broadcast_arrays(np.asarray(s, float), np.asarray(d, float)); return np.where(d > 0, sst(1384, 1386, s) * (d < 10.6), sst(1384, 1386, s) * (d > np.where(s > 1396.5, -11.3, -6.4))).astype(float)


def street_laid(s, d):
    """What lies on the land there, in metres: the pavement behind its kerb. For the wheels only, the picture has it as a mesh of its own."""
    s, d = np.broadcast_arrays(np.asarray(s, float), np.asarray(d, float)); return .055 * sst(5.45, 5.62, d) * (d < 10.7) * sst(1386.6, 1387.2, s)


# depth of the ditch in metres, left and right: only where water comes down from the hill, not under walls and not in the village
DITCH = {-1: [(0, .24), (70, .22), (100, .10), (205, .05), (400, .02), (425, .06), (455, .26), (510, .24), (530, .06), (570, .05), (640, .14), (900, .20), (1040, .16), (1075, .05), (1340, .02), (1385, 0), (1604, 0)],
         1: [(0, .22), (90, .30), (210, .34), (395, .30), (415, .05), (455, .05), (510, .05), (535, .12), (570, .32), (700, .30), (1040, .30), (1090, .26), (1310, .24), (1345, .08), (1375, 0), (1604, 0)]}


def ditch(s, side): s = np.asarray(s, float); return np.where(np.asarray(side) > 0, table(DITCH[1], s), table(DITCH[-1], s))


def verge(s, d):
    """Extra height outside the tarmac: ditch and the start of the bank. Same function for the road mesh and the terrain mesh."""
    s, d = np.broadcast_arrays(np.asarray(s, float), np.asarray(d, float)); side = np.sign(d); over = np.abs(d) - HALF_W; D = ditch(s, side) * (1 + .4 * fbm(s / 19, side * 5.0, 71, 2)); t = tidy(s)
    return -D * np.exp(-((over - 1.55) / .62) ** 2) + sst(.35, 1.2, over) * (.050 * fbm(s / 1.3, d / 1.3, 72, 3) + .03 * fbm(s / .45, d / .45, 73, 2)) * (.12 + .88 * t)


if __name__ == "__main__":
    print("length", L, "x", X.min().round(), X.max().round(), "y", Y.min().round(), Y.max().round(), "top", Z.max().round(1), "steepest %", (np.gradient(Z, DS).min() * 100).round(1), "Rmin", (1 / np.abs(K).max()).round(1), "end", X[-1], Y[-1], "ahead", ahead(L), "heading", np.degrees(HEAD[-1]).round(2))
