/** What an online race adds to the interface: the other one on the loading screen, the start list in the room and in front of a full one, the opponent on the instruments, the result and the question whether both want to race again. */
import type { RaceView } from '../game/race';
import type { LinkState } from '../net/link';
import type { Seeker } from '../net/seek';
import type { VoiceDesk } from '../net/voice';
import type { HudState } from '../types';
import type { Contact } from '../net/contact';
import { Field, Mark, type Change } from './contact';
import { Flag, Txt, h } from './dom';
import { clock, delta, distance, speed, type Units } from './format';
import { Lights } from './lights';
import type { StageMap } from './map';
import { authorLink, figures, inked, type LoadMate } from './pages';
import { paper } from './paper';
import type { BigMap } from './roadmap';
import { Quest, seeks } from './seek';
import { VoiceField, VoiceSign } from './voice';
import { Plate, hint, keys } from './widgets';

/** Two others are in the room: who they are, whether they race right now, how many wait in front of this page. As soon as one of them leaves it gets in by itself. */
export interface Full { readonly names: readonly string[]; readonly racing: boolean; readonly ahead: number }
/** The race of this page as the interface needs it (App). */
export interface RaceDesk {
  /** the server has brought the two together, they do not know each other */ readonly random: boolean; /** the search for the next opponent */ readonly seek: Seeker;
  /** link = full: who is in there */ readonly full: Full | null; /** nobody has looked at this page and somebody else wanted to drive: it has given up its place */ readonly away: boolean; /** take a place again */ back(): void;
  /** so many wait for a place in this room */ readonly waiting: number;
  /** no other race with him */ decline(): void; /** out of this room and look for the next opponent, without loading the page again */ next(): void; /** a new room of one's own for a friend */ fresh(contact?: Contact): void; /** contact between the cars in the race that comes; it takes back what both have said to the start */ touch(choice: Contact): void;
  /** code of the room and the address for the friend */ readonly code: string; readonly address: string;
  /** side 0 = has opened the room and drives number 84 */ readonly link: LinkState; readonly side: number; readonly state: 'lobby' | 'go' | 'race' | 'over'; readonly view: RaceView;
  /** how far his page is with loading, 0 … 1, and who he is: known before both have the game */ readonly far: number; readonly name: string; /** the own page is so far */ loads(part: number): void;
  ready(on: boolean): void; /** out of the race, back to the room */ lobby(): void; /** out of the room, back to the game for one */ leave(): void; called(name: string): void;
}
/** Start numbers by side, the same as on the cars (src/render/paint.ts). */
export const NUMBERS = [84, 17];
/** The one who drives against us, or has driven in the last race. */
export const nameOf = (v: RaceView) => v.rival || v.name || 'Your opponent';
/** The one who is in the room now, or comes. */
export const mateOf = (d: RaceDesk) => d.name || (d.random ? 'Your opponent' : 'Your friend');
/** Two friends with the same name, or somebody who tries it with himself: then the number tells who is meant. */
export const apart = (name: string, me: string, d: RaceDesk) => (name.toLowerCase() === me.toLowerCase() ? 'Number ' + NUMBERS[d.side ? 0 : 1] : name);
export const upper = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);

/** The entry that copies the address of the room; for a moment it says whether that has worked. */
export class Copy {
  label = 'Copy link'; private timer = 0;
  constructor(private desk: RaceDesk, private changed: () => void = () => {}) {}
  run = () => { const say = (t: string) => { this.label = t; this.changed(); }; (navigator.clipboard?.writeText(this.desk.address) ?? Promise.reject()).then(() => say('Copied'), () => say('Not allowed here')); clearTimeout(this.timer); this.timer = window.setTimeout(() => say('Copy link'), 1800); };
}

let ruler: CanvasRenderingContext2D | null = null;
/** Written smaller when it is too long for its place: size = usual height of the letters, room = width of the place, both in rem. */
export function fitted<T extends HTMLElement>(e: T, t: string, size: number, room: number, least = .5): T { ruler ??= document.createElement('canvas').getContext('2d')!; ruler.font = "700 100px Trollvei, 'DIN Alternate', Bahnschrift, sans-serif"; const w = ruler.measureText(t).width / 100 * size; if (w > room) e.style.fontSize = Math.max(room / w, least) * size + 'rem'; return e; }
/** A name in ink. */
const named = (t: string, n: number, size: number, room: number): HTMLElement => fitted(inked(h('bdi', '', t), n), t, size, room);

