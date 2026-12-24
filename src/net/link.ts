/** The line between the two browsers of an online race.
 *
 * Both know the code of a room. The server (tools/rooms.ts) tells each of them that the other one is there and hands on what they say, so they can talk from the first moment. Meanwhile they look for a straight way with WebRTC; as soon as it is open everything goes from browser
 * to browser and the server hears next to nothing any more. When it does not open (some networks forbid it) or breaks, the way over the server is still there. It is also taken while it is clearly the quicker one: the straight way of some networks leads round half the world.
 * Two kinds of messages: rows of numbers of which only the newest counts, they may get lost; and `sure` ones that all arrive, in order, once, also when the way changes in the middle: they carry a number, and the sender keeps them until the other side has said how far it has got. */
import type { Line } from '../game/race.ts';
import { cleanName } from './name.ts';

/** Beside the page of the game, like api/scores. */
const PLACE = 'api/race';
/** Tells each browser under which address it is seen from outside; nothing else goes there. */
const ICE: RTCIceServer[] = [{ urls: 'stun:stun.cloudflare.com:3478' }];
/** Longest row of numbers, bytes; longest text; bytes that may wait before a row is left out rather than sent late. */
const ROW = 4096, LONG = 60000, JAM = 48e3;
/** ms: first pause before the server is asked again, and the longest one; how long a straight way may be interrupted; until the next try to open one, and how many there are; until somebody whose line is dead has gone; until sure messages are confirmed; between two notes about loading. */
const AGAIN = 800, SELDOM = 8000, BROKEN = 2500, RETRY = 4000, TRIES = 3, PATIENCE = 8000, RECEIPT = 400, OFTEN = 180;
/** Both ways are measured all the time: ms between two questions, answers that count, ms that a choice lasts. */
const ASK = 600, MANY = 5, STAYS = 3000;

/** opening: no answer yet · alone: nobody else in the room · linked: the other one is there · full: two are there already · off: no connection to the server, it tries again */
export type LinkState = 'opening' | 'alone' | 'linked' | 'full' | 'off';
export interface Listener {
  state(s: LinkState): void;
  /** the two can talk; side 0 = this one was there first */
  linked(line: Line, side: number): void; gone(): void; heard(m: Float32Array): void; told(o: unknown): void;
}
const some = () => [...crypto.getRandomValues(new Uint8Array(8))].map(b => b.toString(16).padStart(2, '0')).join('');

export class Link implements Line {
  state: LinkState = 'opening'; /** 0 = this one was there first; stays as long as the other one is the same */ side = 0; readonly code: string;
  private ws: WebSocket | null = null; private seat = 0; private to: Listener | null = null; private over = false; private wait = AGAIN; private timer: ReturnType<typeof setTimeout> | undefined;
  /** this visit, for the other one; the same for the server alone: it gives the seat back after an interruption. A page that is loaded again is somebody new. */
  private me = some(); private key = some(); private peer = ''; private patience: ReturnType<typeof setTimeout> | undefined;
  private pc: RTCPeerConnection | null = null; private quick: RTCDataChannel | null = null; private firm: RTCDataChannel | null = null; private early: RTCIceCandidateInit[] = []; private broken: ReturnType<typeof setTimeout> | undefined; private retry: ReturnType<typeof setTimeout> | undefined; private tries = 0;
  /** sure messages: the next number; those that the other side has not confirmed; the number that is expected; what came too early; what came before anybody listened */
  private out = 1; private kept: { n: number; text: string }[] = []; private next = 1; private ahead = new Map<number, unknown>(); private inbox: unknown[] = []; private receipt: ReturnType<typeof setTimeout> | undefined;

  /** round trips of the last questions, ms: straight, over the server; the words go over the server although there is a straight way; when that was decided */
  private trips: [number[], number[]] = [[], []]; private around = false; private chosen = 0; private asks: ReturnType<typeof setInterval> | undefined;

  /** How far the page of the other one is with loading, 0 … 1, and his name: known before the race itself can talk. */
  far = 0; who = ''; private own = { p: 0, q: '' }; private noted = 0;

