"""Things of the harbour and the street: boats, creels, boxes, nets, bollards, lamp posts, poles, telephone and pillar box, benches, lighthouse. Local axes: x to the right, y away from the viewer, z up, standing on z = 0 (boats: x to the bow, y to port, z = 0 the water).
lod 0 = beside the road, 1 = from about 40 m, 2 = from about 140 m."""
import numpy as np
from build_mesh import Soup, TAU, frame, mat34, rgb, turn_z, unit
from build_tex import N as TEX, SIGNS

BLACK, IRON, WHITE, STONE, GALV = rgb("#26282a"), rgb("#3a3d3f"), rgb("#efece2"), rgb("#d8cdb8"), rgb("#8d9294"); ORANGE, RED, YELLOW, BLUE, GREEN = rgb("#d9622b"), rgb("#a8231c"), rgb("#d9a92f"), rgb("#2f6ea3"), rgb("#2f7d5e")


def sign_uv(name): x, y, w, h = SIGNS[name][:4]; return x / TEX, 1 - (y + h) / TEX, (x + w) / TEX, 1 - y / TEX
def sign(S, name, Q, tint=(1, 1, 1), grime=.1):
    """Picture `name` of the sign sheet on the corners Q (lower left, lower right, upper right, upper left)."""
    a, b, c, d = sign_uv(name); return S.quads([Q], "signs", tint, grime, uv=[[(a, b), (c, b), (c, d), (a, d)]])
def torus(S, R, r, mat, tint, n=16, m=8, M=None, grime=.15, flat=1.0):
    w, q = np.linspace(0, TAU, n + 1), np.linspace(0, TAU, m + 1); P = np.stack([np.cos(w)[:, None] * (R + r * np.cos(q)), np.sin(w)[:, None] * (R + r * np.cos(q)), np.broadcast_to(r * flat * np.sin(q), (n + 1, m + 1))], -1); T = Soup().grid(P, mat, tint, grime, closed=True); return S.add(T, M)
def ball(S, r, mat, tint, at, n=12, m=7, grime=.1, sq=1.0): q = np.linspace(-np.pi / 2, np.pi / 2, m); return S.lathe(np.c_[np.maximum(r * np.cos(q), 1e-4), r * sq * np.sin(q)], mat, tint, n, at, grime)
def sag(a, b, drop, n=10): t = np.linspace(0, 1, n)[:, None]; return np.asarray(a, float) * (1 - t) + np.asarray(b, float) * t - np.array([0, 0, 1.0]) * 4 * drop * t * (1 - t)
Y_AXIS = np.c_[np.array([[1.0, 0, 0], [0, 0, 1.0], [0, -1.0, 0]]), [0, 0, 0]]                       # z of a turned thing -> -y
def at(M, p): M = np.array(M, float); M[:3, 3] = p; return M


# ---------------------------------------------------------------- boats
class Hull:
    """Form of a wooden boat: half width y(t, z), t = 0 stern .. 1 stem."""
    def __init__(s, L, B, draft, free, bow, stern, full=.62, wide=.42): s.L, s.B, s.draft, s.free, s.bow, s.stern, s.full, s.wide = L, B, draft, free, bow, stern, full, wide
    def sheer(s, t): t = np.asarray(t, float); return s.free + s.bow * (np.maximum(t - .30, 0) / .70) ** 1.9 + s.stern * (np.maximum(.30 - t, 0) / .30) ** 1.6
    def keel(s, t): t = np.asarray(t, float); return -s.draft * (1 - .55 * (np.maximum(t - .72, 0) / .28) ** 2 - .15 * (np.maximum(.2 - t, 0) / .2))
    def deck(s, t): t = np.asarray(t, float); return s.B / 2 * (1 - (np.maximum(t - s.wide, 0) / (1 - s.wide)) ** 2.5) * (1 - (1 - s.full) * (np.maximum(s.wide - t, 0) / s.wide) ** 2.2)
    def x(s, t, z): t = np.asarray(t, float); return (t - .5) * s.L + .16 * s.L * t ** 7 * (np.asarray(z) - 0) / (s.free + s.bow) * .55 - .03 * s.L * (1 - t) ** 7 * np.asarray(z) / s.free
    def y(s, t, z):
        t, z = np.asarray(t, float), np.asarray(z, float); q = np.clip((z - s.keel(t)) / (s.sheer(t) - s.keel(t)), 0, 1); w = np.clip((t - .5) / .5, 0, 1); w = w * w * (3 - 2 * w); return s.deck(t) * ((1 - (1 - q) ** 3.0) ** .62 * (1 - w) + q ** .95 * w)


