/** An online race for two: who is there, the common start, what the two computers tell each other during the drive, when the cars can touch, who has won.
 *
 * Nobody drives on a server. Each computer drives the car of its own player as in the solo game and tells the other one about it (rival.ts). The connection is somebody else's business (net/link.ts, in the tests a bad line inside of one program).
 * No DOM in here. The race has one clock: that of the player who has opened the room. It begins with the countdown, for both at the same moment, and `Game` makes as many steps of the physics as this clock asks for. */
import type { CarEvent, CarEventType, RunResult } from '../types.ts';
import { PARTS, type DamageNow } from '../damage/types.ts';
import { cleanName } from '../net/name.ts';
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
/** Do the cars hit each other? Only when each one is seen nearly where it is. What counts is how old the words about a car are when they arrive, nine out of ten, the worse of both directions: ms that are good enough to begin (a ping of about 190), from which on it ends (about 260), ms that a decision lasts at least. */
const HITS = { on: 120, off: 160, hold: 1500 };
/** ms without a word after which nobody touches him any more, after which he fades, after which he is lost. */
const QUIET = 400, FADE = 1000, LOST = 12000;
/** Steps after a reset in which the car cannot be touched, and longer while it still stands in the other one. */
const LOOSE = 2 / DT;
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
  /** seconds with all penalties, + = he is ahead; his penalties; his place on the stage 0 … 1 */
  gap: number | null; fines: number; progress: number;
  /** the cars hit each other · no word from him at the moment */
  hits: boolean; silent: boolean;
  /** his time card, as soon as he is behind the finish */
  result: Done | null; /** he has gone during the race */ left: boolean;
}
export interface Done { time: number; penalties: number; splits: number[]; topSpeed: number }

export class Race implements Mate {
  /** lobby · go: the start is agreed · race · over: the own car is behind the finish */
  state: 'lobby' | 'go' | 'race' | 'over' = 'lobby'; readonly game: Game; readonly rival: Rival; readonly clock = new Clock();
  /** his dents, the sound of his blows since the last picture is in rival.events */
  readonly damage: DamageNow; readonly view: RaceView = { there: 'nobody', name: '', ready: false, ping: 0, direct: false, me: false, other: false, gap: null, fines: 0, progress: 0, hits: false, silent: false, result: null, left: false };
  /** how clearly he may be seen, 0 … 1; no word from him for so long that nobody should hear him either */
  seen = 0; quiet = true;
  /** 0 = has opened the room: his clock and his judgement count */
  side = 0; name = '';
  private line: Line | null = null; private now: () => number; private copy = new Copied(); private telling = new Telling(); private past = new Past(); private size: number; private buf: Float32Array; private board: number;
  private n = 0; private t0 = 0; private touch = false; private armed = false; private jumps = 0; private looseTo = 0; private loose = false; private heardAt = -1e9; private saidAt = -1e9; private newsAt = -1e9; private judged = -1e9; private keys = ''; private last = 0;
  /** his drive so far, picture by picture with the tape of the own car */ readonly tape = new Tape(); private taped = newCarState(); private cuts = 0; private pending: CarEvent[] = []; private mine: CarEvent[] = []; private posts = 0; private own = new Float32Array(420); private his = new Float32Array(420); private ownK = 0; private hisK = 0; private evAt = 0;

  constructor(game: Game, now: () => number = () => performance.now()) { this.game = game; this.now = now; this.rival = new Rival(game.track); this.damage = { state: this.copy, t: 0 }; this.size = wordSize(game.body, game.driver); this.buf = new Float32Array(this.size); this.board = fingerprint(game.track); game.mate = this; }

  // ---------------------------------------------------------------- the room
  /** Somebody has come (his game may still load) or gone. */
  arrives() { const v = this.view; if (v.there === 'nobody') v.there = 'loading'; }
  /** The two computers can talk now. side: 0 = this one has opened the room. */
  linked(line: Line, side: number) { this.line = line; this.side = side; this.clock.clear(); this.view.direct = line.direct; if (this.on) this.copy.clear(); this.hello(); }
  leaves() { const v = this.view; if (this.state === 'race' || this.state === 'go' || (this.state === 'over' && !v.result)) v.left = true; if (this.state === 'go') this.state = 'lobby'; this.line = null; v.there = 'nobody'; v.ready = false; v.other = false; this.touch = false; }
  /** The player wants to start, or not yet. */
  ready(on: boolean) { if (this.state === 'race' || this.state === 'go') return; this.view.me = on; this.hello(); this.go(); }
  called(name: string) { this.name = name; this.hello(); }
  /** Back to the room, the other one may still drive. */
  lobby() { this.state = 'lobby'; this.view.me = false; this.game.toMenu(); this.hello(); }
  /** In the room his car stands beside the own one as soon as he is here. */
  private parked = false;
  private park() { const R = this.rival, o = R.driver.out; this.parked = true; this.copy.clear(); R.place(MENU.s - ROOM.behind, ROOM.d - ROOM.left, 0); R.flags = FLAG.computer; o.clutch = o.brake = 1; o.throttle = o.handbrake = 0; o.steer = MENU.steer * CAR.steerMax; }
  private hello() { this.line?.sure({ k: 'hi', name: this.name, board: this.board, ready: this.view.me, at: this.state, n: this.n }); }
  /** The connection was gone for so long that both had given each other up, and now he is back in the same race: he hears again what he may have missed. */
  private again() { this.telling.clear(); this.posts = this.mine.length = 0; if (!this.side) this.line?.sure({ k: 'hits', n: this.n, on: this.touch }); if (this.done) this.line?.sure(this.done); }
  /** Both want to start: who has opened the room names the moment. */
  private go() { const v = this.view; if (this.side || !this.line || !v.me || !v.ready || v.other || this.clock.rtt === Infinity) return; const t0 = this.now() + LEAD + this.clock.rtt; this.line.sure({ k: 'go', n: this.n + 1, t0 }); this.begins(this.n + 1, t0); }
  private begins(n: number, t0: number) { this.n = n; this.t0 = t0; this.state = 'go'; const v = this.view; v.me = v.ready = v.left = false; }