  constructor(code: string) { this.code = code; this.open(); addEventListener('pagehide', this.bye); }
  /** Whoever wants to hear. What has come before that is told now. */
  listen(to: Listener) { this.to = to; to.state(this.state); if (this.peer) { to.linked(this, this.side); for (const o of this.inbox.splice(0)) to.told(o); } }
  /** There is a straight way. */
  private get straight() { return this.quick?.readyState === 'open' && this.firm?.readyState === 'open'; }
  /** It is the one that is taken. */
  get direct() { return this.straight && !(this.around && this.ws?.readyState === 1); }

  // ---------------------------------------------------------------- the server
  private open() {
    if (this.over) return; const u = new URL(PLACE, location.href); u.protocol = u.protocol.replace('http', 'ws'); u.search = `?room=${this.code}&key=${this.key}`; u.hash = ''; let ws: WebSocket; try { ws = new WebSocket(u); } catch { this.later(); return; } this.ws = ws; ws.binaryType = 'arraybuffer';
    ws.onmessage = e => { if (ws !== this.ws) return; if (typeof e.data !== 'string') { this.row(e.data); return; } const o = read(e.data.slice(1)); if (!o) return; if (e.data[0] === '!') this.server(o); else this.hand(o); };
    ws.onclose = e => { if (ws !== this.ws) return; this.ws = null; const full = e.code === 4001; if (this.peer) this.waits(); else this.set(full ? 'full' : 'off'); this.later(full ? 4000 : undefined); };
  }
  private later(ms = this.wait) { if (this.over) return; clearTimeout(this.timer); this.timer = setTimeout(() => this.open(), ms); this.wait = Math.min(this.wait * 1.7, SELDOM); }
  private server(o: any) {
    if (o.k === 'room') { this.wait = AGAIN; this.seat = o.side ? 1 : 0; if (!this.peer) this.side = this.seat; if (o.there) this.say({ h: this.me }); else if (this.peer) this.waits(); else this.set('alone'); }
    else if (o.k === 'came') this.say({ h: this.me }); else if (o.k === 'gone' && this.peer) this.waits();
  }
  /** Over the server, whatever the straight way does. */
  private say(o: object) { if (this.ws?.readyState === 1) this.ws.send(JSON.stringify(o)); }
  private set(s: LinkState) { if (s === this.state) return; this.state = s; this.to?.state(s); }

  // ---------------------------------------------------------------- the other browser
  private hand(o: any) {
    if (typeof o.h === 'string') this.met(o.h.slice(0, 16)); else if (!this.peer) return; else if (o.s) this.describe(o.s).catch(e => console.warn('race:', String(e))); else if (o.w) { if (this.pc) this.fell(false); }
    else if (typeof o.t === 'number') this.say({ u: o.t }); else if (typeof o.u === 'number') this.took(1, o.u);
    else if (o.c) { const c = o.c as RTCIceCandidateInit; if (this.pc?.remoteDescription) this.pc.addIceCandidate(c).catch(() => {}); else if (this.early.length < 50) this.early.push(c); } else this.common(o);
  }
  /** What can come on both ways. */
  private common(o: any) { if (Array.isArray(o.m)) this.arrived(o.m); else if (typeof o.a === 'number') while (this.kept.length && this.kept[0].n <= o.a) this.kept.shift(); else if (typeof o.p === 'number') { this.far = Math.min(1, Math.max(0, o.p || 0)); this.who = cleanName(o.q); } else if (o.b) { this.lost(); this.set(this.ws?.readyState === 1 ? 'alone' : 'off'); } }
  private met(id: string) {
    clearTimeout(this.patience); this.patience = undefined; if (id === this.peer) { if (!this.straight) this.repeat(); return; }                                   // the same visit, only a line was gone
    if (this.peer) this.lost(); this.peer = id; this.side = this.seat; this.out = this.next = 1; this.kept.length = this.inbox.length = this.early.length = this.tries = 0; this.ahead.clear(); this.far = 0; this.who = ''; this.trips[1].length = 0; clearInterval(this.asks); this.asks = setInterval(() => this.ask(), ASK); this.note(); this.call(); this.set('linked'); this.to?.linked(this, this.side);
  }
  /** His line is dead or our own one. Perhaps he comes back in a moment. */
  private waits() { if (this.straight) return; this.patience ??= setTimeout(() => { this.patience = undefined; if (this.straight) return; this.lost(); this.set(this.ws?.readyState === 1 ? 'alone' : 'off'); }, PATIENCE); }
  private lost() { clearInterval(this.asks); clearTimeout(this.patience); clearTimeout(this.retry); this.patience = undefined; this.drop(); if (!this.peer) return; this.peer = ''; this.to?.gone(); }

