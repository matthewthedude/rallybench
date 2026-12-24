"""Tiling textures of the village, worked out with numpy: layers of 1024 x 1024 under each other (order = MATS in build_mesh.py). Row = v upwards, column = u to the right.
base: colour (paintable things are light grey and get their colour from the vertex); nrm: slopes along u, v; orm: R small hollows, G roughness, B how much of the vertex colour is taken."""
import os
import numpy as np
from scipy.ndimage import gaussian_filter
from scipy.spatial import cKDTree

N = 1024; Y, X = np.mgrid[0:N, 0:N].astype(np.float32); LAYERS = ("harl", "slate", "rubble", "ashlar", "concrete", "boards", "iron", "net", "wood", "paint", "signs", "weather")
def sst(a, b, x): t = np.clip((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t)
def mix(a, b, t): t = np.asarray(t)[..., None]; return np.asarray(a, np.float32) * (1 - t) + np.asarray(b, np.float32) * t
def blur(a, s): return gaussian_filter(a, s, mode="wrap")
def lin(h): c = np.array([int(h[i:i + 2], 16) / 255 for i in (1, 3, 5)]); return np.where(c <= .04045, c / 12.92, ((c + .055) / 1.055) ** 2.4)
def enc(c): c = np.clip(c, 0, 1); return np.where(c <= .0031308, c * 12.92, 1.055 * c ** (1 / 2.4) - .055)


def grad(cu, cv, seed):
    """One octave of gradient noise with cu x cv cells on the tile, about -1 .. 1."""
    a = np.random.default_rng(seed).uniform(0, 2 * np.pi, (cv, cu)); gx, gy = np.cos(a), np.sin(a); x, y = (X + .5) * cu / N, (Y + .5) * cv / N; i, j = np.floor(x).astype(int), np.floor(y).astype(int); f, g = x - i, y - j; u, v = f ** 3 * (f * (f * 6 - 15) + 10), g ** 3 * (g * (g * 6 - 15) + 10); s = 0
    for p in (0, 1):
        for q in (0, 1): I, J = (i + p) % cu, (j + q) % cv; s = s + (gx[J, I] * (f - p) + gy[J, I] * (g - q)) * (u if p else 1 - u) * (v if q else 1 - v)
    return (s * 1.5).astype(np.float32)


def fbm(cu, cv, seed, oct=5, gain=.5): s, a, t = 0, 1.0, 0; return sum(grad(min(cu << k, N // 2), min(cv << k, N // 2), seed * 31 + k) * gain ** k for k in range(oct)) / sum(gain ** k for k in range(oct)) * 1.6


def cells(p, k=3, stretch=(1, 1)):
    """Distances to and numbers of the k nearest of the points p (0 .. N, periodic)."""
    st = np.array(stretch, float); t = cKDTree((p % N) * st, boxsize=N * st); d, i = t.query(np.stack([X.ravel() + .5, Y.ravel() + .5], 1) * st, k=k, workers=-1); return d.reshape(N, N, k).astype(np.float32), i.reshape(N, N, k)


def slopes(h, metres):
    """h in metres on a tile of so many metres."""
    e = metres / N; return np.stack([(np.roll(h, -1, 1) - np.roll(h, 1, 1)) / (2 * e), (np.roll(h, -1, 0) - np.roll(h, 1, 0)) / (2 * e)], -1)
def normal(h, metres, gain=1.0): s = -slopes(h, metres) * gain; n = np.concatenate([s, np.ones((N, N, 1), np.float32)], -1); return n / np.linalg.norm(n, axis=-1, keepdims=True)
def hollow(h, r, depth): return np.clip(1 - np.maximum(blur(h, r) - h, 0) / depth, 0, 1)                    # 1 on top, less in the depths


def scatter(n, seed): return np.random.default_rng(seed).uniform(0, N, (n, 2))


# every maker returns colour (linear), height in metres, metres per tile, roughness, share of the vertex colour, gain of the relief
def harl():
    """Wet dash: small pebbles thrown on, covered by many coats of lime wash."""
    d, i = cells(scatter(21000, 1), 2); r = np.random.default_rng(2).uniform(.55, 1.15, 21000)[i[..., 0]]; peb = np.sqrt(np.clip(1 - (d[..., 0] / (4.3 * r)) ** 2, 0, 1)) * r; big = fbm(5, 5, 3, 5); fine = fbm(90, 90, 4, 3); h = blur(peb, .8) * .0042 + big * .004 + fine * .0007; ao = hollow(h, 5, .0065)
    c = mix((.70, .69, .655), (.80, .79, .76), sst(-.5, .6, fbm(9, 9, 5, 5))) * (.72 + .28 * ao)[..., None]; dirt = sst(.15, .75, fbm(4, 3, 6, 6) + .35 * (1 - ao)); c = mix(c, c * np.array([.80, .79, .70]), dirt * .55); flake = sst(.60, .68, fbm(7, 7, 7, 6)); c = mix(c, (.46, .43, .38), flake * .55); return c, h - flake * .0025, 2.0, .86 - .06 * ao, np.ones((N, N)) - flake * .5, 1.0, ao


def slate():
    """Ten courses of .2 m, every second one moved by half a slate, no two slates alike."""
    r = np.random.default_rng(11); rows, h, c, ao, rough = 10, np.zeros((N, N), np.float32), np.zeros((N, N, 3), np.float32), np.ones((N, N), np.float32), np.zeros((N, N), np.float32); H = N / rows; pal = [lin(x) for x in ("#5b6167", "#4f565d", "#656a6e", "#5a5962", "#575d5a", "#4a4f57", "#6b6b6b", "#615c60")]; wob = fbm(24, 24, 12, 4); grain = fbm(10, 60, 13, 5); spots = sst(.42, .55, fbm(38, 38, 14, 4)); lich = sst(.45, .62, fbm(6, 6, 15, 5)) * spots
    for k in range(rows):
        n = 8; e = np.cumsum(r.uniform(.78, 1.22, n)); e = e / e[-1] * N + (k % 2) * N / n / 2 + r.uniform(-8, 8); y0 = int(round(k * H)); y1 = int(round((k + 1) * H)); x = X[y0:y1]; y = Y[y0:y1] - k * H; w = wob[y0:y1]
        for j in range(n):
            a, b = e[j - 1] - (N if j == 0 else 0), e[j]; m = ((x - a) % N) < (b - a) % (N + 1); u = ((x - a) % N) / (b - a); g = np.minimum(u, 1 - u) * (b - a) + w * 2.2; low = r.uniform(0, 5) + 5 * r.random() * np.abs(u - r.random()) + w * 3.5; t = r.normal(0, .0016, 2); lift = .0065 * (1 - y / H) + t[0] * (u - .5) * 2 + t[1] * (y / H - .5) + r.uniform(0, .0016)
            gap = sst(2.8, 1.2, g); edge = sst(low + 1.6, low, y); q = lift + grain[y0:y1] * .0009 - gap * .005 - edge * .006; hh = h[y0:y1]; hh[m] = q[m]; col = pal[r.integers(len(pal))] * r.uniform(.78, 1.22); cc = c[y0:y1]; cc[m] = (col * (1 + .28 * grain[y0:y1, :, None] + .12 * w[..., None]))[m]; aa = ao[y0:y1]; aa[m] = np.minimum(1 - .72 * gap, 1 - .78 * edge)[m] * (1 - .30 * sst(H * .55, H, y))[m]; rr = rough[y0:y1]; rr[m] = r.uniform(.46, .62)
    c = mix(c, lin("#8d907f"), lich * .55); c = mix(c, lin("#4c5232"), sst(.25, .6, fbm(5, 5, 16, 5)) * .34 * (1.25 - ao)); return c * ao[..., None], h, 2.0, rough + .22 * lich, np.ones((N, N)) * .6, 1.0, ao


def stones(seed, n, aspect, joint, pal, level, metres, round_=.03, mortar="#6b655a", rough_h=.004, jitter=.33):
    """Laid stones: points on a brick pattern, moved a little; borders where two are equally near."""
    r = np.random.default_rng(seed); cu, cv = n; p = np.stack(np.meshgrid(np.arange(cu), np.arange(cv)), -1).reshape(-1, 2).astype(float); p[:, 0] += .5 * (p[:, 1] % 2); p += .5 + r.uniform(-jitter, jitter, p.shape); p *= [N / cu, N / cv]; warp = np.stack([fbm(9, 9, seed + 1, 4), fbm(9, 9, seed + 2, 4)], -1) * N / cu * .16
    st = np.array([1, aspect], float); t = cKDTree((p % N) * st, boxsize=N * st); q = (np.stack([X, Y], -1) + warp).reshape(-1, 2) % N; d, i = t.query(q * st, k=3, workers=-1); a, b = p[i[:, 0]] * st, p[i[:, 1]] * st; L = N * st; ab = (b - a + L / 2) % L - L / 2; qa = (q * st - a + L / 2) % L - L / 2; edge = (np.linalg.norm(ab, axis=1) / 2 - np.einsum("ij,ij->i", qa, ab) / np.maximum(np.linalg.norm(ab, axis=1), 1e-6)).reshape(N, N) * metres / N
    k = i[:, 0].reshape(N, N); inside = sst(joint * .5, joint * .5 + round_, edge); body = r.uniform(0, 1, len(p))[k]; tilt = r.normal(0, .05, (len(p), 2))[k]; qx = (qa / st).reshape(N, N, 2) * metres / N; f = fbm(26, 26, seed + 3, 5); fine = fbm(110, 110, seed + 4, 3); h = inside * (.013 + .012 * body + (qx * tilt).sum(-1) + f * rough_h * 1.7 + fine * rough_h * .4) + (1 - inside) * (.006 + fine * .0016)
    P = np.array([lin(x) for x in pal]); c = P[r.integers(len(P), size=len(p))] * r.uniform(.72, 1.25, (len(p), 1)); c = c[k] * (1 + .30 * f + .16 * fine)[..., None]; big = fbm(5, 5, seed + 5, 5); spot = sst(.40, .52, fbm(30, 30, seed + 6, 4)) * sst(-.1, .5, big); c = mix(c, lin("#a6a58f"), spot * .45); ao = np.clip(hollow(h, 7, .022) * .35 + .65 * (.35 + .65 * inside), 0, 1); c = mix(lin(mortar) * (1 + .25 * fine)[..., None], c, inside)
    return c * (.35 + .65 * ao)[..., None], h, metres, .80 + .08 * fine - .05 * inside, np.ones((N, N)), 1.0, ao


def rubble(): return stones(21, (6, 12), 1.75, .020, ("#857d70", "#77726a", "#8d8276", "#6c6a67", "#857469", "#7b7b78", "#918878", "#74685f", "#6f7270"), 0, 2.4, .022, mortar="#8d8677", rough_h=.0032, jitter=.40)


def ashlar():
    """Quay of dressed blocks: courses of .4 m, blocks about 1 m long."""
    r = np.random.default_rng(31); rows, cols = 8, 3; H, W = N / rows, N / cols; k = np.floor(Y / H).astype(int); off = (r.uniform(.3, .7, rows) * (np.arange(rows) % 2) + r.uniform(-.08, .08, rows))[k] * W; w1, w2 = fbm(12, 12, 32, 4) * 3, fbm(12, 12, 33, 4) * 3; x = (X + off + w1) % N; y = Y - k * H + w2; j = np.floor(x / W).astype(int) % cols; u = x - np.floor(x / W) * W
    e = np.minimum(np.minimum(u, W - u), np.minimum(y, H - y)) * 3.2 / N; ins = sst(.004, .034, e); n = k * cols + j; f, fine, big = fbm(18, 26, 34, 6), fbm(100, 100, 35, 3), fbm(4, 4, 36, 5); pick = np.sin(X * .55 + 9 * grad(7, 7, 37)) * .5 + .5; h = ins * (.02 + r.uniform(-.006, .008, rows * cols)[n] + f * .010 + fine * .0016 + pick * .0009); chip = sst(.45, .6, fbm(16, 16, 38, 5)) * sst(.09, .01, e); h -= chip * .012
    P = np.array([lin(q) for q in ("#87827a", "#7b776f", "#908577", "#746f6a", "#857a70", "#7d7f7c")]); c = P[r.integers(len(P), size=rows * cols)] * r.uniform(.8, 1.15, (rows * cols, 1)); c = c[n] * (1 + .32 * f + .15 * fine)[..., None]; ao = np.clip(hollow(h, 7, .02) * .4 + .6 * (.3 + .7 * ins), 0, 1); c = mix(c, lin("#5d5f50"), sst(.0, .7, big) * .4); return c * (.35 + .65 * ao)[..., None], h, 3.2, .80 + .06 * fine, np.ones((N, N)), 1.0, ao


def concrete():
    f, fine, big = fbm(7, 7, 41, 6), fbm(120, 120, 42, 3), fbm(3, 3, 43, 5); d, i = cells(scatter(1100, 44), 2); pit = sst(2.6, .8, d[..., 0] / np.random.default_rng(45).uniform(.3, 1.2, 1100)[i[..., 0]]) * .6; d2, _ = cells(scatter(26, 46), 3); w = fbm(14, 14, 47, 5) * 14; crack = sst(1.7, .4, np.abs(d2[..., 1] - d2[..., 0] + w)) * sst(-.1, .25, big); d3, i3 = cells(scatter(9000, 48), 2); agg = sst(4.6, 3.4, d3[..., 0]) * sst(.1, .45, f)
    h = f * .004 + fine * .0008 - pit * .004 - crack * .007 + agg * .0012; tone = np.random.default_rng(49).uniform(.7, 1.3, 9000)[i3[..., 0]]; c = mix(lin("#8a867c"), lin("#a09c90"), sst(-.5, .5, big)) * (1 + .22 * f + .12 * fine)[..., None]; c = mix(c, lin("#7d776e") * tone[..., None], agg * .7); c = mix(c, lin("#4b4a42"), np.maximum(crack * .8, pit * .5)); stain = sst(.1, .7, fbm(5, 3, 50, 6)); c = mix(c, c * [.68, .68, .60], stain * .6); ao = np.clip(hollow(h, 4, .006), 0, 1); return c * (.5 + .5 * ao)[..., None], h, 3.0, .84 - .1 * agg, np.ones((N, N)), 1.0, ao


def boards():
    """Ten painted boards side by side, along v; the paint has come off here and there."""
    r = np.random.default_rng(51); n = 10; W = N / n; j = np.floor(X / W).astype(int); u = X - j * W; e = np.minimum(u, W - u); ins = sst(.8, 4.5, e); g = fbm(60, 5, 52, 5); gg = fbm(200, 9, 53, 3); off = r.uniform(-.001, .0012, n)[j]; worn = sst(.30, .46, fbm(14, 5, 54, 6) + .25 * (1 - ins) + .12 * g); h = ins * (.006 + off) + g * .0005 * (.4 + worn) + gg * .0003 * worn - worn * .0007
    bare = mix(lin("#8b8173"), lin("#5d5346"), sst(-.4, .6, g + .5 * gg)); c = mix(np.array([.80, .80, .79]) * (1 + .05 * g)[..., None], bare, worn); ao = .3 + .7 * ins; return c * ao[..., None], h, 1.2, np.where(worn > .5, .82, .46 + .05 * g), 1 - worn, 1.0, ao


def iron():
    """Corrugated sheets, wave of 76 mm, two sheets of 1 m across a tile that overlap; old red lead, rust and what is left of the zinc."""
    p = X / N * 20 * 2 * np.pi; w = np.sin(p); y = Y / N; lap = sst(.012, .0, np.abs(y - .5)) ; f, big, run = fbm(26, 26, 61, 6), fbm(4, 4, 62, 6), fbm(34, 3, 63, 5); h = w * .009 + (y > .5) * .0014 + f * .0004; rust = sst(-.75, .15, big + .45 * run + .20 * f + .5 * sst(.10, 0, (y - .5) % 1)); deep = sst(.15, .7, big + .5 * f)
    c = mix(lin("#76726a") * (1 + .1 * f)[..., None], mix(lin("#7d4a30"), lin("#653c29"), sst(-.4, .5, f)), rust); c = mix(c, lin("#4a2a1f"), deep * rust * .7); nail = np.zeros((N, N), np.float32); P = [(int((i * 4 + 1.25) / 20 * N) % N, int(q * N)) for i in range(5) for q in (.05, .3, .55, .8)]
    for a, b in P: nail = np.maximum(nail, sst(5.5, 3.5, np.hypot((X - a + N / 2) % N - N / 2, (Y - b + N / 2) % N - N / 2))); drip = sst(7, 0, np.abs((X - a + N / 2) % N - N / 2)) * sst(-120, -4, (Y - b + N / 2) % N - N / 2) * (Y < b); c = mix(c, lin("#5b2f1c"), drip * .55)
    c = mix(c, lin("#777067"), nail); ao = (.55 + .45 * sst(-1, .6, w)) * (1 - .45 * sst(.02, 0, (.5 - y) % 1)); return c * (.4 + .6 * ao)[..., None], h + nail * .003, 1.52, np.clip(.50 + .36 * rust, 0, 1), np.ones((N, N)) * .8, 1.0, ao


def net():
    """Heap of trawl net: knotted meshes, several layers behind each other."""
    h, c = np.zeros((N, N), np.float32), np.zeros((N, N, 3), np.float32); shade = np.full((N, N), .10, np.float32); c[:] = .05
    for k, (n, s) in enumerate(((9, 71), (11, 72), (13, 73), (14, 74))):
        w1, w2 = fbm(5, 5, s, 4) * 34, fbm(5, 5, s + 10, 4) * 34; a, b = (X + Y + w1) * n / N, (X - Y + w2) * n / N; da, db = np.abs(a - np.round(a)) * N / n / 1.414, np.abs(b - np.round(b)) * N / n / 1.414; cord = np.maximum(sst(4.8, 2.6, da), sst(4.8, 2.6, db)); knot = sst(9, 5, np.hypot(da, db)); m = np.maximum(cord, knot); round_ = np.sqrt(np.clip(1 - (np.minimum(da, db) / 4.8) ** 2, 0, 1)); z = .004 * k + round_ * .0035 + knot * .002; tw = .82 + .18 * np.sin((X * (1 + k % 2) - Y) * .75); lit = (.38 + .2 * k) * tw; h = np.where(m > .5, z, h); shade = shade * (1 - m) + lit * m; c = mix(c, np.array([.62, .62, .60]), m)
    return c * shade[..., None] ** .8, h, .8, np.full((N, N), .78), np.ones((N, N)), .8, np.clip(shade, .2, 1)


def wood():
    """Old bare planks along v, eight across, silver grey."""
    r = np.random.default_rng(81); n = 8; W = N / n; j = np.floor(X / W).astype(int); u = X - j * W; ends = r.uniform(0, 1, n)[j] * N; e = np.minimum(np.minimum(u, W - u), np.abs((Y - ends + N / 2) % N - N / 2)); ins = sst(.6, 5, e); shift = r.integers(0, N, n); g = np.zeros((N, N), np.float32); a, b = fbm(48, 3, 82, 5), fbm(160, 6, 83, 4)
    for q in range(n): m = slice(int(q * W), int((q + 1) * W)); g[:, m] = np.roll(a, shift[q], 0)[:, m] + .7 * np.roll(b, shift[q], 0)[:, m]
    crack = sst(.62, .95, g); h = ins * (.007 + r.uniform(-.0015, .0015, n)[j]) + g * .0011 - crack * .003; tone = r.uniform(.72, 1.2, n)[j]; c = mix(lin("#8d867a"), lin("#5f574c"), sst(-.7, .7, g)) * tone[..., None]; c = mix(c, lin("#5b5f45"), sst(.2, .8, fbm(5, 5, 84, 5)) * .35); c = mix(c, lin("#2c2822"), crack * .7); ao = .25 + .75 * ins; return c * ao[..., None], h, 1.6, .80 + .06 * a, np.ones((N, N)), 1.0, ao * (1 - .4 * crack)


def paint():
    """Painted iron and joinery: many coats, brush marks, chips with rust below, runs of rust."""
    f, big, br = fbm(40, 8, 91, 4), fbm(5, 5, 92, 6), fbm(12, 140, 93, 3); chip = sst(.62, .68, fbm(23, 23, 94, 6)); run = sst(.35, .8, fbm(40, 2, 95, 4)) * sst(.05, .6, big); h = f * .00018 + br * .00012 - chip * .0006; c = np.array([.80, .80, .80]) * (1 + .05 * f + .06 * big)[..., None]; c = mix(c, lin("#7d543c"), chip * .75); c = mix(c, c * [.80, .66, .52], run * .4); return c, h, 1.0, np.clip(.38 + .08 * big + .4 * chip, 0, 1), 1 - .8 * chip, 1.0, 1 - .3 * chip


FONT = dict(serif=("Baskerville.ttc", "Georgia Bold.ttf", "Times New Roman Bold.ttf"), sans=("GillSans.ttc", "Arial Bold.ttf"), wide=("Copperplate.ttc", "Georgia Bold.ttf"))
# name -> x, y, w, h in the picture (y from the top), background, colour of the letters, font, lines of text
SIGNS = dict(inn=(0, 0, 320, 400, "#1d3a2f", "#d9c37a", "wide", ("The", "Fearna", "Inn")), post=(336, 0, 688, 96, "#7c1f1c", "#ead9a8", "serif", ("POST OFFICE  &  STORES",)), inn_long=(336, 104, 688, 96, "#1d3a2f", "#d9c37a", "wide", ("THE FEARNA INN",)), phone=(336, 208, 330, 60, "#efeee6", "#151515", "serif", ("TELEPHONE",)), harbour=(684, 208, 340, 190, "#1f3b56", "#efeee6", "sans", ("PORT FEARNA", "HARBOUR", "Dead slow")),
             pf84=(0, 416, 330, 110, None, "#f2f0e8", "sans", ("PF 84",)), pf112=(340, 416, 330, 110, None, "#f2f0e8", "sans", ("PF 112",)), pf37=(684, 416, 330, 110, None, "#f2f0e8", "sans", ("PF 37",)), pf209=(0, 536, 330, 110, None, "#f2f0e8", "sans", ("PF 209",)), pf61=(340, 536, 330, 110, None, "#f2f0e8", "sans", ("PF 61",)), pf156=(684, 536, 330, 110, None, "#f2f0e8", "sans", ("PF 156",)),
             morag=(0, 656, 330, 70, None, "#f2f0e8", "serif", ("Mòrag Bheag",)), solan=(340, 656, 330, 70, None, "#f2f0e8", "serif", ("Solan",)), silver=(684, 656, 330, 70, None, "#f2f0e8", "serif", ("Silver Tide",)), eilidh=(0, 736, 330, 70, None, "#f2f0e8", "serif", ("Eilidh Rose",)), curlew=(340, 736, 330, 70, None, "#f2f0e8", "serif", ("Curlew",)), northern=(684, 736, 330, 70, None, "#f2f0e8", "serif", ("Northern Lass",)),
             name=(0, 816, 420, 120, "#efeee6", "#16181a", "sans", ("PORT FEARNA",)), plate=(440, 816, 260, 90, "#223a52", "#efeee6", "serif", ("Taigh na Mara",)), notice=(716, 816, 300, 200, "#e6e2d2", "#2a2a2a", "sans", ("FRESH", "CRAB & LOBSTER", "today")))


def signs():
    from PIL import Image, ImageDraw, ImageFont
    im = Image.new("RGB", (N, N), "#efeee6"); dr = ImageDraw.Draw(im); mask = Image.new("L", (N, N), 255); md = ImageDraw.Draw(mask)
    def font(kind, size):
        for f in FONT[kind]:
            for d in ("/System/Library/Fonts/Supplemental/", "/System/Library/Fonts/", "/Library/Fonts/"):
                try: return ImageFont.truetype(d + f, size)
                except OSError: pass
        return ImageFont.load_default(size)
    for x, y, w, h, bg, fg, kind, text in SIGNS.values():
        if bg: dr.rectangle((x, y, x + w - 1, y + h - 1), fill=bg); dr.rectangle((x + 6, y + 6, x + w - 7, y + h - 7), outline=fg, width=3)
        else: dr.rectangle((x, y, x + w - 1, y + h - 1), fill="#ffffff"); md.rectangle((x, y, x + w - 1, y + h - 1), fill=255)                        # letters on the paint of a boat: cut out by the shader where the red channel of orm is 0
        k = len(text); size = 10
        while size < h and all(dr.textlength(t, font=font(kind, size + 2)) < w * .86 for t in text) and (size + 2) * 1.16 * k < h * .90: size += 2
        f = font(kind, size); top = y + h / 2 - size * 1.16 * k / 2
        for i, t in enumerate(text): dr.text((x + w / 2, top + size * 1.16 * (i + .5)), t, font=f, fill=fg if bg else "#101010", anchor="mm")
        if not bg: q = Image.new("L", (w, h), 0); ImageDraw.Draw(q).text((w / 2, h / 2), text[0], font=f, fill=255, anchor="mm"); mask.paste(q, (x, y))
    a = np.asarray(im, np.float32)[::-1] / 255; m = np.asarray(mask, np.float32)[::-1] / 255; a = np.where(a <= .04045, a / 12.92, ((a + .055) / 1.055) ** 2.4); f = fbm(9, 9, 101, 6); wear = sst(.42, .62, f); free = np.zeros((N, N), bool)
    for x, y, w, h, bg, *_ in SIGNS.values(): free[N - y - h:N - y, x:x + w] |= bg is None
    a = np.where(free[..., None], np.array(lin("#efeee6")), a * (1 + .10 * f)[..., None]); a = mix(a, a * .6 + .08, wear * .35 * ~free); return a, f * .0003, 1.0, np.full((N, N), .5), np.zeros((N, N)), 1.0, np.where(free, m, 1.0)


def weather():
    """For the shader: R streaks that run down, G blotches, B clumps of moss."""
    s = sst(-.35, .7, fbm(56, 3, 111, 5) * .8 + .5 * fbm(13, 2, 112, 5)); b = sst(-.55, .65, fbm(6, 6, 113, 6)); d, i = cells(scatter(5200, 114), 2); m = np.sqrt(np.clip(1 - (d[..., 0] / 8.5) ** 2, 0, 1)) * sst(-.15, .35, fbm(5, 5, 115, 5)); c = np.stack([s, b, m], -1); return c, m * .006, 1.0, np.full((N, N), .9), np.zeros((N, N)), 1.0, np.ones((N, N))


def build(out, quality=(80, 82, 72)):
    from PIL import Image
    from concurrent.futures import ThreadPoolExecutor
    def one(n):
        c, h, m, ro, t, g, ao = globals()[n](); b = (np.asarray(c) if n == "weather" else enc(np.asarray(c))) * 255; nr = normal(np.asarray(h, np.float32), m, g); o = np.stack([ao, np.broadcast_to(ro, (N, N)), t], -1); return [np.clip(np.round(x), 0, 255).astype(np.uint8) for x in (b, nr * 127.5 + 127.5, o * 255)]
    with ThreadPoolExecutor(6) as ex: L = list(ex.map(one, LAYERS))
    for k, (n, q) in enumerate(zip(("base", "nrm", "orm"), quality)): im = Image.fromarray(np.concatenate([x[k] for x in L])); f = os.path.join(out, f"village_{n}.avif"); im.save(f + ".tmp", "AVIF", quality=q, subsampling="4:4:4", speed=5); os.replace(f + ".tmp", f); print(f"village_{n}.avif", os.path.getsize(f) / 1e6, "MB", flush=True)
    return L


if __name__ == "__main__":
    import sys, time; t0 = time.time(); L = build(sys.argv[1])
    from PIL import Image
    if len(sys.argv) > 2: Image.fromarray(np.concatenate([np.concatenate([np.concatenate([L[4 * r + c][k][::-1][:512, :512] for k in (0, 1)], 1) for c in range(4)], 1) for r in range(3)])).save(sys.argv[2])
    print(round(time.time() - t0, 1), "s")
