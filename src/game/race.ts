/** An online race for two: who is there, the common start, what the two computers tell each other during the drive, when the cars can touch, who has won.
 *
 * Nobody drives on a server. Each computer drives the car of its own player as in the solo game and tells the other one about it (rival.ts). The connection is somebody else's business (net/link.ts, in the tests a bad line inside of one program).
 * No DOM in here. The race has one clock: that of the player who has opened the room. It begins with the countdown, for both at the same moment, and `Game` makes as many steps of the physics as this clock asks for. */
import type { CarEvent, CarEventType, RunResult } from '../types.ts';
import { PARTS, type DamageNow } from '../damage/types.ts';
import { contactOf, type Contact } from '../net/contact.ts';
import { cleanName } from '../net/name.ts';
import { decent } from '../net/rude.ts';
import { Copied, Telling, type Changes } from '../damage/copy.ts';
import { copyBody, depth, newBody, overlap } from '../physics/meet.ts';
import { CAR } from '../physics/params.ts';
import { newCarState } from '../physics/state.ts';
import { DT } from '../physics/params.ts';
import { clamp, sst } from './mat.ts';
import { MENU, ROOM } from './cameras.ts';
import { Clock, PING, PONG } from './clock.ts';
import { FLAG, H, Past, pose, Rival, sound, wordSize } from './rival.ts';
import { fingerprint } from './record.ts';
import { FINISH, START } from './stage.ts';
import { Tape } from './tape.ts';
import type { Game, Mate } from './game.ts';

/** The connection to the other player. */
export interface Line {
  /** Numbers that may get lost or overtake each other. */
  fast(m: Float32Array): void;
  /** What must arrive, in order. */
  sure(m: object): void;
  /** straight from browser to browser, or over the server */
  readonly direct: boolean;
}

/** Metres from the middle of the road to the middle of the car at the start; steps of the countdown; ms from the word "go" to the beginning of the countdown, besides the way to the other computer. */
const LANE = 1.65, WAIT = Math.round(5 / DT), LEAD = 350;
/** Can the cars touch each other? That is agreed before the start and stays until the finish, whatever the line does. Both can choose; as long as nobody has, the connection decides: three out of four round trips, ms, and so much more when the words go over the server, where they wait for each other.
 * Good enough to say yes, bad enough to say no, ms that it has to be like that before anything changes, answers that the first yes and the first no need: a page that has just been loaded is slow itself for a moment. How it was found: docs/race.md. */
const FIT = { on: 400, off: 480, served: 60, calm: 3000, yes: 8, no: 18 };
/** What a contact has to stand when the line is late. A car that is known to be older than so many steps does not hit any more, it only pushes softly; neither does one that new words have put so many metres deeper into the own car than it was, or that is deeper in it than in the step before by more than any speed can do (one has fallen over the other); until they are out of each other again. */
const STALE = Math.round(.4 / DT), SPRUNG = .06, LEAP = .2, OUT = .02;
/** ms without a word after which nobody touches him any more, after which he fades, after which he is lost. */
const QUIET = 800, FADE = 1000, LOST = 12000;
/** Goes up when two pages could not understand each other any more. */
const TALK = 2;
/** Steps after a reset in which the car cannot be touched, and longer while it still stands in the other one. */
const LOOSE = 2 / DT;
/** Seconds until the race of two who do not know each other starts by itself. */
const BY_ITSELF = 10;
/** Words about the car a second: straight, over the server. */
const WORDS = 60, SERVED = 20;
/** Metres between two times that are kept to tell the gap; seconds that the clock may be behind before the race makes them up at once. */
const EVERY = 4, LATE = .25;
/** What only the computer of the car itself knows; see `news`. */
const TOLD: CarEventType[] = ['hit', 'scrape', 'crunch', 'shatter', 'torn'];

const HERE = newBody(), THERE = newBody();

