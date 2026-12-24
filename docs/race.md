# Online race for two

*Race online* in the menu leads to an opponent: *Random opponent* looks for somebody who is looking too, *A friend* opens a room and gives a link to it, and whoever opens the link is the opponent. He has the same car with green paint and the number 17. Both start at the same moment on a wider road, the shorter time wins, penalties included, and the two agree before the start whether the cars can hit each other. If both want to, they can talk to each other meanwhile: [voice chat](voice.md).

The race is a page of its own: `?race=CODE`, six letters and figures, or `?race=any` for a page that looks for an opponent. What is different there is decided once, while the page loads (`WIDE` in `src/world/wide.ts`). It always shows the first [stage](stages.md), whatever the player has chosen in the menu. A solo page has the old stage, the old shaders and the old physics, and a race never goes to the world board or to the best times of this computer.

| File | Content |
| --- | --- |
| `src/game/race.ts` | `Race`: who is there, common start, what the two computers tell each other, whether the cars can touch, who has won |
| `src/game/rival.ts` | `Rival`: the car of the opponent, driven on from his last word |
| `src/game/clock.ts` | how far away the other computer is, and what time it is there |
| `src/physics/meet.ts`, `carry.ts` | two cars that touch; the inner state of a car as a row of numbers |
| `src/damage/copy.ts` | dents, cracks and lost parts for the other computer |
| `src/net/link.ts`, `code.ts` | the connection; codes of rooms |
| `src/net/seek.ts`, `contact.ts` | the search for an opponent; the three words for contact |
| `tools/rooms.ts`, `match.ts`, `sockets.ts` | the server's part, without any package: rooms, bringing strangers together, WebSockets |
| `tools/turn.ts` | servers that hand on what cannot go straight, only with a key, see [hosting.md](hosting.md) |
| `src/world/wide.ts`, `src/render/wide.ts` | the wide stage, see [stage.md](stage.md) |
| `src/render/two.ts`, `rival.ts`, `paint.ts` | shaders for two cars, the second car, its colours and number |
| `src/audio/pair.ts` | the second car in the sound |
| `src/ui/race.ts` | start list, line about the opponent, result card |

## The way of a race

1. The first one in the room has number 84 and the clock: all times of the race are his. While the game loads, each page tells the other how far it is.
2. Both say *Ready*. The page that has the clock names a moment, about a third of a second ahead, and both begin the countdown then. The two green lights are less than 25 ms apart.
3. From there on `Game` makes as many steps of the physics as the common clock asks for. A page that has stood still for a moment catches up. So a race cannot be paused: `Esc` opens a page over it, and the car rolls on.
4. Behind the finish the computer lets the car roll out. The card compares the two times, also at the three splits.
5. Then both are asked whether they want to race again, and each sees what the other one has said. Two times yes starts the next race, with the sides of the road changed. It makes no difference whether somebody still looks at the card or stands in the room, or whether it is somebody else by now.

Whoever goes away during a race is out, and the other one drives on alone. After a cut line both have twelve seconds to find each other again; until then the opponent fades. If they meet later in the same race, everything about the damage is told once more.

## The room

The same link works again and again. A page that closes sends a goodbye that still arrives (`sendBeacon`), so its place is free at once, and the next one who opens the link gets it: after a race, in the middle of one, or when both have gone.

* **Two are there already.** The third one waits in line and sees who they are and whether they race. As soon as a place is free he has it, without loading the page again (18 to 35 ms after the other one has closed his).
* **A forgotten tab.** When somebody waits, a page that nobody has looked at for 20 s and that is not in a race gives its place away; whoever comes back to it can come in again. The same browser that opens the room a second time makes the first page step aside, if that one lies in the background: nobody meets himself. Two windows side by side may race each other.
* **A cut line.** The place is kept for 12 s during a race. `key` is a random number of the page; with it the page gets its own place back.

What the pages tell the server for that is the name, what the race is doing (`lobby`, `go`, `race`, `over`), and whether anybody looks at the page.