  /** Look for the straight way: side 0 makes an offer, the other one answers. */
  private call() {
    if (this.side || this.tries >= TRIES || typeof RTCPeerConnection === 'undefined') return; this.tries++; const pc = this.way();
    pc.createOffer().then(o => pc.setLocalDescription(o)).then(() => { if (pc === this.pc) this.say({ s: pc.localDescription }); }).catch(e => console.warn('race:', String(e)));
  }
  private way() {
    this.drop(); const pc = this.pc = new RTCPeerConnection({ iceServers: ICE }), both = { negotiated: true } as const, q = this.quick = pc.createDataChannel('quick', { ...both, id: 0, ordered: false, maxRetransmits: 0 }), f = this.firm = pc.createDataChannel('firm', { ...both, id: 1 }), open = () => { if (pc !== this.pc || !this.straight) return; clearTimeout(this.patience); this.patience = undefined; this.repeat(); };
    q.binaryType = 'arraybuffer'; q.onmessage = e => { if (pc === this.pc && e.data instanceof ArrayBuffer) this.row(e.data); }; f.onmessage = e => { const o = pc === this.pc && typeof e.data === 'string' && e.data.length <= LONG && read(e.data); if (!o) return; if (typeof o.t === 'number') { if (f.readyState === 'open') f.send(JSON.stringify({ u: o.t })); } else if (typeof o.u === 'number') this.took(0, o.u); else this.common(o); };
    q.onopen = f.onopen = open; q.onclose = f.onclose = () => { if (pc === this.pc) this.fell(true); }; pc.onicecandidate = e => { if (e.candidate && pc === this.pc) this.say({ c: e.candidate.toJSON() }); };
    pc.onconnectionstatechange = () => { if (pc !== this.pc) return; clearTimeout(this.broken); if (pc.connectionState === 'failed') this.fell(true); else if (pc.connectionState === 'disconnected') this.broken = setTimeout(() => { if (pc === this.pc) this.fell(true); }, BROKEN); }; return pc;
  }
  private async describe(s: RTCSessionDescriptionInit) {
    if ((s.type !== 'offer' && s.type !== 'answer') || typeof s.sdp !== 'string' || typeof RTCPeerConnection === 'undefined') return; const pc = s.type === 'offer' ? this.way() : this.pc; if (!pc) return; await pc.setRemoteDescription({ type: s.type, sdp: s.sdp }); if (pc !== this.pc) return;
    for (const c of this.early.splice(0)) pc.addIceCandidate(c).catch(() => {}); if (s.type === 'offer') { await pc.setLocalDescription(await pc.createAnswer()); if (pc === this.pc) this.say({ s: pc.localDescription }); }
  }
  /** The straight way is broken or cannot be found: over the server again, if that still knows both. Later another try. */
  private fell(tell: boolean) { this.drop(); if (tell) this.say({ w: 1 }); if (this.ws?.readyState === 1) this.repeat(); else this.waits(); clearTimeout(this.retry); this.retry = setTimeout(() => { if (this.peer) this.call(); }, RETRY); }
  private drop() { clearTimeout(this.broken); this.trips[0].length = 0; this.around = false; const pc = this.pc, q = this.quick, f = this.firm; this.pc = this.quick = this.firm = null; for (const c of [q, f]) if (c) { c.onopen = c.onclose = c.onmessage = null; c.close(); } if (pc) { pc.onicecandidate = pc.onconnectionstatechange = null; pc.close(); } }