/** What the interface shows of the opponent, the same object all the time. */
export interface RaceView {
  /** nobody there, he loads the game, he is here; his name and whether he wants to start; ms of a round trip; straight or over the server */
  there: 'nobody' | 'loading' | 'here'; name: string; ready: boolean; ping: number; direct: boolean;
  /** the own wish to start; the two pages do not fit each other */
  me: boolean; other: boolean;
  /** after a race: he does not want another one; seconds until a race of two strangers starts by itself, 0 = it waits for both */
  no: boolean; starts: number;
  /** seconds with all penalties, + = he is ahead; his penalties; his place on the stage 0 … 1 */
  gap: number | null; fines: number; progress: number;
  /** may the cars touch each other: what is chosen for this room, what that comes to for the coming race or the one that runs, who has chosen it by hand ('' = nobody, the game decides), and whether the connection is good enough for it */
  choice: Contact; touch: boolean; touchBy: '' | 'me' | 'he'; fit: boolean;
  /** the cars can touch each other right now · no word from him at the moment */
  hits: boolean; silent: boolean;
  /** his time card, as soon as he is behind the finish */
  result: Done | null; /** he has gone during the race */ left: boolean;
  /** the one who has driven in the last race: gap, result and left are about him. Somebody else may have come into the room since then, and `name` is that one. */
  rival: string;
}
export interface Done { time: number; penalties: number; splits: number[]; topSpeed: number }

export class Race implements Mate {
  /** lobby · go: the start is agreed · race · over: the own car is behind the finish */
  state: 'lobby' | 'go' | 'race' | 'over' = 'lobby'; readonly game: Game; readonly rival: Rival; readonly clock = new Clock();
  /** his dents, the sound of his blows since the last picture is in rival.events */
  readonly damage: DamageNow; readonly view: RaceView = { there: 'nobody', name: '', ready: false, ping: 0, direct: false, me: false, other: false, no: false, starts: 0, choice: 'auto', touch: true, touchBy: '', fit: true, gap: null, fines: 0, progress: 0, hits: false, silent: false, result: null, left: false, rival: '' };
  /** how clearly he may be seen, 0 … 1; no word from him for so long that nobody should hear him either */
  seen = 0; quiet = true;
  /** 0 = has opened the room: his clock and his judgement count */
  side = 0; name = '';
  /** the server has brought the two together: their first race starts by itself. eyes: does anybody look at this page? */ random = false; eyes = () => true; private first = true; private soon = 0; /** the own wish to wait, not to race again; does he wait for nothing? */ private hold = false; private declined = false; private will = true;
  private line: Line | null = null; private now: () => number; private copy = new Copied(); private telling = new Telling(); private past = new Past(); private size: number; private buf: Float32Array; private board: number;
  private n = 0; private t0 = 0; /** the cars can touch each other in this race: never changes until the finish · they can right now · but without a blow */ private contact = true; private armed = false; private soft = false; private deep = 0; /** the connection has been judged; since when it says something else than `fit` */ private known = false; private doubt = 0; private way = false; private jumps = 0; private looseTo = 0; private loose = false; private heardAt = -1e9; private saidAt = -1e9; private newsAt = -1e9; private keys = ''; private last = 0;
  /** his drive so far, picture by picture with the tape of the own car */ readonly tape = new Tape(); private taped = newCarState(); private cuts = 0; private pending: CarEvent[] = []; private mine: CarEvent[] = []; private posts = 0; private own = new Float32Array(420); private his = new Float32Array(420); private ownK = 0; private hisK = 0; private evAt = 0;

  constructor(game: Game, now: () => number = () => performance.now()) { this.game = game; this.now = now; this.rival = new Rival(game.track); this.damage = { state: this.copy, t: 0 }; this.size = wordSize(game.body, game.driver); this.buf = new Float32Array(this.size); this.board = fingerprint(game.track) * 100 + TALK; game.mate = this; }