## An opponent by chance

`tools/match.ts` brings two people together who are both looking. Whoever has waited longest gets the next one who comes. Both have to say yes within 15 s; on the page of the search the page does that by itself. In the middle of a drive the game stops and asks. Whoever does not answer is out, and the other one is first in line again. Two who have just raced each other get somebody else, if somebody comes within 15 s.

Then both go to a new room (`?race=CODE&random=1`), and everything is as with a friend, except that nobody has to agree on anything: ten seconds after both are there, and both look at the page, the race starts by itself. Who does not come within 40 s, or leaves before the start, is given up, and the search goes on. *Next opponent* leaves the room and looks on from there. The page stays as it is, and only the room changes.

While somebody looks, he sees everybody who drives right now as a light on the map. For that a page says where on the stage it is, in thousandths, every half minute and together with the sign of life that counts how many are online. Names of strangers go through the same rules as those on the board (`rude.ts`).

## Who decides what

**Each computer decides about the car of its own player only.** That car answers at once, as in the solo game, and the network never moves it.

Up to 60 times a second (over the server 20 times), and at every change of keys or pedals, a computer sends a *word*: the whole state of its car, down to the bend of the tyres, and what the player does with wheel and pedals. That is 580 bytes, small enough for one packet, 25 to 65 kB a second in each direction.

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

**Whether the cars can touch at all is agreed before the start and stays until the finish**, whatever the line does meanwhile. There are three choices:

| | |
| --- | --- |
| *Auto* | on, unless the connection is really bad (`FIT` in `race.ts`): off when three out of four round trips take longer than 480 ms, on again below 400 ms. Over the server 60 ms are added. It takes three seconds until it changes its mind |
| *On* | always, also over a bad line. The room says that hits will feel late |
| *Off* | they drive through each other, and the opponent fades when he is close |

Whoever opens the room chooses, both can change it there, the last word wins, and it holds for the next race of the room too. The page with the number 84 keeps what counts. When it comes to something else than before, nobody is ready any more: nobody starts with something that he has not agreed to. With the start that page sends what holds for this race. Strangers can choose as well, but that never keeps two apart: one wants none, then there is none.

How the limit was found (`node test/race.limit.ts`): two drivers who look for contact in twelve races for each ping, with 40 to 80 ms of jitter and 2.5 % of the words lost.

| Ping | the opponent is less than so far from where he really is, 95 of 100 moments | blows | felt by one of the two only | the strongest of these |
| --- | --- | --- | --- | --- |
| 100 ms | 9 cm | 229 | 0 | |
| 200 ms | 22 cm | 236 | 0 | |
| 300 ms | 36 cm | 241 | 4 | 8.9 m/s |
| 400 ms | 48 cm | 238 | 3 | 2.0 m/s |
| 500 ms | 58 cm | 286 | 13 | 8.3 m/s |
| 600 ms | 73 cm | 292 | 9 | 2.3 m/s |

A blow that only one of them feels has two causes, and both need a long way: the guess lets his car meet a tree that the real one just misses, or the first touch lies in steps that are over already when his word comes. In a whole race between two real pages, over a real line with a ping of 250 ms, the opponent was less than 28 cm off in 95 of 100 moments, and both pages had the same times and the same dents.

**A late line must not hit anybody.** The car of the opponent drives on while his words are missing. When they come and put him into the own car, nobody has driven there, so that is no blow: the two are moved out of each other at 2 m/s, and what speed they still have into each other goes away no faster than with a brake. No push, no noise, no dent (`gentle` in `meet.ts`). The same holds for a car of which the last word is older than .4 s, and for one that has fallen over the other one. With gaps of .6 s again and again in a drive side by side the strongest jolt was .6 m/s. After .8 s without a word the room says "No signal", and he cannot be touched until he is heard again.

After a reset a car cannot be touched for two seconds, and longer while it still stands inside the other one.

## The connection

