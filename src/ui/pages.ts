/** The pages that do not need the running game: loading screen, controls, credits, time card, and the page for browsers that cannot show the stage. */
import type { HudState } from '../types';
import { AUTHOR, LOGO } from './author';
import { Txt, h, markup } from './dom';
import { FINISH_BOARD, START_BOARD } from './drawings';
import { clock, delta, distance, speed, type Units } from './format';
import type { Place, StageMap } from './map';
import { paper } from './paper';
import { asText } from './results';
import { driveHints } from './hud';
import { sign } from './sign';
import { count, type Standing } from './times';
import { keys, pads } from './widgets';

const rem = (px: number) => (px / 100).toFixed(4) + 'rem';
const p = (cls: string, ...t: (string | Node)[]) => h('p', cls, ...t);

/** Link to the page of the author; `before` = words in front of the logo. */
export function authorLink(before = ''): HTMLAnchorElement { const a = h('a', 'author', before && h('span', '', before), markup(LOGO), h('span', 'who', AUTHOR.name)); a.href = AUTHOR.page; a.target = '_blank'; a.rel = 'noopener'; return a; }
/** The same link as two lines, large enough for a picture of the screen. ui.ts leaves it on every page and during the drive. */
export function madeBy(): HTMLAnchorElement { const a = authorLink(); a.classList.add('made'); a.replaceChildren(h('small', '', 'Made by'), h('span', 'line', ...a.childNodes)); return a; }

/** The road sign that is the title of the game: place and distance, as on the yellow signs beside Norwegian roads. */
export function titleSign(): HTMLElement { const e = h('div', 'titlesign'); e.append(sign(592, 108, 42), h('span', 'place', 'Trollvei'), h('span', 'km', '84')); return e; }

/** Frame of the film as background; stays away when the file is missing. */
function still(): HTMLElement { const e = h('div', 'still'), img = new Image(); img.alt = ''; img.onload = () => { e.append(img); requestAnimationFrame(() => e.classList.add('on')); }; img.src = 'assets/ui/still.avif'; return e; }

// ------------------------------------------------------------------ loading
export interface LoadPage { el: HTMLElement; set(progress: number, step: string, detail?: string): void; setMap(m: StageMap): void; tick(): void; /** Enter was pressed: true = it was meant for this page */ ok(): boolean }
/** The other player of an online race, while both pages load (Arrival in race.ts). */
export interface LoadMate { /** what stands beside the own figure */ readonly el: HTMLElement; /** start numbers: the own one, his */ readonly numbers: readonly [string, string]; /** is he there, and how far, 0 … 1 */ readonly here: boolean; readonly far: number; tick(dt: number): void; ok(): boolean }

const MAP_W = 1440, MAP_H = 560, EDGE = 30, PTS = 320;
/** For a race the road has two lanes. Units from the middle of the road to the middle of a lane, and from there to the disc with the start number. */
const LANE = 7, DISC = 28;

/** A line that fills up from the start to the finish; at its end runs a point, in a race with the start number beside it. off = to the right of the driving direction. */
class Lane {
  readonly road = part('path', 'road'); readonly done = part('path', 'done'); readonly out = part('path', 'out'); readonly head = part('g', 'head'); target = 0; shown = 0; readonly no = new Txt(); /** middle of the disc */ cx = 0; cy = 0; private disc: SVGElement | null = null; private X = new Float32Array(PTS); private Y = new Float32Array(PTS); private L = new Float32Array(PTS); private end = PTS - 1;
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
    const { X, Y, L, end } = this; this.shown += (this.target - this.shown) * (1 - Math.exp(-dt * 5)); if (Math.abs(this.target - this.shown) < 5e-4) this.shown = this.target; const i = this.shown * end, k = Math.min(PTS - 2, Math.floor(i)), f = i - k, dx = X[k + 1] - X[k], dy = Y[k + 1] - Y[k];
    this.done.style.strokeDashoffset = String(L[end] - (L[k] + (L[k + 1] - L[k]) * f)); this.head.style.transform = `translate(${(X[k] + dx * f).toFixed(2)}px,${(Y[k] + dy * f).toFixed(2)}px)`; if (this.disc) { const n = Math.sign(this.off) * DISC / (Math.hypot(dx, dy) || 1); this.disc.style.transform = `translate(${(-dy * n).toFixed(2)}px,${(dx * n).toFixed(2)}px)`; this.cx = X[k] + dx * f - dy * n; this.cy = Y[k] + dy * f + dx * n; }
  }
}
const part = (name: string, cls: string) => { const e = document.createElementNS('http://www.w3.org/2000/svg', name); if (cls) e.setAttribute('class', cls); return e; };