  // ---------------------------------------------------------------- the room
  /** Somebody has come (his game may still load) or gone. */
  arrives() { const v = this.view; if (v.there === 'nobody') v.there = 'loading'; }
  /** The two computers can talk now. side: 0 = this one has opened the room. */
  linked(line: Line, side: number) { this.first = this.will = true; this.hold = this.declined = false; this.line = line; this.side = side; this.clock.clear(); this.known = false; this.view.fit = true; this.view.direct = this.way = line.direct; if (this.on) this.copy.clear(); this.hello(); if (!this.side) this.tells(); else if (this.view.touchBy === 'me') line.sure({ k: 'touch', c: this.view.choice }); }
  leaves() { const v = this.view; if (this.state === 'race' || this.state === 'go' || (this.state === 'over' && !v.result)) v.left = true; if (this.state === 'go') this.state = 'lobby'; this.line = null; this.clock.clear(); v.there = 'nobody'; v.ready = v.no = v.other = false; v.starts = this.soon = 0; if (v.touchBy === 'he') this.settle('auto', '', true); }
  /** The player wants to start, or not yet. */
  ready(on: boolean) { if (this.state === 'race' || this.state === 'go') return; this.view.me = on; this.hold = !on; if (on) this.declined = false; this.hello(); this.go(); }
  /** No other race with this one. */
  decline() { if (this.state === 'race' || this.state === 'go') return; this.view.me = false; this.hold = this.declined = true; this.hello(); }
  called(name: string) { this.name = name; this.hello(); }
  /** Somebody looks at this page now, or nobody any more. */
  looked() { this.hello(); }
  /** Into another room: the last opponent is forgotten, and what was chosen there. */
  alone(c: Contact = 'auto', by: RaceView['touchBy'] = c === 'auto' ? '' : 'me') { const v = this.view, G = this.game; this.leaves(); this.state = 'lobby'; this.n = this.side = 0; v.name = v.rival = ''; v.me = v.left = false; v.result = v.gap = null; v.fines = v.progress = 0; this.seen = 0; this.parked = false; this.copy.clear(); this.settle(c, by, true); if (G.phase !== 'menu') G.toMenu(); }
  /** Back to the room, the other one may still drive. */
  lobby() { this.state = 'lobby'; this.view.me = false; this.game.toMenu(); this.hello(); }
  /** In the room his car stands beside the own one as soon as he is here. */
  private parked = false;
  private park() { const R = this.rival, o = R.driver.out; this.parked = true; this.copy.clear(); R.place(MENU.s - ROOM.behind, ROOM.d - ROOM.left, 0); R.flags = FLAG.computer; o.clutch = o.brake = 1; o.throttle = o.handbrake = 0; o.steer = MENU.steer * CAR.steerMax; }
  private hello() { this.line?.sure({ k: 'hi', name: this.name, board: this.board, ready: this.view.me, at: this.state, n: this.n, no: this.declined, will: !this.hold && this.eyes(), touch: this.coming }); }
  /** Two who do not know each other need not agree on anything: when both are there and look at it, their race starts. */
  private wait(dt: number) { const v = this.view; if (!this.random || !this.first || this.state !== 'lobby' || v.there !== 'here' || v.other || this.hold || !this.will || !this.eyes()) { v.starts = this.soon = 0; return; } this.soon += dt; v.starts = Math.max(.01, BY_ITSELF - this.soon); if (this.soon >= BY_ITSELF && !v.me) this.ready(true); }
  /** The connection was gone for so long that both had given each other up, and now he is back in the same race: he hears again what he may have missed. */
  private again() { this.telling.clear(); this.posts = this.mine.length = 0; if (this.done) this.line?.sure(this.done); }
  /** Both want to start: who has opened the room names the moment. */
  private go() { const v = this.view; if (this.side || !this.line || !v.me || !v.ready || v.other || this.clock.rtt === Infinity || !this.known) return; const t0 = this.now() + LEAD + this.clock.rtt, touch = this.coming; this.line.sure({ k: 'go', n: this.n + 1, t0, touch }); this.begins(this.n + 1, t0, touch); }
  private begins(n: number, t0: number, touch: boolean) { this.n = n; this.t0 = t0; this.contact = touch; this.state = 'go'; const v = this.view; v.me = v.ready = v.left = v.no = this.hold = this.declined = false; v.starts = this.soon = 0; }

