/** The stage as a big drawing in the middle of the page: on the loading screen its road fills up from the start to the finish, during the search for an opponent people drive on it (lights.ts). For a race the road has two lanes with a start number on each. */
import { FINISH_BOARD, START_BOARD } from './drawings';
import { Txt, h, markup } from './dom';
import { StageMap, type Place } from './map';

/** Units of the drawing, 100 of them are one rem; room at its left and right end; points along the road. */
export const MAP_W = 1440, MAP_H = 560; const EDGE = 30, PTS = 320;
/** For a race the road has two lanes. Units from the middle of the road to the middle of a lane, and from there to the disc with the start number. */
export const LANE = 7; const DISC = 28;
const rem = (px: number) => (px / 100).toFixed(4) + 'rem';
const part = (name: string, cls: string) => { const e = document.createElementNS('http://www.w3.org/2000/svg', name); if (cls) e.setAttribute('class', cls); return e; };

/** A line that fills up from the start to the finish; at its end runs a point, in a race with the start number beside it. off = to the right of the driving direction. */
class Lane {
  readonly road = part('path', 'road'); readonly done = part('path', 'done'); readonly out = part('path', 'out'); readonly head = part('g', 'head'); target = 0; shown = 0; /** how quickly it follows, a second */ pace = 5; readonly no = new Txt(); /** middle of the disc */ cx = 0; cy = 0; private disc: SVGElement | null = null; private X = new Float32Array(PTS); private Y = new Float32Array(PTS); private L = new Float32Array(PTS); private end = PTS - 1;
  constructor(readonly off: number, cls = '') {
    for (const e of [this.road, this.done, this.out, this.head]) if (cls) e.classList.add(cls); const r = off ? '8' : '10', dot = (c: string, size = r) => { const e = part('circle', c); e.setAttribute('r', size); return e; }; this.head.append(dot('ring'), dot('dot')); if (!off) return;
    const t = part('text', ''); t.append(this.no.node); this.disc = part('g', 'disc'); this.disc.append(dot('', '19'), t); this.head.append(this.disc);
  }
  /** x, y = middle of the road; end = the point that is the finish */
  shape(x: Float32Array, y: Float32Array, end: number) {
    const { X, Y, L, off } = this, d: string[] = [], path = (a: number, b: number) => 'M' + d.slice(a, b + 1).join('L'); this.end = end;
    for (let i = 0; i < PTS; i++) { const a = Math.max(0, i - 1), b = Math.min(PTS - 1, i + 1), dx = x[b] - x[a], dy = y[b] - y[a], n = off / (Math.hypot(dx, dy) || 1); X[i] = x[i] - dy * n; Y[i] = y[i] + dx * n; L[i] = i ? L[i - 1] + Math.hypot(X[i] - X[i - 1], Y[i] - Y[i - 1]) : 0; d.push(X[i].toFixed(1) + ' ' + Y[i].toFixed(1)); }
    this.road.setAttribute('d', path(0, end)); this.done.setAttribute('d', path(0, end)); this.out.setAttribute('d', path(end, PTS - 1)); this.done.style.strokeDasharray = `${L[end]} ${L[end] + 9}`;
  }
  tick(dt: number) {
    const { X, Y, L, end } = this; this.shown += (this.target - this.shown) * (1 - Math.exp(-dt * this.pace)); if (Math.abs(this.target - this.shown) < 5e-4) this.shown = this.target; const i = this.shown * end, k = Math.min(PTS - 2, Math.floor(i)), f = i - k, dx = X[k + 1] - X[k], dy = Y[k + 1] - Y[k];
    this.done.style.strokeDashoffset = String(L[end] - (L[k] + (L[k + 1] - L[k]) * f)); this.head.style.transform = `translate(${(X[k] + dx * f).toFixed(2)}px,${(Y[k] + dy * f).toFixed(2)}px)`; if (this.disc) { const n = Math.sign(this.off) * DISC / (Math.hypot(dx, dy) || 1); this.disc.style.transform = `translate(${(-dy * n).toFixed(2)}px,${(dx * n).toFixed(2)}px)`; this.cx = X[k] + dx * f - dy * n; this.cy = Y[k] + dy * f + dx * n; }
  }
}

