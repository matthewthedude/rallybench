"""Light of the stage -> public/assets/bealach/{light.pack, ground_light.avif, evening.pack, sun/}, in the formats of pipeline/light and pipeline/sun.
   FILM_DIR=pipeline/bealach STAGE_DIR=bealach BUILD_DIR=... SIM_DIR=... python pipeline/bealach/make_light.py [bake=soft,sun] [dirs=640] [px=.2] [rays=48] [sunpx=.05]

bake= runs the tracer first (light.py, trace.cpp) and keeps its result in SIM_DIR/light_*.npz; without it the last result is packed again."""
import json, os, subprocess, sys, time
HERE = os.path.dirname(os.path.abspath(__file__)); ROOT = os.path.join(HERE, "..", ".."); sys.dont_write_bytecode = True
sys.path[:0] = [os.path.join(HERE, "assets"), os.path.join(HERE, "..", "light"), os.path.join(HERE, "..", "lib")]
import numpy as np, route as R, terrain as T, hdr, evening as EV, film_light as F
from evening_grid import S0, NODES
from evening_pack import REACH
from grid import Grid
from make_pack import SHARE, shorter
from pack import read_pack, write_pack
import suns; suns.evening(EV, F)
A = os.path.join(ROOT, "public", "assets"); OUT = os.path.join(A, os.environ.get("STAGE_DIR", "bealach")); T0 = time.time(); TEXEL, HALF, PAD, WIDE = .125, 15.0, 16, 4096; TOP = np.array([.34, .28, .27])


def option(k, d): return next((type(d)(a.split("=", 1)[1]) for a in sys.argv[1:] if a.startswith(k + "=")), d)
def squeeze(a, b): subprocess.run(["node", os.path.join(HERE, "..", "lib", "squeeze.mjs"), a, b], check=True, stdout=subprocess.DEVNULL); os.remove(a)


def strips(q):
    """(metres along the stage, metres across, rgb) -> strips of 508 m under each other, with margins that repeat the neighbours."""
    n, nd = q.shape[:2]; w = WIDE - 2 * PAD; k = -(-n // w); return np.concatenate([q[np.clip(np.arange(i * w - PAD, i * w - PAD + WIDE), 0, n - 1)].transpose(1, 0, 2) for i in range(k)]), k


def main():
    from PIL import Image
    sky, _ = read_pack(os.path.join(A, "sky/sky.pack")); up = np.array(sky["openUp"]); g = Grid(); z = np.load(os.path.join(T.SIM, "light.npz")); os.makedirs(OUT, exist_ok=True)
    # ---- soft light under the closed sky: volume, coarse light of the ground, picture of the ground
    def texture(V, floor): n, d, h = V.shape[:3]; t = np.zeros((6, h + 1, d, n, 3), np.float32); t[:, :h] = np.maximum(V, 0).transpose(3, 2, 1, 0, 4); t[5, h] = np.maximum(floor, 0).transpose(1, 0, 2); return shorter(hdr.rgb9e5(t.reshape(-1, d, n, 3)))
    o = np.load(os.path.join(T.SIM, "open.npz")); a, step = o["open"], float(o["step"]); h, w = a.shape; x0, y0 = float(o["x0"]), float(o["y0"]); P = [0.0] * 32; P[:16] = g.params(); P[14] = SHARE; P[16:20] = [x0, y0, 1 / (step * w), 1 / (step * h)]
    q = np.sqrt(np.maximum(z["ground"], 0) / up); e = np.sqrt(np.maximum(z["ground_evening"], 0) / TOP); s4, k = strips(q); s5, k5 = strips(e[-(WIDE - 2 * PAD):]); assert k5 == 1; rows = q.shape[1]; L = (WIDE - 2 * PAD) * TEXEL
    P[20:28] = [L, 1 / k, 1 / TEXEL, 13.0, 1 / (TEXEL * WIDE), PAD / WIDE, 1 / (TEXEL * rows), HALF / (TEXEL * rows)]; P[28:32] = [*up, F.SUN["hero"]["haze"]]
    im = Image.fromarray(np.round(np.clip(np.concatenate([s4, s5]), 0, 1) * 255).astype(np.uint8)); f = os.path.join(OUT, "ground_light.avif"); im.save(f + ".tmp", "AVIF", quality=85, subsampling="4:4:4", speed=4); os.replace(f + ".tmp", f); print("ground", im.size, os.path.getsize(f), "above 1:", float((q > 1).mean()), float((e > 1).mean()))
    meta = dict(open=dict(x0=x0, y0=y0, step=step, scale=1 / 255, w=w, h=h, use="sample at uv = (xy - (x0, y0)) / (step w, step h), linear, clamped"), amb=dict(g.meta(), layout="[6 * (H + 1), D, S], sides +X -X +Y -Y +Z -Z with H heights and a spare layer each, last layer of all: light on the ground", unit="irradiance / pi, light that arrives from that side, sky closed"),
                ground=dict(length=L, texel=TEXEL, pad=PAD, rows=rows, strips=k, half=HALF, use=13.0, encoding="light = up * v * v, v = 0..1 of the picture", up=up.tolist()), params=[float(x) for x in P], fog=F.meta())
    t = os.path.join(OUT, "light.tmp"); write_pack(t, meta, dict(open=np.round(np.clip(a, 0, 1) * 255).astype(np.uint8), amb=texture(z["volume"], z["floor"]))); squeeze(t, os.path.join(OUT, "light.pack"))
    # ---- the evening: its clouds are those of the first stage, the light and the banks of mist are our own
    raw = os.path.join(T.SIM, "evening_raw.pack")
    if not os.path.exists(raw): subprocess.run(["node", os.path.join(HERE, "unpack.mjs"), os.path.join(A, "sky/evening.pack"), raw], check=True)
    X, Y = np.meshgrid(x0 + (np.arange(w) + .5) * step, y0 + (np.arange(h) + .5) * step); d, dw = hdr.directions(1024, 2048); s = EV.sky(d); s *= d[..., 2:] > 0; eup = hdr.irradiance(s, d, dw, [0, 0, 1])
    meta = dict(amb=dict(s0=S0, ds=2.0, S=NODES), ground=dict(s0=1604 - 508, strips=k + 1, top=TOP.tolist()), up=eup.tolist(), clouds=dict(reach=REACH, across=float(np.cos(np.arctan2(EV.DIR[0], EV.DIR[1]))), use="direction (x, y, z): w = max(z, .012) + .055; column = across / w, row = towards the sun / w, -reach .. reach"), sun=EV.SUN)
    os.makedirs(os.path.join(OUT, "sky"), exist_ok=True); t = os.path.join(OUT, "evening.tmp"); write_pack(t, meta, dict(clouds=read_pack(raw)[1]["clouds"], banks=np.round(np.clip(EV.banks(np.stack([X, Y], -1)), 0, 1) * 255).astype(np.uint8), amb=texture(z["volume_evening"], z["floor_evening"]))); squeeze(t, os.path.join(OUT, "sky", "evening.pack"))
    subprocess.run([sys.executable, os.path.join(HERE, "..", "sun", "atlas.py"), "tag=" + option("tag", "bealach")], check=True); print("done", round(time.time() - T0, 1), "s")


if __name__ == "__main__":
    what = option("bake", "")                                                                       # soft,sun
    if "soft" in what: import light; light.main(option("dirs", 640), option("px", .2))
    if "sun" in what: import light; light.suns(light.library(), option("sunpx", .05), option("rays", 48))
    main()