  /** Metres to the right of the middle; every race they change sides. */
  private laneOf(side: number) { return (side + this.n) & 1 ? -LANE : LANE; }
  get lane() { return this.laneOf(this.side); }
  /** The moment of the race on the own clock. */
  private get start() { return this.side ? this.t0 - this.clock.offset : this.t0; }

  // ---------------------------------------------------------------- once per picture, instead of game.update
  update(dt: number) {
    const t = this.now(), G = this.game, R = this.rival, v = this.view, E = R.events; this.last = t; this.ping(t); E.length = 0; if (this.state === 'go' && t >= this.start) this.off(); if (!this.side && v.me) this.go(); this.wait(dt); this.measure(t); if (!this.on && !this.parked && v.there === 'here') this.park();
    if (this.live) { const far = (t - this.start) / 1000 - G.time - dt; if (far > LATE) { G.skip(far); E.length = 0; } else dt = Math.max(0, dt + clamp(far * .08, -.15 * dt, .15 * dt)); }
    G.update(dt); this.damage.t = G.damage.t; if (this.live) { E.push(...this.pending.splice(0)); for (const e of E) this.tape.events.push({ t: this.tape.seconds, e }); for (const e of G.events) if (TOLD.includes(e.type)) this.mine.push(e); this.gap(); }
    if (this.on) { this.say(t); if (!v.left) this.news(t); } this.look(t, dt); v.ping = this.clock.rtt === Infinity ? 0 : this.clock.rtt; v.direct = this.line?.direct ?? false; v.touch = this.agreed; v.hits = this.on && this.contact && !v.silent;
  }
  /** The page cannot be seen, so no picture asks for an update, but a word has arrived: the race goes on. */
  wake() { const t = this.now(); if (t - this.last > 60) this.update(Math.min((t - this.last) / 1000, .1)); }
  /** Is there a race that the own car takes part in, on the stage or behind the finish? `live`: and not a replay of it. */
  get on() { return this.state === 'race' || this.state === 'over'; }
  get live() { return this.on && this.game.phase !== 'replay'; }

  /** The clock of the race begins. */
  private off() {
    this.state = 'race'; this.parked = false; this.telling.clear(); this.copy.clear(); this.past.clear(); this.tape.clear(); this.armed = this.soft = this.loose = false; this.jumps = 0; this.looseTo = 0; this.heardAt = this.now(); this.pending.length = this.mine.length = 0; this.done = null; this.posts = 0; this.ownK = this.hisK = 0; const v = this.view; v.gap = null; v.fines = 0; v.progress = 0; v.result = null; v.rival = v.name; this.first = false;
    this.rival.place(START, this.laneOf(1 - this.side), WAIT); this.cuts = this.rival.cuts; this.game.race();
  }

