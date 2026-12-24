# Online race for two

*Race a friend* in the menu opens a room and gives a link to it. Whoever opens the link is the opponent, in the same car with green paint and the number 17. Both start at the same moment on a wider road, the cars can hit each other, and the shorter time wins, penalties included.

The race is a page of its own: `?race=CODE`, six letters and figures. What is different there is decided once, while the page loads (`WIDE` in `src/world/wide.ts`). A solo page has the old stage, the old shaders and the old physics, and a race never goes to the world board or to the best times of this computer.

| File | Content |
| --- | --- |
| `src/game/race.ts` | `Race`: who is there, common start, what the two computers tell each other, whether the cars can touch, who has won |
| `src/game/rival.ts` | `Rival`: the car of the opponent, driven on from his last word |
| `src/game/clock.ts` | how far away the other computer is, and what time it is there |
| `src/physics/meet.ts`, `carry.ts` | two cars that touch; the inner state of a car as a row of numbers |
| `src/damage/copy.ts` | dents, cracks and lost parts for the other computer |
| `src/net/link.ts`, `code.ts` | the connection; codes of rooms |
| `tools/rooms.ts`, `sockets.ts` | the server's part, without any package |
| `src/world/wide.ts`, `src/render/wide.ts` | the wide stage, see [stage.md](stage.md) |
| `src/render/two.ts`, `rival.ts`, `paint.ts` | shaders for two cars, the second car, its colours and number |
| `src/audio/pair.ts` | the second car in the sound |
| `src/ui/race.ts` | start list, line about the opponent, result card |

## The way of a race

1. The first one in the room has number 84 and the clock: all times of the race are his. While the game loads, each page tells the other how far it is.
2. Both say *Ready*. The page that has the clock names a moment, about a third of a second ahead, and both begin the countdown then. The two green lights are less than 25 ms apart.
3. From there on `Game` makes as many steps of the physics as the common clock asks for. A page that has stood still for a moment catches up. So a race cannot be paused: `Esc` opens a page over it, and the car rolls on.
4. Behind the finish the computer lets the car roll out. The card compares the two times, also at the three splits. *Drive again* on both sides starts the next race, with the sides of the road changed.

Whoever goes away during a race is out, and the other one drives on alone. After a cut line both have twelve seconds to find each other again; until then the opponent fades. If they meet later in the same race, everything about the damage is told once more.

## Who decides what

**Each computer decides about the car of its own player only.** That car answers at once, as in the solo game, and the network never moves it.

Up to 60 times a second (over the server 20 times), and at every change of keys or pedals, a computer sends a *word*: the whole state of its car, down to the bend of the tyres, and what the player does with wheel and pedals. That is 584 bytes, small enough for one packet, 25 to 65 kB a second in each direction.

A word is some hundredths of a second old when it arrives. `Rival` puts the car into that state and drives the missing steps with the same physics and the same feet on the pedals, up to the moment at which the own car is. So the opponent is seen, heard and touched where he is now, not where he was. Because the physics is the same to the last bit on every computer, the guess is wrong only when he does something new meanwhile. When the next word says something else, the picture goes over to it within a tenth of a second.

How far the car in the picture is from the real one, whole stage, 1 to 3 % of the words lost (`node test/race.test.ts drive`):

| Ping | mean | 99 of 100 pictures | worst |
| --- | --- | --- | --- |
| none | 0 | below 1 cm | 1 cm |
| 50 ms | 0 | below 3 cm | 5 cm |
| 120 ms | 1 mm | below 12 cm | 15 cm |
| 250 ms, over the server | 11 mm | below 32 cm | 60 cm |

Dents, cracks, bursts of splinters and parts that come off are worked out only where the car belongs, and go to the other side as `news` that always arrives. The other computer does not work out the damage a second time, so both see the same wreck.

## Contact

Seen from above a car is a rectangle with round corners, the one that also meets the trees. Two of them touch at up to twelve points, and `meet.ts` finds the pushes at all of them together, with the masses of both cars. Each computer does that for its own car against the copy of the other one, remembers where its own car was during the last second, and lets the opponent hit it there when his steps are made again. Both see the same, so both find the same push: in a drive with a ping of 160 ms the pushes of the two cars added up to 24.0 and 22.9 m/s.

