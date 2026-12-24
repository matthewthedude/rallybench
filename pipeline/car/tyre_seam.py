"""Closes the picture of the tread. Its atlas holds the tread as a strip of one turn. Where the two ends of the strip meet, the triangles reached from one end to the other, so the whole turn was squeezed into 26 mm: a light line across the tyre, seen from below.
These triangles now show the place one tread block earlier. The number of points and the order of the triangles stay as they are (hurt.pack and floor.pack count on both): what needs points of its own takes those of exact twins.

    python pipeline/car/tyre_seam.py <exterior.raw.pack: plain arrays> <out.raw.pack>        then squeeze.mjs"""
import os, sys
import numpy as np
from scipy.spatial import cKDTree
sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), "../lib")); import pack as PK
src, out = sys.argv[1:3]; m, a = PK.read_pack(src); vb, ib = a["vb"].reshape(-1, 20).copy(), a["ib"].reshape(-1).astype(np.int64).copy(); ATLAS = m["atlas"]
def oct_decode(q): z = 1 - np.abs(q).sum(1); s = np.where(q >= 0, 1.0, -1.0); v = np.concatenate([np.where(z[:, None] < 0, (1 - np.abs(q[:, ::-1])) * s, q), z[:, None]], 1); return v / np.linalg.norm(v, axis=1, keepdims=True)
def turned(v, w): c, s = np.cos(w), np.sin(w); return np.stack([v[:, 0], v[:, 1] * c - v[:, 2] * s, v[:, 1] * s + v[:, 2] * c], 1)          # about the axle
half = vb[:, 0:6].copy().view("<u2").reshape(-1, 3) / 65535; uv = vb[:, 16:20].copy().view("<u2").reshape(-1, 2) / 65535.0 * ATLAS; nrm = oct_decode(vb[:, 8:12].copy().view("<i2").reshape(-1, 2) / 32767.0); tan = oct_decode(vb[:, 12:14].copy().view("i1").reshape(-1, 2) / 127.0)
spans = {}; [spans.setdefault((d["first"], d["count"]), n) for n in m["nodes"] if n["name"].startswith("wheel_f") for d in n["draws"]]
# exact twins among the points of the wheels: the first one serves for all, the others are free
mine = np.unique(np.concatenate([ib[f:f + c] for f, c in spans])); _, first, inv = np.unique(vb[mine], axis=0, return_index=True, return_inverse=True); one = np.arange(len(vb)); one[mine] = mine[first[inv.ravel()]]; other = np.ones(len(ib), bool)
for f, c in spans: ib[f:f + c] = one[ib[f:f + c]]; other[f:f + c] = False
free = [int(i) for i in mine if one[i] != i]; free = [i for i in free if i not in set(ib[other].tolist())]; print("spare points", len(free))
for (f, c), n in spans.items():
    T = ib[f:f + c].reshape(-1, 3); P = np.array(n["lo"]) + half * np.array(n["size"]) - np.array(n["pivot"]); w = np.arctan2(P[:, 2], P[:, 1]); e = np.linalg.norm(P[T] - P[np.roll(T, 1, 1)], axis=2).max(1); u = np.ptp(uv[T, 0], axis=1); bad = (u > 400) & (u / np.maximum(e, 1e-6) > 5000)
    good = np.unique(T[~bad]); lost = np.unique(T[bad]); lo, hi = uv[lost, 0].min(), uv[lost, 0].max(); top = np.hypot(P[:, 1], P[:, 2]) > .312; k = np.zeros(len(P), bool); k[good] = True; k &= top & (uv[:, 0] > lo - 2) & (uv[:, 0] < hi + 2) & (uv[:, 1] > uv[lost, 1].min() - 2) & (uv[:, 1] < uv[lost, 1].max() + 2); q = np.nonzero(k)[0]
    # how far the picture runs with the angle: one turn in texels, with its sign; the angle begins at the seam
    seam = np.angle(np.exp(1j * w[lost]).mean()); d = np.mod(w[q] - seam, 2 * np.pi); inner = (d > .2) & (d < 2 * np.pi - .2); slope, base = np.polyfit(d[inner], uv[q[inner], 0], 1); miss = np.abs(slope * d[inner] + base - uv[q[inner], 0]).max(); turn = slope * 2 * np.pi
    # one block: the shift of the profile that fits best
    r = np.hypot(P[q, 1], P[q, 2]) > .3215; hist = np.histogram(d[r], 7200, (0, 2 * np.pi))[0].astype(float); s = np.abs(np.fft.rfft(hist)); blocks = 30 + int(np.argmax(s[30:70])); step = 2 * np.pi / blocks
    away = np.mod(w[lost] - seam + np.pi, 2 * np.pi) - np.pi + 2 * np.pi - step; new = uv[lost].copy(); true = slope * away + base; new[:, 0] = np.where(np.abs(true - new[:, 0]) < .5 * abs(turn), new[:, 0], new[:, 0] + turn * np.sign((true - new[:, 0]) / turn)); at_end = new[:, 0] - slope * step; at = np.where(np.abs(at_end - true) < np.abs(new[:, 0] - true), at_end, new[:, 0]); new[:, 0] = at
    # frame of the relief: that of the place whose picture is shown
    back = turned(P[lost], -step); bn = turned(nrm[lost], -step); tree = cKDTree(np.c_[P[q], nrm[q] * .01]); near = q[tree.query(np.c_[back, bn * .01])[1]]; t = turned(tan[near], step); t -= nrm[lost] * (t * nrm[lost]).sum(1, keepdims=True); t /= np.linalg.norm(t, axis=1, keepdims=True)
    fresh = vb[lost].copy(); fresh[:, 12:14] = np.round(PK.oct_encode(t) * 127).astype("i1").view("u1").reshape(-1, 2); fresh[:, 14] = vb[near, 14]; fresh[:, 16:20] = np.round(np.clip(new / ATLAS, 0, 1) * 65535).astype("<u2").view("u1").reshape(-1, 4)
    shared = np.isin(lost, good); slot = lost.copy(); slot[shared] = [free.pop() for _ in range(int(shared.sum()))]; vb[slot] = fresh; to = np.arange(len(vb)); to[lost] = slot; T = T.copy(); T[bad] = to[T[bad]]; ib[f:f + c] = T.reshape(-1); uv = vb[:, 16:20].copy().view("<u2").reshape(-1, 2) / 65535.0 * ATLAS
    print(n["name"], c // 3, "triangles,", int(bad.sum()), "stretched;", blocks, "blocks, turn", round(float(turn), 1), "texels, straight within", round(float(miss), 1), "; new points", int(shared.sum()), "; widest now", round(float(np.ptp(uv[T[bad], 0], axis=1).max()), 1), "texels; moved by", np.round(np.percentile(at - true, (0, 50, 100)), 1))
PK.write_pack(out, m, dict(vb=vb, ib=ib.astype("<u4")), dict(vb="vertex", ib="index")); print("points", len(vb), "triangles", len(ib) // 3, "spare points left", len(free))