def boat(lod, L=12.0, B=4.1, draft=1.3, free=1.05, bow=1.0, stern=.18, top="#27507a", stripe="#e9e6da", bottom="#6b2f26", house="#e8e4d6", trim="#7a4a2a", cabin=.30, number=None, name=None, gantry=False, seed=0, load=True, lines=()):
    """Fishing boat with a wheelhouse. cabin = where it stands (0 stern .. 1 stem). lines: ends of mooring ropes (point on the boat, point outside, sag) in the boat's axes."""
    S, G = Soup(), Soup(); r = np.random.default_rng(70 + seed); H = Hull(L, B, draft, free, bow, stern); n = (25, 13, 7)[lod]; ts = np.linspace(0, 1, n) ** .92; top, stripe, bottom, house_, trim = rgb(top), rgb(stripe), rgb(bottom), rgb(house), rgb(trim); bul = .58
    def band(lv, tint, grime, mat="paint"):
        for e in (1, -1):
            z = np.stack([lv(t) for t in ts]); y = H.y(ts[:, None], z); P = np.stack([H.x(ts[:, None], z), e * y, z], -1); S.grid(P, mat, tint, grime, flip=e > 0, uv=np.stack([z * 1.0, P[..., 0]], -1))
        z = lv(0.0); y = H.y(0.0, z); x = H.x(0.0, z); S.quads([[(x[i], y[i], z[i]), (x[i], -y[i], z[i]), (x[i + 1], -y[i + 1], z[i + 1]), (x[i + 1], y[i + 1], z[i + 1])] for i in range(len(z) - 1)], mat, tint, grime)
    k = (5, 3, 2)[lod]
    if lod < 2: band(lambda t: np.linspace(H.keel(t) * .98, -.02, k + 1), bottom, .6)
    band(lambda t: np.array([-.02 if lod < 2 else -.3, .13]), stripe if lod < 2 else bottom, .55); band(lambda t: np.linspace(.13, H.sheer(t), k), top, .28)
    z = H.sheer(ts); y = H.y(ts, z); x = H.x(ts, z); inn = np.maximum(y - .07, 0)
    if lod < 2:                                                                            # rail, rubbing strakes, bulwark, deck
        for e in (1, -1):
            S.tube(np.c_[x, e * (y - .03), z + .03], .055, "wood", trim if lod else (.95, .85, .72), 6 if lod == 0 else 4, .2)
            S.tube(np.c_[H.x(ts, z - .24), e * (H.y(ts, z - .24) + .01), z - .24], .05, "paint", stripe, 6 if lod == 0 else 4, .3) if lod == 0 else None
            P = np.stack([np.stack([x, e * inn, z], -1), np.stack([H.x(ts, z - bul) - .04 * ts, e * np.maximum(H.y(ts, z - bul) - .07, 0), z - bul], -1)], 1); S.grid(P, "paint", house_, .45, flip=e > 0)
        S.tube([(x[0], -y[0], z[0] + .03), (x[0], y[0], z[0] + .03)], .055, "wood", (.95, .85, .72), 6, .2); S.quads([[(x[0] + .07, -inn[0], z[0]), (x[0] + .07, inn[0], z[0]), (x[0] + .07, inn[0], z[0] - bul), (x[0] + .07, -inn[0], z[0] - bul)]], "paint", house_, .45)
    zd = z - bul; yd = np.maximum(H.y(ts, zd) - .06, 0) if lod < 2 else y; zd = zd if lod < 2 else z - .1; xd = H.x(ts, zd) - .04 * ts; S.quads([[(xd[i], -yd[i], zd[i]), (xd[i + 1], -yd[i + 1], zd[i + 1]), (xd[i + 1], yd[i + 1], zd[i + 1]), (xd[i], yd[i], zd[i])] for i in range(n - 1)], "wood", (.92, .86, .76), .5, uv=[[(-yd[i], x[i]), (-yd[i + 1], x[i + 1]), (yd[i + 1], x[i + 1]), (yd[i], x[i])] for i in range(n - 1)])
    S.tube([(H.x(1.0, q), 0, q) for q in np.linspace(-.5, float(H.sheer(1.0)) + .22, 6)], .07, "wood", trim, 6 if lod == 0 else 4, .3) if lod < 2 else None
    # wheelhouse
    f = lambda t: float(H.sheer(t)) - bul; x0 = float(H.x(cabin, 0)); hw = B * .27; ln = L * .20; zc = f(cabin) - .05; h = 2.15; rake = .22; A = np.array([[x0 - ln / 2, -hw, zc], [x0 + ln / 2, -hw, zc], [x0 + ln / 2, hw, zc], [x0 - ln / 2, hw, zc]]); T = A + [0, 0, h]; T[1:3, 0] += -rake * .4; T[:, 1] *= .94
    Q = [[A[0], A[1], T[1], T[0]], [A[1], A[2], T[2], T[1]], [A[2], A[3], T[3], T[2]], [A[3], A[0], T[0], T[3]]]; S.quads(Q, "paint", house_, .3); ov = .16; S.box((x0 - ln / 2 - ov, -hw * .94 - ov, zc + h), (x0 + ln / 2 + ov * 1.6, hw * .94 + ov, zc + h + .09), "paint", WHITE if number != "pf37" else top, .4)
    def on(q, u0, u1, v0, v1, d=.0): a, b, c, e = np.array(Q[q]); m = unit(np.cross(b - a, e - a)); p = lambda u, v: (a * (1 - u) + b * u) * (1 - v) + (e * (1 - u) + c * u) * v + m * d; return [p(u0, v0), p(u1, v0), p(u1, v1), p(u0, v1)]
    for q, count in ((1, 3), (0, 3), (2, 3), (3, 2)):
        for j in range(count if lod < 2 else 1):
            u0, u1 = (.08 + .84 * j / count + .03, .08 + .84 * (j + 1) / count - .03) if lod < 2 else (.1, .9)
            if q in (0, 2) and lod < 2 and j == (0 if q == 0 else count - 1): S.quads([on(q, u0 + .01, u1 - .01, .04, .92, .012)], "paint", trim, .3); S.quads([on(q, u0 + .05, u1 - .05, .60, .86, .018)], "glass", (.0, 0, .0), .3); continue
            if lod == 0:
                a, b, c, d = [np.array(p) for p in on(q, u0 - .016, u1 + .016, .55, .91, .022)]; i0, i1, i2, i3 = [np.array(p) for p in on(q, u0, u1, .575, .885, .022)]; o0, o1, o2, o3 = [np.array(p) for p in on(q, u0, u1, .575, .885, .002)]; S.quads([[a, b, i1, i0], [b, c, i2, i1], [c, d, i3, i2], [d, a, i0, i3], [i0, i1, o1, o0], [i1, i2, o2, o1], [i2, i3, o3, o2], [i3, i0, o0, o3]], "paint", BLACK, .2)
            S.quads([on(q, u0, u1, .575, .885, .006)], "glass", (.0, 0, float(r.random() < .25) * .7), r.random(), uv=[[(0, 0), (1, 0), (1, 1), (0, 1)]])
    zr = zc + h + .09; mx = x0 - ln * .15; tall = L * .30
    thick = lod == 0; S.tube([(mx, 0, zr), (mx, 0, zr + tall * .6), (mx - .02, 0, zr + tall)], [.06, .05, .03], "paint", house_ if lod else (.85, .82, .72), 8 if thick else 4, .2, thin=not thick)
    if lod < 2:
        S.tube([(mx, -.7, zr + tall * .62), (mx, .7, zr + tall * .62)], .025, "paint", GALV, 6, .2, thin=True); S.box((mx + .06, -.09, zr + tall * .62), (mx + .20, .09, zr + tall * .62 + .2), "paint", WHITE, .1); S.box((mx + .15, -.5, zr + tall * .38), (mx + .30, .5, zr + tall * .38 + .10), "paint", WHITE, .1); S.box((mx + .02, -.05, zr + tall * .34), (mx + .28, .05, zr + tall * .38), "paint", GALV, .2)
        for q, w in ((-.62, 1.9), (.5, 2.4)): S.tube([(x0 - ln * .35, q, zr), (x0 - ln * .35, q, zr + w)], .008, "paint", WHITE, 4, .1, thin=True)
        foot = (float(H.x(.985, 1)), 0, float(H.sheer(.985)) + .15); S.tube(sag((mx, 0, zr + tall * .95), foot, .05, 5), .006, "paint", BLACK, 4, .3, thin=True); back = float(H.x(.03, 1)); [S.tube([(mx, 0, zr + tall * .95), (back, e * B * .3, float(H.sheer(.03)))], .006, "paint", BLACK, 4, .3, thin=True) for e in (-1, 1)]
        S.tube([(mx - .1, 0, zr - .2), (mx - L * .24, 0, zr + tall * .30)], .045, "wood", (.95, .85, .7), 6 if lod == 0 else 4, .2, thin=lod > 0); S.tube([(mx, 0, zr + tall * .8), (mx - L * .24, 0, zr + tall * .30)], .008, "paint", BLACK, 4, .3, thin=True)
        for s_, c in ((-1, GREEN), (1, RED)): S.box((x0 + ln * .2, s_ * (hw * .94 + .02) - .06, zr - .28), (x0 + ln * .2 + .22, s_ * (hw * .94 + .02) + .06, zr - .10), "paint", c, .1)
    if lod == 0:
        M = at(np.c_[np.array([[0, 0, 1.0], [1, 0, 0], [0, 1, 0]]), [0, 0, 0]], (x0 - ln / 2 - .05, hw * .45, zc + 1.45)); torus(S, .27, .055, "paint", ORANGE, 18, 8, M); [S.tube([(x0 - ln * .4 + ln * .8 * q, e * hw * .97, zc + 1.02), (x0 - ln * .4 + ln * .8 * (q + .5), e * hw * .97, zc + 1.02)], .014, "paint", GALV, 5, .1) for q in (0, .5) for e in (-1, 1)]
        w = float(H.x(.80, 1)); S.lathe([(.16, 0), (.16, .06), (.10, .10), (.09, .34), (.15, .38), (.15, .44), (.01, .46)], "paint", IRON, 12, (w, 0, f(.80)), .3); S.box((w - .5, -.36, f(.72)), (w - .28, .36, f(.72) + .5), "paint", GALV, .4)                      # winch
        for t in np.arange(.55, .97, .085): p = [np.array([float(H.x(t, 1)), e * (float(H.y(t, H.sheer(t))) - .06), float(H.sheer(t))]) for e in (-1, 1)]; [S.tube([q, q + [0, 0, .62]], .013, "paint", GALV, 5, .1, thin=True) for q in p]
        for e in (-1, 1): q = np.arange(.55, .97, .085); S.tube(np.c_[H.x(q, H.sheer(q)), e * (H.y(q, H.sheer(q)) - .06), H.sheer(q) + .62], .012, "paint", GALV, 5, .1, thin=True)
        S.quads([[(x0 + ln * .5 + .25, -.62, f(.55) + .42), (x0 + ln * .5 + 1.45, -.62, f(.55) + .42), (x0 + ln * .5 + 1.45, .62, f(.55) + .42), (x0 + ln * .5 + .25, .62, f(.55) + .42)]], "boards", trim, .3); S.box((x0 + ln * .5 + .3, -.58, f(.55) - .05), (x0 + ln * .5 + 1.4, .58, f(.55) + .40), "paint", house_, .4, "z")
    if gantry:
        gx = float(H.x(.05, 1)); zg = f(.05); [S.tube([(gx, e * B * .30, zg), (gx + .1, e * B * .28, zg + 2.7)], .07, "paint", trim, 8 if lod == 0 else 4, .4) for e in (-1, 1)]; S.tube([(gx + .1, -B * .33, zg + 2.7), (gx + .1, B * .33, zg + 2.7)], .07, "paint", trim, 8 if lod == 0 else 4, .4)
        if lod < 2: D = at(np.c_[np.array([[1.0, 0, 0], [0, 0, 1.0], [0, -1.0, 0]]), [0, 0, 0]], (gx + 1.25, .95, zg + .75)); S.add(Soup().lathe([(.05, 0), (.62, 0), (.62, .05), (.40, .06), (.46, .5), (.47, .9), (.42, 1.84), (.62, 1.85), (.62, 1.9), (.05, 1.9)], "net", rgb("#4f8f7c"), 16 if lod == 0 else 8, sharp=False), D)
    elif load and lod < 2: S.add(creels(lod, 2, 1, 2, seed + 5), mat34((float(H.x(.10, 1)) + .2, 0, f(.1) + .02), np.pi / 2)); S.add(boxes(lod, 3, seed), mat34((float(H.x(.17, 1)) + .5, B * .18, f(.17) + .02), .2))
    if lod == 0: [torus(S, .22, .085, "paint", BLACK, 14, 7, np.c_[np.array([[1.0, 0, 0], [0, 0, 1.0], [0, -1.0, 0]]), [float(H.x(t, .5)), e * (float(H.y(t, free * .55)) + .09), free * .52]]) for t in (.22, .42, .60) for e in (-1, 1)]; [S.tube([(float(H.x(t, 1)), e * (float(H.y(t, free)) + .04), float(H.sheer(t))), (float(H.x(t, .5)), e * (float(H.y(t, free * .55)) + .09), free * .52 + .2)], .01, "net", BLUE, 4, .1, thin=True) for t in (.22, .42, .60) for e in (-1, 1)]
    for a, b, d in lines if lod < 2 else (): S.tube(sag(a, b, d, 9), .016, "net", rgb("#9fb4a6"), 5, .3, thin=True)
    if lod < 2:                                                                            # number on both bows, name behind it
        for nm, t0, t1, z0, z1 in ((number, .74, .935, .34, .74), (name, .60, .735, .46, .66)):
            if not nm: continue
            a, b, c, d = sign_uv(nm); g = np.linspace(0, 1, 7); w = lambda t: float(H.sheer(t)) - .34 - .13
            for e in (1, -1):
                P, U = np.zeros((7, 2, 3)), np.zeros((7, 2, 2))
                for i, q in enumerate(g):
                    t = t0 + (t1 - t0) * q
                    for j, v in enumerate((z0, z1)): zz = .13 + w(t) * v * 1.05; P[i, j] = (float(H.x(t, zz)), e * (float(H.y(t, zz)) + .012), zz); U[i, j] = (a + (c - a) * (q if e < 0 else 1 - q), b if j == 0 else d)
                G.grid(P, "signs", rgb("#efece2") if sum(top) < 1.9 else rgb("#22303c"), .1, uv=U, flip=e > 0)
    return S, G


