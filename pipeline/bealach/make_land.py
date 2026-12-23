"""Land beside the road, in the files that pipeline/road/land.py and pipeline/stage/make_track.py read: SIM_DIR/env_verge.npz, env_mid.npz, env_far.npz (meshes with masks) and env_ditch.npz (standing water: ditches, the lochan, pools of the burn).
   BUILD_DIR=... SIM_DIR=... python pipeline/bealach/make_land.py

Strips along both sides out to 13 m, a grid of 55 cm out to 42 m, one of 2.6 m out to 135 m, like the meshes of the film. What lies further away is made by make_hills.py."""
import os, sys, time
sys.dont_write_bytecode = True; sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), "assets"))
import numpy as np, route as R, terrain as T, cover
from scipy.ndimage import gaussian_filter1d
from route import sst
from terrain import fbm, SIM
T0 = time.time(); MASKS = ("turf", "moss", "bare", "mud")


def save(name, **a): p = os.path.join(SIM, f"env_{name}"); np.savez(p + ".tmp.npz", **a); os.replace(p + ".tmp.npz", p + ".npz")


def store(name, P, F, s, d, drop=0.0):
    z, rock, beach = T.height(P, s, d, full=True); q = cover.field(P, s, d, z, rock, beach); u8 = lambda v: np.round(np.clip(v, 0, 1) * 255).astype(np.uint8)
    save(name, v=np.concatenate([P, z[:, None] - drop], 1).astype(np.float32), f=F.astype(np.int32), s=s.astype(np.float32), d=d.astype(np.float32), open=R.openness(s).astype(np.float32), wet=u8(q["damp"]), rock=np.round(q["rock"] * 127).astype(np.int8), **{k: u8(q[k]) for k in MASKS}); print(name, len(P), "points", len(F), "quads", round(time.time() - T0, 1), "s", flush=True)


def near_band(ds=.14, hi=13.3):
    """Fine strips along both sides, finest where the ditch and the edge of the turf are."""
    dd = [2.86]
    while dd[-1] < hi: a = dd[-1]; dd.append(a + (.075 if a < 5.2 else .075 + .042 * (a - 5.2)))
    dd = np.array(dd); s0 = np.arange(0, R.L + ds / 2, ds); s0[-1] = min(s0[-1], R.L); n, k = len(s0), len(dd); PP, SS, DD, FF = [], [], [], []
    for q, side in enumerate((-1, 1)): s, d = np.repeat(s0, k), np.tile(dd * side, n); PP.append(R.xy(s, d)); SS.append(s); DD.append(d); i, j = np.meshgrid(np.arange(n - 1), np.arange(k - 1), indexing="ij"); a = (i * k + j).ravel() + q * n * k; FF.append(np.stack([a, a + 1, a + k + 1, a + k], 1)[:, ::side])
    P, s, d, F = (np.concatenate(v) for v in (PP, SS, DD, FF)); store("verge", P, F, s, d)


def band(name, step, lo, hi, drop=0.0):
    gx, gy = np.arange(R.X.min() - hi - step, R.X.max() + hi + 2 * step, step), np.arange(R.Y.min() - hi - step, R.Y.max() + hi + 2 * step, step); blk = max(1, int(6 / step)); cc = np.stack(np.meshgrid(gx[::blk], gy[::blk], indexing="ij"), -1); cd = T._tree.query(cc.reshape(-1, 2), workers=-1)[0].reshape(cc.shape[:2])
    m = np.repeat(np.repeat((cd < hi + 9) & (cd > lo - 9), blk, 0), blk, 1)[:len(gx), :len(gy)]; ii, jj = np.nonzero(m); P = np.stack([gx[ii], gy[jj]], 1); s, d = T.project(P); k = (np.abs(d) >= lo - 1.5 * step) & (np.abs(d) <= hi + 1.5 * step); ii, jj, P, s, d = ii[k], jj[k], P[k], s[k], d[k]
    idx = np.full((len(gx), len(gy)), -1, np.int32); idx[ii, jj] = np.arange(len(P)); a, b, c, e = idx[:-1, :-1], idx[1:, :-1], idx[1:, 1:], idx[:-1, 1:]; q = (a >= 0) & (b >= 0) & (c >= 0) & (e >= 0); store(name, P, np.stack([a[q], b[q], c[q], e[q]], 1), s, d, drop)


