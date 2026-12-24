"""Underbody for the game, step 6: light transport without any ground, because the car may lie on its side or on its roof. The game works out live what the ground takes away.

part=floor: the 24 lobes of ARCHITECTURE.md for the underbody (prt_<k>.exr, three lobes in R G B; k = 8: a white world), with the rest of the car in the way.
part=below: for the outside of the car (its own atlas) the light from everything under the horizon of the car: R = all of it, G and B = the same weighted with .5 + .5 sin and .5 + .5 cos of the azimuth. The light maps of the outside only know a car that stands on its wheels.
Reads the reduced outside of the car (car=<folder with mesh.npz and bake_base.exr of out_*.py>), charts.npz, atlas.npz, bake_base.exr.
    blender -b --python pipeline/car/floor_light.py -- work=floor part=floor car=C:/... size=1024 spp=256 lobes=0,1,2,3,4,5,6,7,8"""
import os, sys; sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from out_lib import *
import bpy
from floor_mesh import OLD

o_ = args(size=1024, spp=256, part="floor", car="", lobes="0,1,2,3,4,5,6,7,8", bounces=6, turns=4); S = int(o_["size"]); CAR = o_["car"]; AXLES = 2.46


def world(fn, w=1024, h=512):
    """Equirectangular picture around the car: fn(azimuth 0 = ahead, clockwise, elevation, both in degrees) -> three channels."""
    im = bpy.data.images.new("sky", w, h, float_buffer=True, is_data=True); a = np.ones((h, w, 4), np.float32); x, y = np.meshgrid((np.arange(w) + .5) / w, (np.arange(h) + .5) / h); a[..., :3] = fn(np.degrees((x - .25) * 2 * math.pi), np.degrees(math.pi / 2 - (1 - y) * math.pi)); im.pixels.foreach_set(a.ravel()); im.update()
    k = bpy.data.worlds.new("W"); bpy.context.scene.world = k; k.use_nodes = True; nt = k.node_tree; nt.nodes.clear(); o, b, t = nt.nodes.new("ShaderNodeOutputWorld"), nt.nodes.new("ShaderNodeBackground"), nt.nodes.new("ShaderNodeTexEnvironment"); t.image = im; t.interpolation = "Linear"; nt.links.new(t.outputs[0], b.inputs[0]); nt.links.new(b.outputs[0], o.inputs[0]); k.cycles.sampling_method = "MANUAL"; k.cycles.sample_map_resolution = 1024


def lobes(ids):
    def fn(az, el):
        o = np.zeros(az.shape + (3,))
        for c, i in enumerate(ids): j, b = i % 8, i // 8; d = np.abs((az - 45 * j + 180) % 360 - 180); A = np.cos(np.pi / 2 * np.minimum(d / 45, 1)) ** 2; t0, t1 = np.clip((el + 25) / 33, 0, 1), np.clip((el - 8) / 37, 0, 1); o[..., c] = A * (np.cos(np.pi / 2 * t0) ** 2, np.where(el < 8, np.sin(np.pi / 2 * t0) ** 2, np.cos(np.pi / 2 * t1) ** 2), np.sin(np.pi / 2 * t1) ** 2)[b]
        return o
    return fn


def under(az, el): w = np.clip(.5 - el / 4, 0, 1); a = np.radians(az); return np.stack([w, w * (.5 + .5 * np.sin(a)), w * (.5 + .5 * np.cos(a))], -1)


def diffuse(name, picture=None):
    """Grey material with the brightness of the baked colours, from a picture or from the point attribute lum."""
    m = bpy.data.materials.new(name); m.use_nodes = True; nt = m.node_tree; nt.nodes.clear(); o, d = nt.nodes.new("ShaderNodeOutputMaterial"), nt.nodes.new("ShaderNodeBsdfDiffuse"); nt.links.new(d.outputs[0], o.inputs[0])
    if picture is None: a = nt.nodes.new("ShaderNodeAttribute"); a.attribute_name = "lum"; nt.links.new(a.outputs["Fac"], d.inputs[0]); return m
    h, w = picture.shape[:2]; im = bpy.data.images.new(name, w, h, float_buffer=True, is_data=True); im.pixels.foreach_set(np.repeat(picture[::-1, :, None], 4, 2).astype(np.float32).ravel()); im.update(); t, u = nt.nodes.new("ShaderNodeTexImage"), nt.nodes.new("ShaderNodeUVMap"); t.image = im; u.uv_map = "GAME"; nt.links.new(u.outputs[0], t.inputs[0]); nt.links.new(t.outputs[0], d.inputs[0]); return m