def dinghy(lod, L=4.2, top="#3f6f8e", inside="#d8d2c0", oars=True, seed=0):
    """Open rowing boat, clinker built."""
    S = Soup(); H = Hull(L, 1.62, .28, .42, .26, .10, .66, .45); n = (17, 9, 5)[lod]; ts = np.linspace(0, 1, n) ** .95; k = (7, 4, 2)[lod]; top, inside = rgb(top), rgb(inside); step = .012 if lod == 0 else 0
    for e in (1, -1):
        lv = np.linspace(0, 1, k); z = H.keel(ts)[:, None] * (1 - lv) + H.sheer(ts)[:, None] * lv; y = H.y(ts[:, None], z); x = H.x(ts[:, None], z)
        for j in range(k - 1): p = np.stack([np.stack([x[:, j], e * (y[:, j] + step), z[:, j]], -1), np.stack([x[:, j + 1], e * y[:, j + 1], z[:, j + 1]], -1)], 1); S.grid(p, "boards", top if j else rgb("#5d4a3c"), .3, flip=e > 0, uv=np.stack([np.broadcast_to([.12 * j + .02, .12 * j + .10], (n, 2)), p[..., 0]], -1)); step and S.grid(np.stack([np.stack([x[:, j], e * np.maximum(y[:, j] - .002, 0), z[:, j]], -1), p[:, 0]], 1), "paint", tuple(np.array(top) * .7), .6, flip=e > 0)
        P = np.stack([x, e * np.maximum(y - .025, 0), z + .012], -1); S.grid(P, "boards", inside, .5, flip=e < 0, uv=np.stack([z, x], -1)); lod < 2 and S.tube(np.c_[x[:, -1], e * y[:, -1], z[:, -1] + .01], .022, "wood", (1, .9, .76), 5, .2)
    z = np.linspace(float(H.keel(0)), float(H.sheer(0)), 4); y = H.y(0.0, z); x = H.x(0.0, z)
    for o, tint in ((0, top), (.03, inside)): q = [[(x[i] + o, y[i], z[i]), (x[i] + o, -y[i], z[i]), (x[i + 1] + o, -y[i + 1], z[i + 1]), (x[i + 1] + o, y[i + 1], z[i + 1])] for i in range(3)]; S.quads(np.array(q)[:, ::(1 if not o else -1)], "boards", tint, .3)
    if lod < 2:
        for t in (.12, .42, .70): zz = float(H.sheer(t)) - .16; w = float(H.y(t, zz)) - .02; X = float(H.x(t, 0)); S.box((X - .12, -w, zz - .03), (X + .12, w, zz), "wood", (1, .92, .8), .2)
        if oars: [S.tube([(-L * .32, e * .22, .34), (L * .30, e * .30, .40)], [.026, .020], "wood", (1.0, .92, .78), 6, .1, thin=lod > 0) for e in (-1, 1)]; [S.box((-L * .32 - .55, e * .22 - .065, .325), (-L * .32, e * .22 + .065, .34), "wood", (1, .92, .8), .1) for e in (-1, 1)]
    return S


