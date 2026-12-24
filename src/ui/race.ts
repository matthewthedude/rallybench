/** What an online race adds to the interface: the start list in the room, the opponent on the instruments, the result. */
import type { RaceView } from '../game/race';
import type { LinkState } from '../net/link';
import type { HudState } from '../types';
import { Flag, Txt, h } from './dom';
import { clock, delta, distance, speed, type Units } from './format';
import type { StageMap } from './map';
import { authorLink, figures, inked, type LoadMate } from './pages';
import { paper } from './paper';
import { keys } from './widgets';

/** The race of this page as the interface needs it (App). */
export interface RaceDesk {
  /** code of the room and the address for the friend */ readonly code: string; readonly address: string;
  /** side 0 = has opened the room and drives number 84 */ readonly link: LinkState; readonly side: number; readonly state: 'lobby' | 'go' | 'race' | 'over'; readonly view: RaceView;
  /** how far his page is with loading, 0 … 1, and who he is: known before both have the game */ readonly far: number; readonly name: string; /** the own page is so far */ loads(part: number): void;
  ready(on: boolean): void; /** out of the race, back to the room */ lobby(): void; /** out of the room, back to the game for one */ leave(): void; called(name: string): void;
}
/** Start numbers by side, the same as on the cars (src/render/paint.ts). */
export const NUMBERS = [84, 17];
/** Up to this ping the cars can touch each other; it is what HITS of src/game/race.ts comes to. */
const FAR = 190;
export const nameOf = (v: RaceView) => v.name || 'Your friend';
const upper = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);

/** Copies the address of the room; the button says for a moment whether that has worked. */
export function copyLink(desk: RaceDesk, say: (t: string) => void) { (navigator.clipboard?.writeText(desk.address) ?? Promise.reject()).then(() => say('Copied'), () => say('Not allowed here')); setTimeout(() => say('Copy link'), 1600); }

let ruler: CanvasRenderingContext2D | null = null;
/** A name in ink, written smaller when it is too long for its place: size = usual height of the letters, room = width of the place, both in rem. */
function named(t: string, n: number, size: number, room: number): HTMLElement {
  ruler ??= document.createElement('canvas').getContext('2d')!; ruler.font = "700 100px Trollvei, 'DIN Alternate', Bahnschrift, sans-serif"; const e = inked(h('bdi', '', t), n), w = ruler.measureText(t).width / 100 * size; if (w > room) e.style.fontSize = Math.max(room / w, .5) * size + 'rem'; return e;
}

/** A place on the paper that is only written anew when its text changes. */
class Cell { readonly el: HTMLElement; private last = '\0'; constructor(cls: string, private make: (t: string) => Node | string = t => t) { this.el = h('span', cls); } set(t: string) { if (t === this.last) return; this.last = t; this.el.replaceChildren(...(t ? [this.make(t)] : [])); } }

// ------------------------------------------------------------------ the loading screen
/** Beside the own figure: how far the friend is. As long as nobody is there the link can be copied already. */
export class Arrival implements LoadMate {
  readonly el: HTMLElement; private no = new Txt(); private pct = new Txt(); private name = new Txt(); private more = new Txt(); private free: Flag; private shown = 0; private label: HTMLElement;
  constructor(private desk: RaceDesk) {
    const no = h('b', 'number'), pct = h('b', 'pct'), name = h('b', 'step'), more = h('span', 'detail'), b = h('button', 'tolink', this.label = h('span', '', 'Copy link'), keys('Enter')); no.append(this.no.node); pct.append(this.pct.node, h('small', '', '%')); name.append(this.name.node); more.append(this.more.node); b.type = 'button'; b.addEventListener('mousedown', e => e.preventDefault()); b.addEventListener('click', () => this.ok()); this.el = h('div', 'state mate', no, pct, h('div', '', name, more), b); this.free = new Flag(this.el, 'free');
  }
  get numbers() { const k = this.desk.side ? 1 : 0; return [String(NUMBERS[k]), String(NUMBERS[1 - k])] as const; }
  get here() { return this.desk.link === 'linked'; }
  get far() { return this.desk.far; }
  tick(dt: number) {
    const d = this.desk, at = d.link, f = this.here ? d.far : 0; this.shown = f ? this.shown + (f - this.shown) * (1 - Math.exp(-dt * 5)) : 0; if (Math.abs(f - this.shown) < 5e-4) this.shown = f; this.no.set(this.numbers[1]); this.free.set(at === 'alone'); this.el.dataset.link = at;
    this.pct.set(String(Math.floor(this.shown * 100 + 1e-6))); this.name.set(at === 'linked' ? d.name || 'Your friend' : at === 'alone' ? 'Nobody here yet' : at === 'full' ? 'The room is full' : at === 'off' ? 'No connection' : ''); this.more.set(at === 'linked' ? (d.far < 1 ? 'is loading the game too' : 'waits for you in the room') : at === 'alone' ? 'Your friend can come while it loads' : at === 'full' ? 'Two drivers are in there already' : at === 'off' ? 'The server cannot be reached, trying again' : '');
  }
  ok() { if (this.desk.link !== 'alone') return false; copyLink(this.desk, t => { this.label.textContent = t; }); return true; }
}

