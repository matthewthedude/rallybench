"""Underbody for the game, step 5: bakes the procedural materials (floor_mats.py) of the full mesh into the atlas.

Reads charts.npz, atlas.npz, writes bake_base.exr (linear RGB, A = covered share of the texel), bake_orm.exr, bake_nrm.exr (car space, .5 + .5 n), bake_ao.exr.
    blender -b --python pipeline/car/floor_bake.py -- work=floor size=2048 ss=2 samples=8 what=base,orm,nrm,ao"""
import os, sys; sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from out_lib import *
import bpy
from out_bake import shrink


def load():
    """Painting order: what lies on top comes last."""
    z = dict(np.load(path("charts.npz"))); z["uv"] = np.load(path("atlas.npz"))["uv"] * [1, -1] + [0, 1]; o = np.lexsort((z["lift"], z["role"]))
    for k in ("T", "CN", "mi", "obj", "role", "lift", "seen", "chart", "uv"): z[k] = z[k][o]
    return z


if __name__ == "__main__":
    o_ = args(size=2048, ss=2, samples=8, what="base,orm,nrm,ao"); S, ss = int(o_["size"]), int(o_["ss"]); bpy.ops.wm.read_factory_settings(use_empty=True); import floor_mats
    own = {m.name: m for m in floor_mats.make().values()}; z = load(); M = [Mat(own[base_name(str(n))], rest=False) for n in z["mats"]]; ob = build("OUT", z["V"], z["T"], z["CN"], {"GAME": z["uv"]}, [m.m for m in M], z["mi"]); uv_active(ob, "GAME"); log("device", cycles(o_["samples"], 0), len(z["T"]), "triangles")
    for what in o_["what"].split(","):
        if what == "ao": continue
        for m in M: view_channels(m, what)
        im = image("b", S * ss, alpha=True); bake(ob, im, "EMIT", int(o_["samples"])); a = shrink(pixels(im), ss); bpy.data.images.remove(im); save_exr(path(f"bake_{what}.exr"), a if what == "base" else a[..., :3]); log(what, "covered", round(float((a[..., 3] > 0).mean()), 3), "mean", a[a[..., 3] > .5][:, :3].mean(0).round(3))
    if "ao" in o_["what"]:
        def ao(n, l): a = n.new("ShaderNodeAmbientOcclusion"); a.samples = 16; a.inputs["Distance"].default_value = .025; return a.outputs["AO"]
        f = flat_material("AO", ao)
        for i in range(len(ob.data.materials)): ob.data.materials[i] = f
        im = image("b", S, alpha=True); bake(ob, im, "EMIT", 24); save_exr(path("bake_ao.exr"), pixels(im)[..., :1]); log("ao")