# ---------------------------------------------------------------- gear
def creels(lod, nx=3, ny=2, nz=3, seed=0):
    """Stack of lobster creels, .74 x .48 x .40 each, standing around (0, 0)."""
    S = Soup(); r = np.random.default_rng(300 + seed); a, b, h = .74, .48, .40; cols = [rgb(x) for x in ("#3d7f8f", "#477a5b", "#b5653a", "#5a6f86", "#7d8a5e")]
    if lod == 2: c = cols[seed % 5]; S.box((-nx * a / 2, -ny * b / 2, 0), (nx * a / 2, ny * b / 2, nz * h * .92), "net", c, .4, "z"); return S
    for k in range(nz):
        for i in range(nx):
            for j in range(ny):
                if k == nz - 1 and r.random() < .35: continue
                c = np.array(cols[r.integers(5)] if r.random() < .4 else cols[seed % 5]); M = mat34(((i - (nx - 1) / 2) * (a + .02) + r.normal(0, .02), (j - (ny - 1) / 2) * (b + .02) + r.normal(0, .02), k * h + .01), r.normal(0, .05)); C = Soup(); q = np.linspace(0, np.pi, 7 if lod == 0 else 4); f = np.stack([-np.sign(np.cos(q)) * np.abs(np.cos(q)) ** .55 * b / 2, .05 + np.abs(np.sin(q)) ** .6 * (h - .06)], 1); f[0, 1] = f[-1, 1] = .05
                P = np.stack([np.c_[np.full(len(f), x), f] for x in (-a / 2, a / 2)]); C.grid(P, "net", c, .35, flip=True)
                for x, o in ((-a / 2, 1), (a / 2, -1)): p = np.c_[np.full(len(f), x), f]; C.poly(p[::o], "net", c, .4)
                if lod == 0:
                    [C.tube(np.c_[np.full(len(f), x), f * [1.02, 1.0] + [0, .006]], .013, "paint", BLACK, 5, .2, caps=False) for x in (-a / 2, 0, a / 2)]; [C.box((-a / 2 - .01, y - .03, 0), (a / 2 + .01, y + .03, .045), "wood", (.9, .85, .75), .4, "z") for y in (-b / 2 + .04, 0, b / 2 - .04)]
                S.add(C, M)
    if lod == 0 and nz > 1: w = np.linspace(0, TAU, 26); S.tube(np.c_[.30 * np.cos(w * 2.6) + nx * a / 2 * .3, .17 * np.sin(w * 2.6), nz * h - .36 + .02 * np.arange(26) / 8], .016, "net", rgb("#d08a3c") if seed % 2 else rgb("#4f8fae"), 5, .2, caps=False)
    return S


