/** Building blocks of the pages: the list with the road sign as cursor, the rows of the settings, key caps. */
import type { Settings } from '../types';
import { Flag, Txt, h, markup } from './dom';
import { ROWS, change, type Row } from './settings';
import { sign } from './sign';

export type Nav = 'up' | 'down' | 'left' | 'right' | 'ok' | 'back' | 'del';
/** id: the entry stays the same one when its text changes */
export interface Item { label: string; note?: string; run(): void; id?: string; /** left and right change something here */ turn?(d: number): void; /** another size than the rest: width, height, room above it, 1/100 rem */ size?: readonly [w: number, h: number, above: number] }
const same = (a: Item | undefined, b: Item) => !!a && (a.id ?? a.label) === (b.id ?? b.label);

/** Vertical list; the chosen entry stands on a road sign. */
export class List {
  readonly el = h('div', 'list'); index = 0; items: Item[] = []; private buttons: { b: HTMLButtonElement; label: Txt; note: Txt }[] = []; private plate: HTMLElement; /** where every entry begins; height of the sign that lies there now */ private tops: number[] = []; private tall = 0;
  constructor(items: Item[], private width = 480, private row = 72, private tail: (it: Item) => Node | null = () => null) {
    this.plate = h('div', 'cursor'); this.el.append(this.plate); this.el.style.setProperty('--row', row / 100 + 'rem'); this.el.style.width = width / 100 + 'rem'; this.set(items);
  }
  /** Other entries, or other words on them. The cursor stays on its entry; when that one is gone it goes to the first. Returns true when something else than before stands under it. */
  set(items: Item[]): boolean {
    const old = this.items[this.index], had = this.el.contains(document.activeElement); if (items.length === this.items.length && items.every((q, i) => same(this.items[i], q))) { this.items = items; items.forEach((q, i) => { this.label(i, q.label); if (q.note !== undefined) this.note(i, q.note); }); return false; }
    this.items = items; for (const q of this.buttons) q.b.remove(); let y = 0; this.tops = items.map(q => { const [, tall, above] = q.size ?? [0, this.row, 0], top = y + above; y = top + tall; return top; });
    this.buttons = items.map((it, i) => { const label = new Txt(), note = new Txt(), a = h('span'), c = h('small'), b = h('button', 'item', a, c, this.tail(it)); if (it.id) b.dataset.id = it.id; if (it.size) { b.style.setProperty('--row', it.size[1] / 100 + 'rem'); b.style.width = it.size[0] / 100 + 'rem'; b.style.marginTop = it.size[2] / 100 + 'rem'; } a.append(label.node); c.append(note.node); label.set(it.label); note.set(it.note ?? ''); b.type = 'button'; b.addEventListener('pointermove', () => this.select(i)); b.addEventListener('click', () => { this.select(i); this.items[i].run(); }); this.el.append(b); return { b, label, note }; });
    const k = old ? items.findIndex(q => same(old, q)) : 0; this.select(Math.max(0, k), had); return !!old && k < 0;
  }
  note(i: number, text: string) { this.buttons[i]?.note.set(text); }
  label(i: number, text: string) { this.buttons[i]?.label.set(text); }
  select(i: number, focus = true) { this.index = i; const [w, tall] = this.items[i].size ?? [this.width, this.row]; if (tall !== this.tall) { this.tall = tall; this.plate.replaceChildren(sign(w, tall)); } this.plate.style.transform = `translateY(${this.tops[i] / 100}rem)`; this.buttons.forEach(({ b }, k) => { b.classList.toggle('sel', k === i); b.tabIndex = k === i ? 0 : -1; }); if (focus) this.buttons[i].b.focus({ preventScroll: true }); }
  nav(n: Nav): boolean {
    const k = this.items.length; if (n === 'up') this.select((this.index + k - 1) % k); else if (n === 'down') this.select((this.index + 1) % k); else if (n === 'ok') this.items[this.index].run(); else if ((n === 'left' || n === 'right') && this.items[this.index].turn) this.items[this.index].turn!(n === 'left' ? -1 : 1); else return false; return true;
  }
}

/** A slide with two or three places, for a choice that belongs to the race that comes. It stands at the end of an entry of a list, which moves it with the arrow keys and Enter (Item.turn, Item.run); the mouse takes a place at once. */
export class Switch<T extends string> {
  readonly el = h('span', 'switch', h('i')); private marks: Flag[] = []; private at = -1;
  constructor(private places: readonly (readonly [value: T, label: string])[], pick: (t: T) => void) { this.el.style.setProperty('--n', String(places.length)); for (const [t, label] of places) { const b = h('b', '', label); b.addEventListener('click', e => { e.stopPropagation(); pick(t); }); this.marks.push(new Flag(b, 'on')); this.el.append(b); } }
  set(t: T) { const k = this.places.findIndex(q => q[0] === t); if (k === this.at) return; this.at = k; this.el.style.setProperty('--at', String(k)); this.marks.forEach((m, i) => m.set(i === k)); }
  /** One place to the left or right, it stops at the ends; Enter goes round. */
  static turned<T extends string>(places: readonly (readonly [T, string])[], t: T, d: number, round = false): T { const n = places.length, k = places.findIndex(q => q[0] === t) + d; return places[round ? (k + n) % n : Math.min(n - 1, Math.max(0, k))][0]; }
}

