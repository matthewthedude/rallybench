"""Shape of the finished road and the slow changes along it: the numpy part of the film's road_mat.py (rallybench-film, MIT) for this stage. mesh.py builds the road with it."""
import numpy as np
import route as R, terrain as T
from route import sst, fbm


STAGE_LOW = .05                                       # how far the shoulder is lowered at its outer edge, in metres; pipeline/stage/ground.py asks for it


class Terrain:
    """The land beside the road, asked for its height at any point: the road mesh ends in it."""
    ok = True; low = STAGE_LOW
    def __init__(t, s0, s1): pass
    def __call__(t, xy): return T.height(np.asarray(xy, float))


def bites(s, sd): n = fbm(s / 1.3, sd * 3., 81, 4); return (.10 * np.maximum(n - .10, 0) ** 1.0 + .045 * fbm(s / .31, sd * 5., 84, 3) - .02 * (n < 0) * -n) * (.25 + .75 * R.tidy(s))


def shape(s, d, ter):
    """Height of the finished road at (s, d) and the masks of route.surface. Differs from the driven surface only beyond the wheels: a sharp broken edge, a low shoulder that dives into the land."""
    q = R.surface(s, d); ov = q["over"]; sd = np.sign(d); t = R.tidy(s); drop = (.012 + .040 * sst(-.35, .65, fbm(s / 2.4, sd * 4., 55, 3))) * t; jag = bites(s, sd)
    z = q["z"] + drop * (sst(-.12, .08, ov) - sst(-.020, .022, ov + jag)) - ter.low * t * sst(.05, .46, ov + jag) + .010 * sst(.02, .12, ov) * fbm(s / .23, d / .23, 82, 2) * t; z = R._i(s, R.Z) + z + R.verge(s, d)
    m = np.abs(d) > 3.02
    if ter.ok and m.any(): h = ter(R.xy(s[m], d[m])); a = np.abs(d[m]); n = fbm(s[m] / .8, d[m] / .8, 83, 3); w = sst(3.05, 3.50, a + .15 * n); z[m] = z[m] * (1 - w) + (h + .014 + .045 * n - .085 * sst(3.35, 4.0, a)) * w
    return z, q


def mask(S_, D_, f):
    """Slow changes along the road, 0..1: how cracked, how many needles, how much moss, how fat the bitumen."""
    ad = np.abs(D_); ov, dirt = f["over"], f["dirt"]; _, dl, deep, _ = R.zone(S_, 1); trees = np.clip((dl + R.zone(S_, -1)[1]) * .5, 0, 1); spr = 1 - .5 * (R.zone(S_, -1)[3] + R.zone(S_, 1)[3]); rutd = np.exp(-((ad - .82) / .42) ** 2); worn = 1 - .55 * sst(1380, 1420, S_)
    sev = sst(-.18, .42, fbm(S_ / 23, D_ / 9, 311, 3) + .22 * rutd + .30 * sst(-.9, -.2, ov) - .06) * worn; fat = sst(.05, .50, fbm(S_ / 9, D_ / .8, 312, 3) + .30 * rutd - .10)
    mid = np.exp(-((D_ + .10 * fbm(S_ / 6, 0 * S_, 313, 2)) / .34) ** 2); edge = sst(-.75, -.04, ov); n = fbm(S_ / 5, D_ / 1.6, 314, 3)
    ndl = np.clip(trees * (.25 + .75 * deep) * (.35 + .65 * spr) * (1.05 * edge * (.65 + .8 * n) + .75 * mid * (.55 + n) + .05), 0, .97); damp = .35 + .65 * trees; moss = damp * np.clip(edge * sst(-.25, .45, fbm(S_ / 3.1, D_ / 1.2, 315, 3) + .25 * deep) + .62 * mid * sst(.05, .55, fbm(S_ / 7, 0 * S_ + 3, 316, 2) + .25 * deep), 0, 1) * (1 - .6 * dirt * (ov < 0)); return dict(sev=sev, fat=fat, ndl=ndl, moss=moss)