The game decides by itself whether the cars can touch (`HITS`). What counts is how old the words are when they arrive, nine out of ten of them, the worse of both directions:

| | |
| --- | --- |
| below 120 ms (a ping of about 190) | the cars hit each other |
| above 160 ms (about 260) | they drive through each other, and the opponent fades when he is close |
| between the two | it stays as it is; a decision lasts at least 1.5 s |

After a reset a car cannot be touched for two seconds, and longer while it still stands inside the other one. The start list says which of the two it will be.

## The connection

`tools/rooms.ts` brings the two together: each opens a WebSocket at `/api/race?room=CODE&key=…`, the server says when the other one is there and hands on what they tell each other. Meanwhile they look for a straight way with WebRTC. When it is open, everything goes from browser to browser. Where a network forbids it, or when it breaks, the race goes on over the server.

Straight is not always short: some networks send everything through a far away place, perhaps on another continent. So both ways are measured all the time, and the words take the server while it is clearly quicker (20 ms and a fifth). The start list says which way it is.

* The straight way has two channels: one for the words, which may get lost, and one for everything that must arrive. Sure messages carry a number and are kept until the other side has confirmed them, so nothing is lost or doubled when the way changes in the middle.
* `key` is a random number of the page. With it a page whose line was cut gets its seat back.
* The server looks into nothing and keeps nothing. Limits: two in a room, 3,000 rooms, 12 lines from one address, 120 messages and 96 kB a second, 64 kB for one message.
* There is one server in the code that is not ours: `stun.cloudflare.com` tells each browser under which address it is seen from outside. The straight way needs that, and it means that **the two players learn each other's internet address**, as in every connection between two computers. The page for the room exists only where the server has rooms (`/api/online` answers `race: true`): in `npm run dev`, `npm run preview` and `tools/serve.ts`, not at Cloudflare Pages.
* Nothing stops a player from sending words that are not true. This is a game for friends, and no race counts anywhere.

## The second car in the picture

It is as solid as the own one: mirrors in the road, shadow, lamps, wet tracks, a driver who steers. Meshes and textures are there once. `paint.ts` makes the second livery out of the first one on the graphics card while the page loads.

The shaders of the car read "the car" from the frame uniforms. For the opponent a second set is bound in which he is "the car" and the own one is "the other" (`Renderer.rival`), so every shader serves both. The shaders of the world ask a handful of functions what a car does around it; on the page of a race `two.ts` writes each of them twice, and under the old name stand the two together.

He throws water, mist and steam like the own car, his paint comes off in green, cream and yellow, and he knocks over posts: see "Two cars" in [fx.md](fx.md). Close behind him his spray hits the own windscreen.

With two cars in view a picture takes 8 to 10 ms at 1280 x 720, preset high, on an M4 Pro. The second car in the sound costs 3 to 4 % of a core, as much as the first one, and nothing when he is out of earshot.

## Tests

* `node test/race.test.ts [part …]`: two games in one program with a bad line between them. Same physics in the copy, wide stage, contacts, common start, whole races at four pings, hits on and off, news, broken messages, lost lines. Parts can run side by side.
* `node test/rooms.test.ts`: rooms and WebSockets over the real server.
* `node test/link.ts`: the connection between two real pages without the game: straight, over the server, the quicker of both, broken lines. Needs the dev server.
* `node tools/crash.mjs out=shots/crash what=cut,side net=100 look=own,chase,drone`: accidents of two cars picture by picture, needs the dev server. The cases are in `test/crash.page.ts`.
* `node test/audio_race.ts`: how loud he is against the own car, and what it costs.
* `/test/ui.html?screen=room&race=here` and the other race pages of the interface without the game, see [ui.md](ui.md).
* Two windows on one computer: `npm run dev`, menu, *Race a friend*, open the link in a second window. A window that is covered completely gets no pictures from the browser: put them side by side.