  // ---------------------------------------------------------------- the steps of the physics (Mate)
  begin(tick: number) {
    if (!this.on) return; const R = this.rival, own = this.game.body, was = this.armed ? depth(own, R.body) : 0; this.past.gentle = this.soft; R.begin(tick, this.past, own.body);
    // who was put back on the road can be touched again after two seconds, but not while one car stands in the other
    this.loose = tick < this.looseTo || (this.loose && overlap(own, R.body)); if (!this.contact || this.loose || R.heard < 0 || R.flags & FLAG.loose || this.last - this.heardAt > QUIET) { this.armed = this.soft = false; return; } if (!this.armed) { this.armed = true; this.soft = overlap(own, R.body); this.deep = 0; return; }
    // only what somebody has driven can hit: not a car that new words have put into the own one, nor one of which nobody knows what it does by now, nor one that stands in the own one when it is heard again
    const deep = depth(own, R.body); if (tick - R.heard > STALE || deep > was + SPRUNG || deep > this.deep + LEAP) this.soft = true; else if (deep < OUT) this.soft = false; this.deep = deep;
  }
  before() {
    const q = this.game.body.body; if (!this.armed) { q.other = null; return; } const b = this.rival.body, o = this.ahead, u = b.body.drift; copyBody(b, o); if (Math.abs(u[0]) + Math.abs(u[1]) < .2) { o.vel[0] += u[0]; o.vel[1] += u[1]; } o.gentle = this.soft; q.other = o;
  }
  private ahead = newBody();
  after(tick: number, last: boolean) { if (!this.on) { if (this.parked) this.rival.follow(tick, null, last); return; } const q = this.game.body.body; if (this.armed) this.past.put(tick, q.self); q.self.gentle = this.soft; this.rival.follow(tick, this.armed ? q.self : null, last); }
  show(k: number, dt: number) { if (!this.on) { if (this.parked) this.rival.show(k, dt); return; } this.rival.show(k, dt); if (this.armed) this.rival.apart(this.game.car); }
  stamp() { if (!this.on) return; const R = this.rival, T = this.tape; if (R.cuts !== this.cuts) { this.cuts = R.cuts; T.jump(); } R.stamp(this.taped); T.add(this.taped); }
  play(t: number, was: number) { const T = this.tape, E = T.events, R = this.rival; if (!T.n) return; T.at(t, R.car); if (this.contact) R.apart(this.game.car, true); if (t < was || t > was + .1) { for (this.evAt = 0; this.evAt < E.length && E[this.evAt].t <= t;) this.evAt++; return; } while (this.evAt < E.length && E[this.evAt].t <= t) R.events.push(E[this.evAt++].e); }
  moved() { this.jumps++; if (this.state === 'race' && this.game.time > 0) this.looseTo = this.game.time / DT + LOOSE; }
  finished(r: RunResult) { this.state = 'over'; this.done = { k: 'done', n: this.n, time: r.time, penalties: r.penalties, splits: r.splits, topSpeed: r.topSpeed }; this.line?.sure(this.done); }
  /** the own time card, as he gets it */
  private done: object | null = null;

  // ---------------------------------------------------------------- may the cars touch each other? Side 0 holds what counts, the last word wins
  /** What is chosen comes to this in the next race; for the interface: in the one that runs, as long as there is one. */
  private get coming() { const v = this.view; return v.choice === 'auto' ? v.fit : v.choice === 'on'; }
  private get agreed() { return this.state === 'go' || this.state === 'race' ? this.contact : this.coming; }
  /** The player chooses. */
  choose(c: Contact) { if (this.state === 'go' || this.state === 'race') return; this.settle(c, c === 'auto' ? '' : 'me', this.view.fit); if (this.side) this.line?.sure({ k: 'touch', c }); else this.tells(); }
  private tells() { const v = this.view; this.line?.sure({ k: 'touch', c: v.choice, by: v.touchBy === '' ? -1 : v.touchBy === 'me' ? 0 : 1, fit: v.fit }); }
  /** Nobody starts with something that he has not agreed to: when it is something else now, both say again whether they are ready. */
  private settle(c: Contact, by: RaceView['touchBy'], fit: boolean) { const v = this.view, was = this.coming; v.choice = c; v.touchBy = by; v.fit = fit; v.touch = this.agreed; if (this.coming === was) return; const said = v.me; v.me = v.ready = false; v.starts = this.soon = 0; if (said) this.hello(); }
  /** Is the connection good enough? Slow to change its mind. */
  private measure(t: number) {
    const C = this.clock, v = this.view, way = this.line?.direct ?? false; if (way !== this.way) { this.way = way; this.known = false; C.anew(); } if (this.side || v.there !== 'here' || C.many < FIT.yes) return; const x = C.slow + (way ? 0 : FIT.served), fit = x < (this.known && !v.fit ? FIT.on : FIT.off);
    if (this.known) { if (fit === v.fit) { this.doubt = 0; return; } if (!this.doubt) this.doubt = t; if (t - this.doubt < FIT.calm) return; } else if (!fit && C.many < FIT.no) return;
    this.known = true; this.doubt = 0; if (fit !== v.fit) { this.settle(v.choice, v.touchBy, fit); this.tells(); }
  }

