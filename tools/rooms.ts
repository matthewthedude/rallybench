/**
 * The rooms of the online race, for tools/serve.ts and the dev server: two browsers that know the same code find each other here. Whoever comes first gets seat 0. Then the server only hands on what one says to the other:
 * at first how they can reach each other without it (src/net/link.ts); where that does not work, the race itself. It looks into nothing, keeps nothing and forgets a room when the last one has left.
 * What the server says itself begins with "!", what comes from the other browser with ">"; numbers are handed on as they are.
 */
// @ts-nocheck – runs in Node, and the project does without the types of Node
import { createHash, randomBytes } from 'node:crypto';
import { accept } from './sockets.ts';
import { CODE } from '../src/net/code.ts';

/** Longest message, rooms at the same time, open lines of one address. A line may send so many bytes and messages a second, for some seconds more than that. Signs of life; ms of silence after which somebody has gone; the longest that a line lasts. */
const MOST = 65536, ROOMS = 3000, FROM_ONE = 12, BYTES = 96e3, TALK = 120, BURST = 4, BEAT = 25e3, SILENT = 70e3, LONG = 6 * 3600e3;
/** Bytes that may wait for somebody with a slow line; what is newer is left out. */
const JAM = 128e3;

export class Rooms {
  /** code -> the two seats */
  rooms = new Map(); from = new Map(); salt = randomBytes(16); handed = 0; timer;
  constructor() { this.timer = setInterval(() => this.beat(), BEAT); this.timer.unref?.(); }
  /** Races with two people in them. */
  get pairs() { let n = 0; for (const r of this.rooms.values()) if (r[0] && r[1]) n++; return n; }

  /** The event 'upgrade' of the server for our address: /api/race?room=CODE&key=…; the key is a random number of the page: with it somebody whose line was cut gets the old seat back, although the server may not have noticed yet that it is empty. */
  enter(req, stream, head, address) {
    const S = accept(req, stream, head, MOST); if (!S) return; const q = new URL(req.url, 'http://x').searchParams, code = q.get('room') ?? '', key = q.get('key') ?? ''; if (!CODE.test(code) || !/^([0-9a-f]{16})?$/.test(key)) return S.close(4003, 'code');
    // the address itself is not kept, only a one-way number of it that means nothing after a restart
    const who = createHash('sha256').update(this.salt).update(address).digest('base64url').slice(0, 16), lines = this.from.get(who) ?? 0; let room = this.rooms.get(code); const mine = key && room ? room.findIndex(s => s?.key === key) : -1; if (lines >= FROM_ONE || (!room && this.rooms.size >= ROOMS)) return S.close(4002, 'busy'); if (mine < 0 && room?.[0] && room[1]) return S.close(4001, 'full');
    if (!room) this.rooms.set(code, room = [null, null]); const side = mine >= 0 ? mine : room[0] ? 1 : 0, old = room[side], seat = room[side] = { S, key, since: Date.now(), at: Date.now(), bytes: BYTES * BURST, talk: TALK * BURST }, other = () => room[1 - side]; this.from.set(who, lines + 1); old?.S.close(4006, 'again');
    S.onclose = () => { const k = this.from.get(who) - 1; if (k > 0) this.from.set(who, k); else this.from.delete(who); if (room[side] !== seat) return; room[side] = null; const o = other(); if (o) o.S.send('!{"k":"gone"}'); else if (this.rooms.get(code) === room) this.rooms.delete(code); };
    S.onmessage = data => {
      const now = Date.now(), dt = (now - seat.at) / 1000, n = data.length; seat.at = now; seat.bytes = Math.min(BYTES * BURST, seat.bytes + dt * BYTES) - n; seat.talk = Math.min(TALK * BURST, seat.talk + dt * TALK) - 1; if (seat.bytes < 0 || seat.talk < 0) return S.close(4004, 'too much');
      const o = other(); if (!o) return; if (typeof data === 'string') { if (o.S.waiting > 4 * JAM) return o.S.close(4005, 'slow'); o.S.send('>' + data); } else if (o.S.waiting < JAM) o.S.send(data); else return; this.handed += n;
    };
    S.send(`!{"k":"room","side":${side},"there":${!!other()}}`); other()?.S.send('!{"k":"came"}');
  }
  /** Signs of life: proxies close a line on which nothing happens. Whoever does not answer has gone. */
  beat() { const now = Date.now(); for (const r of [...this.rooms.values()]) for (const q of [...r]) if (q) { if (now - q.S.heard > SILENT || now - q.since > LONG) q.S.close(1001, 'over'); else q.S.ping(); } }
  close() { clearInterval(this.timer); for (const r of [...this.rooms.values()]) for (const q of [...r]) q?.S.close(1001, 'restart'); }
}
