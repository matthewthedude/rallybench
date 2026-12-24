# Water, smoke and dirt in the air

Everything that flies around the car: sheets out of puddles, spray of the tyres, mist behind the car, exhaust, dirt, rain in the air, and after a blow sparks, glass, shards, dust and steam. The water on the glass and the rings on the road belong to `src/rain`.

| file | what |
| --- | --- |
| `src/render/fx.ts` | class `Effects`: pipelines, the passes, rain and steam; hooks into `renderer.over` |
| `src/render/spray.ts` | class `Spray`: what one car throws: its emitter, its buffers, dust after its blows, flame, small picture of its mist |
| `src/render/flames.ts` | class `Flames`: the backfires of one car in numbers: jets, puffs of smoke, light (CPU, no graphics) |
| `src/fx/emit.ts` | turns the state of the car into a short list of jobs (CPU, no graphics) |
| `src/fx/common.wgsl` | data, flight of a drop, how a wheel throws water, chance and noise |
| `src/fx/birth.wgsl` | makes single drops, solid bits and parcels of mist out of the jobs |
| `src/fx/move.wgsl` | where everything is now and one exposure earlier, its light, what is in the picture |
| `src/fx/light.wgsl` | light on water in the air: sky and wood, sun from behind, tail and head lamps, exhaust flame |
| `src/fx/draw.wgsl`, `sheet.wgsl`, `rain.wgsl`, `flame.wgsl` | drawing |
| `src/render/bits.ts`, `src/render/wgsl/bits.wgsl` | class `Bits`: solid bits after a blow, a part of the world of its own |
| `src/fx/throws.ts` | turns the bursts of the damage model into throws: what flies, how many, from where (CPU, no graphics) |
| `src/fx/clouds.ts`, `cloud.wgsl` | dust and spray after a blow, drawn as parcels of the mist |
| `src/fx/leaks.ts` | through which openings the steam of a broken engine gets out: edges of the bent bonnet, grille, louvres, wheel arches, the open bay; and the upper side of the bent car (CPU, no graphics) |
| `src/fx/steam.ts` | class `Steam`: nozzles along these openings, where the car was during the last seconds, which part of the picture can be covered; one object for each car (CPU, no graphics) |
| `src/fx/steam.wgsl`, `steam_draw.wgsl`, `steam_torn.wgsl` | the way of every parcel of steam and its light, the drawing, the fine wisps |
| `src/render/plumes.ts` | class `Plumes`: buffers, small pictures and passes of the steam |
| `src/fx/make.wgsl` | pattern in which a sheet of water tears, made on the graphics card at the start |
| `test/moments.test.ts` | what must not leap from one picture to the next: the mist behind a car that a blow stops, the attitude of a car that turns over |
| `test/leaks.test.ts`, `test/steam.test.ts` | the openings lie on the bent bodywork; the steam comes out of them, knows where the car was, is the same whichever way the time runs and is never cut off in the picture. `test/steam_motion.mjs` reads the parcels back from the running game: none of them may jerk |
| `test/fx.html` | the whole game with another version of the effects: `?fx=/path/fx.ts`, all parameters of the game work |

There is no pipeline and no asset.

## Principle

- **No simulation from picture to picture.** A drop has a birth (place, velocity, drag); where it is later follows in closed form (`fly`). So a slow computer sees the same water as a fast one.
- **Births come in fixed steps** of 1/240 s of the car's clock `state.t`, all chance comes from the number of the step. A replay throws the same water as the drive. If the clock jumps (new run, other place) everything in the air is gone.
- **After a blow there is not even a birth.** Bits, dust and steam follow from the bursts of the damage and its clock `damage.t` alone, up to three flights and a slide in closed form. The steam also asks the tape where the car was when it leaked (`FrameInput.past`): it stays in the air there when the car brakes, turns or spins. A replay can run backwards, stand and jump.
- **A blow does not move what hangs in the air.** The soft mist behind the car lies where the car has made it (`Emitter.trail`, `soft`): only tyres can lead this wake to another place, 16 m/s² and 8 rad/s². When a wall stops the car the mist stays behind it and thins out; it is neither pressed together nor thrown in front of the bonnet.
- **Two places in the picture**: `early` runs before the world is drawn (births, movement, light, picture of the mist), `late` draws over it.
- **Drawn over the finished picture** of the world, after anti-aliasing and motion blur: drops are thinner than a pixel and would be washed out. They bring their own soft edges, their own streaks (way during the exposure), their own focus and fog. In the cockpit this happens between bonnet and glass. Only colour is written, the alpha of the picture belongs to the anti-aliasing.

## Two cars

In an online race the opponent has a `Spray` of his own. The shaders are the same; bound with `Renderer.rival`, "the car" in them is his, so his lamps, his speed and his place on the stage are right. Births and movement of both run in the one pass `fx move`, and `fx over` draws them one after the other, the farther car first. Both follow the clock of the own car, each with its own chance (`Emitter`, `salt`). Beyond 14 m he makes fewer drops, beyond 170 m none, and none while he fades because the cars would stand in each other.