export class BigMap {
  readonly el = h('div', 'bigmap'); readonly own: Lane; readonly his: Lane | null; map: StageMap | null = null; /** his disc is on the drawing */ met = false;
  private svg = markup(`<svg viewBox="0 0 ${MAP_W} ${MAP_H}" style="width:${rem(MAP_W)};height:${rem(MAP_H)}"><path class="case"/><g class="lanes"></g><g class="marks"></g></svg>`); /** the numbers of the corners lie above the headlights of the search */ private names = markup(`<svg class="names" viewBox="0 0 ${MAP_W} ${MAP_H}" style="width:${rem(MAP_W)};height:${rem(MAP_H)}"></svg>`); private edge = this.svg.querySelector<SVGPathElement>('.case')!; private marks = this.svg.querySelector<SVGGElement>('.marks')!; private lanes: Lane[]; private pos: Place = { x: 0, y: 0, a: 0 };
  private X = new Float32Array(PTS); private Y = new Float32Array(PTS); private scale = 1; private oy = 0; private curve = 0; private dirty = true; private end = PTS - 1; private words: { e: Element; x: number; y: number; w: number }[] = [];   // end = the point that is the finish

  constructor(two: boolean) {
    this.own = new Lane(two ? -LANE : 0); this.his = two ? new Lane(LANE, 'his') : null; this.lanes = this.his ? [this.his, this.own] : [this.own]; this.el.append(this.svg, this.names);
    for (const c of ['out', 'road', 'done'] as const) for (const l of this.lanes) this.svg.querySelector('.lanes')!.append(l[c]); for (const l of this.lanes) this.svg.append(l.head); this.shape();
  }
  /** The drawing has its final shape: places on the road can be asked for. */
  get known() { return !!this.map && this.curve >= 1; }
  /** Units of the drawing per metre of the road. */
  get units() { return this.scale; }
  /** Where the place s metres from the beginning of the road lies on the drawing, `off` to the right of the driving direction, `on` ahead. */
  at(s: number, off = 0, on = 0): Place { const p = this.map!.at(s, this.pos), c = Math.cos(p.a), n = Math.sin(p.a), x = EDGE + p.x * this.scale - n * off + c * on, y = this.oy + p.y * this.scale + c * off + n * on; p.x = x; p.y = y; return p; }
  /** The finish as the lanes count: 1 = there. */
  part(s: number) { const m = this.map; return m ? Math.min(1, Math.max(0, s / m.length * (PTS - 1) / this.end)) : 0; }