def water():
    """Standing water as one mesh: v, f, s and depth above the ground."""
    V, F, A, n0 = [], [], [], 0
    def add(P, z, F_, keep=-.03):
        nonlocal n0
        s, d = T.project(P); g = T.height(P, s, d); m = np.abs(d) < 4.05; g[m] = np.maximum(g[m], T.road_top(s[m], d[m])); dp = z - g; f = F_[(dp[F_] > keep).any(1)]; u = np.unique(f); re = np.full(len(P), -1); re[u] = np.arange(len(u)); V.append(np.c_[P[u], z[u]]); A.append(np.c_[dp[u], s[u]]); F.append(re[f] + n0); n0 += len(u)
    WS = np.arange(0, R.L, .25); dd = np.arange(3.45, 5.61, .12); d2 = np.arange(3.2, 6.21, .16)
    for side in (-1, 1):
        s = np.repeat(WS, len(dd)); d = np.tile(dd * side, len(WS)); P = R.xy(s, d); z = T.height(P, s, d); m = np.abs(d) < 4.05; z[m] = np.maximum(z[m], T.road_top(s[m], d[m])); bottom = z.reshape(len(WS), -1).min(1); slope = np.abs(gaussian_filter1d(np.gradient(R.Z, R.DS), 20)[:len(WS)])
        wet = sst(.12, .26, R.ditch(WS, side)) * np.clip(.62 + .8 * fbm(WS / 7.0, side * 4.0 + 0 * WS, 231, 2), 0, 1); lv = gaussian_filter1d(bottom, 5) - .10 + .22 * wet - .35 * slope                                             # on the slopes the water runs off and stands only in small steps
        k = (wet > .3); k = np.convolve(k, np.ones(9), "same") > 0; idx = np.full(len(WS), -1); idx[k] = np.arange(k.sum()); s = np.repeat(WS[k], len(d2)); d = np.tile(d2 * side, k.sum()); w = len(d2); i, j = np.meshgrid(np.nonzero(k[:-1] & k[1:])[0], np.arange(w - 1), indexing="ij"); a = idx[i.ravel()] * w + j.ravel(); add(R.xy(s, d), np.repeat(lv[k], w), np.stack([a, a + 1, a + w + 1, a + w], 1)[:, ::side])
    def pond(cx, cy, rx, ry, level, step):
        gx, gy = np.arange(cx - rx, cx + rx + step, step), np.arange(cy - ry, cy + ry + step, step); P = np.stack(np.meshgrid(gx, gy, indexing="ij"), -1).reshape(-1, 2); n, k = len(gx), len(gy); i, j = np.meshgrid(np.arange(n - 1), np.arange(k - 1), indexing="ij"); a = (i * k + j).ravel(); add(P, np.full(len(P), level), np.stack([a, a + k, a + k + 1, a + 1], 1), -.06)
    l = T.LOCHAN; pond(l["x"], l["y"], l["rx"] * 1.35, l["ry"] * 1.35, l["level"], .8)
    V, F, A = np.concatenate(V), np.concatenate(F), np.concatenate(A); save("ditch", v=V.astype(np.float32), f=F.astype(np.int32), depth=A[:, 0].astype(np.float32), s=A[:, 1].astype(np.float32)); print("water", len(V), "points", len(F), "quads", round(time.time() - T0, 1), "s")


if __name__ == "__main__": near_band(); band("mid", .55, 12.6, 42.0, .012); band("far", 2.6, 41.0, 135.0, .05); water()
