/** The search for an opponent on the big map: everybody who drives the stage right now is a small light on the road, the others stand in line in front of the start, and headlights run along the road and look at one after the other.
 * When somebody was found, the light stops in front of them, they get their start number and drive to the start. Drawn on a canvas above the map, in its units, sixty times a second and more. */
import { h } from './dom';
import type { SeekView } from '../net/seek';
import type { StageMap } from './map';
import { LANE, MAP_H, MAP_W, type BigMap } from './roadmap';

/** The canvas is larger than the map, units: the line in front of the start and the light of the lamps go beyond it. */
const LEFT = 240, TOP = 120, RIGHT = 160, BOTTOM = 270, W = LEFT + MAP_W + RIGHT, H = TOP + MAP_H + BOTTOM;
/** Seconds that the stage usually takes; how many times quicker the search runs; seconds between two of its runs. */
const USUAL = 74, QUICK = 8.2, REST = 1.1;
/** Metres that the headlights reach, and that the wet road shines behind them; seconds that a light takes to forget them. */
const REACH = 190, WAKE = 260, GLOW = 1.3;
/** The line in front of the start: units between two cars, how far the first one is behind the start, how many at most, how far to the left and down the road leads. */
const GAP = 14.5, FIRST = 104, MOST = 120, SIDE = 168, DOWN = 596;
/** Somebody was found: seconds until the light stands, that the disc stays there, and until it is at the start. */
const STOP = .55, STAND = .65, COMES = 1.35;

interface Dot { s: number; at: number; time: number; side: number; seen: number; want: number; lit: number }
/** Colour of headlights and of the others. */
const WARM = '255, 238, 206', BONE = '239, 234, 221';
const clamp = (x: number, a: number, b: number) => (x < a ? a : x > b ? b : x), ease = (x: number) => { const t = clamp(x, 0, 1); return t * t * (3 - 2 * t); }, soon = (dt: number, k: number) => 1 - Math.exp(-dt * k);

/** The light in front of a car seen from above, computed once: x = ahead, 0 … 1 is as far as it reaches. */
function beam(): HTMLCanvasElement {
  const w = 640, hgt = 560, c = document.createElement('canvas'), q = c.getContext('2d')!, m = q.createImageData(w, hgt), d = m.data; c.width = w; c.height = hgt;
  for (let j = 0; j < hgt; j++) for (let i = 0; i < w; i++) {
    let v = 0; const x = (i + .5) / w; for (const k of [-1, 1]) { const y = (j + .5 - hgt / 2) / w - k * .012, r = Math.hypot(x, y), a = Math.atan2(y, x) - k * .025, end = Math.max(0, 1 - r); v += Math.exp(-((a / .15) ** 2)) * end ** 1.1 * Math.min(1, r / .015) * .6 + Math.exp(-((a / .36) ** 2)) * end ** 2.2 * .27; }
    const n = 4 * (j * w + i); d[n] = 255; d[n + 1] = 238; d[n + 2] = 206; d[n + 3] = Math.min(255, v * 255 * Math.min(1, (hgt / 2 - Math.abs(j + .5 - hgt / 2)) / 60));
  }
  q.putImageData(m, 0, 0); return c;
}
/** A soft round light. */
function glow(): HTMLCanvasElement { const c = document.createElement('canvas'); c.width = c.height = 128; const q = c.getContext('2d')!, g = q.createRadialGradient(64, 64, 0, 64, 64, 64); for (const [t, a] of [[0, 1], [.1, .74], [.26, .32], [.55, .08], [1, 0]]) g.addColorStop(t, `rgba(${WARM}, ${a})`); q.fillStyle = g; q.fillRect(0, 0, 128, 128); return c; }
let made: { beam: HTMLCanvasElement; glow: HTMLCanvasElement } | null = null;

