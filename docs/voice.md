# Voice chat

The two of an [online race](race.md) can talk to each other. It is a choice: switched on once before the race, on the page *Race online* or in the room, and from then on nothing has to be clicked any more, also not in the next races with the same opponent.

| Switch | |
| --- | --- |
| *Off* | as it is in the beginning |
| *On* | the microphone is open all the time, a gate lets only the voice through |
| *Hold T* | the other one hears you while you hold a key |

| | Keyboard | Gamepad |
| --- | --- | --- |
| Hold to talk | `T`, or `G`, `X`, `U`, `O` (settings) | right stick pressed |
| Mute yourself | `M` | cross up |
| Mute the other one | `N` | cross down |

A steering wheel can have a button for talking, too: it is one of the steps of its setup. In the menus the cross of a gamepad moves the cursor, there it mutes nobody. No key switches voice chat on: as long as it is off, `M` and `T` do nothing.

## What is private

* **Nothing is recorded, and nothing goes through our server.** The sound goes from browser to browser, encrypted (WebRTC). When there is no straight way between the two, there is no voice chat: the page says so, and the race goes on over the server without it. Two strangers for whom a server hands everything on (`tools/turn.ts`) talk through that one; it cannot look into the sound.
* **The browser is asked for the microphone only after a click of the player**, never because a page or a link was opened. For the question the microphone is open for a moment, then it is closed again.
* **It is open only while both have switched voice chat on** and are connected. One of them switches it off or leaves, the straight way breaks, nobody looks at the page for 45 s: the microphone is closed, and the light of the browser goes out.
* **With a new opponent whom nobody knows it is off again**, every time, for both.
* As long as the microphone is open a sign says so: beside his name during the race, on the start list, and in the corner of every other page, also with the instruments switched off.
* The choice stands in this browser only (`trollvei84.voice`, for one room in this tab `trollvei84.voice.room`), never in the address.
* As soon as a page may use the microphone, the browser also tells the other side its address inside the own network, not only the one that is seen from outside. That is how browsers do it.

## How it works

| File | Content |
| --- | --- |
| `src/net/voice.ts` | `Voice`: what may happen when. No DOM, no sound |
| `src/audio/radio.ts` | `Radio`: microphone in, his voice out |
| `src/audio/gate.ts`, `gate_worklet.ts` | the gate in front of the microphone |
| `src/ui/voice.ts`, `voice.css`, `voice_rows.ts` | switch, field on the paper, signs, keys and buttons; rows of the settings; see [ui.md](ui.md) |
| `src/net/link.ts` | the place for two voices in the straight way (`voices`) |

**The place is there from the beginning.** The first offer of the straight way already has a line for sound in both directions, without a microphone in it. Whoever switches on only puts his track into it, so nothing is negotiated again and the words of the race do not notice. That costs 2 kB in the two descriptions and nothing afterwards. An old page that does not know the line answers without it: race yes, voice no.

**What is sent.** Opus, one channel, 28 kbit/s at most, 23 in a normal talk and below 2 while nobody speaks. Echo, noise and loudness are taken care of by the browser. What the page plays itself, his voice and the game, it takes out of the microphone.

**The gate** (`Gate`) is for everything that is left: a fan, a keyboard, a bit of the engine from the loudspeakers. It knows how loud the room is, opens for what is louder and sounds like a voice, stays open for a short while, and closes softly. The sound goes through it 50 ms late, so the beginning of a word is there although the gate decides only then. With a key to hold it opens with the key.

**His voice** sounds a bit like the intercom of a rally car: no deep bass, no hiss, quiet and loud words brought closer together. While he speaks, engine and road step back by 5 dB (`Sound.talk`). How loud he is has a row of its own in the settings.

**The words between the two** are sure messages of the link with `k: 'voice'`: `on`, `mute` (muted himself, or nobody looks at the page), `dumb` (no microphone, he only listens). `Voice` takes them out before the race sees them.

## When something is wrong

| What the page says | |
| --- | --- |
| *Microphone not allowed* | the player or the browser has said no: allow it beside the address and switch on again. macOS and Windows have a switch of their own for that |
| *Voice chat was on* | the page was loaded again and the browser would ask once more (Safari, Firefox): one click |
| *You can only listen* | there is no microphone, or another program has it |
| *No direct connection* | the two talk over the server, for example in some company networks |
| *Both pages are open in the same browser* | they need no connection, so there is none for the voice |

Wireless headsets change to the quality of a telephone while their microphone is open, the sound of the game with it. Another microphone (settings, *Device*) helps.

The header `Permissions-Policy: microphone=(self)` allows the microphone for our own pages only (`tools/serve.ts`, `public/_headers`). A server in front that sets the same header itself has to say the same.

## Tests

* `node test/voice.test.ts [part …]`: the rules with invented microphones: who is asked when, both must agree, mute, keys, leaving, refusal, strangers, broken ways, sleeping pages, settings; and the gate with a voice, a fan, a keyboard and the engine.
* `node test/voice.ts [only=quiet,talk,race,broken,served]`: two real pages with microphones that a test speaks into, needs the dev server. Is he heard, is it silent when he is muted, are the microphones closed afterwards, does the race keep its pace.
* What no test can say: how well the browser takes the sound of real loudspeakers out of a real microphone. The gate and *Hold a key* are for that.
