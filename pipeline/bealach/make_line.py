"""The line that a good driver takes, and his speed along it -> SIM_DIR/run.npz (s, d, v): tyre marks on the road, aim of the automatic driver, colours of the map.   SIM_DIR=... python pipeline/bealach/make_line.py

The line bends as little as possible (least squares of its second differences) within 1.1 m of the middle; the speed is what 6.1 m/s2 to the side, 5 forwards and 6.4 on the brakes allow, the numbers of src/physics/ai.ts."""
import os, sys
sys.dont_write_bytecode = True; sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), "assets"))
import numpy as np, route as R, terrain as T
from scipy.optimize import lsq_linear
from scipy.sparse import diags, vstack
STEP, REACH = 2.0, 1.1


def line():
    s = np.arange(0, R.L + .1, STEP); n = len(s); C, r = R.xy(s, 0 * s), R.right(s); D2 = diags([1, -2, 1], [0, 1, 2], shape=(n - 2, n)); A = vstack([D2 @ diags(r[:, 0]), D2 @ diags(r[:, 1]), diags(np.full(n, .0016))]).tocsr(); b = np.concatenate([-(D2 @ C[:, 0]), -(D2 @ C[:, 1]), np.zeros(n)])
    lim = REACH * np.clip(np.minimum(s / 60, (R.L - s) / 60), 1e-3, 1); d = lsq_linear(A, b, (-lim, lim), tol=1e-10).x; P = C + r * d[:, None]; h = np.unwrap(np.arctan2(np.gradient(P[:, 0]), np.gradient(P[:, 1]))); k = np.abs(np.gradient(h, STEP)); g = -9.81 * np.gradient(R._i(s, R.Z), STEP)
    v = np.minimum(np.sqrt(6.1 / np.maximum(k, 1e-5)), 34.0); v[0] = 20
    for i in range(1, n): v[i] = min(v[i], np.sqrt(v[i - 1] ** 2 + 2 * STEP * max(min(5.0, 175 / max(v[i - 1], 1)) + g[i], .5)))
    for i in range(n - 2, -1, -1): v[i] = min(v[i], np.sqrt(v[i + 1] ** 2 + 2 * STEP * (6.4 - g[i])))
    return s, d, v


if __name__ == "__main__":
    s, d, v = line(); S = np.arange(0, R.L + .01, .25); np.savez(os.path.join(T.SIM, "run.npz"), s=S, d=np.interp(S, s, d), v=np.interp(S, s, v)); print("line", d.min().round(2), "..", d.max().round(2), "m, speed", v.min().round(1), "..", v.max().round(1), "m/s, about", round(float((2.0 / v).sum()), 1), "s")
