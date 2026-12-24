/**
 * The rooms of the online race, for tools/serve.ts and the dev server: two browsers that know the same code find each other here. Whoever comes first gets seat 0. Then the server only hands on what one says to the other:
 * at first how they can reach each other without it (src/net/link.ts); where that does not work, the race itself. It looks into nothing of that, keeps nothing and forgets a room when the last one has left.
 * A third one waits in line and gets the first seat that is free. As long as somebody waits, a page that nobody looks at gives its seat up, and so does one that does not answer any more. Who is cut off in the middle of a race finds the seat free for a while.
 * What the server says itself begins with "!", what comes from the other browser with ">"; numbers are handed on as they are. A text that begins with "!" is meant for the server: who sits there, what the race is doing, whether anybody looks at the page.
 */
// @ts-nocheck – runs in Node, and the project does without the types of Node
import { createHash, randomBytes } from 'node:crypto';
import { accept } from './sockets.ts';
import { Match } from './match.ts';
import { CODE } from '../src/net/code.ts';
import { cleanName } from '../src/net/name.ts';

/** Longest message, rooms at the same time, open lines of one address, people who wait for one room. A line may send so many bytes and messages a second, for some seconds more than that. Signs of life; ms of silence after which somebody has gone; the longest that a line lasts. */
const MOST = 65536, ROOMS = 3000, FROM_ONE = 24, LINE = 8, BYTES = 96e3, TALK = 120, BURST = 4, BEAT = 25e3, SILENT = 70e3, LONG = 6 * 3600e3;
/** Bytes that may wait for somebody with a slow line; what is newer is left out. */
const JAM = 128e3;
const KEY = /^([0-9a-f]{16})?$/, STATES = ['lobby', 'go', 'race', 'over'];
/** Is this one on the road? */
const drives = p => p.state === 'race' || p.state === 'go';

export class Rooms {
  /** While somebody waits, ms: between two looks at the seats; how long nobody may look at a page, and at one with a race; how long a seat may take to answer, and during a race, where the two may talk without the server. Always: how long a seat is kept for somebody whose line was cut during a race. */
  static times = { look: 1000, away: 20e3, gone: 60e3, answer: 3000, racing: 15e3, held: 12e3 };
  /** code -> { code, seats: the two, held: who may have a seat back, line: who waits } */
  rooms = new Map(); /** rooms with somebody in line */ lines = new Set(); from = new Map(); salt = randomBytes(16); handed = 0; timers; /** people who look for an opponent */ match; /** servers that hand on what cannot go straight (turn.ts) */ turn;
  constructor(crowd = null, turn = null) { this.match = new Match(this, crowd); this.turn = turn; this.timers = [setInterval(() => this.beat(), BEAT), setInterval(() => { for (const r of [...this.lines]) this.look(r); }, Rooms.times.look)]; for (const t of this.timers) t.unref?.(); }
  /** Rooms with two people in them, and those of them in which somebody drives. */
  get pairs() { let n = 0; for (const r of this.rooms.values()) if (r.seats[0] && r.seats[1]) n++; return n; }
  get races() { let n = 0; for (const r of this.rooms.values()) if (r.seats[0] && r.seats[1] && r.seats.some(drives)) n++; return n; }

  /** One line more for this address: a number for it, '' = it has too many. The address itself is not kept, only this one-way number that means nothing after a restart. */
  lease(address) { const who = createHash('sha256').update(this.salt).update(address).digest('base64url').slice(0, 16), n = this.from.get(who) ?? 0; if (n >= FROM_ONE) return ''; this.from.set(who, n + 1); return who; }
  release(who) { const n = this.from.get(who) - 1; if (n > 0) this.from.set(who, n); else this.from.delete(who); }