def boxes(lod, n=5, seed=0):
    """Fish boxes on each other, .80 x .45 x .27."""
    S = Soup(); r = np.random.default_rng(400 + seed); cols = [rgb(x) for x in ("#2f5f8d", "#b9bdb9", "#b8902f", "#8d2f28", "#2f6b55")]; c0 = seed % 5
    for k in range(n):
        c = cols[c0 if r.random() < .7 else r.integers(5)]; M = mat34((r.normal(0, .015), r.normal(0, .015), k * .235), r.normal(0, .05) + (0 if r.random() < .85 else .2)); C = Soup(); a, b, h, t = .40, .225, .265, .025
        if lod == 2: C.box((-a, -b, 0), (a, b, h), "paint", c, .4, "z"); S.add(C, M); continue
        lo = np.array([(-a + .04, -b + .03, 0), (a - .04, -b + .03, 0), (a - .04, b - .03, 0), (-a + .04, b - .03, 0)]); hi = np.array([(-a, -b, h), (a, -b, h), (a, b, h), (-a, b, h)]); i = [(j, (j + 1) % 4) for j in range(4)]; C.quads([[lo[p], lo[q], hi[q], hi[p]] for p, q in i], "paint", c, .4)
        if lod == 0:
            C.quads([[hi[p] * [1.03, 1.05, 1] - [0, 0, .035], hi[q] * [1.03, 1.05, 1] - [0, 0, .035], hi[q] * [1.03, 1.05, 1], hi[p] * [1.03, 1.05, 1]] for p, q in i], "paint", c, .2); m = hi * [.93, .89, 1]; C.quads([[hi[p] * [1.03, 1.05, 1], hi[q] * [1.03, 1.05, 1], m[q], m[p]] for p, q in i], "paint", c, .2)
        else: m = hi * [.93, .89, 1]; C.quads([[hi[p], hi[q], m[q], m[p]] for p, q in i], "paint", c, .2)
        f = lo * [.93, .9, 1] + [0, 0, .03]; C.quads([[m[p], m[q], f[q], f[p]] for p, q in i] + [[f[0], f[1], f[2], f[3]]], "paint", c, .6) if k == n - 1 or lod == 0 else None; S.add(C, M)
    return S


def rope(lod, R=.36, turns=5, tint="#c9b48a", seed=0):
    S = Soup(); r = np.random.default_rng(seed); m = (22, 10, 6)[lod]; c = rgb(tint)
    if lod: return S.lathe([(R + .05, 0), (R + .05, .035 * turns), (R - .13, .035 * turns), (R - .13, .02)], "net", c, m, (0, 0, 0), .3)
    for k in range(turns): torus(S, R + r.normal(0, .02) - .03 * (k % 2), .024, "net", c, m, 6, mat34((r.normal(0, .02), r.normal(0, .02), .025 + .036 * k), 0, 1, r.normal(0, .02, 2)), .3)
    return S


