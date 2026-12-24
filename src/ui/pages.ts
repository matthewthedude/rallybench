/** The pages that do not need the running game: loading screen, controls, credits, time card, and the page for browsers that cannot show the stage. */
import type { HudState } from '../types';
import { AUTHOR, LOGO } from './author';
import { Txt, h, markup } from './dom';
import { clock, delta, distance, speed, type Units } from './format';
import type { StageMap } from './map';
import { paper } from './paper';
import { asText } from './results';
import { BigMap, keptRoad } from './roadmap';
import { driveHints } from './hud';
import { fileOf, STAGE } from '../stages';
import { sign } from './sign';
import { count, type Standing } from './times';
import { keys, pads } from './widgets';

const p = (cls: string, ...t: (string | Node)[]) => h('p', cls, ...t);

/** Link to the page of the author; `before` = words in front of the logo. */
export function authorLink(before = ''): HTMLAnchorElement { const a = h('a', 'author', before && h('span', '', before), markup(LOGO), h('span', 'who', AUTHOR.name)); a.href = AUTHOR.page; a.target = '_blank'; a.rel = 'noopener'; return a; }
/** The same link as two lines, large enough for a picture of the screen. ui.ts leaves it on every page and during the drive. */
export function madeBy(): HTMLAnchorElement { const a = authorLink(); a.classList.add('made'); a.replaceChildren(h('small', '', 'Made by'), h('span', 'line', ...a.childNodes)); return a; }

/** The road sign that is the title of the game: place and distance, as on the yellow signs beside Norwegian roads. */
export function titleSign(): HTMLElement { const e = h('div', 'titlesign'); e.append(sign(592, 108, 42), h('span', 'place', STAGE.sign[0]), h('span', 'km', STAGE.sign[1])); return e; }

/** Frame of the film as background; stays away when the file is missing. */
function still(): HTMLElement { const e = h('div', 'still'), img = new Image(); img.alt = ''; img.onload = () => { e.append(img); requestAnimationFrame(() => e.classList.add('on')); }; img.src = 'assets/' + fileOf('ui/still.avif'); return e; }

// ------------------------------------------------------------------ loading
export interface LoadPage { el: HTMLElement; set(progress: number, step: string, detail?: string): void; setMap(m: StageMap): void; tick(): void; /** Enter was pressed: true = it was meant for this page */ ok(): boolean }
/** The other player of an online race, while both pages load (Arrival in race.ts). */
export interface LoadMate { /** what stands beside the own figure */ readonly el: HTMLElement; /** start numbers: the own one, his */ readonly numbers: readonly [string, string]; /** his disc is on the drawing */ readonly met: boolean; /** the drawing, told before the first tick; he moves on it by himself */ draws(big: BigMap): void; /** below the keys: how to get away from here */ readonly quit?: HTMLElement; tick(dt: number): void; ok(): boolean }

/** mate = the page of a race: whoever else comes into the picture, and how far he is, is his business */
export function loadPage(mate: LoadMate | null = null): LoadPage {
  const step = new Txt(), detail = new Txt(), pct = new Txt(), name = h('b', 'step'), more = h('span', 'detail'), num = h('b', 'pct'), no = new Txt(), plate = h('b', 'number'), big = new BigMap(!!mate); name.append(step.node); more.append(detail.node); num.append(pct.node, h('small', '', '%')); plate.append(no.node);
  const el = h('section', mate ? 'load two' : 'load', still(), h('header', '', titleSign(), p('sub', STAGE.line + (mate ? ', widened for two cars' : ''))), big.el, h('div', 'state', mate ? plate : null, num, h('div', '', name, more)), mate?.el ?? null, h('footer', 'hints', ...driveHints()), mate?.quit ?? null); let last = performance.now();
  const road = mate && keptRoad(); if (road) big.setMap(road, true); mate?.draws(big);
  return {
    el, ok: () => mate?.ok() ?? false,
    set(f, s, more) { big.own.target = Math.max(big.own.target, Math.min(1, f)); if (s) step.set(s); if (more !== undefined) detail.set(more); },
    setMap(m) { big.setMap(m); },
    tick() {
      const now = performance.now(), dt = Math.min(.1, (now - last) / 1000); last = now;
      if (mate && big.his) { mate.tick(dt); big.met = mate.met; el.classList.toggle('both', mate.met); const [a, b] = mate.numbers; big.own.no.set(a); no.set(a); big.his.no.set(b); }
      big.tick(dt); pct.set(String(Math.floor(big.own.shown * 100 + 1e-6)));
    },
  };
}