export function loadPage(mate: LoadMate | null = null): LoadPage {
  const step = new Txt(), detail = new Txt(), pct = new Txt(), name = h('b', 'step'), more = h('span', 'detail'), num = h('b', 'pct'), box = h('div', 'bigmap'), no = new Txt(), plate = h('b', 'number'); name.append(step.node); more.append(detail.node); num.append(pct.node, h('small', '', '%')); plate.append(no.node);
  const el = h('section', mate ? 'load two' : 'load', still(), h('header', '', titleSign(), p('sub', mate ? 'Special stage 7, wet tarmac, widened for two cars' : 'Special stage 7, wet tarmac')), box, h('div', 'state', mate ? plate : null, num, h('div', '', name, more)), mate?.el ?? null,
    h('footer', 'hints', ...driveHints()));
  // the drawing: a straight road until the stage is known, then it bends into the real one
  const svg = markup(`<svg viewBox="0 0 ${MAP_W} ${MAP_H}" style="width:${rem(MAP_W)};height:${rem(MAP_H)}"><path class="case"/><g class="lanes"></g><g class="marks"></g></svg>`); box.append(svg);
  const edge = svg.querySelector<SVGPathElement>('.case')!, marks = svg.querySelector<SVGGElement>('.marks')!, pos: Place = { x: 0, y: 0, a: 0 }, own = new Lane(mate ? -LANE : 0), his = mate ? new Lane(LANE, 'his') : null, lanes = his ? [his, own] : [own], wide = mate ? 1.4 : 1;
  for (const c of ['out', 'road', 'done'] as const) for (const l of lanes) svg.querySelector('.lanes')!.append(l[c]); for (const l of lanes) svg.append(l.head);
  const X = new Float32Array(PTS), Y = new Float32Array(PTS); let map: StageMap | null = null, scale = 1, oy = 0, curve = 0, last = performance.now(), dirty = true, end = PTS - 1, words: { e: Element; x: number; y: number; w: number }[] = [];   // end = the point that is the finish
  const shape = () => {
    const e = curve < .5 ? 4 * curve ** 3 : 1 - (2 - 2 * curve) ** 3 / 2, d: string[] = [];
    for (let i = 0; i < PTS; i++) { const f = i / (PTS - 1); let x = EDGE + f * (MAP_W - 2 * EDGE), y = MAP_H / 2; if (map) { map.at(f * map.length, pos); x += (EDGE + pos.x * scale - x) * e; y += (oy + pos.y * scale - y) * e; } X[i] = x; Y[i] = y; d.push(x.toFixed(1) + ' ' + y.toFixed(1)); }
    edge.setAttribute('d', 'M' + d.join('L')); for (const l of lanes) l.shape(X, Y, end);
  };
  shape();
  return {
    el, ok: () => mate?.ok() ?? false,
    set(f, s, more) { own.target = Math.max(own.target, Math.min(1, f)); if (s) step.set(s); if (more !== undefined) detail.set(more); },
    setMap(m) {
      map = m; end = Math.round(m.finish / m.length * (PTS - 1)); scale = (MAP_W - 2 * EDGE) / m.w; oy = (MAP_H - m.h * scale) / 2; const n = (v: number) => v.toFixed(1); let t = '';
      /** page coordinates beside the road: `off` to the right of the driving direction, `on` ahead */
      const at = (s: number, off: number, on = 0) => { m.at(s, pos); return [EDGE + pos.x * scale - Math.sin(pos.a) * off + Math.cos(pos.a) * on, oy + pos.y * scale + Math.cos(pos.a) * off + Math.sin(pos.a) * on]; };
      const label = (s: number, off: number, text: string) => { const [x, y] = at(s, off * wide), side = Math.sin(pos.a) * -Math.sign(off); t += `<text x="${n(x)}" y="${n(y)}" class="${side > .45 ? 'start' : side < -.45 ? 'end' : ''}">${text}</text>`; };
      for (const c of m.corners) if (c.s0 < m.finish - 40) label(c.apex, -c.side * 30, c.grade === 1 ? 'hairpin' : String(c.grade)); if (m.jump) label(m.jump, 30, 'jump');
      for (const s of [...m.splits, m.finish]) { const a = at(s, -14 * wide), b = at(s, 14 * wide); t += `<path class="split" d="M${n(a[0])} ${n(a[1])}L${n(b[0])} ${n(b[1])}"/>`; }
      const b = (s: number, off: number, on: number, d: string) => { const [x, y] = at(s, off, on); t += `<g class="post" transform="translate(${n(x)} ${n(y)})">${d}</g>`; }; b(0, 0, -46 * wide, START_BOARD); b(m.finish, 44 * wide, 0, FINISH_BOARD);
      marks.innerHTML = t; svg.classList.add('known'); dirty = true; if (his) words = [...marks.querySelectorAll('text')].map(e => { const w = e.textContent!.length * 6, k = e.getAttribute('class'); return { e, x: +e.getAttribute('x')! + (k === 'start' ? w : k === 'end' ? -w : 0), y: +e.getAttribute('y')!, w }; });
    },
    tick() {
      const now = performance.now(), dt = Math.min(.1, (now - last) / 1000); last = now; if (map && curve < 1) { curve = Math.min(1, curve + dt / 1.2); dirty = true; } if (dirty) { shape(); dirty = false; }
      if (mate && his) { mate.tick(dt); his.target = mate.here ? mate.far : 0; el.classList.toggle('both', mate.here); const [a, b] = mate.numbers; own.no.set(a); no.set(a); his.no.set(b); } for (const l of lanes) l.tick(dt);
      for (const w of words) w.e.classList.toggle('under', lanes.some(l => (l === own || mate!.here) && Math.hypot(Math.max(0, Math.abs(l.cx - w.x) - w.w), Math.max(0, Math.abs(l.cy - w.y) - 9)) < 22));   // a number steps aside while a disc passes
      pct.set(String(Math.floor(own.shown * 100 + 1e-6)));
    },
  };
}

