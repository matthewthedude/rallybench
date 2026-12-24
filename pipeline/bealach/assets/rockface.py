"""A wall of bedded sandstone, SIZE x SIZE metres, that repeats in both directions. make() -> [N, N, 4], 0 .. 1, row = height, column = way along the wall:
slope along the wall and slope upwards (.5 + s / RANGE), colour (.5 = mean), light that gets into the corners. Read by moor_mix() of src/render/wgsl/moor.wgsl for all steep rock that is not built stone by stone (cut.py).

Beds of three sizes lie inside each other, each cut into blocks that stand out or back. Those steps are what one sees; with a groove around every block it was a brick wall. Soil fills every step to the slope LEDGE, which lies level on a wall of 51 degrees: there the shader lets grass grow."""
import numpy as np
from scipy.fft import irfft, irfft2, rfft, rfft2
from scipy.spatial import cKDTree

N, SIZE, RANGE, LEDGE = 2048, 40.0, 5.0, 1.6
def sst(a, b, x): t = np.clip((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t)


def make(seed=84):
    q = np.random.default_rng(seed); m = SIZE / N; X, Y = np.meshgrid(*[(np.arange(N) + .5) * m] * 2); fx, fy = np.fft.rfftfreq(N, m)[None] * 2 * np.pi, np.fft.fftfreq(N, m)[:, None] * 2 * np.pi
    soft = lambda a, wx, wy: irfft2(rfft2(a, workers=-1) * np.exp(-((fx * wx) ** 2 + (fy * wy) ** 2) / 2), (N, N), workers=-1); blur = lambda a, w: soft(a, w, w)
    def band(wx, wy): a = soft(q.standard_normal((N, N)), wx, wy); return (a - a.mean()) / a.std()                                                                                         # noise without detail below wx, wy metres
    def line(w): a = irfft(rfft(q.standard_normal(N)) * np.exp(-(fx[0] * w) ** 2 / 2), N); return ((a - a.mean()) / a.std())[:, None]                                                    # the same along the height
    wrap = lambda a: (a + SIZE / 2) % SIZE - SIZE / 2

    def blocks(x, thick, wide, out, lean, tilt):
        """Beds about `thick` metres high, cut into blocks about `wide` times as long. Each stands out by `out` (spread, metres) and is steeper than the wall by `lean`: that makes the ledge on top of it. -> height, colour"""
        T = []
        while sum(T) < SIZE: T.append(thick * np.clip(q.lognormal(0, .5), .35, 2.8))
        T = np.array(T) * SIZE / sum(T); low = np.concatenate([[0], np.cumsum(T)[:-1]]); joints, last = [], []; n = 0
        for k, t in enumerate(T):
            p = [q.uniform(0, t * wide)]
            while p[-1] < SIZE: p.append(p[-1] + t * wide * np.clip(q.lognormal(0, .65), .22, 4))
            p = np.array(p[:-1]); joints.append(1000 * k + np.concatenate([[p[-1] - SIZE], p, [p[0] + SIZE]])); last.append((n, n + len(p))); n += len(p) + 2                              # (the block across the seam stands at both ends)
        joints = np.concatenate(joints); same = np.arange(n)
        for a, b in last: same[a] = b
        i = np.searchsorted(low, y.ravel(), "right") - 1; v = y.ravel() - low[i] - T[i] / 2; u = 1000 * i + (x.ravel() + q.normal(0, .22, len(T))[i] * v) % SIZE; j = np.searchsorted(joints, u, "right") - 1; mid = u - (joints[j] + joints[np.minimum(j + 1, n - 1)]) / 2; j = same[j]
        h = q.normal(0, .7 * out, len(T))[i] + q.normal(0, out, n)[j] + q.normal(0, tilt, n)[j] * np.clip(mid, -2, 2) + (lean.ravel() * q.uniform(.35, 1.45, len(T))[i] + q.normal(0, tilt, n)[j]) * v; return h.reshape(N, N), (q.normal(0, 1, len(T))[i] + q.normal(0, .7, n)[j]).reshape(N, N)

    y = (Y + .55 * band(9, 6) + .13 * band(1.7, 1.3) + .045 * band(.36, .3)) % SIZE; way = lambda: X + .40 * band(2.6, 2.2) + .15 * band(.7, .6) + .06 * band(.22, .2); x = way()
    ledge = lambda wx, wy: .10 + .90 * sst(-1.0, 1.1, band(wx, wy)); h, tone = blocks(x, 2.7, 2.8, .30, .42 * ledge(4.5, 2.0), .07); a, t = blocks(way(), 1.0, 2.4, .16, .24 * ledge(2.5, 1.2), .10); w = .30 + .70 * sst(-.8, .9, band(5, 3)); h += a * w; tone += .7 * t * w; a, t = blocks(way(), .33, 3.0, .055, .10 * ledge(2, 1), .12); w = .12 + .88 * sst(.0, 1.2, band(7, 1.8)); h += a * w; tone += .6 * t * w
    for c in q.uniform(0, SIZE, 5): far = np.abs(wrap(x - c - .7 * line(3.5) - .18 * line(.6))); wide = .14 + .22 * sst(-1, 1.5, line(2)); h -= .95 * sst(-.2, 1.1, line(3.2)) * np.exp(-(far / wide) ** 1.4)                       # clefts through many beds, that come and go
    for n, tilt, out in ((1000, .17, .040), (6500, .15, .011)):                                                                                                                             # broken faces
        P = q.uniform(0, SIZE, (n, 2)) * [1, 1.5]; k = cKDTree(P, boxsize=[SIZE, SIZE * 1.5]).query(np.stack([x % SIZE, y * 1.5 % (SIZE * 1.5)], -1).reshape(-1, 2), workers=-1)[1].reshape(N, N); h += q.normal(0, out, n)[k] + q.normal(0, tilt, n)[k] * wrap(x - P[k, 0]) + q.normal(0, tilt, n)[k] * wrap(y - P[k, 1] / 1.5)
    h += .22 * band(4.5, 3.5) + .09 * band(1.3, 1.1) + .035 * band(.45, .4) + .016 * band(.16, .13) + .007 * band(.07, .055); h = np.minimum(h, blur(h, .22) + .10); h = np.minimum(h, blur(h, .07) + .018); up = np.arange(2 * N)[:, None] * m * LEDGE
    lip = soft(h, .35, .03); soil = (np.maximum.accumulate(np.concatenate([lip, lip]) + up, 0) - up)[N:]; h += sst(.02, .12, soil - lip) * np.maximum(soil - h, 0)                          # (over the lip as it is on average: over every bump of it the soil had upright ribs that turned away from the sun, black stripes on every ledge)
    h = blur(h, 1.1 * m) + .005 * band(.06, .05); gx, gy = ((np.roll(h, -1, a) - np.roll(h, 1, a)) / (2 * m) for a in (1, 0)); hole = sum(k * np.maximum(blur(h, w) - h, 0) / w for w, k in ((.09, .5), (.30, .9), (1.0, 1.2), (3.0, .9))); light = 1 / (1 + 1.3 * hole)
    run = sst(.8, 2.3, band(.15, 1.6) + .5 * band(.6, 4)); pale = sst(.6, 1.9, band(.5, .38) + 5 * (h - blur(h, .4))); tone = (1 + .085 * tone + .07 * band(2.8, 1.7) + .05 * band(.5, .35) + .04 * band(.06, .05)) * (1 - .30 * run) + .20 * pale * (1 - run); tone /= tone.mean()
    return np.stack([.5 + gx / RANGE, .5 + gy / RANGE, tone * .5, light], -1).clip(0, 1).astype(np.float32)
