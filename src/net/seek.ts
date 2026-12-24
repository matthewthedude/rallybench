/** Looks for somebody to race against: one line to the server (tools/match.ts), which brings two people together who are both looking and names a room for them. */
import { cleanCode } from './code.ts';
import { contactOf, type Contact } from './contact.ts';
import { goodbye, some } from './link.ts';
import { decent } from './rude.ts';

/** Somebody who drives the stage right now, for the map of the search: a number that stays the same for one visit and means nothing else, the place on the stage 0 … 1, seconds since the page was there. */
export interface Light { id: number; at: number; age: number }

export interface SeekView {
  /** off: no search · line: no connection yet, or it is gone and comes back · looking · found: there is somebody, both have to say yes · go: both have, the room is known */
  state: 'off' | 'line' | 'looking' | 'found' | 'go';
  /** seconds since the search has begun, it goes on when somebody was lost again; seconds left to say yes */
  time: number; left: number;
  /** how many have the game open, how many of them look for a race (this page is one of them), races that run now; 0 = not known yet */
  online: number; looking: number; races: number; lights: readonly Light[];
  /** the one who was found, and who of the two has said yes */
  name: string; me: boolean; he: boolean;
  /** which start number this page gets in the room, 0 = 84, 1 = 17: from "found" on, as soon as the server tells it. Missing = 84 is shown, and the room decides. */
  side?: number;
  /** contact between the cars in the race with him, from "found" on, as soon as the server tells it: what the two have chosen together, off when one of them wants none. Missing = not known. */
  contact?: Contact;
  /** what has happened last: lost = the one who was found did not want to, did not answer or has gone, the search goes on; silent = this page did not answer, the search has ended */
  news: '' | 'lost' | 'silent';
  /** the room of the two, as soon as state = go */
  room: string;
}
/** What the interface needs of it. */
export interface Seeker {
  readonly view: SeekView;
  /** contact = may the cars touch each other, if it were up to this player (contact.ts); nothing = as the last time. Called again during a search it changes name and choice. */
  start(name: string, contact?: Contact): void; /** I want to race the one who was found */ yes(): void; /** not him, or no search any more */ stop(): void;
}
/** ms between "go" and the way to the room: long enough to read who it is. */
export const MEET = 2600;

/** Beside the page of the game, like the rooms. ms until another try when the line was cut, the first time and at most. */
const PLACE = 'api/race', AGAIN = 800, SELDOM = 8000;

export class Seek implements Seeker {
  /** always the same object */ readonly view: SeekView;
  /** the room of the two is known and has been shown long enough; somebody was found */ onroom: (code: string, side: number, contact: Contact) => void = () => {}; onfound: () => void = () => {};
  private ws: WebSocket | null = null; private key = ''; private name = ''; private was = ''; /** what this player has chosen himself */ contact: Contact = 'auto'; private since = 0; private end = 0; private wait = AGAIN; private timer: ReturnType<typeof setTimeout> | undefined;

  constructor() {
    const s = this, now = () => performance.now(); addEventListener('pagehide', () => this.quit());
    this.view = { state: 'off', get time() { return s.since ? (now() - s.since) / 1000 : 0; }, get left() { return this.state === 'found' ? Math.max(0, (s.end - now()) / 1000) : 0; }, online: 0, looking: 0, races: 0, lights: [], name: '', me: false, he: false, news: '', room: '' };
  }
  /** was = the room that somebody comes from: the server would rather find somebody else than the one who has just been there. */
  start(name: string, contact: Contact = this.contact, was = '') { this.name = name; this.contact = contact; if (this.view.state !== 'off') { this.tells(); return; } this.key = some(); this.was = was; this.since = performance.now(); this.wait = AGAIN; const v = this.view; v.state = 'line'; v.news = ''; v.room = v.name = ''; v.contact = undefined; v.me = v.he = false; this.open(); }
  called(name: string) { this.name = name; if (this.view.state !== 'off') this.tells(); }
  private tells() { this.says({ k: 'me', name: this.name, contact: this.contact }); }
  yes() { const v = this.view; if (v.state !== 'found' || v.me) return; v.me = true; this.says({ k: 'yes' }); }
  stop() { if (this.view.state === 'off') return; this.quit(); this.view.news = ''; }
  /** The line is closed, the search is over. */
  private quit() { const v = this.view, w = this.ws; clearTimeout(this.timer); this.ws = null; if (v.state !== 'off' && v.state !== 'go') goodbye(`?seek=1&key=${this.key}`); w?.close(); v.state = 'off'; v.me = v.he = false; v.lights = []; this.since = 0; }
  private says(o: object) { if (this.ws?.readyState === 1) this.ws.send(JSON.stringify(o)); }

  private open() {
    const u = new URL(PLACE, location.href), v = this.view; u.protocol = u.protocol.replace('http', 'ws'); u.hash = ''; u.search = `?seek=1&key=${this.key}&waited=${Math.round(v.time)}${this.was && '&was=' + this.was}`; let ws: WebSocket; try { ws = new WebSocket(u); } catch { return this.later(); } this.ws = ws;
    ws.onopen = () => { if (ws === this.ws) this.tells(); }; ws.onmessage = e => { if (ws === this.ws && typeof e.data === 'string') this.hear(e.data); }; ws.onclose = () => { if (ws !== this.ws) return; this.ws = null; if (v.state === 'off' || v.state === 'go') return; v.state = 'line'; v.me = v.he = false; this.later(); };
  }
  private later() { clearTimeout(this.timer); this.timer = setTimeout(() => this.open(), this.wait); this.wait = Math.min(this.wait * 1.7, SELDOM); }

  private hear(text: string) {
    let o: any; try { o = JSON.parse(text.slice(1)); } catch { return; } const v = this.view, whole = (x: unknown) => (Number.isSafeInteger(x) && (x as number) > 0 ? x as number : 0); if (!o || typeof o !== 'object' || v.state === 'off' || v.state === 'go') return;
    if (o.k === 'seek') { this.wait = AGAIN; if (v.state === 'line') v.state = 'looking'; v.online = whole(o.online); v.looking = Math.max(1, whole(o.looking)); v.races = whole(o.races); if (Array.isArray(o.lights)) { const t = performance.now(); v.lights = o.lights.filter((q: unknown) => Array.isArray(q) && q.length === 3 && q.every(Number.isFinite)).map((q: number[]) => new Seen(q[0], q[1] / 1000, t - q[2] * 100)); } }
    else if (o.k === 'found') { v.state = 'found'; v.name = decent(o.name) || 'Driver'; v.side = o.side === 1 ? 1 : 0; v.contact = contactOf(o.contact); v.me = v.he = false; v.news = ''; this.end = performance.now() + Math.min(60e3, Number(o.ms) || 15e3); this.onfound(); }
    else if (o.k === 'he') v.he = true; else if (o.k === 'lost') { v.state = 'looking'; v.me = v.he = false; v.news = 'lost'; }
    else if (o.k === 'silent') { this.quit(); v.news = 'silent'; }
    else if (o.k === 'go' && cleanCode(o.room)) { v.me = v.he = true; v.room = cleanCode(o.room); v.contact = contactOf(o.contact); v.state = 'go'; const w = this.ws; this.ws = null; w?.close(); setTimeout(() => { if (v.state === 'go') this.onroom(v.room, v.side ?? 0, v.contact ?? 'auto'); }, MEET); }
  }
}
/** Its age grows by itself. */
class Seen implements Light { id: number; at: number; private t: number; constructor(id: number, at: number, t: number) { this.id = id; this.at = at; this.t = t; } get age() { return (performance.now() - this.t) / 1000; } }