/** Seconds from the beginning of the road at the usual pace, slow in the corners: a light that is not heard of for half a minute goes on like a car. */
class Pace {
  private t: Float32Array; private n = 401;
  constructor(readonly map: StageMap) {
    const { n } = this, v = new Float32Array(n).fill(33), L = map.length, t = this.t = new Float32Array(n), speed = [0, 11, 14, 18, 22, 27, 31]; for (const c of map.corners) for (let i = 0; i < n; i++) { const s = i / (n - 1) * L, far = s < c.s0 ? c.s0 - s : s > c.s1 ? (s - c.s1) * 1.4 : 0; v[i] = Math.min(v[i], Math.sqrt(speed[c.grade] ** 2 + 2 * 6.5 * far)); }
    for (let i = 0; i < n; i++) { const s = i / (n - 1) * L; if (s < map.start + 60) v[i] = Math.min(v[i], 6 + Math.sqrt(2 * 5 * Math.max(0, s - map.start + 4))); } for (let i = 1; i < n; i++) t[i] = t[i - 1] + L / (n - 1) / ((v[i] + v[i - 1]) / 2); const k = USUAL / (this.time(map.finish) - this.time(map.start)); for (let i = 0; i < n; i++) t[i] *= k;
  }
  time(s: number) { const x = clamp(s / this.map.length, 0, 1) * (this.n - 1), k = Math.min(this.n - 2, Math.floor(x)); return this.t[k] + (this.t[k + 1] - this.t[k]) * (x - k); }
  place(t: number) { const { t: T, n } = this; let a = 0, b = n - 1; if (t <= 0) return 0; if (t >= T[b]) return this.map.length; while (b - a > 1) { const m = (a + b) >> 1; if (T[m] <= t) a = m; else b = m; } return (a + (t - T[a]) / (T[b] - T[a])) / (n - 1) * this.map.length; }
}

export class Lights {
  readonly el = h('canvas', 'lights'); /** his disc is on the map: found, and on the way to the start or there */ met = false; private q = this.el.getContext('2d')!; private k = 0; private looks = 0; private pace: Pace | null = null; private dots = new Map<number, Dot>(); private heard: unknown = null; private clock = 0;
  /** those who do not drive: how many, how far they have still to move up, their places from the first to the last (x, y, x, y …) */ private waiting = -1; private up = 0; private line: Float32Array | null = null; private side = 0;
  /** the search light: seconds at the usual pace, how bright; the one who was found: since when, where the light stops */ private t = 0; private bright = 0; private rest = 0; private found = -1; private spot = 0; private him: Dot | null = null; private from = 0; /** everybody else steps back */ private calm = 0;
  constructor(private big: BigMap) { big.el.append(this.el); this.el.style.cssText = `left:${-LEFT / 100}rem;top:${-TOP / 100}rem;width:${W / 100}rem;height:${H / 100}rem`; made ??= { beam: beam(), glow: glow() }; }

