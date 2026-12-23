"""The road modules of the film without Blender. route.py is plain numpy anyway; road_mat.py and ext_b.py want bpy when they are imported, but what is needed here (shape of the road, masks, pools)
is numpy too, so Blender's modules are replaced by empty ones. Set FILM_DIR to the film project (folders assets/, sim/) and BUILD_DIR to a folder for intermediate files.
A stage without a film (pipeline/bealach) has a folder of the same shape: FILM_DIR points to it, SIM_DIR to its generated data, STAGE_DIR names its folder in public/assets.

    from film import R, RM, SIM, TEX          R = route.py with all pools of the film, RM = road_mat.py"""
import os, sys, types
sys.dont_write_bytecode = True
FILM = os.environ["FILM_DIR"]; BUILD = os.path.join(os.environ.get("BUILD_DIR", "build"), "road"); GAME = os.path.abspath(os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "..")); STAGE = os.path.join(GAME, "public", "assets", os.environ.get("STAGE_DIR", "stage"))
SIM, TEX = os.environ.get("SIM_DIR") or os.path.join(FILM, "sim"), os.path.join(FILM, "assets", "tex"); os.makedirs(BUILD, exist_ok=True); sys.path[:0] = [os.path.join(FILM, "assets"), os.path.join(GAME, "pipeline", "lib")]


class _Any:
    """Stands in for everything of Blender that is only touched while a module is loaded."""
    def __getattr__(s, k): return _Any()
    def __call__(s, *a, **k): return _Any()


def _empty(name, **k):
    m = types.ModuleType(name); m.__getattr__ = lambda a: _Any(); m.__dict__.update(k); sys.modules[name] = m; return m


try: import bpy  # noqa: F401  (inside Blender the real modules are used)
except ImportError:
    for n in ("bpy", "rk", "rig", "lamps", "ext_b_air", "ext_b_mud", "camkit", "mathutils"): _empty(n)
    _empty("env_scene", G=type("G", (), {}), SIM=SIM, TEX=TEX)
import route as R          # noqa: E402
import ext_b               # noqa: E402,F401  puts five more pools into route.POOL, as in every shot of the film
import road_mat as RM      # noqa: E402
