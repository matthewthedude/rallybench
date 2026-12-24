"""Small kit for modelling with numpy: a Soup collects faces, every face brings its own vertices; pack.py formats are made of it in make_village.py. Local axes of a thing: x to the right, y away from the viewer, z up. Metres."""
import numpy as np

# material -> layer of the texture array, metres per tile. glass and lamp have no picture (village.wgsl)
MATS = dict(harl=(0, 2.0), slate=(1, 2.0), rubble=(2, 2.4), ashlar=(3, 3.2), concrete=(4, 3.0), boards=(5, 1.2), iron=(6, 1.52), net=(7, .8), wood=(8, 1.6), paint=(9, 1.0), signs=(10, 1.0), glass=(12, 1.0), lamp=(13, 1.0))
TAU = 2 * np.pi


def rgb(h): return tuple(int(h[i:i + 2], 16) / 255 for i in (1, 3, 5))                      # '#rrggbb', sRGB as in the vertex
def unit(a): a = np.asarray(a, float); return a / np.maximum(np.linalg.norm(a, axis=-1, keepdims=True), 1e-12)
def turn_z(a): c, s = np.cos(a), np.sin(a); return np.array([[c, -s, 0], [s, c, 0], [0, 0, 1.0]])


class Soup:
    """V, N (n, 3), U (n, 2) in tiles, M material, C tint (sRGB) + grime, R radius of thin things (never drawn thinner than a pixel); F (m, 3)."""
    def __init__(s): s.b = []; s.n = 0

    def put(s, V, F, U, mat, tint=(1, 1, 1), grime=.12, N=None, radius=0.0):
        V = np.asarray(V, float).reshape(-1, 3); F = np.asarray(F, np.int64).reshape(-1, 3); n = len(V)
        if N is None:                                                                        # flat: every triangle must have vertices of its own
            V, U = V[F].reshape(-1, 3), np.broadcast_to(np.asarray(U, float), (n, 2))[F].reshape(-1, 2); tint = np.broadcast_to(np.asarray(tint, float), (n, 3))[F].reshape(-1, 3); grime = np.broadcast_to(np.asarray(grime, float), (n,))[F].ravel(); radius = np.broadcast_to(np.asarray(radius, float), (n,))[F].ravel()
            F = np.arange(len(V)).reshape(-1, 3); N = np.repeat(unit(np.cross(V[F[:, 1]] - V[F[:, 0]], V[F[:, 2]] - V[F[:, 0]])), 3, 0); n = len(V)
        s.b.append(dict(V=V, F=F, U=np.broadcast_to(np.asarray(U, float), (n, 2)).copy(), N=np.broadcast_to(np.asarray(N, float), (n, 3)).copy(), M=np.full(n, MATS[mat][0], np.int32), C=np.c_[np.broadcast_to(np.asarray(tint, float), (n, 3)), np.broadcast_to(np.asarray(grime, float), (n,))], R=np.broadcast_to(np.asarray(radius, float), (n,)).copy())); s.n += len(F); return s

    def quads(s, Q, mat, tint=(1, 1, 1), grime=.12, uv=None, N=None):
        """Q (k, 4, 3): corners counter-clockwise seen from outside. uv (k, 4, 2) in metres, or None = laid flat on the face, v upwards."""
        Q = np.asarray(Q, float).reshape(-1, 4, 3); k = len(Q)
        if not k: return s
        if uv is None: uv = flat_uv(Q)
        U = np.asarray(uv, float).reshape(-1, 2) / MATS[mat][1]; g = np.asarray(grime, float); g = np.repeat(g, 4) if g.shape == (k,) and k != 1 else g.ravel() if g.shape == (k, 4) else g; t = np.asarray(tint, float); t = np.repeat(t, 4, 0) if t.shape == (k, 3) and k != 1 else t
        F = (np.arange(k)[:, None, None] * 4 + np.array([[0, 1, 2], [0, 2, 3]])).reshape(-1, 3); return s.put(Q.reshape(-1, 3), F, U, mat, t, g, None if N is None else np.asarray(N, float).reshape(-1, 3))

    def box(s, lo, hi, mat, tint=(1, 1, 1), grime=.12, skip="", M=None, lie=False):
        """Upright box; skip = letters of the sides that nobody sees: x X y Y z Z. M = 3 x 4 matrix. lie: a beam along x, the grain of the wood goes with it."""
        a, b = np.asarray(lo, float), np.asarray(hi, float); x, y, z = a; X, Y, Z = b
        S = dict(y=[(x, y, z), (X, y, z), (X, y, Z), (x, y, Z)], Y=[(X, Y, z), (x, Y, z), (x, Y, Z), (X, Y, Z)], x=[(x, Y, z), (x, y, z), (x, y, Z), (x, Y, Z)], X=[(X, y, z), (X, Y, z), (X, Y, Z), (X, y, Z)], Z=[(x, y, Z), (X, y, Z), (X, Y, Z), (x, Y, Z)], z=[(x, Y, z), (X, Y, z), (X, y, z), (x, y, z)])
        Q = np.array([q for k, q in S.items() if k not in skip], float); uv = flat_uv(Q)[..., ::-1 if lie else 1] + (.03 if lie else 0)
        if M is not None: Q = Q @ np.asarray(M)[:3, :3].T + np.asarray(M)[:3, 3]
        return s.quads(Q, mat, tint, grime, uv)

    def grid(s, P, mat, tint=(1, 1, 1), grime=.12, uv=None, closed=False, flip=False):
        """P (a, b, 3): smooth surface; the outside is where d/da x d/db points. uv (a, b, 2) in metres, default = lengths along both directions."""
        P = np.asarray(P, float); a, b = P.shape[:2]
        if uv is None: u = np.concatenate([np.zeros((1, b)), np.cumsum(np.linalg.norm(np.diff(P, axis=0), axis=2), 0)]); v = np.concatenate([np.zeros((a, 1)), np.cumsum(np.linalg.norm(np.diff(P, axis=1), axis=2), 1)], 1); uv = np.stack([np.broadcast_to(u.mean(1, keepdims=True), (a, b)), v], -1)
        i = np.arange((a - 1) * (b - 1)).reshape(a - 1, b - 1); j = (i // (b - 1)) * b + i % (b - 1); j = j.ravel(); F = np.stack([np.stack([j, j + b, j + b + 1], 1), np.stack([j, j + b + 1, j + 1], 1)], 1).reshape(-1, 3); F = F[:, ::-1] if flip else F
        V = P.reshape(-1, 3); fn = np.cross(V[F[:, 1]] - V[F[:, 0]], V[F[:, 2]] - V[F[:, 0]]); N = np.zeros_like(V); [np.add.at(N, F[:, k], fn) for k in range(3)]; N = N.reshape(a, b, 3)
        if closed: m = N[:, 0] + N[:, -1]; N[:, 0] = N[:, -1] = m                               # b runs around
        t = np.asarray(tint, float); t = t.reshape(-1, 3) if t.ndim == 3 else t; g = np.asarray(grime, float); g = g.ravel() if g.ndim == 2 else g; ok = np.linalg.norm(fn, axis=1) > 1e-10; return s.put(V, F[ok], np.asarray(uv).reshape(-1, 2) / MATS[mat][1], mat, t, g, unit(N).reshape(-1, 3))

    def tube(s, path, r, mat, tint=(1, 1, 1), n=8, grime=.12, caps=True, thin=False):
        """Round bar along the points path; r = radius or one per point. thin: keeps the width of a pixel far away."""
        P = np.asarray(path, float); k = len(P); r = np.broadcast_to(np.asarray(r, float), (k,)); t = unit(np.gradient(P, axis=0)); up = np.where(np.abs(t[:, 2:3]) > .9, np.array([[1.0, 0, 0]]), np.array([[0, 0, 1.0]])); a = unit(np.cross(up, t)); b = np.cross(t, a); w = np.linspace(0, TAU, n + 1); dirs = np.cos(w)[None, :, None] * a[:, None] + np.sin(w)[None, :, None] * b[:, None]
        along = np.concatenate([[0], np.cumsum(np.linalg.norm(np.diff(P, axis=0), axis=1))]); uv = np.stack([np.broadcast_to(w / TAU * max(TAU * r.max(), .05), (k, n + 1)), np.broadcast_to(along[:, None], (k, n + 1))], -1)
        i = np.arange(k - 1)[:, None] * (n + 1) + np.arange(n); i = i.ravel(); F = np.stack([np.stack([i, i + 1, i + n + 2], 1), np.stack([i, i + n + 2, i + n + 1], 1)], 1).reshape(-1, 3); V = P[:, None] + (0 if thin else 1) * dirs * r[:, None, None]
        s.put(V.reshape(-1, 3), F, uv.reshape(-1, 2) / MATS[mat][1], mat, tint, grime, dirs.reshape(-1, 3), np.repeat(r, n + 1) if thin else 0.0)
        if caps and not thin:
            for e, d in ((0, -1), (k - 1, 1)):
                c = P[e] + dirs[e, :-1] * r[e]; q = np.arange(1, n - 1); s.put(c, np.stack([np.zeros(n - 2, int), q, q + 1] if d > 0 else [np.zeros(n - 2, int), q + 1, q], 1), np.stack([np.cos(w[:-1]), np.sin(w[:-1])], 1) * r[e] / MATS[mat][1], mat, tint, grime)
        return s

    def lathe(s, prof, mat, tint=(1, 1, 1), n=16, at=(0, 0, 0), grime=.12, sharp=False):
        """Turned around z. prof: (radius, height) from the bottom to the top, outside to the right."""
        p = np.asarray(prof, float)
        if sharp: [s.lathe(p[i:i + 2], mat, tint, n, at, grime) for i in range(len(p) - 1)]; return s
        w = np.linspace(0, TAU, n + 1); P = np.stack([np.cos(w)[:, None] * p[:, 0], np.sin(w)[:, None] * p[:, 0], np.broadcast_to(p[:, 1], (n + 1, len(p)))], -1) + np.asarray(at, float); l = np.concatenate([[0], np.cumsum(np.hypot(*np.diff(p, axis=0).T))]); uv = np.stack([np.broadcast_to(w[:, None] / TAU * TAU * max(p[:, 0].max(), .02), (n + 1, len(p))), np.broadcast_to(l, (n + 1, len(p)))], -1); k0 = len(s.b); s.grid(P, mat, tint, grime, uv)
        b = s.b[k0]; m = len(p); N = b["N"].reshape(n + 1, m, 3); q = unit(N[0] + N[-1]); N[0] = N[-1] = q; return s

    def poly(s, P, mat, tint=(1, 1, 1), grime=.12, uv=None):
        """Flat convex polygon, counter-clockwise from outside."""
        P = np.asarray(P, float); k = len(P); q = np.arange(1, k - 1); n = unit(np.cross(P[1] - P[0], P[2] - P[0])); uv = lay(P, n) if uv is None else np.asarray(uv, float); return s.put(P, np.stack([np.zeros(k - 2, int), q, q + 1], 1), uv / MATS[mat][1], mat, tint, grime)

    # ---- whole soups
    def add(s, o, M=None, tint=None):
        """Another soup, moved by the 3 x 4 matrix M."""
        for b in o.b:
            c = dict(b)
            if M is not None: M = np.asarray(M, float); c["V"] = b["V"] @ M[:3, :3].T + M[:3, 3]; c["N"] = unit(b["N"] @ np.linalg.inv(M[:3, :3])); c["F"] = b["F"][:, ::-1] if np.linalg.det(M[:3, :3]) < 0 else b["F"]
            if tint is not None: c["C"] = np.c_[b["C"][:, :3] * tint, b["C"][:, 3]]
            s.b.append(c); s.n += len(b["F"])
        return s

    def arrays(s):
        if not s.b: return dict(V=np.zeros((0, 3)), N=np.zeros((0, 3)), U=np.zeros((0, 2)), M=np.zeros(0, np.int32), C=np.zeros((0, 4)), R=np.zeros(0), F=np.zeros((0, 3), np.int64), T=np.zeros((0, 4)))
        o = {k: np.concatenate([b[k] for b in s.b]) for k in "VNUMCR"}; at = np.cumsum([0] + [len(b["V"]) for b in s.b[:-1]]); o["F"] = np.concatenate([b["F"] + a for b, a in zip(s.b, at)]); o["T"] = tangents(o); return o


def flat_uv(Q):
    n = unit(np.cross(Q[:, 1] - Q[:, 0], Q[:, 2] - Q[:, 0]) + np.cross(Q[:, 2] - Q[:, 0], Q[:, 3] - Q[:, 0])); return np.stack([lay(q, m) for q, m in zip(Q, n)])
def lay(P, n):
    """Metres on a flat face: u level, v up; on level faces x and y."""
    if abs(n[2]) > .75: return P[:, :2] * [np.sign(n[2]), 1]
    t = unit(np.array([-n[1], n[0], 0])); return np.stack([P @ t, P @ np.cross(n, t)], 1)


def tangents(o):
    """(n, 4): direction of u on the surface and the side to which v goes."""
    V, U, F, N = o["V"], o["U"], o["F"], o["N"]; a, b = V[F[:, 1]] - V[F[:, 0]], V[F[:, 2]] - V[F[:, 0]]; p, q = U[F[:, 1]] - U[F[:, 0]], U[F[:, 2]] - U[F[:, 0]]; det = p[:, 0] * q[:, 1] - q[:, 0] * p[:, 1]; k = np.where(np.abs(det) > 1e-14, 1 / np.where(np.abs(det) > 1e-14, det, 1), 0)[:, None]
    t, w = (a * q[:, 1:] - b * p[:, 1:]) * k, (b * p[:, :1] - a * q[:, :1]) * k; T, B = np.zeros_like(V), np.zeros_like(V); [(np.add.at(T, F[:, i], t), np.add.at(B, F[:, i], w)) for i in range(3)]
    bad = np.linalg.norm(T, axis=1) < 1e-9; T[bad] = np.cross(N[bad], [.3, .5, .8]); T = unit(T - N * np.einsum("ij,ij->i", T, N)[:, None]); return np.c_[T, np.where(np.einsum("ij,ij->i", np.cross(N, T), B) < 0, -1.0, 1.0)]


def frame(o, x, y=None):
    """3 x 4 matrix: origin o, direction of the local x, y = up x x unless given."""
    x = unit(x); y = unit(np.cross([0, 0, 1.0], x)) if y is None else unit(y); z = np.cross(x, y); return np.c_[np.stack([x, y, z], 1), np.asarray(o, float)]


def mat34(p, a=0.0, scale=1.0, lean=(0, 0)):
    """Place p, turned by a about z, leaning a little."""
    b, c = lean; L = np.array([[1, 0, c], [0, 1, -b], [-c, b, 1.0]]); return np.c_[turn_z(a) @ L * scale, np.asarray(p, float)]
