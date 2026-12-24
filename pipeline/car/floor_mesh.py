"""Underbody for the game, step 1: the full model (floor_model.py) as one triangle soup in car space, and what of it can be seen below the film's car.

Writes BUILD_DIR/floor/source.npz: V (per vertex), T CN mi obj (per triangle), seen (per triangle: how much of the sphere around the car is open in front of / behind it), names, mats.
    blender -b --python pipeline/car/floor_mesh.py -- work=floor"""
import collections, os, sys; sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from out_lib import *
import bpy

# what the model replaces: the film's car only has rough blocks there
OLD = ("FLOOR_PAN", "CHASSIS_LEG", "SILL_BOX", "EXHAUST_FRONT", "TANK", "CROSSMEMBER", "DIFF_CASE", "GEARBOX", "SUMP_GUARD", "EXHAUST_PIPE", "SILENCER", "DUCT_VOID")


def old(o): p = o.matrix_world.translation; n = base_name(o.name); return n in OLD or (n.startswith("fast_") and p.z < .24 and abs(p.x) < .35 and .9 < p.y < 1.7)


if __name__ == "__main__":
    o_ = args(samples=24); open_car()
    for o in list(bpy.data.objects):
        if o.type == "MESH" and (old(o) or node_of(o.name, o.parent.name if o.parent else "") != "body" or base_name(o.name).startswith(LAMP_INSIDE + GLASS + ("DECAL_", "MUDFLAP"))): bpy.data.objects.remove(o)
    import floor_model
    col = floor_model.make(log=log); A = dict(V=[], T=[], CN=[], mi=[], obj=[]); names, mats, nv = [], [], 0
    for o in col.objects:
        q = read_object(o)
        if q is None: continue
        for n in q["mats"]:
            if n not in mats: mats.append(n)
        A["V"].append(q["V"]); A["T"].append(q["T"] + nv); A["CN"].append(q["CN"]); A["mi"].append(np.array([mats.index(n) for n in q["mats"]])[q["mi"]]); A["obj"].append(np.full(len(q["T"]), len(names))); nv += len(q["V"]); names.append(o.name); o.hide_render = True
    A = {k: np.concatenate(v) for k, v in A.items()}; M = len(A["T"]); obj = A["obj"]; log(len(names), "objects", M, "triangles", len(A["V"]), "vertices", len(mats), "materials"); c = collections.Counter(); [c.update({base_name(names[i]): int(n)}) for i, n in enumerate(np.bincount(obj, minlength=len(names)))]; log(c.most_common(40))
    # one texel per triangle, two lookups (front, back) of the open sky with everything in the way
    W = int(np.ceil(np.sqrt(M) / 64) * 64); i = np.arange(M); c = np.stack([i % W, i // W], 1)[:, None] + np.array([[.1, .1], [1.3, .1], [.1, 1.3]])[None]; uv = np.stack([c[..., 0] / W, 1 - c[..., 1] / W], -1)

    def ao(n, l):
        s = []
        for sg in (1, -1): g = n.new("ShaderNodeNewGeometry"); v = n.new("ShaderNodeVectorMath"); v.operation = "SCALE"; v.inputs["Scale"].default_value = sg; l.new(g.outputs["Normal"], v.inputs[0]); a = n.new("ShaderNodeAmbientOcclusion"); a.samples = 16; a.inputs["Distance"].default_value = 60; l.new(v.outputs[0], a.inputs["Normal"]); s.append(a.outputs["AO"])
        k = n.new("ShaderNodeCombineColor"); l.new(s[0], k.inputs[0]); l.new(s[1], k.inputs[1]); return k.outputs[0]
    # the cabin and the engine above the sheet: nobody looks at it from there
    lid = [(-.86, -1.80), (.86, -1.80), (.86, 1.96), (-.86, 1.96)]; build("LID", [(x, y, .522) for x, y in lid], [(0, 1, 2), (0, 2, 3)]); build("LID2", [(x, y, z) for z in (.441, .522) for x, y in ((-.80, -.96), (.80, -.96), (.80, .84), (-.80, .84))], [(0, 1, 2), (0, 2, 3), (4, 5, 6), (4, 6, 7)] + [t for i in range(4) for t in ((i, (i + 1) % 4, 4 + (i + 1) % 4), (i, 4 + (i + 1) % 4, 4 + i))])
    ob = build("PROBE", A["V"], A["T"], A["CN"], {"TRI": uv}, [flat_material("AO", ao)]); uv_active(ob, "TRI"); log("device", cycles(o_["samples"])); im = image("vis", W); bake(ob, im); seen = pixels(im).reshape(-1, 4)[:M, :2]
    log("visible from the front", int((seen[:, 0] > .004).sum()), "only from behind", int(((seen[:, 1] > .004) & (seen[:, 0] <= .004)).sum()), "nowhere", int((seen.max(1) <= .004).sum()))
    np.savez(path("source.npz"), **{k: (v.astype(np.float32) if v.dtype == float else v) for k, v in A.items()}, seen=seen, names=np.array(names), mats=np.array(mats)); log("saved")