  /** The event 'upgrade' of the server for our address: /api/race?room=CODE&key=…; the key is a random number of the page: with it somebody whose line was cut gets the old seat back, although the server may not have noticed yet that it is empty. &wait=1: the page can stand in line. &side=1: it would rather have the other seat, that is what the search has told it. /api/race?seek=1&key=… looks for an opponent. */
  enter(req, stream, head, address) {
    const S = accept(req, stream, head, MOST); if (!S) return; const q = new URL(req.url, 'http://x').searchParams, code = q.get('room') ?? '', key = q.get('key') ?? '', seeks = q.has('seek'); if (!(seeks || CODE.test(code)) || !KEY.test(key)) return S.close(4003, 'code');
    let room = seeks ? null : this.rooms.get(code); const mine = key && room ? [0, 1].findIndex(i => (room.seats[i] ?? room.held[i])?.key === key) : -1, free = i => !room.seats[i] && !room.held[i], full = room && mine < 0 && !free(0) && !free(1); if (!seeks && !room && this.rooms.size >= ROOMS) return S.close(4002, 'busy');
    if (full && (!q.has('wait') || room.line.length >= LINE)) return S.close(4001, 'full'); const who = this.lease(address); if (!who) return S.close(4002, 'busy'); if (seeks) return this.match.enter(S, q, key, who); if (!room) this.rooms.set(code, room = { code, seats: [null, null], held: [null, null], line: [] });
    const now = Date.now(), p = { S, key, who, room, side: -1, since: now, at: now, bytes: BYTES * BURST, talk: TALK * BURST, name: '', state: 'lobby', /** nobody looks at it since */ hid: 0, asked: 0, told: '' }; S.onclose = () => this.left(p); S.onmessage = data => this.heard(p, data);
    if (!full) { const like = q.get('side') === '1' ? 1 : 0; return this.sit(p, mine >= 0 ? mine : free(like) ? like : 1 - like); } const at = key ? room.line.findIndex(w => w.key === key) : -1, old = room.line[at]; if (old) { room.line[at] = p; old.S.close(4006, 'again'); } else room.line.push(p); this.lines.add(room); this.tell(room); this.look(room);
  }
  sit(p, side) {
    const r = p.room, old = r.seats[side], other = r.seats[1 - side], ice = this.turn?.servers; r.seats[side] = p; r.held[side] = null; p.side = side; p.asked = 0; p.told = ''; old?.S.close(4006, 'again');
    p.S.send('!' + JSON.stringify({ k: 'room', side, there: !!other, ...(ice ? { ice } : {}) })); other?.S.send('!{"k":"came"}'); this.tell(r);
  }
  /** His line is closed. Whoever waits longest gets the seat. */
  left(p) {
    this.release(p.who); const r = p.room, w = r.line.indexOf(p); if (w >= 0) { r.line.splice(w, 1); if (!r.line.length) this.lines.delete(r); return this.tell(r); } if (r.seats[p.side] !== p) return; r.seats[p.side] = null; r.seats[1 - p.side]?.S.send('!{"k":"gone"}');
    if (!drives(p) || !p.key || p.S.polite || p.bye) return this.free(r, p.side); r.held[p.side] = p; setTimeout(() => { if (r.held[p.side] !== p) return; r.held[p.side] = null; this.free(r, p.side); }, Rooms.times.held).unref?.();
  }
  /** Nobody has a right to this seat any more. */
  free(r, side) { const next = r.line.shift(); if (!r.line.length) this.lines.delete(r); if (next) this.sit(next, side); else if (![...r.seats, ...r.held].some(Boolean) && this.rooms.get(r.code) === r) this.rooms.delete(r.code); }
  heard(p, data) {
    const now = Date.now(), dt = (now - p.at) / 1000, n = data.length; p.at = now; p.bytes = Math.min(BYTES * BURST, p.bytes + dt * BYTES) - n; p.talk = Math.min(TALK * BURST, p.talk + dt * TALK) - 1; if (p.bytes < 0 || p.talk < 0) return p.S.close(4004, 'too much'); if (typeof data === 'string' && data[0] === '!') return this.about(p, data.slice(1));
    const o = p.side < 0 ? null : p.room.seats[1 - p.side]; if (!o) return; if (typeof data === 'string') { if (o.S.waiting > 4 * JAM) return o.S.close(4005, 'slow'); o.S.send('>' + data); } else if (o.S.waiting < JAM) o.S.send(data); else return; this.handed += n;
  }
  /** What a page tells about itself. Nobody else hears it, except those who wait for a seat. */
  about(p, text) { let o; try { o = JSON.parse(text); } catch { return; } if (o?.k !== 'me') return; p.name = cleanName(o.name); p.state = STATES.includes(o.at) ? o.at : 'lobby'; p.hid = o.seen === false ? p.hid || Date.now() : 0; if (p.room.line.length) { this.tell(p.room); this.look(p.room); } }

  // ---------------------------------------------------------------- the line in front of a room
  /** Who waits hears who is in there, the two inside hear how many wait. */
  tell(r) { const all = [0, 1].map(i => r.seats[i] ?? r.held[i]).filter(Boolean), names = all.map(s => s.name), racing = all.some(drives); r.line.forEach((w, ahead) => this.say(w, { k: 'full', names, racing, ahead })); for (const s of r.seats) if (s && (r.line.length || s.told)) this.say(s, { k: 'line', n: r.line.length }); }
  /** Only when it is something new. */
  say(p, o) { const t = '!' + JSON.stringify(o); if (t === p.told) return; p.told = t; p.S.send(t); }
  /** Somebody waits: is there a seat that nobody needs? */
  look(r) {
    const now = Date.now(), T = Rooms.times; for (const s of r.seats) {
      if (!s || !r.line.length) continue; if (s.hid && now - s.hid > (drives(s) ? T.gone : T.away)) s.S.close(4008, 'away'); else if (!s.asked) { s.asked = now; s.S.ping(); } else if (s.S.heard >= s.asked) { if (now - s.asked > T.answer) s.asked = 0; } else if (now - s.asked > (drives(s) ? T.racing : T.answer)) s.S.close(4008, 'away');
    }
  }
  /** A page says goodbye with a letter besides closing its line (POST /api/race?room=CODE&key=…): on some ways the server would hear of the end only much later. */
  bye(url) {
    const q = new URL(url, 'http://x').searchParams, key = q.get('key') ?? '', r = this.rooms.get(q.get('room') ?? ''); if (key.length !== 16) return; if (q.has('seek')) return this.match.bye(key); for (const p of r ? [...r.line, ...r.seats] : []) if (p?.key === key) { p.bye = true; p.S.close(1000, 'bye'); } r?.held.forEach((p, i) => { if (p?.key === key) { r.held[i] = null; this.free(r, i); } });
  }

  /** Signs of life: proxies close a line on which nothing happens. Whoever does not answer has gone. */
  beat() { const now = Date.now(); for (const p of this.all()) if (now - p.S.heard > SILENT || now - p.since > LONG) p.S.close(1001, 'over'); else p.S.ping(); }
  all() { return [...[...this.rooms.values()].flatMap(r => [...r.line, ...r.seats].filter(Boolean)), ...this.match.open]; }
  close() { this.timers.forEach(clearInterval); this.match.close(); for (const p of this.all()) p.S.close(1001, 'restart'); }
}