// ------------------------------------------------------------------ the room
export class StartList {
  readonly el: HTMLElement; private rows: { name: Cell; is: Cell; mine: Flag }[]; private rule = new Txt(); private bad: Flag;

  constructor(private desk: RaceDesk) {
    paper(document.documentElement); const rows = h('div', 'rows', h('span', 'th', 'No.'), h('span', 'th', 'Driver'), h('span', 'th'));
    this.rows = NUMBERS.map((n, i) => { const name = new Cell('name', t => named(t, i + 2, .36, 2.7)), is = new Cell('is', t => (t === 'Ready' ? h('b', 'ok', t) : t)), line = h('div', 'line', h('b', 'no', String(n)), name.el, is.el); rows.append(line); return { name, is, mine: new Flag(line, 'mine') }; });
    const rule = h('p', 'rule'); rule.append(this.rule.node); this.bad = new Flag(rule, 'bad');
    this.el = h('div', 'paper card startlist', h('header', '', h('div', '', h('h2', '', 'Start list'), h('p', '', 'Trollvei 84, special stage 7')), h('span', 'box', 'SS7')), rows, h('div', 'room', h('small', '', 'Room'), h('span', 'code', ...figures(desk.code, 5))), rule);
  }

  /** me = the own name */
  update(me: string) {
    const d = this.desk, v = d.view, k = d.side ? 1 : 0, own = this.rows[k], other = this.rows[1 - k], here = v.there === 'here'; own.mine.set(true); other.mine.set(false);
    own.name.set(me); own.is.set(v.me ? 'Ready' : 'not ready'); other.name.set(v.there === 'nobody' ? '' : d.name || '…'); other.is.set(v.there === 'nobody' ? (d.link === 'opening' ? '' : 'free') : !here ? `loading, ${Math.floor(d.far * 100)} %` : v.ready ? 'Ready' : 'not ready');
    const old = here && v.other; this.bad.set(old || d.link === 'full' || d.link === 'off');
    this.rule.set(d.link === 'full' ? 'Two drivers are in this room already. You get in when one of them leaves.' : d.link === 'off' && v.there === 'nobody' ? 'The server cannot be reached. Trying again.' : old ? 'The two games are not the same version. Load both pages again.' : v.there === 'nobody' ? 'Send the link to a friend. The race starts when both are ready.'
      : !v.ping ? 'Connecting' : `${v.direct ? 'Direct connection' : 'Connection over the server'}, ping ${Math.round(v.ping)} ms${v.ping > FAR ? '. Too slow for contact: the cars will pass through each other' : ''}`);
  }
}

// ------------------------------------------------------------------ the instruments
/** Below the clock: how far he is ahead or behind, and what is wrong with the line to him. */
export class RaceLine {
  readonly el = h('div', 'rival'); private gap = new Txt(); private who = new Txt(); private say = new Txt(); private on = new Flag(this.el, 'on'); private fast = new Flag(this.el, 'fast'); private apart = 0;
  constructor() { const d = h('b', 'd'), n = h('span', 'n'), s = h('span', 'say'); d.append(this.gap.node); n.append(this.who.node); s.append(this.say.node); this.el.append(d, n, s); }
  /** t = seconds on the clock */
  update(v: RaceView, t: number, drive: boolean) {
    const name = nameOf(v), g = v.gap; this.on.set(true); if (!drive || v.hits || v.silent || v.left || t < 1) this.apart = t; const alone = v.left;
    if (g === null || alone) { this.gap.set(''); this.who.set(alone ? '' : name); } else { this.gap.set(delta(g)); this.who.set((Math.abs(g) < .005 ? 'level with ' : g > 0 ? 'behind ' : 'ahead of ') + name + (v.fines ? `, +${v.fines.toFixed(0)} s` : '')); this.fast.set(g < 0); }
    this.say.set(v.left ? `${upper(name)} has left the race` : v.silent && drive ? `No signal from ${name}` : t - this.apart > 2 ? 'No contact: the connection is too slow' : '');
  }
}