  // ---------------------------------------------------------------- gap, how he looks
  /** Both are timed at the same places; the one that is behind tells how much. */
  private gap() {
    const G = this.game, R = this.rival, v = this.view, t = G.time - WAIT * DT; if (t <= 0) return; const pass = (a: Float32Array, k: number, s: number) => { while (START + k * EVERY <= Math.min(s, FINISH)) a[k++] = t; return k; };
    this.ownK = pass(this.own, this.ownK, G.car.s); this.hisK = pass(this.his, this.hisK, R.car.s); v.fines = R.fines; v.progress = clamp(R.car.s / G.track.length, 0, 1); const k = Math.min(this.ownK, this.hisK) - 1; if (k > 0) v.gap = this.own[k] + G.hud.penalties - this.his[k] - R.fines;
  }
  /** He is as solid as he feels: while the cars cannot touch he fades where one would drive into the other. */
  private look(t: number, dt: number) {
    const v = this.view, G = this.game, a = G.car, b = this.rival.car, since = t - this.heardAt; v.silent = this.on && !v.result && since > QUIET; this.quiet = !this.on || (G.phase !== 'replay' && (v.there === 'nobody' || since > FADE)); let want = 1;
    if (!this.on) want = this.parked && v.there === 'here' ? 1 : 0; else if (G.phase !== 'replay') { if (v.there === 'nobody' || since > LOST) want = 0; else if (since > FADE) want = .4; if (!this.armed) { const x = a.x - b.x, y = a.y - b.y, sn = Math.sin(b.yaw), cs = Math.cos(b.yaw), dx = Math.max(0, Math.abs(x * cs - y * sn) - 1.8), dy = Math.max(0, Math.abs(x * sn + y * cs) - 3.9); want *= sst(.1, 1.5, Math.hypot(dx, dy)); } }
    else want = 1 - .7 * sst(.12, .5, depth(pose(a, HERE), pose(b, THERE)));   // the replay shows him solid, but not one car in the other where they drove through each other
    // a camera outside of the car that he stands in, or right behind him: one sees through him
    if (G.view.mode !== 'cockpit' && G.view.mode !== 'bonnet') { const m = G.view.matrix, x = m[12] - b.x, y = m[13] - b.y, sn = Math.sin(b.yaw), cs = Math.cos(b.yaw); want *= sst(.3, 2.4, Math.hypot(Math.max(0, Math.abs(x * cs - y * sn) - .9), Math.max(0, Math.abs(x * sn + y * cs) - 2), Math.max(0, m[14] - b.z - 1.35))); }
    this.seen = clamp(this.seen + (want - this.seen) * (1 - Math.exp(-dt / .12)), 0, 1); if (Math.abs(want - this.seen) < .004) this.seen = want;
  }

  // ---------------------------------------------------------------- talking
  /** Only when his game is there: a page that still loads cannot answer, and that is not a slow line. */
  private ping(t: number) { const m = this.line && this.view.there === 'here' && this.clock.ask(t); if (m) this.line!.fast(m); }
  /** The own car, many times a second and at once when the driver does something else. */
  private say(t: number) {
    const L = this.line, b = this.buf; if (!L) return; this.game.word(b, this.n, this.jumps, this.loose); const keys = b[H.steer] + ' ' + b[H.throttle] + ' ' + b[H.brake] + ' ' + b[H.handbrake], since = t - this.saidAt; if (since < (keys === this.keys ? 1000 / (L.direct ? WORDS : SERVED) - 4 : L.direct ? 8 : 30)) return; this.keys = keys; this.saidAt = t; L.fast(b);
  }
  /** What has happened to the own car: blows, dents, broken glass, posts that lie on the ground. */
  private news(t: number) {
    if (!this.line || t - this.newsAt < 50) return; const G = this.game, L = G.body.body.brokenList, c = this.telling.changes(G.damage.state), o: Record<string, unknown> = { k: 'news', n: this.n }; let any = false; if (c) { o.c = c; any = true; } if (this.posts < L.length) { o.b = L.slice(this.posts); this.posts = L.length; any = true; }
    if (this.mine.length) { o.e = this.mine.splice(0).slice(-24).map(e => [TOLD.indexOf(e.type), G.time - G.body.t + e.t, e.strength, e.side, e.wheel, e.solid ?? -1, e.part ?? -1, e.top ? 1 : 0, e.vx ?? 0, e.vy ?? 0, e.vz ?? 0].map(x => Math.round(x * 1e3) / 1e3)); any = true; } if (any) { this.newsAt = t; this.line.sure(o); }
  }

