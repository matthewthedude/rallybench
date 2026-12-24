"""Kit for the underbody of the car (floor_*.py): pressed sheets, hollow sections, castings and pipes in the way of the film's car_*.py, on top of its rk.py and car_core.py. Runs inside Blender.

Environment: FILM_DIR = folder of the film project (assets/...). Car space: X right, Y forward, Z up, metres, origin on the ground between the axles.
Sheets are height fields seen from below: z = h(x, y); outlines are given as (x, y)."""
import math, os, random, sys
import numpy as np

sys.dont_write_bytecode = True
FILM = os.environ["FILM_DIR"]; sys.path.insert(0, os.path.join(FILM, "assets"))
import bpy, bmesh
from mathutils import Matrix, Vector
import rk, hardpoints as hp, car_shape as S, car_core as C
from car_core import dense, fillet

MT = {}                                                                        # materials by name, filled by floor_model.py
RNG = random.Random(84)
AXLE = 1.23
# where the moving links meet the body (car_rig.py of the film), right side
ARM, ROD, TIE_F, TIE_R = (.330, 1.225, .252), (.455, .800, .262), (.330, 1.108, .338), (.330, -1.345, .268)
SHAFT_F, SHAFT_R = (.128, 1.205, .345), (.128, -1.215, .335)