// ------------------------------------------------------------------ controls
const CONTROLS: [group: string, rows: [string, string, string][]][] = [
  ['Driving', [['Throttle', '↑ / W', 'RT'], ['Brake, reverse', '↓ / S', 'LT'], ['Steer', '← → / A D', 'Left_stick'], ['Handbrake', 'Space', 'A'], ['Gear up, gear down', 'E Q / Shift Z', 'RB LB'], ['Back to the road', 'R', 'Y']]],
  ['View', [['Camera', 'C', 'X'], ['Look back', 'V', 'B'], ['Look around, zoom', 'Mouse drag, Wheel', 'Right_stick'], ['Instruments on, off', 'H', ''], ['Full screen', 'F', '']]],
  ['Stage', [['Pause', 'Esc / P', 'Menu'], ['Restart', 'Enter', 'View']]]];
export function controlsPage(): HTMLElement {
  const body = h('div', 'body', h('header', '', h('h2', '', 'Controls'), h('span', 'th', 'Keyboard'), h('span', 'th', 'Gamepad')));
  for (const [g, rows] of CONTROLS) { const f = h('div', 'group', h('h3', '', g)); for (const [a, k, b] of rows) f.append(h('span', 'name', a), keys(k), b ? pads(b) : h('span')); body.append(f); } return body;
}

// ------------------------------------------------------------------ credits
const CREDITS: [string, string | (() => Node)][] = [['Made by', () => authorLink()], ['Film and game', 'Made with Claude: first a short film in Blender, then the same stage for the browser.'], ['Surfaces and sky', 'Scans from Poly Haven, public domain (CC0). Thank you.'],
  ['Everything else', 'Car, driver, road, forest, rain and sound were drawn, modelled or computed for this stage.'], ['Not real', 'VARG R4, KESTREL, NORDLYS, HALDEN, ISBRE, FJELLRADIO and the Trollvei stage are invented.']];
export function creditsPage(): HTMLElement { const l = h('dl'); for (const [who, what] of CREDITS) l.append(h('dt', '', who), h('dd', '', typeof what === 'string' ? what : what())); return h('div', 'body', h('header', '', h('h2', '', 'Credits')), l); }

// ------------------------------------------------------------------ paper: the time card
const head = (left: string, line: string | Node, right: Node) => h('header', '', h('div', '', h('h2', '', left), p('', line)), right);
/** Something that was stamped or written on the form; n = number of the row, so that the ink is worn differently everywhere. */
export const inked = <E extends HTMLElement>(e: E, n: number): E => { e.classList.add('inked'); e.style.setProperty('--n', String(n)); return e; };
/** A stamped time: the form has a box for every figure, colon and point are printed. */
export function figures(t: string, n: number): Node[] {
  return [...t].map(c => { if (!/[0-9A-Z]/.test(c)) return h('span', 'pt', c); return h('span', 'fig', inked(h('b', '', c), n)); });
}