/** Something that can be longer than its place: the edge behind which there is more gets soft, so that nobody takes half a row for a mistake. The less there is, the narrower. */
export function longer<T extends HTMLElement>(e: T): T { const soft = (px: number) => Math.min(1, Math.max(0, px - 2) / 40).toFixed(2), look = () => { e.style.setProperty('--above', soft(e.scrollTop)); e.style.setProperty('--below', soft(e.scrollHeight - e.scrollTop - e.clientHeight)); }; e.classList.add('longer'); e.addEventListener('scroll', look, { passive: true }); new ResizeObserver(look).observe(e); return e; }

/** Settings as rows: name on the left, on the right a value between arrows or a scale with a pointer. */
export class SettingsRows {
  readonly el = h('div', 'rows'); index = 0; private rows: { r: Row; el: HTMLElement; paint(): void }[] = [];
  constructor(private value: Settings, private changed: (s: Settings) => void, private help: (r: Row) => void, without: readonly Row[] = []) {
    let group = this.el;
    ROWS.filter(r => !without.includes(r)).forEach((r, i) => {
      if (r.group) this.el.append(group = h('div', 'group', h('h3', '', r.group)));
      const val = h('span', 'value'), box = h('div', 'control'), el = h('div', 'row', h('span', 'name', r.label), box); el.tabIndex = -1; el.setAttribute('role', r.kind === 'scale' ? 'slider' : 'listbox'); el.setAttribute('aria-label', r.label);
      const arrow = (d: number) => { const b = h('button', 'nudge ' + (d < 0 ? 'less' : 'more')); b.type = 'button'; b.tabIndex = -1; b.setAttribute('aria-label', d < 0 ? 'less' : 'more'); b.append(markup('<svg viewBox="0 0 10 16"><path d="M1 1L9 8L1 15Z"/></svg>')); b.addEventListener('click', () => { this.select(i); this.step(d); }); return b; };
      const less = arrow(-1), more = arrow(1), ends = (a: boolean, b: boolean) => { less.classList.toggle('end', a); more.classList.toggle('end', b); }; let paint: () => void;
      if (r.kind === 'choice') { box.append(less, val, more); paint = () => { const k = r.options.findIndex(o => o[0] === this.value[r.key]); val.textContent = r.options[k]?.[1] ?? String(this.value[r.key]); ends(k <= 0, k >= r.options.length - 1); }; }
      else {
        // a scale like on an instrument: ticks, a line up to the pointer
        const n = Math.round((r.max - r.min) / r.step), ticks = Array.from({ length: n + 1 }, (_, k) => `M${(k / n * 200).toFixed(1)} ${k % 5 ? 8 : 3}V17`).join(''), scale = markup(`<svg class="scale" viewBox="-6 0 212 24"><path class="ticks" d="${ticks}"/><path class="done" d="M0 17H200"/><path class="pointer" d="M0 17L-6.5 24H6.5Z M-1.5 0H1.5V18H-1.5Z"/></svg>`), ptr = scale.querySelector<SVGElement>('.pointer')!, done = scale.querySelector<SVGElement>('.done')!;
        const at = (e: PointerEvent) => { const b = scale.getBoundingClientRect(), x = ((e.clientX - b.left) / b.width * 212 - 6) / 200; this.put(Math.round(x * n) * r.step + r.min); };
        scale.addEventListener('pointerdown', e => { this.select(i); scale.setPointerCapture(e.pointerId); at(e); }); scale.addEventListener('pointermove', e => { if (scale.hasPointerCapture(e.pointerId)) at(e); }); box.append(less, scale, more, val); box.classList.add('has-scale');
        paint = () => { const v = this.value[r.key] as number, f = (v - r.min) / (r.max - r.min); ptr.style.transform = `translateX(${(f * 200).toFixed(2)}px)`; done.style.transform = `scaleX(${f.toFixed(4)})`; val.textContent = r.text(v); el.setAttribute('aria-valuenow', String(v)); ends(v <= r.min, v >= r.max); };
      }
      el.addEventListener('pointermove', () => { if (this.index !== i) this.select(i); }); this.rows.push({ r, el, paint }); group.append(el); paint();
    });
    this.select(0, false);
  }
  set(s: Settings) { this.value = s; for (const r of this.rows) r.paint(); }
  select(i: number, focus = true) { this.index = i; this.rows.forEach((r, k) => r.el.classList.toggle('sel', k === i)); if (focus) { const e = this.rows[i].el; e.focus({ preventScroll: true }); e.scrollIntoView({ block: 'nearest' }); } this.help(this.rows[i].r); }
  private step(d: number) { this.apply(change(this.value, this.rows[this.index].r, d)); }
  private put(v: number) { const r = this.rows[this.index].r; if (r.kind === 'scale') this.apply({ ...this.value, [r.key]: Math.round(Math.min(r.max, Math.max(r.min, v)) * 1000) / 1000 }); }
  private apply(s: Settings) { const k = this.rows[this.index].r.key; if (s[k] === this.value[k]) return; this.value = s; this.rows[this.index].paint(); this.changed(s); }
  nav(n: Nav): boolean {
    const k = this.rows.length; if (n === 'up') this.select((this.index + k - 1) % k); else if (n === 'down') this.select((this.index + 1) % k); else if (n === 'left') this.step(-1); else if (n === 'right') this.step(1);
    else if (n === 'ok') { const r = this.rows[this.index].r; if (r.kind === 'choice') { const i = r.options.findIndex(o => o[0] === this.value[r.key]); this.apply({ ...this.value, [r.key]: r.options[(i + 1) % r.options.length][0] }); } } else return false; return true;
  }
}