def heap(lod, a=1.5, b=1.0, h=.55, tint="#3f7d6a", seed=0):
    """Heap of nets with floats."""
    S = Soup(); r = np.random.default_rng(500 + seed); n, m = (22, 9) if lod == 0 else (11, 5) if lod == 1 else (6, 3); w, q = np.linspace(0, TAU, n + 1), np.linspace(1, 0, m); f = r.normal(0, 1, (4, 3))
    def skin(W, Q): bump = sum(np.cos(W * (k + 2) + f[k, 0] * 3) * f[k, 1] * .10 for k in range(4)); z = h * (1 - Q ** 2.2) * (1 + bump + .12 * np.sin(W * 5 + Q * 9 + seed)); R = Q * (1 + .16 * bump); return np.stack([a * R * np.cos(W), b * R * np.sin(W), np.maximum(z, 0) - .02 * Q], -1)
    P = skin(*np.meshgrid(w, q, indexing="ij")); S.grid(P, "net", rgb(tint), .35, closed=True, uv=P[..., :2] + P[..., 2:] * .8)
    if lod < 2: [ball(S, .075, "paint", ORANGE if k % 3 else YELLOW, skin(r.uniform(0, TAU), r.uniform(.25, .95)) + (0, 0, .045), 8 if lod == 0 else 5, 5 if lod == 0 else 4) for k in range(9)]
    return S


def buoys(lod, n=5, seed=0):
    S = Soup(); r = np.random.default_rng(600 + seed)
    for k in range(n): R = r.choice([.17, .22, .29]); c = (ORANGE, RED, YELLOW, ORANGE, WHITE)[r.integers(5)]; w = r.uniform(0, TAU); d = .33 * (k ** .5); p = (d * np.cos(w + k * 2.4), d * np.sin(w + k * 2.4), R * .97); ball(S, R, "paint", c, p, (16, 8, 5)[lod], (9, 6, 4)[lod], .25, 1.06); lod == 0 and S.lathe([(.035, 0), (.045, .03), (.045, .07), (.01, .09)], "paint", BLUE, 8, (p[0], p[1], p[2] + R))
    return S


def life_ring(lod):
    """Ring on a white board on a post."""
    S = Soup(); S.box((-.04, 0, 0), (.04, .08, 1.75), "wood", (.95, .95, .92), .3, "z"); S.box((-.36, -.03, .95), (.36, 0, 1.70), "paint", WHITE, .3); torus(S, .26, .055, "paint", ORANGE, (20, 10, 6)[lod], (8, 5, 4)[lod], at(Y_AXIS, (0, -.09, 1.33)), .2)
    if lod == 0: S.tube([(-.2, -.05, 1.0), (-.2, -.07, .72), (.12, -.07, .70), (.2, -.05, 1.0)], .012, "net", ORANGE, 5, .2)
    return S
def bollard(lod): return Soup().lathe([(.24, 0), (.24, .05), (.17, .09), (.145, .22), (.15, .42), (.22, .47), (.24, .53), (.20, .59), (.10, .63), (.005, .64)][::(1 if lod < 2 else 3)], "paint", IRON, (16, 8, 5)[lod], (0, 0, 0), .4)
def tyre(lod, drop=.9):
    """Old tyre against a wall that is at y = 0 behind it, hung on a rope."""
    S = Soup(); torus(S, .27, .105, "paint", BLACK, (20, 10, 6)[lod], (8, 5, 4)[lod], at(Y_AXIS, (0, -.10, 0)), .5, 1.0); lod == 0 and S.tube([(0, -.10, .3), (0, -.03, drop)], .012, "net", rgb("#8f9c8a"), 5, .3); return S
def ladder(lod, top=.35, down=-4.6):
    """Iron ladder on a wall at y = 0 behind it, bows over the edge."""
    S = Soup(); [S.tube([(x, .55, top + .30), (x, .30, top + .52), (x, -.02, top + .42), (x, -.09, top - .1), (x, -.09, down)], .024, "paint", rgb("#6d4a38"), 6 if lod == 0 else 4, .6, thin=lod > 0) for x in (-.22, .22)]
    if lod < 2: [S.tube([(-.22, -.09, z), (.22, -.09, z)], .014, "paint", rgb("#6d4a38"), 5 if lod == 0 else 3, .6, thin=lod > 0) for z in np.arange(down + .15, top - .1, .30)]
    return S


def lamp_post(lod, light=(1.0, .72, .42)):
    """Cast iron post with a lantern, 4.1 m."""
    S = Soup(); n = (14, 7, 4)[lod]; c = rgb("#22332c"); S.lathe([(.17, 0), (.17, .10), (.13, .16), (.12, .62), (.145, .68), (.08, .78), (.055, 1.0), (.045, 2.9), (.07, 2.96), (.07, 3.02), (.035, 3.08), (.035, 3.24)] if lod < 2 else [(.12, 0), (.05, 1.0), (.04, 3.2)], "paint", c, n, (0, 0, 0), .3)
    a, b, z0, z1 = .11, .185, 3.26, 3.70; lo, hi = [np.array([(-q, -q, z), (q, -q, z), (q, q, z), (-q, q, z)]) for q, z in ((a, z0), (b, z1))]; S.quads([[lo[i], lo[(i + 1) % 4], hi[(i + 1) % 4], hi[i]] for i in range(4)], "lamp", light, 1.0)
    if lod == 0: [S.tube([lo[i], hi[i]], .012, "paint", c, 4, .2) for i in range(4)]; [S.tube([q[i], q[(i + 1) % 4]], .012, "paint", c, 4, .2) for q in (lo, hi) for i in range(4)]; S.tube([(-.34, 0, 2.99), (.34, 0, 2.99)], .016, "paint", c, 6)
    k = b + .04; S.quads([[(-k, -k, z1), (k, -k, z1), (.05, -.05, z1 + .22), (-.05, -.05, z1 + .22)], [(k, -k, z1), (k, k, z1), (.05, .05, z1 + .22), (.05, -.05, z1 + .22)], [(k, k, z1), (-k, k, z1), (-.05, .05, z1 + .22), (.05, .05, z1 + .22)], [(-k, k, z1), (-k, -k, z1), (-.05, -.05, z1 + .22), (-.05, .05, z1 + .22)]], "paint", c, .3); lod < 2 and S.lathe([(.05, 0), (.06, .05), (.02, .10), (.005, .17)], "paint", c, 8, (0, 0, z1 + .21)); return S