/** world(): fills in the place in the table of the world as soon as it is known, null = the table cannot be reached. known = the driver's best run is another one. */
export function card(s: HudState, map: StageMap | null, units: Units, driver = '', ranked = false): { el: HTMLElement; text: string; world(w: Standing | null, known?: boolean): void } {
  const r = s.result ?? { time: s.time, splits: [], penalties: 0, best: false, previousBest: null, topSpeed: 0 }, way = map ? map.finish - map.start : 1490, whole = r.splits.length === (map?.splits.length ?? 3), best = r.best ? r.time : r.previousBest, rows = h('div', 'rows', h('span', 'th', 'Control'), h('span', 'th', 'Time'), h('span', 'th', 'To best')); let n = 0;
  const row = (cls: string, a: string, b: string, time: Node[], diff: Node | string) => { rows.append(h('span', 'name ' + cls, a, h('small', '', b)), h('span', 'time ' + cls, ...time), h('span', 'diff ' + cls, typeof diff !== 'string' ? diff : diff ? inked(h('b', '', diff), n) : null)); n++; };
  r.splits.forEach((t, i) => { const d = s.splits[i]?.delta; row('', 'Split ' + (i + 1), map ? distance(map.splits[i] - map.start, units) : '', figures(clock(t, 2, true), n), d == null ? '' : delta(d)); }); if (r.penalties) row('red', 'Penalties', '', [inked(h('b', '', `+${r.penalties.toFixed(0)} s`), n)], h('small', '', 'in the time'));
  row('total', 'Finish', distance(way, units), figures(clock(r.time, 2, true), n), r.previousBest !== null ? delta(r.time - r.previousBest) : '');
  const foot = (a: string, b: string) => h('div', '', h('small', '', a), h('b', '', b)), stamp = r.best ? h('div', 'stamp', r.previousBest === null ? 'First time' : 'New best') : null; stamp?.style.setProperty('--n', String(n + 1)); const place = ranked ? [foot('Place in the world', ''), foot('To the first', ''), foot('To the next', '')] : [];
  paper(document.documentElement); const el = h('div', 'paper card', head('Time card', driver ? h('span', 'who', 'Driver', inked(h('bdi', '', driver), 3)) : 'Special stage 7', h('span', 'box', '84')), rows, h('div', 'foot', foot('Top speed', `${speed(r.topSpeed, units)} ${units}`), foot('Average', whole ? `${speed(way / Math.max(1, r.time - r.penalties), units)} ${units}` : '–'), foot('Best time', best === null ? '–' : clock(best, 2, true)), ...place), h('footer', '', 'Trollvei 84, special stage 7', authorLink('Made by')), stamp);
  const fill = (i: number, a: string, b: string) => { place[i].firstElementChild!.textContent = a; place[i].lastElementChild!.replaceChildren(...b ? [inked(h('span', '', b), i + 5)] : []); };
  return { el, text: asText(r, way, units, driver), world(w, known = false) {
    if (!ranked) return; if (!w) { place[0].replaceChildren(h('small', 'later', 'The world table cannot be reached now, your best run is sent later.')); place[1].remove(); place[2].remove(); return; }
    fill(0, known ? 'Your best in the world' : 'Place in the world', `${count(w.place)} of ${count(w.of)}`); fill(1, 'To the first', w.first ? delta(w.first) : '–'); fill(2, !w.next ? 'To the next' : w.next.top ? `To the top ${w.next.place}` : `To place ${count(w.next.place)}`, w.next ? delta(w.next.behind) : '–'); if (stamp && !known && w.place === 1 && w.of > 1) stamp.textContent = 'World best';
  } };
}

// ------------------------------------------------------------------ the browser draws with the slow one of two graphics cards
/** Chrome on Windows does not follow the wish for the fast card (crbug.com/369219127); only the settings of Windows help. */
export function slowGpuNote(name: string): HTMLElement {
  const way = h('span', 'path'); for (const w of ['Windows Settings', 'System', 'Display', 'Graphics']) way.append(h('span', '', w)); const card = name.replace(/\s*\((TM|R|C)\)/gi, '').trim();
  return h('aside', 'gpu', p('', `Your browser uses ${card || 'the built-in graphics chip'}. If you have a faster graphics card:`), way, p('', 'Add your browser there, choose High performance, then restart the browser.'));
}

// ------------------------------------------------------------------ cannot run
export function fatalPage(title: string, text: string[], reason = ''): HTMLElement {
  const again = h('button', 'again', 'Try again'); again.type = 'button'; again.addEventListener('click', () => location.reload()); const body = h('div', 'words', h('h1', '', title || 'This browser cannot show the stage'));
  if (title) for (const t of text) { if (t) body.append(p('', t)); }
  else {
    const t = h('div', 'table'); for (const [b, v] of [['Chrome, Edge', '113 or newer on Windows and Mac'], ['Safari', '26 or newer on Mac'], ['Firefox', '141 or newer on Windows, 147 on Macs with an Apple chip'], ['Linux', 'Chrome 144 or newer, not with every graphics card']]) t.append(h('b', '', b), h('span', '', v));
    body.append(p('', 'It is drawn with WebGPU. These browsers have it:'), t, p('small', 'Is yours on the list? Then turn on hardware acceleration in its settings and update the graphics driver.'));
  }
  if (reason) body.append(p('small', reason)); body.append(again); return h('section', 'fatal', still(), h('div', 'tape'), body, h('div', 'tape'));
}