// ------------------------------------------------------------------ controls
export type Keys = [group: string, rows: [what: string, keys: string, pad: string][]];
const CONTROLS: Keys[] = [
  ['Driving', [['Throttle', '↑ / W', 'RT'], ['Brake, reverse', '↓ / S', 'LT'], ['Steer', '← → / A D', 'Left_stick'], ['Handbrake', 'Space', 'A'], ['Gear up, gear down', 'E Q / Shift Z', 'RB LB'], ['Back to the road', 'R', 'Y']]],
  ['View', [['Camera', 'C', 'X'], ['Look back', 'V', 'B'], ['Look around, zoom', 'Mouse drag, Wheel', 'Right_stick'], ['Instruments on, off', 'H', ''], ['Full screen', 'F', '']]],
  ['Stage', [['Pause', 'Esc / P', 'Menu'], ['Restart', 'Enter', 'View']]]];
/** race = nothing stands still there and nobody starts again: other words, and the keys that only two need (more) */
export function controlsPage(race = false, more: Keys[1] = []): HTMLElement {
  const body = h('div', more.length ? 'body dense' : 'body', h('header', '', h('h2', '', 'Controls'), h('span', 'th', 'Keyboard'), h('span', 'th', 'Gamepad')));
  for (const [g, rows] of race ? [...CONTROLS.slice(0, 2), ['Race online', [['Menu, no pause', 'Esc / P', 'Menu'], ...more]] satisfies Keys] : CONTROLS) { const f = h('div', 'group', h('h3', '', g)); for (const [a, k, b] of rows) f.append(h('span', 'name', a), keys(k), b ? pads(b) : h('span')); body.append(f); } return body;
}

// ------------------------------------------------------------------ credits
const CREDITS: [string, string | (() => Node)][] = [['Made by', () => authorLink()], ['Film and game', 'Made with Claude: first a short film in Blender, then the same stage for the browser.'], ['Surfaces and sky', 'Scans from Poly Haven, public domain (CC0). Thank you.'],
  ['Everything else', 'Car, driver, road, forest, rain and sound were drawn, modelled or computed for this stage.'], ['Not real', 'VARG R4, KESTREL, NORDLYS, HALDEN, ISBRE, FJELLRADIO, the stages Trollvei and Bealach na Mara and the village of Port Fearna are invented.']];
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
  paper(document.documentElement); const el = h('div', 'paper card', head('Time card', driver ? h('span', 'who', 'Driver', inked(h('bdi', '', driver), 3)) : 'Special stage ' + STAGE.number, h('span', 'box', '84')), rows, h('div', 'foot', foot('Top speed', `${speed(r.topSpeed, units)} ${units}`), foot('Average', whole ? `${speed(way / Math.max(1, r.time - r.penalties), units)} ${units}` : '–'), foot('Best time', best === null ? '–' : clock(best, 2, true)), ...place), h('footer', '', 'Trollvei 84, special stage ' + STAGE.number, authorLink('Made by')), stamp);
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
/** Who has WebGPU, and from which version on. State of December 2026, kept at github.com/gpuweb/gpuweb/wiki/Implementation-Status */
const HAVE = [['Chrome, Edge', '113 or newer on Windows and Mac'], ['Safari', '26 or newer on Mac'], ['Firefox', '141 or newer on Windows, 147 on Macs with an Apple chip'], ['Linux', 'Chrome 144 or newer, not with every graphics card']];
/** On Linux it depends on the graphics card. */
const LINUX = [['Intel', 'Chrome 144 or newer, from the 11th Core generation on'], ['NVIDIA', 'Chrome 147 or newer on Wayland, driver 535 or newer'], ['Firefox', 'only the Nightly version']];
/** With every other card there Chrome can do it, but does not dare to by itself. No page may open such an address, so it stands there to be copied. */
const SWITCHES = ['chrome://flags/#enable-unsafe-webgpu', 'chrome://flags/#enable-vulkan'];
const onLinux = () => /Linux/.test(navigator.userAgent) && !/Android/.test(navigator.userAgent);

export function fatalPage(title: string, text: string[], reason = ''): HTMLElement {
  const again = h('button', 'again', 'Try again'); again.type = 'button'; again.addEventListener('click', () => location.reload()); const body = h('div', 'words', h('h1', '', title || 'This browser cannot show the stage'));
  if (title) for (const t of text) { if (t) body.append(p('', t)); }
  else {
    const linux = onLinux(), t = h('div', 'table'); for (const [b, v] of linux ? LINUX : HAVE) t.append(h('b', '', b), h('span', '', v));
    body.append(p('', `It is drawn with WebGPU. ${linux ? 'On Linux these have it:' : 'These browsers have it:'}`), t);
    if (linux) { const s = h('div', 'switches'); for (const a of SWITCHES) s.append(h('code', '', a)); body.append(p('', 'With any other card, AMD too, it has to be switched on. Open both addresses in Chrome, choose Enabled, then restart it:'), s); }
    body.append(p('small', 'Is yours on the list? Then turn on hardware acceleration in its settings and update the graphics driver.'));
  }
  if (reason) body.append(p('small', reason)); body.append(again); return h('section', 'fatal', still(), h('div', 'tape'), body, h('div', 'tape'));
}