// ------------------------------------------------------------------ the result
/** Seconds between two times as they stand on the card, in hundredths: whoever reads 56.63 and 56.64 there wants a winner. */
const later = (a: number, b: number) => { const n = (t: number) => Math.floor(t * 100 + 1e-6); return (n(a) - n(b)) / 100; };
/** Both time cards on one sheet; his fills in while he still drives. */
export class RaceCard {
  readonly el: HTMLElement; private cells: Cell[] = []; private stamps: HTMLElement[]; private top: Cell[]; private k: number;
  constructor(private desk: RaceDesk, private s: HudState, me: string, private map: StageMap | null, private units: Units) {
    paper(document.documentElement); const k = this.k = desk.side ? 1 : 0, r = s.result!, n = Math.max(r.splits.length, map?.splits.length ?? 3), rows = h('div', 'rows', h('span', 'th', 'Control')), col = (i: number) => (i === k ? 'mine' : 'his'); this.stamps = NUMBERS.map(() => h('span', 'win'));
    NUMBERS.forEach((no, i) => rows.append(h('span', 'th head ' + col(i), h('b', 'no', String(no)), named(i === k ? me : nameOf(desk.view), i + 3, .3, 2.05))));
    const line = (cls: string, label: string, note: string, mine: string, make: (t: string, q: number) => Node) => { const q = this.cells.length, his = new Cell('time his ' + cls, t => make(t, q + 5)), own = new Cell('time mine ' + cls, t => make(t, q)); own.set(mine); this.cells.push(his); rows.append(h('span', 'name ' + cls, label, note ? h('small', '', note) : null), ...(k ? [his.el, own.el] : [own.el, his.el])); }, time = (t: string, q: number) => (/\d:/.test(t) ? h('span', '', ...figures(t, q)) : h('small', 'later', t)), plain = (t: string, q: number) => (t === '–' ? h('span', '', t) : inked(h('b', '', t), q));
    for (let i = 0; i < n; i++) line('', 'Split ' + (i + 1), map ? distance(map.splits[i] - map.start, units) : '', r.splits[i] === undefined ? '–' : clock(r.splits[i], 2, true), time); line('red', 'Penalties', '', r.penalties ? `+${r.penalties.toFixed(0)} s` : '–', plain); line('total', 'Finish', '', clock(r.time, 2, true), time);
    const foot = (a: string, i: number) => { const c = new Cell('v', t => t); this.top[i] = c; return h('div', col(i), h('small', '', a), c.el, this.stamps[i]); }; this.top = []; this.el = h('div', 'paper card duel', h('header', '', h('div', '', h('h2', '', 'Result'), h('p', '', 'Trollvei 84, special stage 7')), h('span', 'box', 'SS7')), rows, h('div', 'foot', h('div'), foot('Top speed', 0), foot('Top speed', 1)), h('footer', '', new Date().toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric' }), authorLink('Made by'))); this.top[k].set(`${speed(r.topSpeed, units)} ${units}`); this.update();
  }

  /** What stands above the list: who has won and by how much. */
  words(): [title: string, text: string] {
    const v = this.desk.view, q = v.result, r = this.s.result!, name = nameOf(v); if (!q) { if (v.left) return ['Finished', `${upper(name)} has left the race`]; const togo = this.map ? Math.max(0, this.map.finish - v.progress * this.map.length) : 0; return ['Finished', v.silent ? `No signal from ${name}` : `${upper(name)} is still driving${togo > 0 ? ', ' + distance(togo, this.units) + ' to go' : ''}`]; }
    const d = later(q.time, r.time); return !d ? ['Dead heat', 'The same time to the hundredth'] : d > 0 ? ['You win', `${d.toFixed(2)} s ahead of ${name}`] : [`${upper(name)} wins`, `${(-d).toFixed(2)} s ahead of you`];
  }
  update() {
    const v = this.desk.view, q = v.result, n = this.cells.length - 2; for (let i = 0; i < n; i++) this.cells[i].set(!q ? '' : q.splits[i] === undefined ? '–' : clock(q.splits[i], 2, true)); this.cells[n].set(!q ? '' : q.penalties ? `+${q.penalties.toFixed(0)} s` : '–'); this.cells[n + 1].set(q ? clock(q.time, 2, true) : v.left ? 'has left' : 'still driving'); this.top[1 - this.k].set(q ? `${speed(q.topSpeed, this.units)} ${this.units}` : '–');
    const d = q ? later(q.time, this.s.result!.time) : 0, best = !d ? -1 : d > 0 ? this.k : 1 - this.k; this.stamps.forEach((e, i) => { const on = i === best; if (on !== !!e.textContent) e.textContent = on ? 'Winner' : ''; });
  }
}