/** A place on the paper that is only written anew when its text changes. */
class Cell { readonly el: HTMLElement; private last = '\0'; constructor(cls: string, private make: (t: string) => Node | string = t => t) { this.el = h('span', cls); } set(t: string) { if (t === this.last) return; this.last = t; this.el.replaceChildren(...(t ? [this.make(t)] : [])); } }
/** Somebody's answer: a stamp for a decision, plain print for everything else. */
const answer = (yes: string[], no: string[] = []) => (t: string) => (yes.includes(t) ? h('b', 'ok', t) : no.includes(t) ? h('b', 'ok not', t) : t);

// ------------------------------------------------------------------ the loading screen
/** The two who are on their way to the same room: the next page knows the name before the other one is there. */
const KEY = 'trollvei84.opponent';
export const keepName = (room: string, name: string) => { try { sessionStorage.setItem(KEY, JSON.stringify([room, name])); } catch { /* then it comes a moment later */ } };
const keptName = (room: string): string => { try { const [r, n] = JSON.parse(sessionStorage.getItem(KEY) ?? ''); return r === room && typeof n === 'string' ? n : ''; } catch { return ''; } };

/** Beside the own figure: how far the other one is. As long as nobody is there the link can be copied already; a page without a room looks for an opponent meanwhile. */
export class Arrival implements LoadMate {
  readonly el: HTMLElement; readonly plate: Plate; private quest: Quest; private shown = 0; private free: Flag; /** the drawing, and the people on it while somebody is looked for: the page of the search takes both over */ big: BigMap | null = null; lights: Lights | null = null; /** a stranger who has said yes and comes */ private who = '';
  constructor(private desk: RaceDesk) {
    const label = h('span', '', 'Copy link'), b = h('button', 'tolink', label, keys('Enter')), copy = this.copy = new Copy(desk, () => { label.textContent = copy.label; }); b.type = 'button'; b.addEventListener('mousedown', e => e.preventDefault()); b.addEventListener('click', () => this.ok());
    this.quit.addEventListener('click', () => { if (seeks(desk.seek.view)) desk.leave(); }); this.plate = new Plate('mate', b); this.el = this.plate.el; this.quest = new Quest(this.plate); this.free = new Flag(this.el, 'free'); if (desk.random && desk.code) this.who = keptName(desk.code);
  }
  private copy: Copy; readonly quit = h('div', 'hints quit', hint('Esc', 'stop looking', 'B')); private looks = new Flag(this.quit, 'on');
  get numbers() { const k = (seeks(this.desk.seek.view) ? this.desk.seek.view.side : this.desk.side) ? 1 : 0; return [String(NUMBERS[k]), String(NUMBERS[1 - k])] as const; }
  private get here() { return this.desk.link === 'linked'; }
  get met() { return this.here || !!this.who || !!this.lights?.met; }
  draws(big: BigMap) { this.big = big; }
  tick(dt: number) {
    if (!this.big) return; const d = this.desk, v = d.seek.view, at = d.link, no = this.numbers[1], his = this.big.his!; this.looks.set(seeks(v)); if (seeks(v)) { this.lights ??= new Lights(this.big!); this.free.set(false); this.quest.tick(v, dt, no); this.lights.tick(v, dt); this.who = v.state === 'go' ? v.name : ''; this.el.dataset.link = 'seek'; return; }
    this.lights?.tick(v, dt); this.el.dataset.seek = ''; const f = this.here ? d.far : 0, name = d.name || this.who || mateOf(d), comes = !this.here && d.random && at !== 'off'; this.shown = f ? this.shown + (f - this.shown) * (1 - Math.exp(-dt * 5)) : 0; if (Math.abs(f - this.shown) < 5e-4) this.shown = f; his.pace = 5; his.target = f;
    this.free.set(at === 'alone' && !d.random); this.el.dataset.link = comes ? 'comes' : at; const say = (big: string, unit: string, a: string, b: string) => this.plate.set(no, big, unit, a, b, !this.here && !comes);
    if (this.here) say(String(Math.floor(this.shown * 100 + 1e-6)), '%', name, d.far < 1 ? 'is loading the game too' : 'waits for you in the room'); else if (at === 'off') say('', '', 'No connection', 'Trying to reach the server again'); else if (comes) say('', '', name, 'is on the way'); else if (at === 'alone') say('', '', 'Nobody here yet', 'Your friend can come while it loads'); else say('', '', at === 'full' ? 'The room is full' : '', at === 'full' ? 'Two drivers are in there already' : '');
  }
  ok() { if (seeks(this.desk.seek.view) || this.desk.link !== 'alone' || this.desk.random) return false; this.copy.run(); return true; }
}