- Each car lights up the spray of the other one (`lamps_in_air`): whoever drives close behind looks into a bright wall of water.
- That water also hits his windscreen (`Windscreen.wake`, `RainInput.wake`): more drops, faster wiper.
- Solid bits (`Bits`) have one list for both cars: his throws lie in the second half of the buffer and carry the mark 256 in their kind, which gives his flakes of paint the colours of the second livery. Posts and signs fall whoever hits them (`Props.hit`).
- The plumes of steam come from `FrameInput.others` and `RivalInput.past`, the tape of his drive.

## What there is

| kind | comes from |
| --- | --- |
| sheets (mesh) | standing water: every 1/120 s the wheels and their depth of water are written into a ring (`slots`). The water of one moment is one line of the sheet from low to steep; line after line makes a skin that flies outwards. Coverage = water / stretched area, so it gets thinner by itself. Its pattern goes from sheet to holes, threads, drops and keeps its size in the world |
| `tread`, `side` | film of a wet road: off the tread, squeezed out beside the tyre |
| `sheet`, `bow` | puddle: drops around the sheets, water that the front wheels push up beside the bonnet |
| `plough`, `steam` | wheels that slide or spin: water in the direction of the slide, mist where the rubber rubs |
| `mud`, `leaf` | solid bits: tread on soft ground, leaves that the car whirls up |
| `mist`, `skin`, `front` | fine mist behind the wheels, off the sheets, beside the bonnet |
| `haze`, `soot` | exhaust in cold air, dark puff when the throttle opens |
| flame, smoke | event `backfire`, see [below](#backfires) |
| sparks | a blow or a scrape, many against stone and metal, few against wood: thin streaks in a few jets, a hot head and a tail that glows out, seen in wet road too |
| glass, paint, plastic, splinters, bark, dirt, stones, leaves, water | the same blow. They leave the place of contact as a crown (`fan`): most of it up over the edge of the bonnet, the rest to both sides. Sizes follow a power law: very many crumbs, a handful of long strips after a hard blow, more than half of the plastic black. Shards of plastic and bark are boxes in which every pixel looks for a bent sheet with a broken edge, so they have a thickness and two sides. They stay on the road and throw a shadow. Pieces of glass are plates, clear in the middle, pale and bright along their broken edge (`rim_at`, `hides`), in the tone of what stays in the frames |
| dust, spray | at a wall, a stone or a tree a crown around the place of contact, open after .1 to .2 s and gone after 1 to 1.5 s; a second cloud lies low over the ground. Earth and gravel give it their own colour; on asphalt there is little, and in the wet it is mostly grey spray |
| steam | `state.steam` and `state.leak`. It gushes for three seconds, while the water boils off that was under pressure. Then the hot engine makes some 40 g of steam a second out of the rest, and eight litres last for minutes: it stays a real plume that rises over the roof, in cold wet air all of it can be seen. It leaves the real openings of the car as it is bent: front edge and sides of the bonnet, louvres, grille, wheel arches, and the whole bay when the bonnet is gone. Standing, most of it wells up at the front and rises; driving, it is pressed out further back, flows over bonnet, windscreen and roof, is torn into streaks and gone sooner. From the seat it is thinner, the road must stay visible |
| rain | 9,000 streaks at most in a box around the camera that repeats itself |

`AMOUNT` in `emit.ts` holds all amounts. Areas are square metres of drops per second: coverage on the screen = area / area of the picture, whatever the number of drops drawn.

Mist goes into a picture of a sixth of the size: soft parcels with torn outlines, and a body without structure in the wake (`veil_fragment`, a sum along the ray). The picture holds sums of optical depth, light and distance, so the order does not matter, and from mean and spread of the distance follows how much of the mist lies in front of a thing. Distances are relative to that of the car: half floats are too coarse otherwise. The flying bits are drawn after it and look the mist up at their own distance (`through`), so a cloud hides only what is behind it.

**The steam is a net of parcels.** 128 nozzles lie along the openings, and each sends out a parcel 32 times a second. So the steam of one opening is a thin veil, and a parcel is a piece of it, as long and as wide as the way to its neighbours in the net: it is stretched, folded and torn with the veil and never seen as a ball. How much comes out changes all the time and along the opening, some places always give more than others.
- `steam_move` works out the whole way of every parcel anew for each picture, from its birth on, in steps that are always the same for it. The air flows around the car (`skin`, the bent upper side) and more slowly close to it, warm steam rises and draws in the air around it, whirls of four sizes fold it, behind the car some of the air goes along. Nothing is remembered, so a replay can run in any direction. For the same reason everything that a parcel meets on its way has to be the same in every picture: the wind is `FrameInput.breeze`, the mean without the gusts, and the steam sways by a function of the clock. The gust of the moment times the clock would move all whirls at once, and the steam would tremble the more the longer somebody drives. What rushes past the car faster than the eye can follow (whirls of a size L at speed v: v / L a second) only widens the stream.
- The parcels also fill a coarse grid around the car (`steam_dense`). `steam_light` asks it how much steam lies between a parcel and the light from the six sides, the sun and the lamps, and works out the shape of its piece on the screen.
- `Plumes.pictures`: the pieces are drawn into three small pictures, each half as large as the one before, every piece where it is one or two pixels wide. The nearer the steam, the smaller the first picture, so it costs about the same from near and from far. Like the mist they hold sums of light, optical depth and distance. `steam_end` first notes the farthest solid thing in each of their pixels: what lies behind it is left out.
- `steam_over` puts the finest one over the world inside of `fx over`. Every pixel of the large picture decides by itself how much of the steam lies in front of it, so there are no steps along the edges of the car. Here the wisps come in that are finer than the parcels: a cube of noise that has been stirred by whirls (`steam_torn.wgsl`, made at the start). They lie on a plane across the view at the bonnet, move with the speed that the steam has at this place, and two sets of them take turns. Thin steam is torn into wisps, thick steam stays soft; what moves farther during a picture than a wisp is long has none.

The seconds in `steam.ts` are those of the picture, which lies between two steps of the physics: the states know their own time. Farther than 7 m only every second, fourth or eighth row of the net is worked out, each parcel then stands for more steam. On the way there every second row fades out bit by bit, and the thinnest parcels get thinner in the same way until the next small picture takes over, so no change of detail can be seen. More cars: `FrameInput.others`.

## Backfires

A bang drives a jet of burning gas out of the pipe within a few hundredths of a second, up to .87 m. Then nothing follows: the flame leaves the pipe, tears and burns out after .05 to .12 s, and a puff of smoke is left for .3 to .75 s. The air that streams past the car takes both along. `Flames.step` writes all that down as a few numbers for up to three jets and six puffs, from the clock of the car and the age of the event alone, so it is the same in the replay and stands still in the pause.

- `flame_ray` sums up the light of the gas along the ray, in the full resolution and with the depth of the picture, so the flame lies behind the mud flap where it should and has no edge towards the bumper. The gas is a cone with a round head whose place is stirred by whirls of three sizes, each carried by the one before; it glows in folded sheets, blue at the root, white and yellow in the hot middle, orange where it tears. Between two steps the light is asked for three times: the gas changes evenly there, its light does not.
- The whirls come out of a cube of random corners (`Effects.corners`, 32³), smoothed by the texture unit. Worked out in the shader they were most of the cost.
- The smoke is a soft body that is lit by the sky, the sun and the next flame.
- The same shader draws the flame into the mirrored picture of the wet road.
- Everything around takes its light from the same numbers (`F.flame`: light per steradian and how far behind the pipe it comes from): road, plants and bodywork ([outside.md](outside.md)), drops, mist and rain (`flame_in_air` in `light.wgsl`), the smoke itself.

Drops of the tyres that hang in the picture instead of making a streak are see-through and dark, and when a blow stops the car, what overtakes it fades (`hangs`, `ahead` in `move.wgsl`): otherwise they stand around the tail like snow.

## Limits

65,536 drops and 16,384 parcels alive, 163,840 streaks drawn, 2,048 pieces of sheets. Rings: when they are full the oldest things vanish. After blows 6,144 bits out of 1,024 throws within 70 m, the newest win; 24 clouds. 12,288 parcels for each plume of steam, the oldest is 3 s old.

## Cost and tests

Names in the timer: `fx move`, `fx mist`, `fx steam` (only while an engine steams), `fx over`. On Apple hardware these times overlap with other passes; compare whole pictures with and without the effects (`?no=fx`, or the bits of `Effects.skip`). Fewer drops for slow computers: `Emitter.room` follows `lodScale`, each drop then stands for more water.
After a blow the bits are moved inside of `fx move` and drawn inside of `fx over`, because passes of their own cost more than the work in them; `bits move` and `bits over` are there only when the water effects have nothing to do. What nobody can see is left out before it is drawn (`worth`): streaks that cover next to nothing, and from the seat all that is not in front of a window. World and mirror draw what lies from the lists of the last picture, or the world would wait for the new ones. `Effects.skip` bit 256 leaves out the clouds, bit 512 the steam, bit 1024 the spray of the opponent. The spray of the opponent right in front of the camera costs .7 ms of a whole picture at 1920 × 1080, a plume of steam at its thickest .3 ms from 10 m and .5 to .6 ms from 2 m or from the seat. The first quarter of a second after a blow at 90 km/h, every single picture, on an Apple computer at 1920 × 1080 (`?scale=1`, or the picture gets smaller by itself): .3 to .5 ms from outside, .25 ms from the chase camera, .5 to .8 ms from the seat, nearly all of it the shading of shards and lumps close to the camera; the clouds cannot be measured.
Good places: `?shot=wheel&f=44&mb=1`, `?shot=final&f=60&mb=1`, `?shot=jump&f=48&mb=1&out=215&dist=6&up=1.6`, `?film=546&mb=1&out=20&dist=6&up=1.3`.

## What could be better

- Cost: about 3.6 ms in the biggest splash seen from outside at 1080p; the goal is 1.2.
- The film has about three times as much soft mist behind the car. A splash when the car lands and water off the edge of the roof are missing too.
- From the cockpit a deep puddle throws hardly any water that can be seen.
