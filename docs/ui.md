# Interface

`src/ui/`: loading screen, menu, entry form, settings, instruments, pause, time card, best times, the search for an opponent, the pages of the [race for two](race.md), error pages, the page for phones and the display on the steering wheel. DOM + CSS on top of the canvas, no framework, nothing from the network except the table of the world ([scores.md](scores.md)) and the number of people online ([below](#how-many-are-online)); what the race for two needs comes from the game. 330 kB of source including the typeface, plus `public/assets/ui/still.avif` (95 kB).

## Use

```ts
import { UI, DashDisplay, loadSettings } from './ui';
const ui = new UI(document.body, loadSettings(), { start, restart, resume, menu, replay, settings, fullscreen }, { test });   // test: nobody plays, see below
ui.board = () => fingerprint(track);           // which table of the world belongs to this physics, asked for when it is needed
ui.setTrack(x, y, z, length);                  // centre line of the stage in metres, any number of samples: all maps are drawn from it
ui.loading(.4, 'Forest', '48 of 190 MB');      // the third argument is optional
ui.ready();                                    // the loading screen goes away with the next update()
// every frame
game.input.enabled = !ui.modal; ui.update(game.hud, game.playRate);
if (dash.draw(car, hud)) upload(dash.canvas);
```

* The pages follow `hud.phase`. `ui.modal` = a page is open: the interface reads keyboard, mouse and gamepad itself, keeps the keys away from the game, and also the release of a key that closed a page.
* After the finish the instruments stand still for 1.6 s, as long as the game shows the car from inside; then the time card comes. Back from the replay it comes at once.
* The second argument of `update()` only names the speed of the replay (`4×`, `Slow motion`, `Held`).
* `F` (full screen) and `H` (instruments) are handled here, in every phase.
* `ui.setSettings(s)`: settings that were changed somewhere else. The interface stores its own changes (`localStorage`: `trollvei84.settings`, `trollvei84.times`, `trollvei84.driver`, `trollvei84.world`) and reports them through `settings(s)`. Graphics and sharpness are stored only after somebody has chosen them; until then they follow from the measurement at the start.
* `ui.unsupported(reason)`, `ui.deviceLost(reason)`, `ui.fatal(title, text)` end everything with a page. `ui.slowGpu(name)`: menu and pause say how to give the browser the faster graphics card.
* `hud: false` hides all instruments, also the start clock; the time at the finish and the time card still come.
* Runs of the computer (`result.driver`) get into no list. With `test: true`, or in a browser that is steered by a program, there is no entry form and nothing is sent.
* Penalties are explained when `hud.penalties` grows: "Back on the road" when the car stands, "Corner cut" below the clock when it drives on.
* `result.time` contains the penalties, `hud.time` and `splits[].time` do not.

## The race for two

*Race online* in the menu asks: a random opponent or a friend? The entry is only there when the server has rooms, and only on the first [stage](stages.md), where the races are.

`new UI(…, { seek, race, voice })`: `seek` looks for an opponent (`Seeker` in `src/net/seek.ts`), in the game for one and on the page of a race. `race` makes the interface of a race page; `RaceDesk` (`race.ts`) is all that it knows of the race: who is there, his name, how far he has loaded, times, and what can be asked for (`ready`, `touch`, `decline`, `lobby`, `next`, `fresh`, `back`, `leave`). `voice` is the [voice chat](#voice-chat). `on.friend(contact)` opens a new room.

| Page | |
| --- | --- |
| *Race online* | two road signs with the start numbers of those who will drive, 84 and ? or 84 and 17, and the switches for [contact](#contact) and [voice chat](#voice-chat) |
| search | the loading screen, but the picture of the menu stands behind it. Everybody who drives right now is a light on the big map, the others wait in line in front of the start, and headlights run along the road and look at one after the other (`lights.ts`). *Drive while you wait* takes the search along: one line at the instruments, an entry in menu and pause |
| found | the light stops, he gets his number and drives to the start, his name is written in at the right. Whoever looks at the page has said yes with that. In the middle of a drive the game stands still and asks: *Race now* or *Not now*, with a line that runs out; the page then says what became of it when nobody answers |
| loading | the map has a lane for each of the two, with their numbers. While nobody else is there: *Copy link* (`Enter`). A page without a room (`?race=any`) looks for an opponent in the same picture |
| room | what has to be done now stands big above the list, and who still has to do something: *Send the link*, *Ready?*, *Your turn*, *You are ready*, *Here we go*. On paper the start list: numbers, names, *Ready* as a stamp, contact, ping, the code of the room. The cursor stands on *Copy link* while one is alone, then on *Ready* |
| strangers | *Starts in 8*, with a line that runs out. Nobody has to press anything; *Wait* stops it, then both have to be ready. *Next opponent* goes on with the search, on the same page |
| no place | a page of its own with red and white tape: *This room is full*, who is in there, the own place in the line, and what else can be done. *You were away* when the place was given to somebody else because nobody looked at the page |
| drive | below the clock: the gap, who is ahead, his penalties, and a line when something is wrong with the connection. On the map he is the light dot |
| `Esc` | *Still racing*: the race does not wait, so the instruments stay and the list is short |
| result | both time cards on one sheet; while he still drives his column fills in split by split. In front of it *Race again?* with both answers. When both have said yes it starts; in the moment before the countdown list, keys and mouse are off, here and in the room, and only *Here we go* and the two stamps stay (`begun` in `race.ts`). When he does not want to, or leaves, the page says so and offers the link or the next opponent; whoever comes in through the link asks for a race on the same sheet |

Own things are yellow, his are the colour of paper: lane, dot, disc with the number. A name of 16 wide letters is set smaller until it fits (`fitted()` in `race.ts`), it is never cut off. When both have the same name, the texts call him by his number (`apart()`).

* `ui.bell()`: two notes for somebody who may be looking somewhere else: an opponent was found, he has come, he wants to race again, he has changed the contact or the voice chat. It belongs to the interface (`bell.ts`), because the sound of the game may not be loaded yet. A hidden tab gets no pictures and so no `update()`: there `app.ts` calls it and writes into the title of the tab.
* Between two messages of the server the lights go on at a usual pace (`Pace` in `lights.ts`), so that nobody jumps. The map with its lights moves over from the loading screen to the page of the search and back without being drawn anew.

### Contact

Whether the two cars can touch each other is chosen before the race, by both, and stays the same until the finish: *Auto* (on when the connection is good enough), *On* or *Off*. The switch stands on the page *Race online* and in the room (`Switch` in `widgets.ts`: arrow keys, `Enter`, mouse, gamepad); the last choice is kept on this computer (`contact.ts`, `trollvei84.contact`).

* The start list shows in a drawing and two words what it comes to, who has chosen it, and the ping. *On* with a slow connection is allowed, but it is said that hits will feel late.
* A change by the other one gets a stroke of the marker and the bell. When it comes to something else than before, nobody is ready any more, and the page says why.
* At the start clock and for the first four seconds it stands once more beside his name. After that nothing is said about it; a race without contact keeps the small drawing until the finish.

### Voice chat

*Off*, *On*, or *Hold T*: only while a key is held. The two hear each other when both have switched it on. What is sent, and when the browser asks for the microphone, is decided in `src/net/voice.ts`; the interface shows it and hands on what is chosen (`VoiceDesk`). Without `voice` there is no switch, no key and no row in the settings.

* The switch (`VoiceEntry` in `voice.ts`) stands below *Contact* on the page *Race online* and in the room, in *Still racing* and in the list after the race.
* On the start list and on *Race again?* two helmets and two or three short lines say how things stand and what to do, also when the browser has refused the microphone or there is none (`VoiceField`). The place stays empty as long as nobody has switched it on. When the other one does, it gets a stroke of the marker and the bell.
* During the race a microphone and, while he speaks, a loudspeaker stand behind his name (`VoiceSign`). The keys stand below them at the start and whenever something has changed.
* `M` mutes yourself, `N` the other one; on a gamepad the cross up and down, and the right stick pressed to talk. The app makes the `VoiceWatch` for that on the page of a race. It also puts a sign into the corner whenever the microphone is open and none of the other signs can be seen, for example over the settings.
* `voice_rows.ts`: the rows of the settings, with the key for talking, the microphone and the loudness of the other driver.

## How many are online

Menu, pause and *Race online* say under the title, in low windows in the corner, how many have the game open right now, and how many of them are looking for a race. The entry *Race online* says it, too; the time card gets that entry while somebody is looking. `src/net/online.ts` tells the server every 30 s that this page can still be seen and gets the number back; a page that is hidden or closed says goodbye, and after 75 s without a sign the server forgets it. What is sent is a random number of this one visit and, during a drive, how far along the stage the car is, for the map of the search; nothing else. `tools/online.ts` counts, in memory: in `npm run dev`, `npm run preview` and `tools/serve.ts`, not at Cloudflare Pages. Without an answer there is no line, and after a 404 nobody asks again. Tests and browsers that are steered by a program are not counted. Test: `node test/online.test.ts`.

## The first start, and phones

* The first "Start stage" opens the entry form: a name for the time card (2 to 16 Latin letters or figures, an empty field takes "Driver 4821") and the step that the author asks for, a link to the own page on X. Nothing is checked: whoever comes back, or waits six seconds, is entered. It is never shown again; the name can be changed under *Driver*.
* `author.ts` holds name, links and logo. `ask: false` leaves only the name in the form. No script and no picture comes from X.
* Who made it stands on every screen (`madeBy()`, the last child of `.ui`): in the corner, during the drive above the rev bar, also when H hides the instruments. A new page must leave the corner at the bottom right free, or move `.made`. The name leads to the author's page and nowhere else.
* In the menu *Credits* is a small word in the row of the key hints and full screen a sign in the upper right corner, so that the list keeps what one drives with. With keys the way goes from the last entry down to the credits, to the author, to the sign, and back to the first entry.
* On the form all letters go into the name, none reaches the game. A gamepad turns a wheel of letters: up and down, A next, X delete, B done.
* `index.html` asks `device.ts` first: phones and tablets get `handheld.ts` (30 kB with the letters, 97 kB for the picture) and nothing of the game. Laptops with a touch screen, Chromebooks and Macs get the game; `?pc=1` does it everywhere. Whoever opens the link of a friend on the phone reads that it is an invitation, and the link that the page hands on still leads into the room. Browsers without `navigator.gpu` get `nogpu.ts`: the interface with the page of `ui.unsupported()`, without the game, whose modules cannot even be loaded there.

## Files

| File | Content |
| --- | --- |
| `ui.ts` | class `UI`: pages, keyboard, gamepad, scale |
| `entry.ts`, `letters.ts`, `driver.ts`, `author.ts` | entry form, the name field, what is stored about the driver, who made it |
| `times.ts` | best times: the world and this computer |
| `race.ts` | race for two: the other one on the loading screen, start list, line under the clock, result, *Race again?* |
| `seek.ts`, `lights.ts`, `roadmap.ts` | the page of the search, the people and the headlights on the map, the big map itself (also on the loading screen) |
| `contact.ts`, `bell.ts` | the choice of contact, the sound of the interface |
| `voice.ts`, `voice_rows.ts`, `voice.css` | voice chat: switch, what the paper says, signs, keys; its settings |
| `handheld.ts`, `handheld.css`, `device.ts` | the page for phones and tablets, and who gets it |
| `nogpu.ts` | the page for browsers without WebGPU. On Linux it names the graphics cards for which Chrome switches WebGPU on by itself, and the two addresses for all others |
| `pages.ts`, `widgets.ts` | the pages; lists, rows of settings, key caps |
| `hud.ts`, `digits.ts`, `clock.ts` | instruments, rolling figures, start clock |
| `map.ts` | drawing of the stage, finds the corners in the centre line; start, finish and splits come from `src/game/stage.ts` |
| `paper.ts`, `drawings.ts` | paper of the time card, arrows and signs |
| `dash.ts`, `dashfont.ts` | display on the steering wheel |
| `settings.ts`, `results.ts` | what is stored, valid ranges |
| `ui.css`, `typeface.css` | all styles; the letters |
| `build/` | scripts that made the letters and the still (below) |

## Design

* Four materials, each with one meaning: bare type on the picture (instruments, menu), a yellow direction sign (what is chosen), an engraved dark plate (settings, controls, credits), printed paper (times). Red and white tape means that something is wrong. Nothing else has a frame.
* The picture stays free: instruments sit in the corners and along the upper edge, where the cockpit has its roof. The pace note waits until the start clock is gone. Texts on the picture have a tight dark shadow instead of a box, checked on the brightest frames of the film.
* `1rem` = 100 px of a layout of 1920 x 1080, in steps of 1/24, so that lines and figures stay sharp in the usual windows. A window is never less than 18rem wide: below 900 px, half of a laptop's screen for example, everything gets smaller instead of lying on something else. Classes for other shapes: `low` (a small laptop with the bars of its browser) and `short` (lower still), `slim` and `tight` (less wide), `narrow` (upright like a phone: paper above, list below).
* The hints name keys or gamepad buttons, whichever was used last (`data-input` on `.ui`). There are no touch controls.
* `prefers-reduced-motion` switches the animations of the pages off.

## Speed

`update()` writes only what has changed: figures are strips that are moved with `transform`, texts are text nodes. Mean 0.003 ms, at most 0.4 ms. During a drive the browser needs about 0.05 ms per frame for style and layout. The page of the search draws the people and the headlights anew in every picture, on a canvas above the still map: 0.4 ms.

## Dash display

A canvas of 1024 x 518 = the visible opening of the bezel, 88 x 44.5 mm. The renderer uses it as emission: sRGB to linear, times `DASH_EMISSION` (1.3, film units). Positions, sizes, colours and characters come from the film's `steering_wheel.py`; laid over a render of the wheel they coincide.

* While driving it shows what the film shows: gear, water and oil temperature. At the start line the two fields show revs and boost, after a split and at the finish time and difference.
* The car has no thermometers: the temperatures follow load and speed with some delay around the 89 and 103 °C of the film.
* The film has no rev bar, speed or oil pressure on this screen, so neither has the game. Revs are shown by the ten lamps above it, which are part of the car model: `ledColor(i)` and `ledsOn(rpm)` give the film's values.
* `draw()` returns true at most 30 times a second, while driving only when the gear or a temperature changes.

## How the assets are made

```
export FILM_DIR=... BUILD_DIR=...              # film project, folder for intermediate files; needs numpy and pillow with AVIF
blender -b --factory-startup --python src/ui/build/dash_outlines.py                          # characters and layout of the display -> BUILD_DIR/ui/dash_outlines.json
python src/ui/build/dash_font.py $BUILD_DIR/ui/dash_outlines.json src/ui/dashfont.ts
python src/ui/build/typeface.py src/ui/typeface.css [folder for .ttf files]                  # draws, spaces, kerns and embeds the typeface; no input
python src/ui/build/still.py FRAME.png public/assets/ui/still.avif 50                        # a graded frame of the film, 1920 x 1080
```

* The typeface "Trollvei" (500 and 700) is drawn by program for this game: straight lines and arcs with one pen in the manner of road signs, all figures equally wide. `glyphs.py` holds the letters, `outline.py` the geometry, `typeface.py` writes TrueType without other libraries.
* The characters of the dash are outlines of Blender's built-in font (`Bfont Regular`), which the film's scene uses. Blender's list of third-party licences does not name this font separately.

## Test

* `test/ui.html?screen=menu` shows every page with invented data, without the game; the parameters are listed in the file. `&bg=` puts any picture behind it. It keeps its data in the session storage, away from the best times of the game.
* `node test/ui_keys.ts [folder for pictures]` goes through all pages with the keyboard only, then with a pretended gamepad and with the mouse, and checks 470 steps, entry form, best times, the search and the pages of the race among them, in half a minute; `only=sizes` looks in windows of a dozen shapes whether anything lies on something else, loading screen and search included; `only=begins` watches every picture between the second yes and the countdown (`only=menu,race`: only these parts, `base=http://localhost:5212`: another dev server). Both need the dev server.
* `node test/scores.test.ts`: the leaderboard, without a browser.