/** Both have said yes. From here to the countdown nobody is "ready" any more (`begins` in src/game/race.ts takes it back at once), so whatever asks for an answer has to stand still. */
export const begun = (d: RaceDesk) => d.state === 'go' || d.state === 'race';

// ------------------------------------------------------------------ the room
/** What the page of the room says above the list: what is to be done now, and by whom. undone = why "ready" has to be said once more: something about the contact has changed. */
export function orders(d: RaceDesk, me: string, undone = ''): { title: string; text: string; bad: boolean } {
  const v = d.view, name = apart(mateOf(d), me, d), here = v.there === 'here', say = (title: string, text: string, bad = false) => ({ title, text, bad });
  if (v.there === 'nobody') { if (d.link === 'off') return say('No connection', 'The server cannot be reached. Trying again.', true); if (d.random) return say('On the way', `${upper(name)} has said yes and is loading the game.`); return d.link === 'opening' ? say('One moment', 'The room is being opened.') : say('Send the link', 'Your friend opens it, then you race each other.'); }
  if (here && v.other) return say('Two versions', `${upper(name)} has another version of the game. Load both pages again.`, true);
  if (begun(d) || (v.me && v.ready)) return say('Here we go', 'Hands on the wheel.'); if (!here) return say(`${upper(name)} is coming`, v.me ? 'You are ready. The race starts as soon as both are.' : 'The game is still loading there.');
  if (v.starts) return say(`Starts in ${Math.ceil(v.starts)}`, `Against ${name}. Nobody has to press anything.`); if (undone && !v.me) return say('Ready again?', undone); return v.me ? say('You are ready', `${upper(name)} still has to press Ready.`) : v.ready ? say('Your turn', `${upper(name)} is ready and waits for you.`) : say('Ready?', d.random ? `${upper(name)} waits. The race starts when both are ready.` : 'The race starts when both are ready.');
}

export class StartList {
  readonly el: HTMLElement; private rows: { name: Cell; is: Cell; mine: Flag; you: Flag }[]; readonly field = new Field(); private talk: VoiceField | null; /** he has just switched the voice chat on or off */ talks = false; private wait = new Txt(); private code: Cell; private link: Cell;

  constructor(private desk: RaceDesk, voice: VoiceDesk | null) {
    paper(document.documentElement); const rows = h('div', 'rows', h('span', 'th', 'No.'), h('span', 'th', 'Driver'), h('span', 'th')), p = (cls: string, x: Txt) => { const e = h('p', cls); e.append(x.node); return e; };
    this.rows = NUMBERS.map((n, i) => { const name = new Cell('name', t => named(t, i + 2, .42, 2.9)), is = new Cell('is', answer(['Ready'])), line = h('div', 'line', h('b', 'no', String(n)), name.el, is.el); rows.append(line); return { name, is, mine: new Flag(line, 'mine'), you: new Flag(line, 'you') }; });
    this.code = new Cell('code', t => h('span', '', ...figures(t, 5))); this.link = new Cell('link'); this.talk = voice && new VoiceField(voice);
    this.el = h('div', 'paper card startlist', h('header', '', h('div', '', h('h2', '', 'Start list'), h('p', '', 'Trollvei 84, special stage 7')), h('span', 'box', 'SS7')), rows, this.field.el, this.talk?.el ?? null, h('div', 'room', h('div', '', h('small', '', 'Room'), this.link.el), this.code.el), p('wait', this.wait));
  }

  /** me = the own name. Tells when something about the contact has just changed. */
  update(me: string): Change {
    const d = this.desk, v = d.view, k = d.side ? 1 : 0, own = this.rows[k], other = this.rows[1 - k], here = v.there === 'here', nobody = v.there === 'nobody', go = begun(d); own.mine.set(true); other.mine.set(false); own.you.set(true); other.you.set(false);
    own.name.set(me); own.is.set(v.me || go ? 'Ready' : v.ready ? 'your turn' : nobody ? '' : v.starts || (d.random && !here) ? 'is here' : 'not ready'); other.name.set(nobody ? (d.random ? mateOf(d) : '') : mateOf(d)); other.is.set(nobody ? (d.random ? 'on the way' : d.link === 'opening' || d.link === 'off' ? '' : 'free') : !here ? `loading, ${Math.floor(d.far * 100)} %` : v.ready || go ? 'Ready' : v.starts ? 'is here' : 'not ready');
    this.code.set(d.random ? '' : d.code); this.link.set(d.random ? '' : d.address.replace(/^https?:\/\/(www\.)?/, '')); this.el.classList.toggle('strangers', d.random); this.wait.set(d.waiting ? `${d.waiting} more ${d.waiting > 1 ? 'are' : 'is'} waiting for a place in this room` : ''); const name = upper(apart(mateOf(d), me, d)); this.talks = !!this.talk?.update(name); return this.field.update(v, name);
  }
}

