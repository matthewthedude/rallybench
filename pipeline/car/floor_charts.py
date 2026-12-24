"""Underbody for the game, steps 2 and 3. Plain Python with numpy and scipy.

step=thin: takes the triangles that can be seen, writes thin_in.pack. floor_thin.mjs (node) takes away the triangles that carry no shape and writes thin_out.pack.
step=charts: cuts what is left into charts, flattens them and writes charts.npz in the format of out_charts.py: role 1 = welds, rivets and washers that are only painted onto the part below, dens = wanted density of the texels, back = objects that are also seen from behind.
    FILM_DIR=... BUILD_DIR=... python pipeline/car/floor_charts.py -- work=floor step=thin"""
import os, re, sys; sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from out_lib import *
from out_flat import *
from multiprocessing import Pool
from scipy.sparse.csgraph import connected_components as cc
from scipy.spatial import cKDTree
from pack import read_pack, write_pack

PAINTED = r"fast_rivet|fast_button|fast_dzus|CUP_WASHER|SHIELD_WASHER|TRAY_WASHER|BIG_WASHER|DRAIN_WASHER|PLUG|PIPE_WELD|PROP_WELD|SKID_WELD|SILENCER_SEAM"
DENS = [(r"SUMP_GUARD|SKID", 1.10), (r"PAN|LEG|FINAL_DRIVE|PIPE_|RESONATOR|GUARD_|FLOOR_COVER", 1.0), (r"SUMP$|SUBFRAME_CROSSMEMBER", .40), (r"SHIELD", .50), (r"TAIL_CEILING|BAY_DARK|JACK_DARK|ARCH_BACK|ARCH_BOX", .30), (r"BUMPER_LINER|SILL_END", .50), (r"BUMPER_BEAM|RAIL_REAR|LEG_FRONT|TAIL_PANEL", .70), (r"fast_|JOINT_|BAND_|V_CLAMP", 1.15), (r"NOSE_TRAY|TANK", .85)]


def normals(P): N = np.cross(P[:, 1] - P[:, 0], P[:, 2] - P[:, 0]); return N / (np.linalg.norm(N, axis=1, keepdims=True) + 1e-20)


def thin():
    z = np.load(path("source.npz")); V, T, CN, mi, obj, seen = (z[k] for k in ("V", "T", "CN", "mi", "obj", "seen")); names = [str(n) for n in z["names"]]; bn = [base_name(n) for n in names]; P = V[T].astype(float); A = tri_area(P); ta, tb, _, _ = tri_pairs(T)
    ci = np.unique(components(len(V), *np.concatenate([T[:, [0, 1]], T[:, [1, 2]]]).T)[T[:, 0]], return_inverse=True)[1]; af, ab = (np.bincount(ci, A * np.minimum(seen[:, i], .3)) for i in (0, 1)); turn = (ab > af * 1.6)[ci]; T, CN, seen = T.copy(), CN.copy(), seen.copy(); T[turn] = T[turn][:, ::-1]; CN[turn] = -CN[turn][:, ::-1]; seen[turn] = seen[turn][:, ::-1]; log("turned around", {bn[i]: round(float(A[turn & (obj == i)].sum() * 1e4), 1) for i in np.unique(obj[turn])})
    need = seen[:, 0] > .004
    for _ in range(4): need |= np.bincount(ta, need[tb], len(T)) + np.bincount(tb, need[ta], len(T)) >= 2                    # close small holes
    e = need[ta] & need[tb]; g = cc(sp.coo_matrix((np.ones(e.sum()), (ta[e], tb[e])), (len(T), len(T))), False)[1]; ga = np.bincount(g, A * need, len(T)); whole = np.bincount(ci, A)[ci]; drop = need & (ga[g] < 6e-5) & (ga[g] < .15 * whole); need[drop] = False
    no = len(names); bw = np.bincount(obj, A * (seen[:, 1] > .03), no); aw = np.bincount(obj, A, no); back = np.array([n == "SUBFRAME_TOWER" for n in bn]); log("seen from behind (cm2)", sorted(((bn[i], round(float(bw[i] * 1e4)), round(float(bw[i] / aw[i]), 2)) for i in range(no) if bw[i] > 2e-4), key=lambda a: -a[1])[:40])
    ext = np.full(no, 0.0); lo, hi = np.full((no, 3), 9.0), np.full((no, 3), -9.0); np.minimum.at(lo, obj, P.min(1)); np.maximum.at(hi, obj, P.max(1)); ext = (hi - lo).max(1); role = np.array([bool(re.match(PAINTED, n)) or (n.startswith("fast_") and ext[i] < .0118) for i, n in enumerate(bn)])
    T, CN, mi, obj, seen = (a[need] for a in (T, CN, mi, obj, seen)); q = np.round(CN.reshape(-1, 3) * 40).astype(np.int64); key = (T.ravel().astype(np.int64) << 21) | ((q[:, 0] + 50) << 14) | ((q[:, 1] + 50) << 7) | (q[:, 2] + 50); u, f, inv = np.unique(key, return_index=True, return_inverse=True); pos = V[T.ravel()[f]]; nrm = CN.reshape(-1, 3)[f]; I = inv.reshape(-1, 3)
    o = np.lexsort((mi, obj)); I, obj, mi, seen = I[o], obj[o], mi[o], seen[o]; k = obj.astype(np.int64) * 64 + mi; st = np.nonzero(np.r_[True, k[1:] != k[:-1]])[0]; en = np.r_[st[1:], len(k)]; g = [dict(obj=int(obj[a]), mi=int(mi[a]), first=int(a) * 3, count=int(b - a) * 3, e=.00005 if role[obj[a]] else .00010) for a, b in zip(st, en)]
    s = np.zeros(len(pos)); w = np.zeros(len(pos)); np.add.at(s, I.ravel(), np.repeat(seen[:, 0], 3)); np.add.at(w, I.ravel(), 1); write_pack(path("thin_in.pack"), dict(groups=g, names=names, mats=[str(m) for m in z["mats"]], role=role.astype(int).tolist(), back=back.astype(int).tolist()), dict(pos=pos.astype(np.float32), nrm=nrm.astype(np.float32), seen=(s / np.maximum(w, 1)).astype(np.float32), idx=I.astype(np.uint32))); log("needed", len(I), "triangles", len(pos), "vertices", round(float(A[need].sum()), 2), "m2; painted objects", int(role.sum()))