  /** Soft lights need no more than three points for two of the page. The line in front of the start keeps to the window. */
  private size() {
    const b = this.el.getBoundingClientRect(), w = Math.round(Math.min(1.5, devicePixelRatio || 1) * b.width); if (!(w > 0)) return; if (w !== this.el.width) { this.el.width = w; this.el.height = Math.round(w * H / W); this.k = w / W; } const side = Math.min(SIDE, Math.floor(LEFT + b.left / b.width * W) - 26); if (side !== this.side) { this.side = side; this.line = null; }
  }
  /** The way to the start: it comes from below, along the left edge of the page, and bends to the road behind the start board. */
  private queue(): Float32Array | null {
    if (this.line || this.side < 90) return this.side < 90 ? null : this.line; const B = this.big, o = B.at(0), c = Math.cos(o.a), n = Math.sin(o.a), x0 = o.x - c * FIRST, y0 = o.y - n * FIRST, x1 = -this.side, P: [number, number][] = []; for (let i = 0; i <= 60; i++) { const t = i / 60, u = 1 - t, y2 = y0 + 190; P.push([u ** 3 * x0 + 3 * u * u * t * (x0 - c * 70) + 3 * u * t * t * x1 + t ** 3 * x1, u ** 3 * y0 + 3 * u * u * t * (y0 - n * 34) + 3 * u * t * t * (y0 + 30) + t ** 3 * y2]); } P.push([x1, DOWN]);
    const line = new Float32Array(2 * Math.ceil(MOST / 2 + 2)); let k = 0, at = 0; for (let i = 1; i < P.length && k < line.length; i++) { const [ax, ay] = P[i - 1], [bx, by] = P[i], l = Math.hypot(bx - ax, by - ay); while (at <= l && k < line.length) { line[k++] = ax + (bx - ax) * at / l; line[k++] = ay + (by - ay) * at / l; at += GAP; } at -= l; } return this.line = line.slice(0, k);
  }
  /** Who drives, as the server has told it; between two messages everybody goes on. */
  private people(v: SeekView, map: StageMap, dt: number) {
    const P = this.pace!; if (v.lights !== this.heard) {
      const first = this.heard === null; this.heard = v.lights; for (const d of this.dots.values()) d.want = 0; for (const l of v.lights) { const s = clamp(l.at, 0, 1) * map.length, now = P.place(P.time(s) + l.age); let d = this.dots.get(l.id); if (d && now < d.s - 60) { this.dots.delete(l.id); this.dots.set(-1 - Math.random() * 1e9, d); d = undefined; } if (!d) { this.dots.set(l.id, d = { s: now, at: 0, time: 0, side: l.id % 2 ? 1 : -1, seen: 0, want: 1, lit: 0 }); if (!first && now < 120) this.up = Math.min(2, this.up + .5); } d.want = 1; d.at = s; d.time = this.clock - l.age; }
    }
    for (const [id, d] of this.dots) { if (d === this.him) continue; if (d.want) { d.s += (P.place(P.time(d.at) + this.clock - d.time) - d.s) * soon(dt, 2); if (d.s >= map.finish - 1) d.want = 0; } d.seen += ((d.want ? 1 : 0) - d.seen) * soon(dt, d.want ? 3 : 2); d.lit *= Math.exp(-dt / GLOW); if (!d.want && d.seen < .01) this.dots.delete(id); }
    const n = v.online ? clamp(v.online - v.lights.length - 1, 0, MOST) : 0; if (this.waiting < 0 && n) this.waiting = 0; this.waiting += (n - Math.max(0, this.waiting)) * soon(dt, 2.2); this.up *= Math.exp(-dt * 1.6);
  }
  /** v = the search, dt in seconds */
  tick(v: SeekView, dt: number) {
    const B = this.big, map = B.map, q = this.q; this.clock += dt; if (!(this.looks++ % 30)) this.size(); if (!map || !this.k) return; if (!this.pace || this.pace.map !== map) { this.pace = new Pace(map); this.t = this.pace.time(map.start); }
    const P = this.pace, on = v.state === 'looking' || v.state === 'line', hit = v.state === 'found' || v.state === 'go'; this.people(v, map, dt); if (hit && this.found < 0) this.meets(map); if (!hit && this.found >= 0) { this.found = -1; this.met = false; if (this.him) this.him.want = 0; this.him = null; }
    q.setTransform(this.k, 0, 0, this.k, 0, 0); q.clearRect(0, 0, W, H); q.translate(LEFT, TOP); if (!B.known) return; this.calm += ((hit ? 1 : 0) - this.calm) * soon(dt, 3);

    let s = P.place(this.t); if (this.found < 0) {
      // the search light runs like a car, only quicker, and begins again when it has reached the finish
      if (this.rest > 0) { this.rest -= dt; if (this.rest <= 0) this.t = P.time(map.start); } else if (on) { this.t += dt * QUICK; s = P.place(this.t); if (s >= map.finish - 4) this.rest = REST; }
    } else {
      // it stops in front of the one who was found; the disc appears there and drives to the start
      this.found += dt; this.t += (P.time(this.spot) - this.t) * soon(dt, 5.5 / STOP); s = P.place(this.t); const D = this.him, his = B.his!; if (D) D.lit = Math.min(1, D.lit + dt * 5); if (this.found > STOP && !this.met) { this.met = true; this.from = B.part(D ? D.s : map.finish); } if (this.met) { his.pace = 5; his.target = 0; his.shown = this.from * (1 - ease((this.found - STOP - STAND) / COMES)); }
    }
    const gone = this.found - STOP - STAND, want = this.found >= 0 ? (gone > 0 ? 0 : 1) : on && this.rest <= 0 ? clamp((map.finish - s) / 60, 0, 1) * (v.state === 'line' ? .25 : 1) : 0; this.bright += (want - this.bright) * soon(dt, want > this.bright ? 3 : 4);

    this.parked(q); q.globalCompositeOperation = 'lighter'; if (this.bright > .01) { this.shine(q, s); this.lamps(q, s); } this.cars(q, s, dt); if (this.met) this.flash(q, gone); q.globalCompositeOperation = 'source-over'; q.globalAlpha = 1;
  }
  /** Somebody was found: whoever is next on the road in front of the light; nobody there: they come from the finish. */
  private meets(map: StageMap) {
    this.found = 0; this.rest = 0; const P = this.pace!, s = P.place(this.t), far = (d: Dot) => (d.s > s + 20 ? d.s - s : 3 * map.length + s - d.s); let best: Dot | null = null; for (const d of this.dots.values()) if (d.want && d.seen > .5 && d.s > map.start + 80 && d.s < map.finish - 30 && (!best || far(d) < far(best))) best = d;
    this.him = best; this.spot = Math.max(map.start, (best ? best.s : map.finish) - 58); if (best && best.s < s) this.t = P.time(Math.max(map.start, this.spot - 160)); if (!best) this.t = Math.max(this.t, P.time(map.finish - 300));
  }