def pole(lod, h=7.6): S = Soup(); S.tube([(0, 0, -.3), (.02, 0, h * .5), (0, 0, h)], [.145, .125, .10], "wood", (.62, .55, .47), (10, 6, 4)[lod], .4, thin=lod == 2); [S.box((-.75, -.05, z), (.75, .05, z + .10), "wood", (.65, .58, .5), .3) for z in (h - .35, h - .95)] if lod < 2 else None; lod == 0 and [S.lathe([(.012, 0), (.012, .05), (.035, .07), (.028, .12), (.035, .15), (.005, .17)], "paint", WHITE, 8, (x, 0, z + .10)) for z in (h - .35, h - .95) for x in (-.65, -.3, .3, .65)]; return S


def bench(lod):
    S = Soup(); c = rgb("#4a5a4a"); w = .9; slats = [(y, .44, 0) for y in (-.18, -.07, .04)] + [(.13 + .05 * k, .55 + .13 * k, 1) for k in range(3)]
    for y, z, up in slats: S.box((-w, y, z), (w, y + (.03 if up else .09), z + (.10 if up else .03)), "wood", (1, .9, .78), .2, lie=True)
    if lod < 2: [S.tube(p, .022, "paint", c, 6 if lod == 0 else 4, .3) for x in (-.7, .7) for p in ([(x, -.20, 0), (x, -.18, .43), (x, .08, .43), (x, .27, .95)], [(x, .24, 0), (x, .08, .43)])]
    return S


def phone_box(lod):
    """Red telephone box, .92 m square, front at y = -.46."""
    S = Soup(); c = rgb("#a51d1a"); w, h = .46, 2.18; S.box((-w - .03, -w - .03, 0), (w + .03, w + .03, .12), "paint", BLACK if lod == 0 else c, .5, "z"); S.box((-w - .02, -w - .02, h), (w + .02, w + .02, h + .30), "paint", c, .3, "zZ"); G = Soup()
    q = np.linspace(0, 1, 5 if lod < 2 else 2); P = [[(a * (w + .02) * np.cos(t * 1.35) ** .8, b * (w + .02) * np.cos(t * 1.35) ** .8, h + .30 + .20 * np.sin(t * 1.35)) for a, b in ((-1, -1), (1, -1), (1, 1), (-1, 1))] for t in q]; S.quads([[P[i][k], P[i][(k + 1) % 4], P[i + 1][(k + 1) % 4], P[i + 1][k]] for i in range(len(P) - 1) for k in range(4)] + [P[-1]], "paint", c, .3)
    for k in range(4):
        M = np.c_[turn_z(k * np.pi / 2), [0, 0, 0]]; F = Soup()
        if lod == 2: F.quads([[(-w, -w, .1), (w, -w, .1), (w, -w, h), (-w, -w, h)]], "paint", c, .3); F.quads([[(-.3, -w - .01, .5), (.3, -w - .01, .5), (.3, -w - .01, 2.05), (-.3, -w - .01, 2.05)]], "glass", (0, 0, .5), .5); S.add(F, M); continue
        F.box((-w, -w, .1), (-.33, -w + .06, h), "paint", c, .25, "Y"); F.box((.33, -w, .1), (w, -w + .06, h), "paint", c, .25, "Y"); F.box((-.33, -w, .1), (.33, -w + .05, .42), "paint", c, .4, "Y"); F.box((-.33, -w, 2.08), (.33, -w + .05, h), "paint", c, .2, "Y"); F.quads([[(-.33, -w + .035, .42), (.33, -w + .035, .42), (.33, -w + .035, 2.08), (-.33, -w + .035, 2.08)]], "glass", (.0, 0, .55), .3 + k * .1, uv=[[(0, 0), (1, 0), (1, 1), (0, 1)]])
        if lod == 0 and k != 2: [F.box((x - .012, -w + .008, .42), (x + .012, -w + .034, 2.08), "paint", c, .2, "Y") for x in (-.21, .21)]; [F.box((-.33, -w + .008, z - .012), (.33, -w + .034, z + .012), "paint", c, .2, "Y") for z in np.linspace(.42, 2.08, 9)[1:-1]]
        if lod < 2: F.quads([[(-.36, -w - .025, h + .07), (.36, -w - .025, h + .07), (.36, -w - .025, h + .22), (-.36, -w - .025, h + .22)]], "paint", WHITE, .1); sign(G, "phone", [(-.35, -w - .03, h + .08), (.35, -w - .03, h + .08), (.35, -w - .03, h + .21), (-.35, -w - .03, h + .21)]); g = Soup().add(G, M); G = Soup(); S.signs = getattr(S, "signs", Soup()).add(g)
        S.add(F, M)
    return S


def pillar_box(lod):
    S = Soup(); c = rgb("#a51d1a"); n = (24, 12, 6)[lod]; S.lathe([(.235, 0), (.235, .20)], "paint", BLACK, n, (0, 0, 0), .5); S.lathe([(.235, .20), (.215, .22), (.215, 1.30), (.235, 1.32), (.25, 1.36), (.25, 1.41), (.20, 1.47), (.09, 1.52), (.005, 1.53)], "paint", c, n, (0, 0, 0), .2)
    if lod == 0: S.box((-.10, -.232, 1.14), (.10, -.20, 1.18), "paint", BLACK, .5); S.box((-.13, -.226, .86), (.13, -.19, 1.08), "paint", WHITE, .1); S.box((-.15, -.222, .30), (.15, -.18, 1.24), "paint", c, .2)
    return S