`tools/rooms.ts` brings the two together: each opens a WebSocket at `/api/race?room=CODE&key=…`, the server says when the other one is there and hands on what they tell each other. Meanwhile they look for a straight way with WebRTC. When it is open, everything goes from browser to browser. Where a network forbids it, or when it breaks, the race goes on over the server.

Straight is not always short: some networks send everything through a far away place, perhaps on another continent. So both ways are measured all the time, and the words take the server while it is clearly quicker (20 ms and a fifth). The start list says which way it is.

**Two pages of the same browser** need no network at all: they talk through a `BroadcastChannel`, there and back in 2 to 4 ms. Without it both would look for each other from outside, and depending on the network that is a quarter of a second between two windows on one desk.

* The straight way has two channels: one for the words, which may get lost, and one for everything that must arrive. Sure messages carry a number and are kept until the other side has confirmed them, so nothing is lost or doubled when the way changes in the middle.
* The server does not look into what the two tell each other, and it keeps nothing. Limits: two in a room and eight in line, 3,000 rooms, 500 who look for an opponent, 24 lines from one address, 120 messages and 96 kB a second, 64 kB for one message.
* There is one server in the code that is not ours: `stun.cloudflare.com` tells each browser under which address it is seen from outside. The straight way needs that, and it means that **the two players learn each other's internet address**, as in every connection between two computers. More such servers were tried and open no other way. With a key for a server that hands on (`tools/turn.ts`) two strangers talk only through that one and do not learn it. The page for the room exists only where the server has rooms (`/api/online` answers `race: true`): in `npm run dev`, `npm run preview` and `tools/serve.ts`, not at Cloudflare Pages.
* Nothing stops a player from sending words that are not true. No race counts anywhere.

## The second car in the picture

It is as solid as the own one: mirrors in the road, shadow, lamps, wet tracks, a driver who steers. Meshes and textures are there once. `paint.ts` makes the second livery out of the first one on the graphics card while the page loads.

The shaders of the car read "the car" from the frame uniforms. For the opponent a second set is bound in which he is "the car" and the own one is "the other" (`Renderer.rival`), so every shader serves both. The shaders of the world ask a handful of functions what a car does around it; on the page of a race `two.ts` writes each of them twice, and under the old name stand the two together.

He throws water, mist and steam like the own car, his paint comes off in green, cream and yellow, and he knocks over posts: see "Two cars" in [fx.md](fx.md). Close behind him his spray hits the own windscreen.

With two cars in view a picture takes 8 to 10 ms at 1280 x 720, preset high, on an M4 Pro. The second car in the sound costs 3 to 4 % of a core, as much as the first one, and nothing when he is out of earshot.

## Tests

* `node test/race.test.ts [part …]`: two games in one program with a bad line between them. Same physics in the copy, wide stage, contacts, common start, whole races at four pings, hits, the agreement about contact, gaps in the line, news, broken messages, lost lines, another race, strangers. Parts can run side by side.
* `node test/race.limit.ts [pings]`: contact over slow lines, the table above.
* `node test/rooms.test.ts`: rooms, the line in front of them, strangers who are brought together, and WebSockets over the real server.
* `node test/link.ts`: the connection between real pages without the game: straight, over the server, the quicker of both, broken lines, two pages of one browser, three pages and one room, the search. Needs the dev server.
* `node tools/crash.mjs out=shots/crash what=cut,side net=100 look=own,chase,drone`: accidents of two cars picture by picture, needs the dev server. The cases are in `test/crash.page.ts`.
* `node test/audio_race.ts`: how loud he is against the own car, and what it costs.
* `/test/ui.html?screen=room&race=here` and the other race pages of the interface without the game, see [ui.md](ui.md).
* Two windows on one computer: `npm run dev`, menu, *Race online*, *A friend*, open the link in a second window. A window that is covered completely gets no pictures from the browser: put them side by side. `?way=straight` or `?way=served` behind the address makes them take the network after all.