  /** Those who do not drive just now stand two and two in front of the start and move up when somebody has started. */
  private parked(q: CanvasRenderingContext2D) {
    const L = this.queue(), n = Math.max(0, this.waiting); if (!L || n < .05) return; const last = L.length / 2 - 1, far = Math.min(last, Math.ceil(n / 2) + 5); q.fillStyle = q.strokeStyle = `rgb(${BONE})`; q.lineWidth = 6;
    for (let k = 0; k < far; k++) { const dx = L[2 * k + 2] - L[2 * k], dy = L[2 * k + 3] - L[2 * k + 1], l = Math.hypot(dx, dy) || 1; q.globalAlpha = .13 * (1 - .4 * this.calm) * Math.min(1, (far - k) / 5, (k + 1) / 3) * Math.min(1, n / 4); q.beginPath(); for (const o of [-LANE, LANE]) { q.moveTo(L[2 * k] - dy / l * o, L[2 * k + 1] + dx / l * o); q.lineTo(L[2 * k + 2] - dy / l * o, L[2 * k + 3] + dx / l * o); } q.stroke(); }
    for (let i = 0; i < n && i < 2 * last; i++) { const u = Math.min(last, (i >> 1) + this.up), k = Math.min(last - 1, Math.floor(u)), f = u - k, ax = L[2 * k], ay = L[2 * k + 1], dx = L[2 * k + 2] - ax, dy = L[2 * k + 3] - ay, l = Math.hypot(dx, dy) || 1, o = (i & 1 ? -1 : 1) * LANE; q.globalAlpha = (1 - .6 * this.calm) * Math.min(1, n - i) * (.62 - .4 * i / MOST); q.beginPath(); q.arc(ax + dx * f - dy / l * o, ay + dy * f + dx / l * o, 2.7, 0, 7); q.fill(); }
  }
  /** What the light falls on: the two lanes, bright where they lie inside of the beam; behind it the wet road shines for a while. */
  private shine(q: CanvasRenderingContext2D, s: number) {
    const B = this.big, m = B.map!, o = B.at(s), x0 = o.x, y0 = o.y, c = Math.cos(o.a), n = Math.sin(o.a), u = B.units; q.lineWidth = 6; q.lineCap = 'butt'; for (const off of [-LANE, LANE]) {
      let px = 0, py = 0, ok = false; for (let d = -WAKE; d <= REACH; d += 8) { if (s + d < 0 || s + d > m.finish) { ok = false; continue; } const p = B.at(s + d, off), x = p.x, y = p.y; let a: number; if (d <= 0) a = .34 * (1 + d / WAKE) ** 2; else { const ax = (x - x0) * c + (y - y0) * n, ay = -(x - x0) * n + (y - y0) * c; a = ax > 0 ? Math.exp(-((Math.atan2(ay, ax) / .3) ** 2)) * Math.max(0, 1 - Math.hypot(ax, ay) / (REACH * u)) ** .9 : 0; } if (ok && a > .01) { q.globalAlpha = a * this.bright; q.strokeStyle = `rgb(${WARM})`; q.beginPath(); q.moveTo(px, py); q.lineTo(x, y); q.stroke(); } px = x; py = y; ok = true; }
    }
  }
  private lamps(q: CanvasRenderingContext2D, s: number) { const B = this.big, p = B.at(s), l = REACH * B.units * 1.55, b = this.bright; q.save(); q.translate(p.x, p.y); q.rotate(p.a); q.globalAlpha = .95 * b; q.drawImage(made!.beam, 0, -l * .4375, l, l * .875); for (const k of [-1, 1]) { q.globalAlpha = b; q.drawImage(made!.glow, -17, k * 5 - 17, 34, 34); } q.restore(); }
  /** The people on the road: a point with a little light in front of it; it flares up when the search looks at it. */
  private cars(q: CanvasRenderingContext2D, s: number, dt: number) {
    const B = this.big; for (const d of this.dots.values()) {
      const ahead = d.s - s; if (this.found < 0 && this.bright > .1 && ahead > -10 && ahead < REACH) d.lit = Math.max(d.lit, Math.min(d.lit + dt * 5, ease((REACH - ahead) / 110) * this.bright)); if (d === this.him && this.met) continue; const p = B.at(d.s, d.side * LANE), x = p.x, y = p.y, a = p.a, f = d.lit, show = d.seen * (d === this.him ? 1 : 1 - .6 * this.calm);
      q.save(); q.translate(x, y); q.rotate(a); q.globalAlpha = show * (.5 + .4 * f); const l = 46 + 30 * f; q.drawImage(made!.beam, 2, -l * .4375, l, l * .875); const r = 15 + 27 * f; q.globalAlpha = show * (.3 + .65 * f); q.drawImage(made!.glow, -r, -r, 2 * r, 2 * r); q.globalCompositeOperation = 'source-over'; q.globalAlpha = show; q.fillStyle = `rgb(${f > .25 ? '255, 247, 230' : BONE})`; q.beginPath(); q.arc(0, 0, 4.2 + 2.2 * f, 0, 7); q.fill(); q.restore(); q.globalCompositeOperation = 'lighter';
    }
  }
  /** Where the disc has appeared, and once more when it stands beside the own one: a ring that opens. */
  private flash(q: CanvasRenderingContext2D, gone: number) {
    const his = this.big.his!, at = (t: number, r: number) => { if (t <= 0 || t >= 1) return; const g = r * (1.4 + 1.2 * t); q.save(); q.beginPath(); q.rect(his.cx - g, his.cy - g, 2 * g, 2 * g); q.arc(his.cx, his.cy, 20, 0, 7); q.clip('evenodd'); q.globalAlpha = (1 - t) * .75; q.drawImage(made!.glow, his.cx - g, his.cy - g, 2 * g, 2 * g); q.restore(); q.globalAlpha = (1 - t) ** 1.5; q.strokeStyle = `rgb(${WARM})`; q.lineWidth = 3 * (1 - t) + .5; q.beginPath(); q.arc(his.cx, his.cy, 19 + r * ease(Math.sqrt(t)), 0, 7); q.stroke(); }; at((gone + STAND) / .95, 62); at((gone - COMES) / .8, 40);
  }
}