/** The start list of a room with two others in it, and the own place in the line in front of the door. */
export class FullList {
  readonly el: HTMLElement; private names = NUMBERS.map((_, i) => new Cell('name', t => named(t, i + 2, .42, 2.9))); private is = NUMBERS.map(() => new Cell('is')); private own = new Cell('name', t => named(t, 5, .42, 2.9)); private place = new Cell('is');
  constructor(private desk: RaceDesk) {
    paper(document.documentElement); const rows = h('div', 'rows', h('span', 'th', 'No.'), h('span', 'th', 'Driver'), h('span', 'th')); NUMBERS.forEach((n, i) => rows.append(h('div', 'line', h('b', 'no', String(n)), this.names[i].el, this.is[i].el))); rows.append(h('div', 'line mine you', h('b', 'no', '–'), this.own.el, this.place.el));
    this.el = h('div', 'paper card startlist closed', h('header', '', h('div', '', h('h2', '', 'Start list'), h('p', '', 'Trollvei 84, special stage 7')), h('span', 'box', 'SS7')), rows, h('div', 'tape'));
  }
  update(me: string) { const f = this.desk.full; NUMBERS.forEach((_, i) => { this.names[i].set(f ? f.names[i] || 'Driver' : ''); this.is[i].set(f ? (f.racing ? 'is racing' : 'in the room') : ''); }); this.own.set(me); this.place.set(!f ? '' : f.ahead ? `${f.ahead} before you` : 'next in line'); }
}
/** Who is in the room that has no place left. */
export function inside(f: Full | null): string { const n = (f?.names ?? []).map(x => x || 'Driver'); return n.length < 2 ? 'Two drivers are in there.' : `${n[0]} and ${n[1]} ${f!.racing ? 'are racing in there right now.' : 'are in there.'}`; }
export function inLine(f: Full | null): string { const n = f?.ahead ?? 0; return n ? `You get in as soon as there is a place. ${n === 1 ? 'Somebody else waits' : n + ' others wait'} in front of you.` : 'You get in as soon as one of them leaves. You are the next.'; }