  /** Metres to the right of the middle; every race they change sides. */
  private laneOf(side: number) { return (side + this.n) & 1 ? -LANE : LANE; }
  get lane() { return this.laneOf(this.side); }
  /** The moment of the race on the own clock. */
  private get start() { return this.side ? this.t0 - this.clock.offset : this.t0; }

  // ---------------------------------------------------------------- once per picture, instead of game.update
  update(dt: number) {
    const t = this.now(), G = this.game, R = this.rival, v = this.view, E = R.events; this.last = t; this.ping(t); E.length = 0; if (this.state === 'go' && t >= this.start) this.off(); if (!this.side && v.me) this.go(); if (!this.on && !this.parked && v.there === 'here') this.park();
    if (this.live) { const far = (t - this.start) / 1000 - G.time - dt; if (far > LATE) { G.skip(far); E.length = 0; } else dt = Math.max(0, dt + clamp(far * .08, -.15 * dt, .15 * dt)); this.judge(t); }
    G.update(dt); this.damage.t = G.damage.t; if (this.live) { E.push(...this.pending.splice(0)); for (const e of E) this.tape.events.push({ t: this.tape.seconds, e }); for (const e of G.events) if (TOLD.includes(e.type)) this.mine.push(e); this.gap(); }
    if (this.on) { this.say(t); if (!v.left) this.news(t); } this.look(t, dt); v.ping = this.clock.rtt === Infinity ? 0 : this.clock.rtt; v.direct = this.line?.direct ?? false; v.hits = this.touch && !v.silent;
  }
  /** The page cannot be seen, so no picture asks for an update, but a word has arrived: the race goes on. */
  wake() { const t = this.now(); if (t - this.last > 60) this.update(Math.min((t - this.last) / 1000, .1)); }
  /** Is there a race that the own car takes part in, on the stage or behind the finish? `live`: and not a replay of it. */
  get on() { return this.state === 'race' || this.state === 'over'; }
  get live() { return this.on && this.game.phase !== 'replay'; }

  /** The clock of the race begins. */
  private off() {
    this.state = 'race'; this.parked = false; this.telling.clear(); this.copy.clear(); this.past.clear(); this.tape.clear(); this.touch = this.armed = this.loose = false; this.judged = -1e9; this.ages.fill(1e3); this.age = 1e3; this.jumps = 0; this.looseTo = 0; this.heardAt = this.now(); this.pending.length = this.mine.length = 0; this.done = null; this.posts = 0; this.ownK = this.hisK = 0; const v = this.view; v.gap = null; v.fines = 0; v.progress = 0; v.result = null;
    this.rival.place(START, this.laneOf(1 - this.side), WAIT); this.cuts = this.rival.cuts; this.game.race();
  }

  // ---------------------------------------------------------------- the steps of the physics (Mate)
  begin(tick: number) {
    if (!this.on) return; const R = this.rival, own = this.game.body; R.begin(tick, this.past, own.body);
    // who was put back on the road can be touched again after two seconds, but not while one car stands in the other
    this.loose = tick < this.looseTo || (this.loose && overlap(own, R.body)); if (!this.touch || this.loose || R.heard < 0 || R.flags & FLAG.loose || this.last - this.heardAt > QUIET) this.armed = false; else if (!this.armed) this.armed = !overlap(own, R.body);
  }
  before() {
    const q = this.game.body.body; if (!this.armed) { q.other = null; return; } const b = this.rival.body, o = this.ahead, u = b.body.drift; copyBody(b, o); if (Math.abs(u[0]) + Math.abs(u[1]) < .2) { o.vel[0] += u[0]; o.vel[1] += u[1]; } q.other = o;
  }
  private ahead = newBody();
  after(tick: number, last: boolean) { if (!this.on) { if (this.parked) this.rival.follow(tick, null, last); return; } const q = this.game.body.body; if (this.armed) this.past.put(tick, q.self); this.rival.follow(tick, this.armed ? q.self : null, last); }
  show(k: number, dt: number) { if (!this.on) { if (this.parked) this.rival.show(k, dt); return; } this.rival.show(k, dt); if (this.armed) this.rival.apart(this.game.car); }
  stamp() { if (!this.on) return; const R = this.rival, T = this.tape; if (R.cuts !== this.cuts) { this.cuts = R.cuts; T.jump(); } R.stamp(this.taped); T.add(this.taped); }
  play(t: number, was: number) { const T = this.tape, E = T.events, R = this.rival; if (!T.n) return; T.at(t, R.car); if (this.touch) R.apart(this.game.car, true); if (t < was || t > was + .1) { for (this.evAt = 0; this.evAt < E.length && E[this.evAt].t <= t;) this.evAt++; return; } while (this.evAt < E.length && E[this.evAt].t <= t) R.events.push(E[this.evAt++].e); }
  moved() { this.jumps++; if (this.state === 'race' && this.game.time > 0) this.looseTo = this.game.time / DT + LOOSE; }
  finished(r: RunResult) { this.state = 'over'; this.done = { k: 'done', n: this.n, time: r.time, penalties: r.penalties, splits: r.splits, topSpeed: r.topSpeed }; this.line?.sure(this.done); }
  /** the own time card, as he gets it */
  private done: object | null = null;

