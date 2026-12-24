/**
 * Brings people together who look for an opponent (src/net/seek.ts): whoever has waited longest gets the next one who comes. Both have to say yes, then both get the code of a room, and everything goes on as with a friend (rooms.ts).
 * What somebody has chosen about contact between the cars never keeps two apart: there are too few people for that. It is put together (contact.ts), and both can still change it in the room.
 * Whoever does not answer is not looking any more; the other one is first in line again. Everything lies in memory and is forgotten when the line is closed.
 */
// @ts-nocheck – runs in Node, and the project does without the types of Node
import { CODE, newCode } from '../src/net/code.ts';
import { both, contactOf } from '../src/net/contact.ts';
import { decent } from '../src/net/rude.ts';

/** People at the same time, messages of one of them. */
const MANY = 500, TALK = 200;
const say = o => '!' + JSON.stringify(o);

export class Match {
  /** ms: time to say yes; how long two who have just raced each other are kept apart, in case that somebody else comes; how often the times are looked at; pauses between two notes about how many there are, when something has changed and when not; how long a line may last that does not tell a name */
  static times = { yes: 15e3, apart: 15e3, tick: 250, often: 300, seldom: 5000, nameless: 10e3 };
  /** who looks, in the order of the time they have waited; `mate` = the one who was found for them */
  list = []; /** all lines, also those that have not told a name yet or have found their room */ open = new Set(); rooms; crowd; timer; told = 0; changed = false;
  constructor(rooms, crowd = null) { this.rooms = rooms; this.crowd = crowd; this.timer = setInterval(() => this.tick(), Match.times.tick); this.timer.unref?.(); }
  /** How many look for somebody. */
  get n() { return this.list.length; }

  /** waited = seconds that somebody has waited before the line was cut; was = the room that somebody comes from. The search begins with the first message, which tells the name. */
  enter(S, q, key, who) {
    if (this.open.size >= MANY) { this.rooms.release(who); return S.close(4002, 'busy'); } const now = Date.now(), was = q.get('was') ?? '', waited = Math.min(3600, Math.max(0, Number(q.get('waited')) || 0)), p = { S, key, who, name: '', was: CODE.test(was) ? was : '', contact: 'auto', since: now - waited * 1000, at: now, mate: null, yes: false, until: 0, talk: 0 }; this.open.add(p);
    S.onclose = () => this.left(p); S.onmessage = data => this.heard(p, data); S.send(this.state());
  }
  heard(p, data) {
    if (typeof data !== 'string' || data.length > 500 || ++p.talk > TALK) return p.S.close(4004, 'too much'); let o; try { o = JSON.parse(data[0] === '!' ? data.slice(1) : data); } catch { return; }
    if (o?.k === 'me') { p.name = decent(o.name) || 'Driver'; p.contact = contactOf(o.contact); if (!this.list.includes(p) && !p.over) this.joins(p); } else if (o?.k === 'yes') this.yes(p);
  }
  joins(p) { const old = p.key && this.list.find(q => q.key === p.key); if (old) { p.since = Math.min(p.since, old.since); old.S.close(4006, 'again'); } let i = this.list.length; while (i > 0 && this.list[i - 1].since > p.since) i--; this.list.splice(i, 0, p); this.changed = true; this.pair(); }

  /** Two who have just come out of the same room would rather meet somebody else. */
  fits(a, b, now) { return !(a.was && a.was === b.was && now - Math.max(a.at, b.at) < Match.times.apart); }
  pair() {
    const now = Date.now(), L = this.list; for (let i = 0; i < L.length; i++) { const a = L[i]; if (a.mate) continue; const b = L.find((q, k) => k > i && !q.mate && this.fits(a, q, now)); if (!b) continue; for (const [p, q, side] of [[a, b, 0], [b, a, 1]]) { p.mate = q; p.yes = false; p.until = now + Match.times.yes; p.S.send(say({ k: 'found', name: q.name, side, contact: both(a.contact, b.contact), ms: Match.times.yes })); } }
  }
  yes(p) {
    const m = p.mate; if (!m || p.yes) return; p.yes = true; if (!m.yes) return m.S.send(say({ k: 'he' })); let room = newCode(); while (this.rooms.rooms.has(room)) room = newCode();
    for (const q of [p, m]) { q.mate = null; q.over = true; this.list.splice(this.list.indexOf(q), 1); q.S.send(say({ k: 'go', room, contact: both(p.contact, m.contact) })); setTimeout(() => q.S.close(1000, 'go'), 5000).unref?.(); } this.changed = true;
  }
  /** The one who was found does not want to, does not answer or has gone. */
  lost(p) { p.mate = null; p.yes = false; p.S.send(say({ k: 'lost' })); }
  left(p) { this.rooms.release(p.who); this.open.delete(p); const k = this.list.indexOf(p), m = p.mate; if (k < 0) return; this.list.splice(k, 1); p.mate = null; p.over = true; this.changed = true; if (m?.mate === p) { this.lost(m); this.pair(); } }
  bye(key) { for (const p of [...this.open]) if (p.key === key) p.S.close(1000, 'bye'); }

  tick() {
    const now = Date.now(), silent = this.list.filter(p => p.mate && !p.yes && now > p.until); for (const p of silent) if (silent.includes(p.mate)) p.mate = p.mate.mate = null; for (const p of silent) { p.S.send(say({ k: 'silent' })); p.S.close(4007, 'silent'); } for (const p of [...this.open]) if (!p.name && now - p.at > Match.times.nameless) p.S.close(4003, 'name');
    if (this.list.length > 1) this.pair(); if (this.list.length && now - this.told > (this.changed ? Match.times.often : Match.times.seldom)) { this.told = now; this.changed = false; const s = this.state(); for (const p of this.list) p.S.send(s); }
  }
  /** How many have the game open, how many of them look for somebody, races that run, and where everybody is who drives right now. */
  state() { return say({ k: 'seek', online: Math.max(this.crowd?.n ?? 0, this.list.length), looking: this.list.length, races: this.rooms.races, lights: this.crowd?.lights() ?? [] }); }
  close() { clearInterval(this.timer); }
}
