"""The underbody of the car as a full model in the way of the film: pressed floor, legs, frames, driveline, exhaust, guards. Everything is built from numbers, nothing is loaded.

    blender -b --python pipeline/car/floor_model.py -- [parts=mid,drive,front,rear]
Every part is kept in BUILD_DIR/floor/<part>_<stamp of its scripts>.blend and only built again when its scripts have changed."""
import hashlib, os, sys, time; sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from floor_kit import *
import floor_mats

HERE = os.path.dirname(os.path.abspath(__file__)); PARTS = ("mid", "drive", "front", "rear"); NEEDS = dict(drive=("mid",), rear=("mid",))
base = lambda n: n.split(".")[0]


def stored(p): d = os.path.join(os.environ["BUILD_DIR"], "floor"); os.makedirs(d, exist_ok=True); return os.path.join(d, p + "_" + hashlib.sha1(b"".join(open(os.path.join(HERE, f"floor_{q}.py"), "rb").read() for q in ("kit", p) + NEEDS.get(p, ()))).hexdigest()[:10] + ".blend")


def make(parts=PARTS, log=print):
    MT.clear(); MT.update(floor_mats.make()); col = rk.collection("FLOOR"); own = {base(m.name): m for m in MT.values()}; t = time.time()
    for i, p in enumerate(parts):
        f = stored(p); had = os.path.exists(f)
        if had:
            with bpy.data.libraries.load(f) as (a, b): b.objects = list(a.objects)
            for o in b.objects:
                col.objects.link(o)
                for k, m in enumerate(o.data.materials): o.data.materials[k] = own[base(m.name)]
        else:
            old = set(col.objects); RNG.seed(840 + PARTS.index(p)); __import__("floor_" + p).make(); bpy.context.view_layer.update(); bpy.data.libraries.write(f, set(col.objects) - old, compress=False)
        log(f"{p}: {time.time() - t:.1f} s{' (kept)' if had else ''}, {len(col.objects)} objects"); t = time.time()
    bpy.context.view_layer.update(); return col


if __name__ == "__main__": rk.reset(); make(dict(q.split("=", 1) for q in sys.argv[sys.argv.index("--") + 1:] if "=" in q).get("parts", ",".join(PARTS)).split(","))