  // ---------------------------------------------------------------- the quicker way
  private ask() { const t = Math.round(performance.now()); this.say({ t }); if (this.straight) try { this.firm!.send(JSON.stringify({ t })); } catch { /* it closes just now */ } }
  /** A question has come back. The straight way is left only for one that is clearly quicker, and taken again as soon as it is nearly as good. */
  private took(way: 0 | 1, t: number) {
    const now = performance.now(), a = this.trips[way]; a.push(now - t); if (a.length > MANY) a.shift(); if (!this.straight || now - this.chosen < STAYS || this.trips.some(q => q.length < 3)) return;
    const [here, there] = this.trips.map(q => [...q].sort((x, y) => x - y)[q.length >> 1]), gain = here - there, over = this.around ? gain > Math.max(8, .08 * here) : gain > Math.max(20, .2 * here); if (over !== this.around) { this.around = over; this.chosen = now; }
  }

  // ---------------------------------------------------------------- messages
  fast(m: Float32Array) { const q = this.quick, w = this.ws; if (this.direct) { if (q!.bufferedAmount < JAM) try { q!.send(m as Float32Array<ArrayBuffer>); } catch { /* it closes just now */ } } else if (w?.readyState === 1 && w.bufferedAmount < JAM) w.send(m as Float32Array<ArrayBuffer>); }
  sure(m: object) { if (!this.peer) return; const n = this.out++, text = JSON.stringify({ m: [n, m] }); this.kept.push({ n, text }); if (this.kept.length > 2000) this.kept.shift(); this.post(text); }
  /** The own page: how far it is with loading, 0 … 1, and who drives. */
  loads(p: number, q: string) { const o = this.own, end = p >= 1 && o.p < 1, t = performance.now(); if (p === o.p && q === o.q) return; o.p = p; o.q = q; if (end || t - this.noted > OFTEN) { this.noted = t; this.note(); } }
  private note() { if (this.peer) this.post(JSON.stringify({ p: Math.round(this.own.p * 1e3) / 1e3, q: this.own.q })); }
  private post(text: string) { try { if (this.direct) this.firm!.send(text); else if (this.ws?.readyState === 1) this.ws.send(text); } catch { /* it is kept and sent again */ } }
  private repeat() { for (const q of this.kept) this.post(q.text); }
  private row(b: ArrayBuffer) { if (this.peer && b.byteLength > 0 && b.byteLength <= ROW && b.byteLength % 4 === 0) this.to?.heard(new Float32Array(b)); }
  private arrived(m: unknown[]) {
    const n = m[0]; if (typeof n !== 'number') return; if (n >= this.next && n < this.next + 3000) this.ahead.set(n, m[1]); while (this.ahead.has(this.next)) { const o = this.ahead.get(this.next); this.ahead.delete(this.next++); if (this.to) this.to.told(o); else if (this.inbox.length < 500) this.inbox.push(o); }
    this.receipt ??= setTimeout(() => { this.receipt = undefined; this.post(JSON.stringify({ a: this.next - 1 })); }, RECEIPT);
  }
  private bye = () => { this.dispose(); };
  /** The page goes away, or the player leaves. The other one is told. */
  dispose() { if (this.over) return; if (this.peer) { if (this.straight) this.firm!.send('{"b":1}'); this.say({ b: 1 }); } this.over = true; clearInterval(this.asks); clearTimeout(this.timer); clearTimeout(this.patience); clearTimeout(this.retry); removeEventListener('pagehide', this.bye); const w = this.ws; this.ws = null; w?.close(); const pc = this.pc; if (this.straight) { this.pc = this.quick = this.firm = null; setTimeout(() => pc?.close(), 300); } else this.drop(); }
}
/** A text of the other side; null = nothing that could be meant. */
function read(s: string): any { try { const o = JSON.parse(s); return o && typeof o === 'object' ? o : null; } catch { return null; } }