def charts():
    h, a = read_pack(path("thin_in.pack")); h2, b = read_pack(path("thin_out.pack")); names, mats = h["names"], h["mats"]; bn = np.array([base_name(n) for n in names]); I = b["idx"].reshape(-1, 3); cnt = b["count"] // 3; obj = np.repeat([g["obj"] for g in h["groups"]], cnt); mi = np.repeat([g["mi"] for g in h["groups"]], cnt); pos, nrm, sv = a["pos"], a["nrm"].astype(float), a["seen"]; CN = nrm[I]; CN /= np.linalg.norm(CN, axis=2, keepdims=True); seen = sv[I].mean(1)
    # weld corners again that only differ by their normals: charts must not break along smooth seams
    key = np.unique(np.round(pos.astype(float) * 2e5).astype(np.int64), axis=0, return_inverse=True)[1].ravel(); key = np.unique(key[I].astype(np.int64) * len(names) + obj[:, None], return_index=True, return_inverse=True); V = pos[I.ravel()[key[1]]].astype(float); T = key[2].reshape(-1, 3); ok = (T[:, 0] != T[:, 1]) & (T[:, 1] != T[:, 2]) & (T[:, 2] != T[:, 0]); T, CN, obj, mi, seen = (q[ok] for q in (T, CN, obj, mi, seen)); P = V[T]; A = tri_area(P); ok = A > 1e-13; T, CN, obj, mi, seen, P, A = (q[ok] for q in (T, CN, obj, mi, seen, P, A)); N = normals(P); M = len(T); role = np.array(h["role"])[obj]; log(M, "triangles", len(V), "vertices", round(float(A.sum()), 2), "m2, painted", int(role.sum()))
    U = np.zeros((M, 3, 2)); chart = np.full(M, -1, np.int64); nc = 0; ta, tb, _, _ = tri_pairs(T); free = role == 0; q = P - np.roll(P, 1, 1); fat = 2 * A / ((q ** 2).sum(2).max(1) + 1e-20) > .04; e = free[ta] & free[tb] & (((N[ta] * N[tb]).sum(1) > -.5) | ~fat[ta] | ~fat[tb]); g = cc(sp.coo_matrix((np.ones(e.sum()), (ta[e], tb[e])), (M, M)), False)[1]; ids = np.nonzero(free)[0]; ids = ids[np.argsort(g[ids], kind="stable")]; todo = np.split(ids, np.nonzero(np.diff(g[ids]))[0] + 1)

    def job(q): u, iv = np.unique(T[q], return_inverse=True); return V[u], iv.reshape(-1, 3)
    with Pool(20) as pool:
        for rnd in range(14):
            todo.sort(key=lambda q: -len(q)); jobs = [job(q) for q in todo]; res = pool.map(flatten, jobs, chunksize=1); bad, rep = [], []
            for q, (Pq, Tq), (u, (st, me, fl, db, px)) in zip(todo, jobs, res):
                a_ = A[q].sum(); big = np.clip(a_ / 4e-4, .02, 1); ok = (st < .06 + .30 * (1 - big)) & (me < 1.16 + .34 * (1 - big)) & (fl < .004 + .03 * (1 - big)) & ((db < .004 + .03 * (1 - big)) | (px < 40)) or a_ < 1e-7 or len(q) < 3 or rnd == 13
                if ok: a2 = np.abs(tri_area(np.concatenate([u[Tq], np.zeros(Tq.shape + (1,))], -1))).sum(); U[q] = u[Tq] * math.sqrt(a_ / max(a2, 1e-20)); chart[q] = nc; nc += 1
                else: bad.append(q); rep.append((a_, bn[obj[q[0]]], round(st, 2), round(me, 2), round(fl, 3), round(db, 3)))
            log(f"round {rnd}: {len(todo)} pieces, {len(bad)} cut again", [r[1:] for r in sorted(rep, reverse=True)[:5]])
            if not bad: break
            bad.sort(key=lambda q: -len(q)); todo = []
            for q, l in zip(bad, pool.map(split, [job(q) for q in bad], chunksize=1)): o = np.argsort(l, kind="stable"); todo += np.split(q[o], np.nonzero(np.diff(l[o]))[0] + 1)
    # what is painted takes the flat coordinates of the nearest part below that looks the same way
    b = np.nonzero(role == 0)[0]; k = np.nonzero(role == 1)[0]; n = np.minimum(np.ceil(np.sqrt(A[b]) / .004).astype(int), 12) + 1; bi = np.repeat(b, n * n); r = np.random.default_rng(1); w = r.random((len(bi), 2)); f = w.sum(1) > 1; w[f] = 1 - w[f]; S = P[bi, 0] + (P[bi, 1] - P[bi, 0]) * w[:, :1] + (P[bi, 2] - P[bi, 0]) * w[:, 1:]; lift = np.full(M, 0.0)
    # one direction for every small part: that of the sheet it sits on
    ob = np.unique(obj[k]); c = np.array([P[obj == i].reshape(-1, 3).mean(0) for i in ob]); tree = cKDTree(S)
    for i, c_ in zip(ob, c):
        q = k[obj[k] == i]; long = np.ptp(P[q].reshape(-1, 3), 0).max() > .03; d, j = tree.query(P[q].mean(1) if long else c_[None], k=24); bt = bi[j]; nn = N[bt]; m = (nn * N[q][:, None]).sum(2) if long else (nn * CN[q].mean((0, 1))).sum(2); ok = m > np.maximum(m.max(1, keepdims=True) - .04, -.1); bt = np.where(ok.any(1), bt[np.arange(len(bt)), np.argmax(ok, 1)], bt[:, 0]); bt = bt if long else np.repeat(bt, len(q))
        a0, e1, e2 = P[bt, 0], P[bt, 1] - P[bt, 0], P[bt, 2] - P[bt, 0]; g11, g12, g22 = (e1 * e1).sum(1), (e1 * e2).sum(1), (e2 * e2).sum(1); dt = g11 * g22 - g12 ** 2 + 1e-30
        for c3 in range(3): x = P[q, c3] - a0; p1, p2 = (x * e1).sum(1), (x * e2).sum(1); b1, b2 = (g22 * p1 - g12 * p2) / dt, (g11 * p2 - g12 * p1) / dt; U[q, c3] = U[bt, 0] + b1[:, None] * (U[bt, 1] - U[bt, 0]) + b2[:, None] * (U[bt, 2] - U[bt, 0])
        lift[q] = ((P[q].mean(1) - a0) * N[bt]).sum(1); chart[q] = np.where((N[q] * N[bt]).sum(1) > .05, chart[bt], -1)
    keep = chart >= 0; dens = np.array([next((d for rx, d in DENS if re.match(rx, n)), .85) for n in bn]); log("charts", len(np.unique(chart[keep])), "left out", int((~keep).sum()), "painted", int((role[keep] == 1).sum()))
    F = keep.sum(); np.savez(path("charts.npz"), V=V.astype(np.float32), T=T[keep].astype(np.int32), CN=CN[keep].astype(np.float32), mi=mi[keep], obj=obj[keep], role=role[keep].astype(np.int8), lift=lift[keep], hero=np.zeros(F, np.int8), seen=np.stack([seen, seen * 0], 1)[keep], chart=np.unique(chart[keep], return_inverse=True)[1], U=U[keep].astype(np.float32), names=np.array(names), nodes=np.array(["body"] * len(names)), mats=np.array(mats), dens=dens, back=np.array(h["back"])); log("saved")


if __name__ == "__main__": o_ = args(step="thin"); dict(thin=thin, charts=charts)[o_["step"]]()