  /** A straight road until the stage is known, then it bends into the real one. */
  private shape() {
    const { X, Y, map, scale, oy, pos } = this, c = this.curve, e = c < .5 ? 4 * c ** 3 : 1 - (2 - 2 * c) ** 3 / 2, d: string[] = [];
    for (let i = 0; i < PTS; i++) { const f = i / (PTS - 1); let x = EDGE + f * (MAP_W - 2 * EDGE), y = MAP_H / 2; if (map) { map.at(f * map.length, pos); x += (EDGE + pos.x * scale - x) * e; y += (oy + pos.y * scale - y) * e; } X[i] = x; Y[i] = y; d.push(x.toFixed(1) + ' ' + y.toFixed(1)); }
    this.edge.setAttribute('d', 'M' + d.join('L')); for (const l of this.lanes) l.shape(X, Y, this.end);
  }
  /** at once: the player has just seen it on the page before, it does not bend again */
  setMap(m: StageMap, atOnce = false) {
    if (this.map && this.curve >= 1) atOnce = true; this.map = m; this.end = Math.round(m.finish / m.length * (PTS - 1)); const scale = this.scale = (MAP_W - 2 * EDGE) / m.w, oy = this.oy = (MAP_H - m.h * scale) / 2, wide = this.his ? 1.4 : 1, n = (v: number) => v.toFixed(1); let t = '', names = '';
    /** page coordinates beside the road */
    const at = (s: number, off: number, on = 0) => { const p = m.at(s, this.pos); return [EDGE + p.x * scale - Math.sin(p.a) * off + Math.cos(p.a) * on, oy + p.y * scale + Math.cos(p.a) * off + Math.sin(p.a) * on]; };
    const label = (s: number, off: number, text: string) => { const [x, y] = at(s, off * wide), side = Math.sin(this.pos.a) * -Math.sign(off); names += `<text x="${n(x)}" y="${n(y)}" class="${side > .45 ? 'start' : side < -.45 ? 'end' : ''}">${text}</text>`; };
    for (const c of m.corners) if (c.s0 < m.finish - 40) label(c.apex, -c.side * 30, c.grade === 1 ? 'hairpin' : String(c.grade)); if (m.jump) label(m.jump, 30, 'jump');
    for (const s of [...m.splits, m.finish]) { const a = at(s, -14 * wide), b = at(s, 14 * wide); t += `<path class="split" d="M${n(a[0])} ${n(a[1])}L${n(b[0])} ${n(b[1])}"/>`; }
    const b = (s: number, off: number, on: number, d: string) => { const [x, y] = at(s, off, on); t += `<g class="post" transform="translate(${n(x)} ${n(y)})">${d}</g>`; }; b(0, 0, -46 * wide, START_BOARD); b(m.finish, 44 * wide, 0, FINISH_BOARD);
    this.marks.innerHTML = t; this.names.innerHTML = names; for (const e of [this.svg, this.names]) { e.classList.add('known'); e.classList.toggle('kept', atOnce); } if (atOnce) this.curve = 1; this.dirty = true; if (this.his) this.words = [...this.names.querySelectorAll('text')].map(e => { const w = e.textContent!.length * 6, k = e.getAttribute('class'); return { e, x: +e.getAttribute('x')! + (k === 'start' ? w : k === 'end' ? -w : 0), y: +e.getAttribute('y')!, w }; });
  }
  tick(dt: number) {
    if (this.map && this.curve < 1) { this.curve = Math.min(1, this.curve + dt / 1.2); this.dirty = true; } if (this.dirty) { this.shape(); this.dirty = false; } for (const l of this.lanes) l.tick(dt);
    for (const w of this.words) w.e.classList.toggle('under', this.lanes.some(l => (l === this.own || this.met) && Math.hypot(Math.max(0, Math.abs(l.cx - w.x) - w.w), Math.max(0, Math.abs(l.cy - w.y) - 9)) < 22));   // a number steps aside while a disc passes
  }
}

// ------------------------------------------------------------------ from page to page
/** The centre line is kept for the page of the race that comes next (only as long as this window is open), so that the drawing stands there from the first moment as it was left. */
const KEY = 'trollvei84.road';
export function keepRoad(x: ArrayLike<number>, y: ArrayLike<number>, z: ArrayLike<number>, length: number) { const n = Math.min(900, x.length), pick = (a: ArrayLike<number>) => Array.from({ length: n }, (_, i) => { const t = i / (n - 1) * (a.length - 1), k = Math.min(a.length - 2, Math.floor(t)); return Math.round((a[k] + (a[k + 1] - a[k]) * (t - k)) * 1000) / 1000; }); try { sessionStorage.setItem(KEY, JSON.stringify([length, pick(x), pick(y), pick(z)])); } catch { /* then it bends once more */ } }
export function keptRoad(): StageMap | null { try { const [l, x, y, z] = JSON.parse(sessionStorage.getItem(KEY) ?? ''); return l > 100 && x.length > 100 && x.length === y.length && x.length === z.length ? new StageMap(x, y, z, l) : null; } catch { return null; } }