LUM = [.2126, .7152, .0722]
def wide(b):
    """Brightness of a baked picture, run on a little over the borders of the charts."""
    g, k = b[..., :3] @ LUM, b[..., 3] > .2
    for _ in range(3): n = sum(np.roll(np.where(k, g, 0), s, a) for s in (1, -1) for a in (0, 1)); c = sum(np.roll(k, s, a).astype(np.float32) for s in (1, -1) for a in (0, 1)); g = np.where(k, g, n / np.maximum(c, 1)); k = k | (c > 0)
    return np.where(k, g, .1)


bpy.ops.wm.read_factory_settings(use_empty=True); scene = bpy.context.scene; f = dict(np.load(path("charts.npz"))); fuv = np.load(path("atlas.npz"))["uv"] * [1, -1] + [0, 1]; own = f["role"] == 0
c = np.load(os.path.join(CAR, "mesh.npz")); names = np.array([base_name(str(n)) for n in c["names"]]); nodes = np.array([str(n) for n in c["nodes"]]); FRONT = int((c["I0"][:, 0] < c["I1"].min()).sum()); I, O = c["I0"][:FRONT], c["O0"][:FRONT]; pic = load_img(os.path.join(CAR, "bake_base.exr")); h = pic.shape[0]; at = np.clip(c["uv"] * h, 0, h - 1).astype(int); lum = pic[at[:, 1], at[:, 0], :3] @ LUM
gone = np.array([n in OLD or n.startswith(("GLASS_", "DECAL_", "BACK_")) for n in names]); wheel = np.char.startswith(nodes, "wheel_"); keep = ~gone[O]; body, turn = I[keep & ~wheel[O]], I[keep & wheel[O]]; V, N, uv = c["V"], c["N"], c["uv"] * [1, -1] + [0, 1]; g = diffuse("CAR"); floor = diffuse("FLOOR", wide(load_img(path("bake_base.exr"))))
log("floor", int(own.sum()), "car", len(body), "wheels", len(turn), "triangles; device", cycles(o_["spp"], int(o_["bounces"])))


def rim(a, back, name="WHEEL"):
    """The two front wheels turned by a, or the same ones at the rear axle."""
    u, iv = np.unique(turn, return_inverse=True); q = V[u].astype(float).copy() - [0, 1.23, .325]; n = N[u].astype(float); s, k = math.sin(a), math.cos(a); r = lambda p: np.stack([p[:, 0], p[:, 1] * k - p[:, 2] * s, p[:, 1] * s + p[:, 2] * k], 1); T = iv.reshape(-1, 3); return build(name, r(q) + [0, 1.23 - AXLES * back, .325], T, r(n)[T], {"GAME": uv[u][T]}, [g], None, {"lum": lum[u]})


def shot(ob, fn, spp, passes={"DIRECT", "INDIRECT"}): world(fn); t = image("t", S, alpha=True); bake(ob, t, "DIFFUSE", max(1, int(spp)), passes=passes); a = pixels(t); bpy.data.images.remove(t); return a


if o_["part"] == "floor":
    build("CAR", V, body, None, None, [g], None, {"lum": lum}); rim(.2, 0); rim(.9, 1); a = f["V"]; k = own; ob = build("LIGHT", a, f["T"][k], f["CN"][k], {"GAME": fuv[k]}, [floor]); uv_active(ob, "GAME")
    for k in [int(q) for q in o_["lobes"].split(",")]: scene.cycles.seed = k; a = shot(ob, lobes([k * 3, k * 3 + 1, k * 3 + 2]) if k < 8 else lambda az, el: np.ones(az.shape + (3,)), o_["spp"]); save_exr(path(f"prt_{k}.exr"), a); log("lobes", k, "mean of covered", a[a[..., 3] > .5][:, :3].mean(0).round(4))
else:
    build("FLOOR", f["V"], f["T"][own], f["CN"][own], {"GAME": fuv[own]}, [floor]); ob = build("LIGHT", V, body, N[body], {"GAME": uv[body]}, [g], None, {"lum": lum}); uv_active(ob, "GAME"); w = [rim(.2, 0), rim(.9, 1)]; a = shot(ob, under, o_["spp"]); [bpy.data.objects.remove(q) for q in w]; n = int(o_["turns"]); s = 0; log("body done")
    for i in range(n):
        for back in (0, 1): other = rim(.4 + i, 1 - back); q = rim(2 * math.pi * (i + .13 * i / n) / n, back, "LIGHT2"); uv_active(q, "GAME"); scene.cycles.seed = i * 2 + back; s = s + shot(q, under, o_["spp"] / n / 2) / n / 2; [bpy.data.objects.remove(x) for x in (other, q)]
    a = np.where(s[..., 3:] > .5, s, a); save_exr(path("below.exr"), a); log("below, mean of covered", a[a[..., 3] > .5][:, :3].mean(0).round(4))
