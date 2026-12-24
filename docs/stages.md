# Stages

The game has two stages. The player chooses in the menu (*Stage*), the choice is kept in the browser. One page has one stage: another one means loading the page again, because half of the textures and all of the ground are different.

| | `trollvei` | `bealach` |
| --- | --- | --- |
| Name | Trollvei, special stage 7 | Bealach na Mara, special stage 12 (Gaelic: the pass of the sea) |
| Where | autumn forest in the north | north-west Highlands of Scotland |
| Comes from | the film | `pipeline/bealach`, no film |
| Files | `public/assets/stage`, `sun`, `sky` | `public/assets/bealach`, the rest from the first stage |
| Length | 1604 m, 1490 m of them against the clock | the same |

`?stage=bealach` opens a stage by its name. `?film=` and `?shot=` always show the first one, they are frames of the film. Tests that say nothing about the stage get the first one as well, whatever the browser remembers.

[Online races](race.md) are driven on the first stage, the only one with a wide road (`RACES` in `src/stages/index.ts`): `?race=` always shows it, on the other stages the menu has no *Race online*, and who drives there is no light on the map of the search. For a stage of its own a race would need three things: houses, quay and walls that make room (`src/render/wide.ts` knows only road, land, plants and props), the name of the stage in the link, and a server that brings together only those who want the same one.

## What a stage is made of

`src/stages/<name>.ts` is one object of the type `StageInfo` (`src/stages/index.ts`): name and number, folder of its files, the plane where the world behind the finish turns into its mirror image, the weather along the road (rain, fog, two suns, tables over the metres), the cameras of the replay, the place of the car in the menu. `src/stages/index.ts` holds the list, chooses, and says where a file lies.

* **`own`** is a pattern: files that match it come from the folder of the stage, everything else from the folders of the first one (car, plants, sounds, textures of the road). A stage only ships what is different.
* **`extra`** names passes that only this stage has: `hills` (land from 122 m to the horizon, `src/render/hills.ts`), `sea` (`sea.ts`), `village` (houses, quay, boats, `village.ts`). Without the name nothing of them is loaded and no pipeline is built.
* Shaders know the number of the stage as `STAGE`. With `hills` the ground is drawn by `moorland.wgsl` instead of the last function of `land.wgsl`: same mesh, same tiles, other colours (`moor.wgsl`), bare rock and beach. The street of the village is paved with setts by `setts.wgsl`; where it is firm, `street_paved()` in `route.py` says so to the wheels. The first stage runs exactly the code it had before.

Both stages are equally long and start and finish at the same metre. Clock, split times, map and replay therefore need no second set of numbers. Times are kept apart: in the browser by the name of the stage, on the board of the world by the fingerprint of track and physics (`src/game/record.ts`). The server drives a run again on the stage that its fingerprint belongs to; `tools/check_runs.mjs` does it for one stage at a time (`stage=bealach`).

## Bealach na Mara

| Metres | |
| --- | --- |
| 0 – 230 | the pass: moor and heather, a lochan, mist, rain, snow poles |
| 230 – 620 | the descent: the road is cut into sandstone, dry-stone walls above the drop, two hairpins, sea and islands in the first sun |
| 620 – 1060 | the wood in the glen: bridge over the burn, birch, Scots pine, spruce, bracken, a crest where the car takes off (952) |
| 1060 – 1330 | the shore: rocks and shingle on the left, a sandstone bank on the right, the sun low over the water |
| 1330 – 1604 | the village: white houses on one side, quay and boats on the other, finish at 1500 |

Everything in it is computed: no scan, photo or model came from outside for this stage. Plants, leaves and grit are the shapes of the first stage, with other colours for the grass of the moor and the bracken; so are the pictures of tarmac, soil and rock. The village (Port Fearna) and all names on its walls are invented.

### Building it

Needs `python3` with numpy, scipy and Pillow, `clang++` and Node; no Blender. All from the root of the repository:

```sh
export BUILD_DIR=/some/where SIM_DIR=/some/where/sim FILM_DIR=$PWD/pipeline/bealach STAGE_DIR=bealach

python pipeline/bealach/assets/terrain.py          # erosion of the land (erode.cpp): heights near and far
python pipeline/bealach/make_land.py               # the land beside the road, in the format of the film
python pipeline/bealach/make_line.py               # racing line, start values for the track
python pipeline/road/mesh.py                       # road, then the land: the scripts of the first stage
python pipeline/road/land.py prep && node pipeline/road/land.mjs && python pipeline/road/land.py finish
for f in road land; do node pipeline/lib/squeeze.mjs $BUILD_DIR/road/${f}_raw.pack public/assets/bealach/$f.pack; done
python pipeline/bealach/make_hills.py              # far hills, islands, sea bed
python pipeline/bealach/make_village.py tex        # houses, quay, boats; tex = their textures too, four minutes more
python pipeline/bealach/make_shapes.py             # moor grass, gorse, walls, rock: litter.pack
python pipeline/bealach/make_plants.py             # where everything stands
python pipeline/stage/make_scatter.py
python pipeline/bealach/make_hills.py only=trees   # far trees, where the plants of the stage end
python pipeline/bealach/make_props.py              # writes the solids of boards and posts ...
python pipeline/stage/make_track.py                # ... which go into track.pack ...
python pipeline/bealach/make_props.py              # ... whose numbers props.pack needs
python pipeline/bealach/make_light.py bake=soft,sun dirs=400 px=.25 rays=24 sunpx=.06    # traces the light (light.py, trace.cpp), 8 to 17 minutes, then packs it

# the picture of the loading screen, with the dev server running
node tools/shot.mjs "/?stage=bealach&s=1196&out=188&dist=22&up=4.4&rain=0&ui=0&scale=1&quality=high" shots/still.png w=1920 h=1080
python src/ui/build/still.py shots/still.png public/assets/bealach/ui/still.avif
```

`pipeline/road` and `pipeline/stage` take the place of the film from `FILM_DIR`: `pipeline/bealach/assets` contains modules with the names and functions that they expect there (`route.py`, `terrain.py`, `road_mat.py`, `side_plan.py`, `solids.py`).

| Module | |
| --- | --- |
| `assets/route.py` | the road: line, height, cross slope, edges, what lies on each side |
| `assets/terrain.py`, `erode.cpp` | the land; `height(P)` is the one truth that everything else stands on |
| `assets/cover.py` | what grows where: heather, bracken, deer grass, wood |
| `assets/cut.py` | rock beside the road: level beds of sandstone with cracks and ledges |
| `assets/rockface.py` | the same rock as a picture, for crags too far away or too high to be built stone by stone |
| `make_shapes.py` | what the plant library lacks: withered grass, brown bracken, gorse, dry-stone walls stone by stone, the colours of the rock |
| `make_plants.py` | places of plants, stones, trees; grit, leaves and sprouts at the edge of the road |
| `assets/walls.py` | where the walls run, outcrops |
| `assets/suns.py` | the two suns. They stand in `src/stages/bealach.ts` too; both must say the same |

### Another stage

Copy `src/stages/bealach.ts`, enter it in the list of `index.ts`, and give it a folder with at least `track.pack`, `road.pack`, `land.pack`, `scatter.pack`, `props.pack`, `light.pack`, `ground_light.avif`, `sky/evening.pack`, `sun/`. Shorten `own` and `extra` to what is really in it. What must stay as it is: 1604 m, start at 10, finish at 1500, the units of the packs ([ASSETS.md](ASSETS.md)).