def sstep(a, b, x): t = np.clip((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t)
def smax(a, b, k): h = np.clip(.5 + .5 * (a - b) / k, 0, 1); return b * (1 - h) + a * h + k * h * (1 - h)
def smin(a, b, k): return -smax(-a, -b, k)


# ================================================================ pressed sheets
def seg(x, y, a, b):
    """Distance of the points to a line."""
    ax, ay, bx, by = a[0], a[1], b[0] - a[0], b[1] - a[1]; t = np.clip(((x - ax) * bx + (y - ay) * by) / (bx * bx + by * by + 1e-12), 0, 1); return np.hypot(x - ax - t * bx, y - ay - t * by)


def rbox(x, y, x0, x1, y0, y1, r=.01):
    """Signed distance to a rectangle with round corners."""
    qx, qy = np.abs(x - (x0 + x1) / 2) - (x1 - x0) / 2 + r, np.abs(y - (y0 + y1) / 2) - (y1 - y0) / 2 + r; return np.hypot(np.maximum(qx, 0), np.maximum(qy, 0)) + np.minimum(np.maximum(qx, qy), 0) - r


class Press:
    """Sum of pressed shapes: beads, pockets, dents, rows of spot welds. Positive heights go up into the car. Only points near a shape are worked on."""

    def __init__(self): self.s = []

    def _put(self, box, f): self.s.append((*box, f)); return self
    def bead(self, a, b, w=.009, h=.006, both=True):
        for sx in ((1, -1) if both else (1,)):
            p, q = (a[0] * sx, a[1]), (b[0] * sx, b[1]); m = w * 1.05; self._put((min(p[0], q[0]) - m, max(p[0], q[0]) + m, min(p[1], q[1]) - m, max(p[1], q[1]) + m), lambda x, y, p=p, q=q: h * (1 - sstep(w * .25, w, seg(x, y, p, q))))
        return self
    def pocket(self, x0, x1, y0, y1, h=.006, r=.012, w=.008, both=True):
        for sx in ((1, -1) if both else (1,)):
            a, b = sorted((x0 * sx, x1 * sx)); self._put((a, b, y0, y1), lambda x, y, a=a, b=b: h * (1 - sstep(-w, 0, rbox(x, y, a, b, y0, y1, r))))
        return self
    def ring(self, c, r, w=.004, h=.003, both=True):
        for sx in ((1, -1) if both else (1,)):
            p = (c[0] * sx, c[1]); m = r + w; self._put((p[0] - m, p[0] + m, p[1] - m, p[1] + m), lambda x, y, p=p: h * (1 - sstep(r - w, r, np.hypot(x - p[0], y - p[1]))))
        return self
    def dent(self, c, r, h, turn=0.0, long=1.0):
        m = r * 2.2 * max(1, long); cs, sn = math.cos(turn), math.sin(turn); return self._put((c[0] - m, c[0] + m, c[1] - m, c[1] + m), lambda x, y: h * np.exp(-(((x - c[0]) * cs + (y - c[1]) * sn) / r) ** 2 * 1.4 - ((-(x - c[0]) * sn + (y - c[1]) * cs) / (r * long)) ** 2 * 1.4))
    def spots(self, a, b, pitch=.034, r=.0040, h=.0007, both=True):
        """Row of spot welds."""
        L = math.hypot(b[0] - a[0], b[1] - a[1]); n = max(1, round(L / pitch))
        for sx in ((1, -1) if both else (1,)):
            p, q = (a[0] * sx, a[1]), (b[0] * sx, b[1]); m = r * 1.1

            def f(x, y, p=p, q=q):
                ux, uy = (q[0] - p[0]) / L, (q[1] - p[1]) / L; t = (x - p[0]) * ux + (y - p[1]) * uy; s = (x - p[0]) * -uy + (y - p[1]) * ux; t = np.abs(t - np.clip(np.round(t / L * n), 0, n) * L / n); return h * (1 - sstep(r * .45, r, np.hypot(t, s)))
            self._put((min(p[0], q[0]) - m, max(p[0], q[0]) + m, min(p[1], q[1]) - m, max(p[1], q[1]) + m), f)
        return self

    def __call__(self, x, y):
        o = np.zeros(np.broadcast(x, y).shape); x, y = np.broadcast_arrays(np.asarray(x, float), np.asarray(y, float))
        for x0, x1, y0, y1, f in self.s:
            k = (x >= x0) & (x <= x1) & (y >= y0) & (y <= y1)
            if k.any(): o[k] += f(x[k], y[k])
        return o


class Height:
    """Sheet seen from below, for car_core.panel: uv = (y, x)."""

    def __init__(self, h, e=2.5e-4): self.h, self.e = h, e
    def P(self, uv): uv = np.atleast_2d(np.asarray(uv, float)); return np.stack([uv[:, 1], uv[:, 0], self.h(uv[:, 1], uv[:, 0])], 1)
    def N(self, P): x, y, e = P[:, 0], P[:, 1], self.e; n = np.stack([(self.h(x + e, y) - self.h(x - e, y)) / (2 * e), (self.h(x, y + e) - self.h(x, y - e)) / (2 * e), -np.ones(len(x))], 1); return n / np.linalg.norm(n, axis=1, keepdims=True)
    def lift(self, uv): p = self.P(uv); return p, self.N(p)


def sheet(name, h, outlines, m, r=.0012, flange=.006, H=.032, hmin=.0016, tol=7, etol=.8, lmax=.06, edge_h=.012, mirror=False, **kw):
    """Trimmed sheet: outlines[0] = outer line, the rest = holes with folded rims, all as (x, y). mirror = a second one on the left."""
    p = C.panel(Height(h), [np.asarray(o, float)[:, 1::-1] for o in outlines], r=r, flange=flange, H=H, hmin=hmin, tol=tol, etol=etol, lmax=lmax, edge_h=edge_h, **kw); o = C.build(name, p.V, p.F, p.N, MT[m])
    if mirror: p = C.panel(Height(h), [np.asarray(o_, float)[:, 1::-1] * (1, -1) for o_ in outlines], r=r, flange=flange, H=H, hmin=hmin, tol=tol, etol=etol, lmax=lmax, edge_h=edge_h, **kw); C.build(name, p.V, p.F, p.N, MT[m])
    return o


def oval(x, y, w, l, n=10): return rk.rrect(w, l, min(w, l) / 2 - 1e-5, n, x, y)
def poly(pts, r=.01, n=7): return fillet(pts, r, n)
def both(f):
    for sx in (1, -1): f(sx)


# ================================================================ sections and pipes
def out_from(o, c=None, d=None):
    """Turns the faces of an open sheet so that they look away from the line c (point function) or along d."""
    me = o.data; n = len(me.polygons); a, b = np.empty(n * 3, np.float32), np.empty(n * 3, np.float32); me.polygons.foreach_get("normal", a); me.polygons.foreach_get("center", b); a, b = a.reshape(-1, 3), b.reshape(-1, 3)
    if ((a * (np.asarray(d) if d is not None else b - np.asarray(c(b)))).sum(1)).sum() < 0: me.flip_normals()
    return o


def loft(name, rows, m, closed=True, caps=False, smooth=40, d=None):
    """Skin over sections with the same number of points each."""
    V = np.stack([np.asarray(r, float) for r in rows], 0); n, k = V.shape[:2]; V = V.reshape(-1, 3); i = np.arange(n - 1)[:, None]; j = np.arange(k if closed else k - 1)[None]; j2 = (j + 1) % k
    F = [tuple(f) for f in np.stack([(i * k + j).ravel(), (i * k + j2).ravel(), ((i + 1) * k + j2).ravel(), ((i + 1) * k + j).ravel()], 1)]
    if caps: F += [tuple(range(k))[::-1], tuple((n - 1) * k + q for q in range(k))]
    o = rk.mesh(name, V, F, MT[m], smooth=smooth)
    if closed:
        bm = bmesh.new(); bm.from_mesh(o.data); bmesh.ops.recalc_face_normals(bm, faces=bm.faces); bm.to_mesh(o.data); bm.free(); rk.shade(o.data, smooth)
        if not caps and d is None: out_from(o, c=lambda b: V.mean(0))
    if d is not None: out_from(o, d=d); rk.shade(o.data, smooth)
    return o


def bar(name, path, w, h, m, r=.004, bend=.03, up=(0, 0, 1), t=None, n=5):
    """Rectangular hollow section along a path: w sideways, h along up. t(s) -> (factor w, factor h) along the length 0..1."""
    P = rk.round_poly(path, bend, 8, closed=False) if bend else path; P, T, N, B, L = rk.frames(P, up=up); q = np.array(rk.rrect(h, w, r, n)); rows = []
    for i in range(len(P)): a, b = t(L[i] / L[-1]) if t else (1, 1); rows.append(P[i] + N[i] * q[:, :1] * b + B[i] * q[:, 1:] * a)
    return loft(name, rows, m, caps=True, smooth=35)


def pipe(name, pts, r, m, bend=.09, seg=32, n=12, **kw): return rk.sweep(name, rk.round_poly(pts, bend, n, closed=False), r=r, m=MT[m], seg=seg, **kw)
def along(pts, bend=.09, n=12): return np.array(rk.round_poly(pts, bend, n, closed=False))


def at(path, y):
    """Point and direction of a path where it crosses y."""
    P = np.asarray(path, float); i = int(np.argmin(np.abs(P[:, 1] - y))); i = min(max(i, 1), len(P) - 2); t = (y - P[i - 1, 1]) / (P[i + 1, 1] - P[i - 1, 1] + 1e-12); d = P[i + 1] - P[i - 1]; return P[i - 1] + d * t, d / np.linalg.norm(d)


def ring(name, p, d, prof, m, seg=40, up=(0, 0, 1)):
    """Turned part around the direction d at p: prof = [(radius, along d)]."""
    o = rk.lathe(name, prof, MT[m], seg); o.matrix_world = rk.frame_matrix(tuple(p), tuple(d), up); return o


def bead_weld(name, p, d, r, m="weld", size=.0028):
    """Weld around a pipe of the radius r at p."""
    M = np.array(rk.frame_matrix(tuple(p), tuple(d))); a = np.linspace(0, 2 * math.pi, max(24, int(2 * math.pi * r / .002)), endpoint=False); q = np.stack([np.cos(a) * r, np.sin(a) * r, np.zeros_like(a)], 1); return rk.weld(name, q @ M[:3, :3].T + M[:3, 3], size, MT[m])


def bolt(kind, d, p, n=(0, 0, -1), m="bolt", spin=None): o = rk.fastener(kind, d, tuple(p), tuple(n), MT[m], spin=RNG.uniform(0, 6.28) if spin is None else spin); return o


def block(name, size, loc, m, r=.004, rot=(0, 0, 0), seg=3): return rk.box(name, size, loc, rot, r=r, seg=seg, m=MT[m])


def flat(name, outline, holes, t, m, loc, normal=(0, 0, -1), up=(0, 1, 0), bev=.0006):
    """Flat plate whose face looks along normal; outline in its own plane, second axis = up."""
    o = rk.plate(name, [outline] + list(holes), t, bev, MT[m]); o.matrix_world = rk.frame_matrix(tuple(loc), tuple(normal), up); return o


def clevis(name, p, axis, gap, r, back, m="black", t=.005, bolt_d=.017, wide=None):
    """Two ears around the eye of a link at p with a bolt along axis; back = vector from the eye to the member it is welded to."""
    p, a, b = np.asarray(p, float), np.asarray(axis, float), np.asarray(back, float); a /= np.linalg.norm(a); L = np.linalg.norm(b); b = b / L; w = wide or r * 1.25; n = 14
    ear = [(w, L), (r, 0)] + [(r * math.cos(s), -r * math.sin(s)) for s in np.linspace(0, math.pi, n)[1:-1]] + [(-r, 0), (-w, L)]; c = np.cross(b, a)
    for s in (1, -1): q = p + a * s * (gap / 2 + t / 2); o = rk.plate(name, [ear, rk.circle(0, 0, bolt_d * .36, 20)], t, .0007, MT[m]); M = np.eye(4); M[:3, 0], M[:3, 1], M[:3, 2], M[:3, 3] = c, b, np.cross(c, b), q; o.matrix_world = Matrix(M)
    bolt("hex", bolt_d, p + a * (gap / 2 + t), a); bolt("hex", bolt_d, p - a * (gap / 2 + t), -a); return b


# ================================================================ castings
def solid(name, F, lo, hi, vox, m): V, N, T = C.solid(F, lo, hi, vox); return C.build(name, V, T, N, MT[m])
def cyl_y(x, y, z, c, r, y0, y1, k=.004):
    """Signed distance to a cylinder along Y."""
    d = np.hypot(x - c[0], z - c[1]) - r; e = np.abs(y - (y0 + y1) / 2) - (y1 - y0) / 2; return smax(d, e, k)
def cyl_x(x, y, z, c, r, x0, x1, k=.004): d = np.hypot(y - c[0], z - c[1]) - r; e = np.abs(x - (x0 + x1) / 2) - (x1 - x0) / 2; return smax(d, e, k)
def box3(x, y, z, c, h, r=.01):
    q = [np.abs(v - a) - b + r for v, a, b in zip((x, y, z), c, h)]; o = np.sqrt(sum(np.maximum(v, 0) ** 2 for v in q)); return o + np.minimum(np.maximum(np.maximum(q[0], q[1]), q[2]), 0) - r


def grain(o, amount=.0004, scale=90, octaves=3, seed=1): return rk.displace(o, lambda co, no: rk.fbm(co, scale, octaves, seed) * amount)