  // ---------------------------------------------------------------- hits, gap, how he looks
  /** How old the last words were when they came, ms, and what nine out of ten stay below. */
  private ages = new Float32Array(32); private aged = 0; private age = 1e3; private agedAt = -1e9;
  /** Can the cars hit each other? One of the two computers decides it for both. */
  private judge(t: number) {
    if (t - this.agedAt > 200) { this.agedAt = t; const a = Array.from(this.ages).sort((x, y) => x - y); this.age = a[Math.floor(a.length * .9)]; } if (this.side || !this.line || t - this.judged < HITS.hold) return; const old = Math.max(this.age, this.rival.age), on = this.rival.heard >= 0 && t - this.heardAt < QUIET && old < (this.touch ? HITS.off : HITS.on); if (on !== this.touch) { this.touch = on; this.judged = t; this.line.sure({ k: 'hits', n: this.n, on }); }
  }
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
  private ping(t: number) { const m = this.line && this.clock.ask(t); if (m) this.line!.fast(m); }
  /** The own car, many times a second and at once when the driver does something else. */
  private say(t: number) {
    const L = this.line, b = this.buf; if (!L) return; this.game.word(b, this.n, this.jumps, this.loose); b[H.age] = this.age; const keys = b[H.steer] + ' ' + b[H.throttle] + ' ' + b[H.brake] + ' ' + b[H.handbrake], since = t - this.saidAt; if (since < (keys === this.keys ? 1000 / (L.direct ? WORDS : SERVED) - 4 : L.direct ? 8 : 30)) return; this.keys = keys; this.saidAt = t; L.fast(b);
  }
  /** What has happened to the own car: blows, dents, broken glass, posts that lie on the ground. */
  private news(t: number) {
    if (!this.line || t - this.newsAt < 50) return; const G = this.game, L = G.body.body.brokenList, c = this.telling.changes(G.damage.state), o: Record<string, unknown> = { k: 'news', n: this.n }; let any = false; if (c) { o.c = c; any = true; } if (this.posts < L.length) { o.b = L.slice(this.posts); this.posts = L.length; any = true; }
    if (this.mine.length) { o.e = this.mine.splice(0).slice(-24).map(e => [TOLD.indexOf(e.type), G.time - G.body.t + e.t, e.strength, e.side, e.wheel, e.solid ?? -1, e.part ?? -1, e.top ? 1 : 0, e.vx ?? 0, e.vy ?? 0, e.vz ?? 0].map(x => Math.round(x * 1e3) / 1e3)); any = true; } if (any) { this.newsAt = t; this.line.sure(o); }
  }

  /** Numbers have arrived. */
  heard(m: Float32Array) {
    const t = this.now(); if (m[0] === PING && m.length === 4) { this.line?.fast(this.clock.answer(m, t)); return; } if (m[0] === PONG) { this.clock.hear(m, t); return; }
    if (!this.on || !sound(m, this.size) || m[H.race] !== this.n || m[H.tick] > this.game.time / DT + 480) return; this.heardAt = t; this.ages[this.aged++ % this.ages.length] = Math.max(0, t - this.start - m[H.tick] * DT * 1000); this.rival.hear(m);
  }
  /** A message has arrived. Nothing in it is believed that is not of the right kind. */
  told(o: any) {
    if (typeof o !== 'object' || !o) return; const v = this.view, num = (x: unknown): x is number => typeof x === 'number' && Math.abs(x) < 1e12;
    if (o.k === 'hi') { v.there = 'here'; v.name = cleanName(o.name); v.other = o.board !== this.board; v.ready = o.ready === true; if (this.on && !v.result) { if (o.at === 'lobby') v.left = true; else if (v.left && o.n === this.n) { v.left = false; this.again(); } } this.go(); }
    else if (o.k === 'go') { if (this.side && num(o.n) && num(o.t0)) this.begins(o.n, o.t0); }
    else if (o.n !== this.n || !this.on) return;
    else if (o.k === 'hits') { if (this.side) this.touch = o.on === true; }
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