// ------------------------------------------------------------------ after the race
/** Where the two stand with the question whether they race again. */
export type Again = 'drives' | 'asked' | 'wants' | 'waiting' | 'go' | 'no' | 'left' | 'comes' | 'new';
/** The question to both, on a sheet of its own: who has said what. */
export class Question {
  readonly el: HTMLElement; private title = new Cell('', t => fitted(h('bdi', '', t), t, .56, 6.1)); private text = new Txt(); private rows: { name: Cell; is: Cell; mine: Flag }[]; private field = new Field(); private talk: VoiceField | null; private gone = false; /** the last answer */ is: Again = 'asked'; /** something about the contact has just changed */ changed: Change = ''; /** he has just switched the voice chat on or off */ talks = false;
  constructor(private desk: RaceDesk, voice: VoiceDesk | null) {
    paper(document.documentElement); const rows = h('div', 'rows'), p = h('p'); p.append(this.text.node); this.rows = NUMBERS.map((n, i) => { const name = new Cell('name', t => named(t, i + 6, .42, 3.05)), is = new Cell('is', answer(['Yes'], ['No thanks'])), line = h('div', 'line', h('b', 'no', String(n)), name.el, is.el); rows.append(line); return { name, is, mine: new Flag(line, 'mine') }; });
    this.talk = voice && new VoiceField(voice); this.el = h('div', 'paper question', h('header', '', h('h2', '', this.title.el), p), rows, this.field.el, this.talk?.el ?? null);
  }
  private kind(): Again {
    const v = this.desk.view; if (v.there === 'nobody') this.gone = true; if (begun(this.desk) || (v.me && v.ready && v.there === 'here')) return 'go'; if (v.there === 'nobody') return 'left'; if (v.there === 'loading') return 'comes'; if (v.no) return 'no'; if (v.ready) return this.gone ? 'new' : 'wants'; if (v.me) return 'waiting'; return this.gone ? 'new' : !v.result && !v.left ? 'drives' : 'asked';
  }
  update(me: string): Again {
    const d = this.desk, v = d.view, k = d.side ? 1 : 0, own = this.rows[k], other = this.rows[1 - k], is = this.is = this.kind(), was = apart(nameOf(v), me, d), now = apart(mateOf(d), me, d), left = is === 'left'; own.mine.set(true); other.mine.set(false); own.name.set(me); other.name.set(left ? nameOf(v) : mateOf(d));
    own.is.set(v.me || is === 'go' ? 'Yes' : left || is === 'no' || is === 'comes' ? '' : 'your answer?'); other.is.set(is === 'go' || v.ready ? 'Yes' : is === 'no' ? 'No thanks' : left ? 'has left' : is === 'comes' ? `loading, ${Math.floor(d.far * 100)} %` : is === 'drives' ? 'still driving' : is === 'new' && !v.ready ? 'is here' : 'thinking …');
    const [title, text] = ({ drives: ['Race again?', v.me ? `${upper(was)} is asked at the finish.` : 'You can answer now already.'], asked: ['Race again?', 'It starts as soon as both have said yes.'], wants: [`${now} wants to race again`, 'Say yes and it starts.'], waiting: ['Race again?', `${upper(now)} still has to say yes.`], go: ['Here we go', 'Both have said yes.'], no: [`${now} says no thanks`, d.random ? 'Somebody else may want to race.' : 'The link still works: somebody else can come in as soon as the place is free.'], left: [`${was} has left`, d.random ? 'Somebody else may want to race.' : 'Whoever opens the link is your next opponent.'], comes: [`${d.name || 'Somebody'} is coming in`, 'The game is still loading there.'], new: [`${now} has come in`, 'and wants to race. Say yes and it starts.'] } satisfies Record<Again, [string, string]>)[is]; this.title.set(upper(title)); this.text.set(text); this.el.dataset.is = is; this.changed = this.field.update(v, upper(now)); this.talks = !!this.talk?.update(upper(now)); return is;
  }
}

// ------------------------------------------------------------------ the instruments
/** Seconds of the drive that the line still says in words whether the cars can hit each other. */
const TOLD = 4;
/** Below the clock: how far he is ahead or behind, what is wrong with the line to him, and beside his name whether the two cars can hit each other: in words until the first metres are driven, then only a small drawing for a race without contact stays, always the same. */
export class RaceLine {
  readonly el = h('div', 'rival'); private gap = new Txt(); private who = new Txt(); private say = new Txt(); private on = new Flag(this.el, 'on'); private fast = new Flag(this.el, 'fast'); private mark = new Mark(); private told = new Flag(this.mark.el, 'told'); private gone = new Flag(this.mark.el, 'gone'); /** beside his name: what the voice chat has to say */ private voice = h('span', 'voice'); private sign: VoiceSign | null;
  constructor(voice: VoiceDesk | null) { const d = h('b', 'd'), n = h('span', 'n'), s = h('span', 'say'); d.append(this.gap.node); n.append(this.who.node); s.append(this.say.node); this.el.append(d, n, this.voice, this.mark.el, s); this.sign = voice && new VoiceSign(voice); if (this.sign) this.voice.append(this.sign.el); }
  /** t = seconds on the clock */
  update(v: RaceView, t: number, drive: boolean, name = nameOf(v)) {
    const g = v.gap, alone = v.left, told = !drive || t < TOLD; this.on.set(true); this.mark.set(v.touch); this.told.set(told); this.gone.set(alone || (v.touch && !told));
    if (g === null || alone) { this.gap.set(''); this.who.set(alone ? `${upper(name)} has left the race` : name); } else { this.gap.set(delta(g)); this.who.set((Math.abs(g) < .005 ? 'level with ' : g > 0 ? 'behind ' : 'ahead of ') + name + (v.fines ? `, +${v.fines.toFixed(0)} s` : '')); this.fast.set(g < 0); }
    this.sign?.update(name, told); this.say.set(v.silent && drive && !alone ? `No signal from ${name}` : '');
  }
}