  /** Numbers have arrived. */
  heard(m: Float32Array) {
    const t = this.now(); if (m[0] === PING && m.length === 4) { this.line?.fast(this.clock.answer(m, t)); return; } if (m[0] === PONG) { this.clock.hear(m, t); return; }
    if (!this.on || !sound(m, this.size) || m[H.race] !== this.n || m[H.tick] > this.game.time / DT + 480) return; this.heardAt = t; this.rival.hear(m);
  }
  /** A message has arrived. Nothing in it is believed that is not of the right kind. */
  told(o: any) {
    if (typeof o !== 'object' || !o) return; const v = this.view, num = (x: unknown): x is number => typeof x === 'number' && Math.abs(x) < 1e12;
    if (o.k === 'hi') { if (v.there !== 'here') this.clock.clear(); v.there = 'here'; v.name = this.random ? decent(o.name) || 'Driver' : cleanName(o.name); v.other = o.board !== this.board; v.ready = o.ready === true && o.touch === this.coming; v.no = o.no === true && !v.ready; this.will = o.will !== false; if (this.state === 'race' && !v.left && !v.result) v.rival = v.name; if (this.on && !v.result) { if (o.at === 'lobby') v.left = true; else if (v.left && o.n === this.n) { v.left = false; this.again(); } } this.go(); }
    else if (o.k === 'go') { if (this.side && num(o.n) && num(o.t0)) this.begins(o.n, o.t0, o.touch === true); }
    else if (o.k === 'touch') { const c = contactOf(o.c); if (this.side) this.settle(c, o.by === 1 ? 'me' : o.by === 0 ? 'he' : '', o.fit !== false); else { if (c !== v.choice) this.settle(c, c === 'auto' ? '' : 'he', v.fit); this.tells(); } }
    else if (o.n !== this.n || !this.on) return;
    else if (o.k === 'done') { if (num(o.time) && o.time > 0 && num(o.penalties) && num(o.topSpeed)) v.result = { time: o.time, penalties: o.penalties, splits: Array.isArray(o.splits) ? o.splits.filter(num).slice(0, 8) : [], topSpeed: o.topSpeed }; }
    else if (o.k === 'news') this.learn(o);
  }
  private learn(o: { c?: Changes; b?: unknown; e?: unknown }) {
    if (typeof o.c === 'object' && o.c) this.copy.take(o.c); const B = this.game.body.body, all = B.broken.length; if (Array.isArray(o.b)) for (const i of o.b.slice(0, 200)) if (Number.isInteger(i) && i >= 0 && i < all && !B.broken[i]) { B.broken[i] = 1; B.brokenList.push(i); }
    if (Array.isArray(o.e)) for (const r of o.e.slice(0, 24)) {
      if (!Array.isArray(r) || r.length !== 11 || !r.every(x => typeof x === 'number' && Math.abs(x) < 1e7) || !TOLD[r[0]]) continue; const [type, t, strength, side, wheel, solid, part, top, vx, vy, vz] = r;
      this.pending.push({ type: TOLD[type], t, strength: clamp(strength, 0, 1), side: clamp(side, -1, 1), wheel: Number.isInteger(wheel) && wheel >= 0 && wheel < 4 ? wheel : -1, ...(Number.isInteger(solid) && solid >= 0 ? { solid } : {}), ...(Number.isInteger(part) && part >= 0 && part < PARTS.length ? { part } : {}), ...(top ? { top: true } : {}), ...(TOLD[type] === 'hit' ? { vx, vy, vz } : {}) });
    }
  }
}
