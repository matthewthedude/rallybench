"""Which shapes stand for which class of plants. The first four are trees (make_scatter.BIG). Shapes: public/assets/veg/veg.pack; those of WILD are in this stage's litter.pack (make_shapes.py)."""
import json, os
import cut
CLASSES = {
    "spruce_edge": ["spruce_edge_a", "spruce_edge_b", "spruce_edge_c"], "spruce_deep": ["spruce_deep_a", "spruce_deep_b", "spruce_deep_c"], "birch": ["birch_a", "birch_b", "birch_c", "birch_d"], "pine": ["pine_a", "pine_b"],
    "young_spruce": ["young_spruce_a", "young_spruce_b", "young_spruce_c"], "small_birch": ["small_birch_a", "small_birch_b"], "rowan": ["rowan_a", "rowan_b"], "shrub": ["shrub_a", "shrub_b", "shrub_c"], "sapling": ["sapling_a", "sapling_b", "sapling_c"],
    "boulder": ["boulder_a", "boulder_b", "boulder_c", "boulder_d", "boulder_e"], "stump": ["stump_a", "stump_b", "stump_c"], "log": ["log_a", "log_b", "log_c"], "stick": ["stick_a", "stick_b", "stick_c", "stick_d"], "stone": ["stone_a", "stone_b", "stone_c", "stone_d"],
    "fern": ["fern_a", "fern_b", "fern_c", "fern_d"], "bracken": ["bracken_a", "bracken_b", "bracken_c"], "berry": ["blueberry_a", "blueberry_b", "blueberry_c", "lingonberry_a", "lingonberry_b", "lingonberry_c"], "heather": ["heather_a", "heather_b", "heather_c"],
    "grass_tall": ["grass_tall_a", "grass_tall_b", "grass_tall_c", "grass_tall_d"], "grass_short": ["grass_short_a", "grass_short_b", "grass_short_c", "grass_short_d"], "moss": ["moss_a", "moss_b", "moss_c"],
    "sedge": ["grass_tall_b", "grass_tall_d"], "leaf": ["leaves_a", "leaves_b", "leaves_c", "leaves_d"]}
WILD = {"deer_grass": ["deer_grass_a", "deer_grass_b", "deer_grass_c", "deer_grass_d"], "moor_short": ["moor_short_a", "moor_short_b", "moor_short_c", "moor_short_d"], "gorse": ["gorse_a", "gorse_b"], "crag": ["crag_a", "crag_b", "crag_c", "crag_d", "crag_e", "crag_f"], "wall": ["wall_a", "wall_b", "wall_c", "wall_d"], "rock": ["rock_a", "rock_b", "rock_c", "rock_d", "rock_e"], "cut": cut.NAMES}
# behind the ends: classes named in GAP reach as far as the trees; metres behind the start and the finish for the rest
GAP = dict(gorse=.35, crag=1.6, wall=1.02, rock=.35, cut=9.0); FAR = dict(deer_grass=(110, 130), moor_short=(80, 105))


def _small():
    """The small things on a road (leaves, grit, twigs, sprouts) are those of the first stage: public/assets/stage/litter.pack, one class for every kind."""
    out = {}
    with open(os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "..", "..", "public", "assets", "stage", "litter.pack"), "rb") as f: n = int.from_bytes(f.read(8)[4:], "little"); q = json.loads(f.read(n))["meta"]["variants"]
    for name, v in q.items(): out.setdefault("litter_" + v["kind"], []).append(name)
    return out


LITTER = _small(); WILD.update(LITTER)