/** One of the two at the bottom of the loading screen and of the search: start number, a big figure, two lines, and what else belongs to it. */
export class Plate {
  readonly el: HTMLElement; private no = new Txt(); private big = new Txt(); private unit = new Txt(); private name = new Txt(); private more = new Txt(); /** no figure; nobody has this number yet */ private bare: Flag; private open: Flag;
  constructor(cls: string, ...rest: Node[]) { const t = <K extends keyof HTMLElementTagNameMap>(tag: K, c: string, x: Txt, ...m: Node[]) => { const e = h(tag, c); e.append(x.node, ...m); return e; }; this.el = h('div', ('state ' + cls).trim(), t('b', 'number', this.no), t('b', 'pct', this.big, t('small', '', this.unit)), h('div', 'who', t('b', 'step', this.name), t('span', 'detail', this.more)), ...rest); this.bare = new Flag(this.el, 'bare'); this.open = new Flag(this.el, 'open'); }
  set(no: string, big: string, unit: string, name: string, more: string, open = false) { this.no.set(no); this.big.set(big); this.unit.set(unit); this.name.set(name); this.more.set(more); this.bare.set(!big); this.open.set(open); }
}

const ARROWS: Record<string, string> = { '←': 'M13 8H3M7 4L3 8L7 12', '→': 'M3 8H13M9 4L13 8L9 12', '↑': 'M8 13V3M4 7L8 3L12 7', '↓': 'M8 3V13M4 9L8 13L12 9' };
/** Key caps: "← → / A D" makes caps for every word, "/" becomes "or"; a word in small letters stays a word. */
export function keys(text: string): HTMLElement {
  const e = h('span', 'keys'); for (const w of text.split(' ')) e.append(w === '/' || /^[a-z]/.test(w) ? h('span', 'or', w === '/' ? 'or' : w) : ARROWS[w] ? h('kbd', 'ar', markup(`<svg viewBox="0 0 16 16"><path d="${ARROWS[w]}"/></svg>`)) : h('kbd', '', w.replace('_', ' '))); return e;
}
/** Four corners: full screen on, and off again when the page has it (.whole). */
export function fullButton(run: () => void): HTMLButtonElement {
  const b = h('button', 'full', keys('F'), markup('<svg viewBox="0 0 28 28"><path class="wide" d="M3 10V3H10M18 3H25V10M25 18V25H18M10 25H3V18"/><path class="small" d="M10 3V10H3M25 10H18V3M18 25V18H25M3 18H10V25"/></svg>')); b.type = 'button'; b.title = 'Full screen'; b.setAttribute('aria-label', 'Full screen'); b.addEventListener('mousedown', e => e.preventDefault()); b.addEventListener('click', run); return b;
}
/** Buttons of a gamepad: letters are round, "_" stands for a space. */
export const pads = (text: string) => { const e = h('span', 'pads'); for (const w of text.split(' ')) e.append(h('i', /^[ABXY]$/.test(w) ? 'round' : '', w.replace('_', ' '))); return e; };
/** Only the key, or the button when a gamepad is in the hands: at the end of an entry that has one of its own. */
export const cap = (k: string, pad: string) => h('span', 'hint cap', keys(k), pads(pad));
/** The key that presses an entry: at its right end, and only while the cursor lies on it. */
export const enter = () => { const c = cap('Enter', 'A'); c.classList.add('enter'); return c; };
/** Key and what it does; with a gamepad in the hands its button is shown instead. */
export const hint = (k: string, text: string, pad = '') => h('span', 'hint', keys(k), pad ? pads(pad) : null, h('span', '', text));