def board(lod, name, w, h, z0, post=True, both=True):
    """Sign on two posts, middle at x = 0, seen from -y. Returns the board and its letters."""
    S, G = Soup(), Soup(); S.box((-w / 2 - .03, -.02, z0 - .03), (w / 2 + .03, .03, z0 + h + .03), "paint", rgb("#c9c9c4"), .2)
    if post: [S.tube([(x, .05, -.3), (x, .05, z0 + h)], .038, "paint", GALV, 8 if lod == 0 else 4, .3) for x in (-w * .36, w * .36)]
    if lod < 2: sign(G, name, [(-w / 2, -.024, z0), (w / 2, -.024, z0), (w / 2, -.024, z0 + h), (-w / 2, -.024, z0 + h)])
    return S, G


def inn_sign(lod):
    """Hanging sign: bracket fixed at x = 0 to a wall behind (y = 0), the board hangs across it, readable from both sides."""
    S, G = Soup(), Soup(); c = BLACK; S.tube([(0, 0, 0), (0, -1.25, 0)], .022, "paint", c, 6); S.tube([(0, 0, -.55), (0, -.35, -.38), (0, -.75, -.05)], .014, "paint", c, 5); S.box((-.02, -1.18, -1.12), (.02, -.34, -.10), "paint", rgb("#1d3a2f"), .15); [S.tube([(0, y, -.02), (0, y, -.12)], .008, "paint", c, 4) for y in (-1.05, -.47)]
    if lod < 2: sign(G, "inn", [(-.024, -.36, -1.10), (-.024, -1.16, -1.10), (-.024, -1.16, -.12), (-.024, -.36, -.12)]); sign(G, "inn", [(.024, -1.16, -1.10), (.024, -.36, -1.10), (.024, -.36, -.12), (.024, -1.16, -.12)])
    return S, G


def barrel(lod, tint=(.75, .62, .48)): S = Soup(); S.lathe([(.27, 0), (.32, .22), (.335, .45), (.32, .68), (.27, .90), (.25, .90), (.25, .85), (.01, .85)], "wood", tint, (16, 8, 5)[lod], (0, 0, 0), .4); lod == 0 and [torus(S, r, .012, "paint", IRON, 16, 5, mat34((0, 0, z)), .4, 2.2) for r, z in ((.29, .10), (.327, .30), (.327, .60), (.29, .80))]; return S


def gravestones(n=16, seed=0):
    S = Soup(); r = np.random.default_rng(seed); out = []
    for k in range(n): w, h = r.uniform(.45, .75), r.uniform(.7, 1.35); q = np.linspace(0, np.pi, 6); p = [(w / 2, 0)] + [(w / 2 * np.cos(a), h - w * .4 + w * .4 * np.sin(a)) for a in q] + [(-w / 2, 0)]; T = Soup(); f = np.array([(x, -.06, z) for x, z in p]); b = f + [0, .12, 0]; T.poly(f, "concrete", (.85, .85, .8), .6); T.poly(b[::-1], "concrete", (.85, .85, .8), .6); T.quads([[b[i + 1], b[i], f[i], f[i + 1]][::-1] for i in range(len(p) - 1)], "concrete", (.85, .85, .8), .6); out.append(T)
    return out


def lighthouse(lod):
    """White tower of 14 m with gallery and lantern."""
    S = Soup(); n = (24, 16, 10)[lod]; w = rgb("#efece4"); o = rgb("#b98a3f"); S.lathe([(2.75, -1.2), (2.7, .5), (2.45, .6), (1.75, 10.4)], "harl", w, n, (0, 0, 0), .2); S.lathe([(1.75, 10.4), (2.35, 10.9), (2.35, 11.15), (1.35, 11.16)], "concrete", STONE, n, (0, 0, 0), .4, sharp=True); S.lathe([(1.35, 11.15), (1.35, 12.0)], "paint", w, n); S.lathe([(1.25, 12.0), (1.25, 13.5)], "lamp", (1.0, .86, .62), n, (0, 0, 0), .0); S.lathe([(1.5, 13.5), (1.45, 13.62), (.9, 14.2), (.2, 14.45), (.18, 14.8), (.005, 14.85)], "paint", BLACK, n)
    S.lathe([(2.47, .60), (2.455, .62)], "paint", o, n); a = np.linspace(0, TAU, 13); [S.tube([(1.27 * np.cos(q), 1.27 * np.sin(q), 12.0), (1.27 * np.cos(q), 1.27 * np.sin(q), 13.5)], .04, "paint", BLACK, 4, thin=True) for q in a[:-1]]; [S.tube([(2.3 * np.cos(q), 2.3 * np.sin(q), 11.15), (2.3 * np.cos(q), 2.3 * np.sin(q), 12.15)], .02, "paint", BLACK, 4, thin=True) for q in a[:-1]]; [S.tube(np.c_[2.3 * np.cos(a), 2.3 * np.sin(a), np.full(13, z)], .02, "paint", BLACK, 4, thin=True) for z in (11.65, 12.15)]
    for k, z in enumerate((3.0, 5.6, 8.2)): R = 2.45 - .7 * (z - .6) / 9.8; q = 2.1 + k * .8; t = np.array([-np.sin(q), np.cos(q), 0]); c = np.array([np.cos(q), np.sin(q), 0]) * (R + .02) + [0, 0, z]; S.quads([[c - t * .25, c + t * .25, c + t * .25 + [0, 0, .8], c - t * .25 + [0, 0, .8]]], "glass", (0, 0, .3), .4)
    return S
