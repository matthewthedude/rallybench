/** Two games in one program with a bad line between them: time is made by the test, so a race takes a few seconds. */
// @ts-nocheck – looks into private parts of the game. Runs in Node and in a page of the dev server (tools/crash.mjs)
import { Game } from '../src/game/game.ts';
import { Race } from '../src/game/race.ts';
import { DEFAULT_SETTINGS } from '../src/types.ts';
import { keys, planFor, STYLES } from './physics.drivers.ts';

/** way = ms from one to the other, shake = so much more now and then, lost = share of the numbers that never arrive; the sure messages always do, later when they were lost. */
export interface Net { way: number; shake: number; lost: number; direct?: boolean; /** until this moment, ms, nothing gets through; what must arrive comes later */ hole?: number }
export class World {
  now = 0; private post: { at: number; f: () => void }[] = []; private seed = 7; readonly sides: Side[] = []; bytes = [0, 0]; words = [0, 0];
  net: Net;
  constructor(track: any, net: Net, fps = [60, 60]) { this.net = net; for (const k of [0, 1]) this.sides.push(new Side(this, track, k, fps[k])); }
  rnd() { this.seed = (this.seed * 48271) % 2147483647; return this.seed / 2147483647; }
  /** both sure lines keep the order */
  private after = [0, 0];
  send(from: number, what: 'heard' | 'told', m: any) {
    const N = this.net, late = N.way + (this.rnd() < .2 ? N.shake * this.rnd() : N.shake * .15 * this.rnd()), hole = this.now < (N.hole ?? 0), lost = this.rnd() < N.lost || hole, to = this.sides[1 - from]; if (what === 'heard') { this.bytes[from] += m.byteLength; this.words[from]++; if (lost && N.direct !== false) return; m = m.slice(); } else { m = JSON.parse(JSON.stringify(m)); this.bytes[from] += JSON.stringify(m).length; }
    let at = Math.max(this.now, hole ? N.hole! : 0) + late + (lost ? 2 * N.way + 50 : 0); if (what === 'told' || N.direct === false) at = this.after[from] = Math.max(at, this.after[from] + .01); this.post.push({ at, f: () => { if (to.open) to.race[what](m); } });
  }
  link() { for (const s of this.sides) { s.race.arrives(); s.open = true; const net = this.net; s.race.linked({ fast: m => this.send(s.k, 'heard', m), sure: m => this.send(s.k, 'told', m), get direct() { return net.direct !== false; } }, s.k); } }
  /** ms of the world */
  run(ms: number, each: () => void = () => {}) {
    const end = this.now + ms; while (this.now < end) {
      let next = end; for (const s of this.sides) next = Math.min(next, s.next); for (const q of this.post) next = Math.min(next, q.at); this.now = Math.max(next, this.now); const due = this.post.filter(q => q.at <= this.now); if (due.length) { this.post = this.post.filter(q => q.at > this.now); due.sort((a, b) => a.at - b.at).forEach(q => q.f()); }
      for (const s of this.sides) if (s.next <= this.now) { s.picture(); each(); }
    }
  }
}
export class Side {
  readonly game: any; readonly race: Race; next: number; open = false; private last = 0; look: any = null; style: any; awake = true; frames = 0;
  private W: World; readonly k: number; private fps: number;
  constructor(W: World, track: any, k: number, fps: number) {
    this.W = W; this.k = k; this.fps = fps; const g: any = this.game = new Game(track, null, { ...DEFAULT_SETTINGS }), clock = [0, 81234.5][k]; g.counts = false; this.race = new Race(g, () => W.now + clock); this.next = 3 + 5 * k; g.input.poll = () => { const I = g.input; I.actions.clear(); if (!this.awake) { Object.assign(I.drive, { steer: 0, throttle: 0, brake: 0, handbrake: 0 }); return; } this.drive(I.drive, g); };
  }
  /** who sits there */
  drive: (i: any, g: any) => void = () => {};
  /** lane = keeps this far to the right of the middle instead of cutting the bends */
  person(name: string, pace = 1, lane: number | null = null) { const g = this.game, st = this.style = { ...STYLES.find(q => q.name === name)!, pace }, way = planFor(g.track), f = keys(g.body, lane === null ? way : { offset: () => lane, speed: (s: number) => way.speed(s) }, st); this.drive = (i, g) => { let q: any; for (let n = 0; n < 8; n++) q = f(); Object.assign(i, { steer: q.steer, throttle: q.throttle, brake: q.brake, handbrake: q.handbrake }); if (f.back) { f.back = false; g.reset(); } }; }
  picture() { const dt = (this.W.now - this.last) / 1000; this.last = this.W.now; this.frames++; this.race.update(Math.min(dt, .1)); this.next = this.W.now + 1000 / this.fps * (1 + .3 * (this.W.rnd() - .5)); }
}