// ------------------------------------------------------------------ the result
/** Seconds between two times as they stand on the card, in hundredths: whoever reads 56.63 and 56.64 there wants a winner. */
const later = (a: number, b: number) => { const n = (t: number) => Math.floor(t * 100 + 1e-6); return (n(a) - n(b)) / 100; };
/** Both time cards on one sheet; his fills in while he still drives. */
export class RaceCard {
  readonly el: HTMLElement; private cells: Cell[] = []; private stamps: HTMLElement[]; private top: Cell[]; private k: number;
  constructor(private desk: RaceDesk, private s: HudState, private me: string, private map: StageMap | null, private units: Units) {
    paper(document.documentElement); const k = this.k = desk.side ? 1 : 0, r = s.result!, n = Math.max(r.splits.length, map?.splits.length ?? 3), rows = h('div', 'rows', h('span', 'th', 'Control')), col = (i: number) => (i === k ? 'mine' : 'his'); this.stamps = NUMBERS.map(() => h('span', 'win'));
    NUMBERS.forEach((no, i) => rows.append(h('span', 'th head ' + col(i), h('b', 'no', String(no)), named(i === k ? me : nameOf(desk.view), i + 3, .3, 2.05))));
    const line = (cls: string, label: string, note: string, mine: string, make: (t: string, q: number) => Node) => { const q = this.cells.length, his = new Cell('time his ' + cls, t => make(t, q + 5)), own = new Cell('time mine ' + cls, t => make(t, q)); own.set(mine); this.cells.push(his); rows.append(h('span', 'name ' + cls, label, note ? h('small', '', note) : null), ...(k ? [his.el, own.el] : [own.el, his.el])); }, time = (t: string, q: number) => (/\d:/.test(t) ? h('span', '', ...figures(t, q)) : h('small', 'later', t)), plain = (t: string, q: number) => (t === '–' ? h('span', '', t) : inked(h('b', '', t), q));
    for (let i = 0; i < n; i++) line('', 'Split ' + (i + 1), map ? distance(map.splits[i] - map.start, units) : '', r.splits[i] === undefined ? '–' : clock(r.splits[i], 2, true), time); line('red', 'Penalties', '', r.penalties ? `+${r.penalties.toFixed(0)} s` : '–', plain); line('total', 'Finish', '', clock(r.time, 2, true), time);
    const foot = (a: string, i: number) => { const c = new Cell('v', t => t); this.top[i] = c; return h('div', col(i), h('small', '', a), c.el, this.stamps[i]); }; this.top = []; this.el = h('div', 'paper card duel', h('header', '', h('div', '', h('h2', '', 'Result'), h('p', '', 'Trollvei 84, special stage 7')), h('span', 'box', 'SS7')), rows, h('div', 'foot', h('div'), foot('Top speed', 0), foot('Top speed', 1)), h('footer', '', new Date().toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric' }), authorLink('Made by'))); this.top[k].set(`${speed(r.topSpeed, units)} ${units}`); this.update();
  }

  /** What stands above the list: who has won and by how much. */
  words(): [title: string, text: string] {
    const v = this.desk.view, q = v.result, r = this.s.result!, name = apart(nameOf(v), this.me, this.desk); if (!q) { if (v.left) return ['Finished', `${upper(name)} has left the race`]; const togo = this.map ? Math.max(0, this.map.finish - v.progress * this.map.length) : 0; return ['Finished', v.silent ? `No signal from ${name}` : `${upper(name)} is still driving${togo > 0 ? ', ' + distance(togo, this.units) + ' to go' : ''}`]; }
    const d = later(q.time, r.time); return !d ? ['Dead heat', 'The same time to the hundredth'] : d > 0 ? ['You win', `${d.toFixed(2)} s ahead of ${name}`] : [`${upper(name)} wins`, `${(-d).toFixed(2)} s ahead of you`];
  }
  update() {
    const v = this.desk.view, q = v.result, n = this.cells.length - 2; for (let i = 0; i < n; i++) this.cells[i].set(!q ? '' : q.splits[i] === undefined ? '–' : clock(q.splits[i], 2, true)); this.cells[n].set(!q ? '' : q.penalties ? `+${q.penalties.toFixed(0)} s` : '–'); this.cells[n + 1].set(q ? clock(q.time, 2, true) : v.left ? 'has left' : 'still driving'); this.top[1 - this.k].set(q ? `${speed(q.topSpeed, this.units)} ${this.units}` : '–');
    const d = q ? later(q.time, this.s.result!.time) : 0, best = !d ? -1 : d > 0 ? this.k : 1 - this.k; this.stamps.forEach((e, i) => { const on = i === best; if (on !== !!e.textContent) e.textContent = on ? 'Winner' : ''; });
  }
}
