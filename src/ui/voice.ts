/** The voice chat in the interface: the switch in the lists, the field on the paper that says how things stand, the small signs beside his name during the race, the sign in the corner of all other pages, and its keys and buttons. What may happen when is decided in src/net/voice.ts; the rows of the settings: voice_rows.ts.
 *
 * As long as the own microphone is open one of these signs is on the screen, on every page and with the instruments switched off, too. */
import './voice.css';
import { calibrated, isWheel, wheelProfile } from '../game/wheel';
import type { Talk, Voice, VoiceDesk, VoiceView, Why } from '../net/voice';
import { Flag, Txt, h, markup } from './dom';
import { Switch, cap, hint, type Item } from './widgets';

// ------------------------------------------------------------------ drawings: straight lines and arcs, like the letters
/** Part of a circle that opens to the right (1) or to the left (-1): sound on its way. */
const wave = (x: number, y: number, r: number, to: 1 | -1, cls: string) => { const c = (x + r * .75 * to).toFixed(1), s = r * .66; return `<path class="wave ${cls}" d="M${c} ${(y - s).toFixed(1)}A${r} ${r} 0 0 ${to > 0 ? 1 : 0} ${c} ${(y + s).toFixed(1)}"/>`; };
/** The helmet of a driver from the side, he looks to the right, middle at 0, 0: the shell, the visor, a stripe on the shell and the slot in front of the mouth. */
const SHELL = 'M-12 18A7 7 0 0 1 -19 11V-1A18.500 18.500 0 0 1 14 -12.500L20 -3L22 9V12A6 6 0 0 1 16 18Z', VISOR = 'M3.500 -7.500H13.700L17.600 2H5.500A5.500 5.500 0 0 1 0 -3.500V-4A3.500 3.500 0 0 1 3.500 -7.500Z', TRIM = 'M-14.600 6V-1A14.100 14.100 0 0 1 3.150 -14.600L2.600 -12.500A11.900 11.900 0 0 0 -12.400 -1V6ZM12.500 8.200H18V10.600H12.500Z';
/** The two of them face each other, the own helmet on the left. Whoever has it switched off is only an outline; no = the own microphone does not work. */
const pair = (me: boolean, he: boolean, live: boolean, no: boolean) => {
  const head = (x: number, to: 1 | -1, on: boolean) => `<g transform="translate(${x} 30) scale(${1.08 * to} 1.08)">${on ? `<path class="hard" d="${SHELL}${VISOR}${TRIM}"/>` : `<path class="ghost" d="${SHELL}"/><path class="pane" d="${VISOR}"/>`}</g>`;
  return markup(`<svg viewBox="0 0 104 60">${head(22, 1, me)}${head(82, -1, he)}${live ? wave(43, 40, 7, 1, 'me one') + wave(43, 40, 12.500, 1, 'me two') + wave(61, 40, 7, -1, 'he one') + wave(61, 40, 12.500, -1, 'he two') : ''}${no ? '<path class="no" d="M5 5L40 55"/>' : ''}</svg>`);
};
const MIC = '<svg class="mic" viewBox="0 0 28 36"><path class="body" d="M8.500 7.500A5.500 5.500 0 0 1 19.500 7.500V16A5.500 5.500 0 0 1 8.500 16Z"/><path class="hold" d="M4 14V16A10 10 0 0 0 24 16V14M14 26V32M7.500 32.500H20.500"/><path class="case" d="M2.500 4.500L25.500 31.500"/><path class="bar" d="M2.500 4.500L25.500 31.500"/></svg>';
const HIM = `<svg class="him" viewBox="0 0 30 36"><path class="body" d="M1 14H6L14 7V29L6 22H1Z"/>${wave(12, 18, 8, 1, 'one')}${wave(12, 18, 14.500, 1, 'two')}<path class="case" d="M1 5.500L27 30.500"/><path class="bar" d="M1 5.500L27 30.500"/></svg>`;
/** From here on the second wave is lit. */
const LOUD = .5;

/** The own microphone. is: open · heard = something is sent · shut = the key is not held · mute · none = there is no microphone */
class MicSign { readonly el = markup(MIC); private last = ''; set(v: VoiceView) { const is = !v.mic ? 'none' : v.mute ? 'mute' : v.speaks ? 'heard' : v.talk === 'hold' && !v.held ? 'shut' : 'open'; if (is === this.last) return; this.last = is; this.el.dataset.is = is; } }

/** With a gamepad in the hands its buttons are named. */
const padded = (e: Element) => e.closest<HTMLElement>('.ui')?.dataset.input === 'pad';
/** Names of the buttons: right stick pressed, cross up, cross down. */
export const PADS = { talk: 'RS_press', mute: 'D-pad_up', hush: 'D-pad_down' };

// ------------------------------------------------------------------ the switch
const PLACES: readonly (readonly [Talk, string])[] = [['off', 'Off'], ['on', 'On'], ['hold', 'Hold']];
/** What is wrong with the own microphone, in the line of an entry. */
const SHORT: Record<Exclude<Why, ''>, string> = { asking: 'Your browser asks for the microphone', refused: 'Allow the microphone beside the address', system: 'This computer does not let the browser', again: 'Switch it on once more', none: 'No microphone found, you can only listen', busy: 'Another program uses the microphone', unable: 'This browser has no microphone here' };

/** The entry of a list with the switch at its end: Off, On, Hold T. */
export class VoiceEntry {
  private way: Switch<Talk>; readonly el: HTMLElement; private hold = new Txt();
  constructor(private desk: VoiceDesk, private picked: (t: Talk) => void = () => {}) { this.way = new Switch(PLACES, t => this.pick(t)); this.el = this.way.el; this.el.lastElementChild!.replaceChildren(this.hold.node); this.live(); }
  private pick(t: Talk) { this.desk.pick(t); this.picked(t); this.live(); }
  /** note: with a line that says what the place means, for the page where a race is chosen */
  item(note = false): Item { const v = this.desk.view, turn = (d: number, round = false) => this.pick(Switch.turned(PLACES, v.talk, d, round)); return { id: 'voice', label: 'Voice chat', ...(note ? { note: this.note } : {}), run: () => turn(1, true), turn: d => turn(d) }; }
  private get note() { const v = this.desk.view; return v.why ? SHORT[v.why] : v.talk === 'on' ? 'Your friend hears you all the time' : v.talk === 'hold' ? `Your friend hears you while you hold ${v.key}` : 'Talk to each other while you race'; }
  /** Once per picture. */
  live() { const v = this.desk.view; this.way.set(v.talk); this.hold.set('Hold ' + (padded(this.el) ? 'RS' : v.key)); }
}

// ------------------------------------------------------------------ the field on the paper
type Words = [big: string, who: string, line: string];
/** How things stand, in a headline and two short lines; '' = there is nothing to say. On the sheet after the race there is no place for the last line, so the first two have to say what is to be done. */
function words(v: VoiceView, name: string, pad: boolean): Words {
  const talk = pad ? 'Press the right stick' : `Hold ${v.key}`, mute = pad ? 'D-pad up' : 'M', hush = pad ? 'D-pad down' : 'N', lacks = v.why === 'none' ? 'No microphone was found' : v.why === 'busy' ? 'Another program uses the microphone' : '';
  if (v.why === 'asking') return ['Allow the microphone', 'Your browser is asking for it', 'It opens only when both want to talk'];
  if (v.why === 'refused') return ['Microphone not allowed', 'Allow it beside the address of the page', 'and switch voice chat on again']; if (v.why === 'system') return ['Microphone not allowed', 'The computer keeps it from the browser', 'Look at its privacy settings']; if (v.why === 'unable') return ['No voice chat here', 'This browser has no microphone for a page', ''];
  if (v.talk === 'off') return v.why === 'again' ? ['Voice chat was on', 'Switch it on once more', 'The page was loaded again'] : v.his !== 'off' ? ['Talk to each other?', `${name} has it on. Switch it on, too`, 'Your microphone opens only then'] : ['', '', ''];
  if (!v.there) return ['Voice chat is on', 'It begins when both have it on', lacks || 'Until then your microphone is closed']; if (v.his === 'off') return ['Voice chat is on', `${name} has it switched off`, lacks || 'Your microphone is still closed'];
  if (v.way === 'server') return ['No direct connection', 'Voice chat needs one, the race does not', 'Your microphone is closed']; if (v.way === 'same') return ['No voice chat', 'Both pages are open in the same browser', 'Your microphone is closed'];
  if (lacks) return ['You can only listen', lacks, v.why === 'none' ? 'Plug one in and switch it on again' : 'Close it there and switch it on again']; if (!v.live) return ['Voice chat is on', 'Connecting you with each other', 'Your microphone is still closed'];
  const open = v.talk === 'hold' ? `${talk} to talk` : `Your microphone is open, ${mute} mutes it`, silent = v.hush ? `You have muted ${name}, ${hush} to listen` : v.his === 'mute' ? `${name} is muted right now` : v.his === 'dumb' ? `${name} has no microphone` : '', safe = 'Only you two hear it, nothing is recorded';
  return v.mute ? ['You are muted', pad ? 'D-pad up to talk again' : 'Press M to talk again', silent || safe] : silent ? ['You can be heard', silent, open] : ['You hear each other', open, safe];
}

/** On the start list and on the sheet after the race, below the contact. */
export class VoiceField {
  readonly el: HTMLElement; private pic = h('span', 'cars'); private drawn = ''; private waves: [el: Flag, me: boolean, two: boolean][] = []; private big = new Txt(); private who = new Txt(); private line = new Txt(); private was: boolean | null = null; /** nobody speaks */ private calm = new Flag(this.pic, 'calm');
  constructor(private desk: VoiceDesk) { const p = (cls: string, t: Txt) => { const e = h('p', cls); e.append(t.node); return e; }; this.el = h('div', 'contact talk', this.pic, h('div', '', p('big', this.big), p('who', this.who), p('line', this.line))); this.el.dataset.is = 'none'; }
  /** Once per picture, name = the other one. Tells when HE has just switched it on or off: everybody has to notice that. */
  update(name: string): boolean {
    const v = this.desk.view, [big, who, line] = words(v, name, padded(this.el)), no = !!v.why && v.why !== 'asking' && v.why !== 'again', me = v.talk !== 'off' && !no, he = v.his !== 'off', now = v.there ? he : null, news = now !== null && this.was !== null && now !== this.was && (he || v.talk !== 'off'); this.was = now;
    this.el.dataset.is = !big ? 'none' : v.live ? 'live' : no ? 'no' : 'waits'; this.big.set(big); this.who.set(who); this.line.set(line); if (!big) return news;
    const k = [me, he, v.live, no].join(); if (k !== this.drawn) { this.drawn = k; const svg = pair(me, he, v.live, no); this.waves = [...svg.querySelectorAll('.wave')].map(e => [new Flag(e, 'on'), e.classList.contains('me'), e.classList.contains('two')]); this.pic.replaceChildren(svg); }
    for (const [f, own, two] of this.waves) { const on = own ? v.speaks : v.heSpeaks; f.set(on && (!two || (own ? v.me : v.he) > LOUD)); } this.calm.set(v.live && !v.speaks && !v.heSpeaks); if (news) { this.el.classList.remove('changed'); void this.el.offsetWidth; this.el.classList.add('changed'); } return news;
  }
}

// ------------------------------------------------------------------ during the race
/** ms that a word about something that has just changed stays. */
const STAYS = 3500;
/** Behind his name on the instruments: the own microphone, and that he speaks. Which key it is stands below it in the first seconds and whenever something has changed. */
export class VoiceSign {
  readonly el = h('span', 'talksign'); private him = markup(HIM); private one = new Flag(this.him.querySelector('.one')!, 'on'); private two = new Flag(this.him.querySelector('.two')!, 'on'); private mic = new MicSign(); private on = new Flag(this.el, 'on'); private row = h('span', 'talkwords'); private told = ''; private news = ''; private until = 0; private was = { live: false, mute: false, hush: false };
  constructor(private desk: VoiceDesk) { this.el.append(h('span', 'talkicons', this.mic.el, this.him), this.row); }
  /** Once per picture, name = the other one; first = the race has just begun */
  update(name: string, first: boolean) {
    const v = this.desk.view, W = this.was, t = performance.now(), say = (w: string) => { this.news = w; this.until = t + STAYS; }; this.on.set(v.live); this.mic.set(v); this.one.set(v.heSpeaks); this.two.set(v.heSpeaks && v.he > LOUD); this.him.dataset.is = v.hush ? 'mute' : v.heSpeaks ? 'heard' : 'open';
    if (v.live && !W.live) say('keys'); else if (!v.live && W.live && v.there && v.talk !== 'off') say(v.his === 'off' ? 'left' : 'lost'); else if (v.live && v.mute !== W.mute) say(v.mute ? 'mute' : 'open'); else if (v.live && v.hush !== W.hush) say(v.hush ? 'hush' : 'hear'); W.live = v.live; W.mute = v.mute; W.hush = v.hush;
    const what = v.live && first ? 'keys' : t < this.until ? this.news : '', k = what && [what, name, v.talk, v.key, v.why, v.mute, v.hush].join(); if (k === this.told) return; this.told = k; this.row.replaceChildren(...(what ? this.words(what, v, name) : []));
  }
  private words(what: string, v: VoiceView, name: string): Node[] {
    const mute = (t: string) => hint('M', t, PADS.mute), hush = (t: string) => hint('N', t, PADS.hush); return ({ keys: [...(v.why ? [] : [v.mute ? mute('you are muted') : v.talk === 'hold' ? hint(v.key, 'hold to talk', PADS.talk) : mute('mute yourself')]), hush(v.hush ? `${name} is muted` : `mute ${name}`)], mute: [mute('you are muted')], open: [mute('you can be heard again')], hush: [hush(`${name} is muted`)], hear: [hush(`you hear ${name} again`)], left: [h('span', '', `${name} has switched voice chat off`)], lost: [h('span', '', 'The voices are cut off')] } as Record<string, Node[]>)[what];
  }
}

// ------------------------------------------------------------------ what belongs to no page: the corner, keys and buttons
/** Rows for the page of the controls: what, key, button. */
export const voiceKeys = (v: VoiceView): [what: string, keys: string, pad: string][] => [['Hold to talk', v.key, PADS.talk], ['Mute yourself', 'M', PADS.mute], ['Mute the other one', 'N', PADS.hush]];

/** While the page of a race is open: M and N, the key for talking, the same on a gamepad or a wheel, and the sign in the upper right corner whenever the microphone is open and no other sign can be seen. */
export class VoiceWatch {
  private raf = 0; private last = 0; private look = 0; private key = false; private pad = false; private up = false; private down = false;
  private mic = new MicSign(); private text = new Txt(); private corner = h('div', 'talkcorner', this.mic.el); private on = new Flag(this.corner, 'on'); private mute = cap('M', PADS.mute); /** a key that has to be held needs no other one that mutes */ private held = new Flag(this.corner, 'held');
  constructor(private ui: { readonly el: HTMLElement; readonly modal: boolean }, private voice: Pick<Voice, 'view' | 'update' | 'mute' | 'hush' | 'hold' | 'wake'>, private code: () => string) {
    const t = h('span'); t.append(this.text.node); this.corner.append(t, this.mute); ui.el.append(this.corner); addEventListener('keydown', this.press, true); addEventListener('keyup', this.release, true); addEventListener('blur', this.lose); addEventListener('pointerdown', this.wake, true); this.raf = requestAnimationFrame(this.tick);
  }
  dispose() { cancelAnimationFrame(this.raf); removeEventListener('keydown', this.press, true); removeEventListener('keyup', this.release, true); removeEventListener('blur', this.lose); removeEventListener('pointerdown', this.wake, true); this.corner.remove(); }

  private wake = () => this.voice.wake();
  private press = (e: KeyboardEvent) => {
    this.wake(); if (e.repeat || e.metaKey || e.ctrlKey || e.altKey || /^(INPUT|TEXTAREA|SELECT)$/.test((e.target as HTMLElement | null)?.tagName ?? '')) return;
    if (e.code === this.code()) { this.key = true; this.hold(); } else if (e.code === 'KeyM' || e.key === 'm' || e.key === 'M') this.voice.mute(); else if (e.code === 'KeyN') this.voice.hush();   // the letter, too: on a French keyboard M lies somewhere else
  };
  // macOS says nothing about keys that are let go while Cmd is down
  private release = (e: KeyboardEvent) => { if (e.code === this.code() || e.key === 'Meta') { this.key = false; this.hold(); } };
  private lose = () => { this.key = this.pad = false; this.hold(); };
  private hold() { this.voice.hold(this.key || this.pad); }
  /** In the menus the cross of a gamepad moves the cursor. */
  private buttons() {
    let talk = false, up = false, down = false; for (const g of navigator.getGamepads?.() ?? []) { if (!g?.connected) continue; const b = (i: number | undefined) => i !== undefined && !!g.buttons[i]?.pressed; if (calibrated(g)) talk ||= b(wheelProfile()?.talk); else if (g.mapping === 'standard' && !isWheel(g)) { talk ||= b(11); up ||= b(12); down ||= b(13); } }
    if (talk !== this.pad) { this.pad = talk; this.hold(); } if (!this.ui.modal) { if (up && !this.up) this.voice.mute(); if (down && !this.down) this.voice.hush(); } this.up = up; this.down = down;
  }
  /** Does another sign tell that the microphone is open? Beside his name as long as nothing lies over the instruments, or on a paper. */
  private get told() { const p = this.ui.el.dataset.page, e = this.ui.el.querySelector(p === 'drive' || p === 'pause' ? '.hud .talksign.on .mic' : '.page:not(.under) .talk'); return !!e && (e.checkVisibility?.({ opacityProperty: true, visibilityProperty: true }) ?? true); }
  private tick = (t: number) => {
    this.raf = requestAnimationFrame(this.tick); const dt = Math.min(.1, Math.max(0, t - this.last) / 1000), v = this.voice.view; this.last = t; this.buttons(); this.voice.update(dt); if (!v.mic) { this.on.set(false); this.look = 0; return; }
    if (t > this.look) { this.look = t + 150; this.on.set(!this.told); } this.mic.set(v); this.held.set(v.talk === 'hold' && !v.mute); this.text.set(v.mute ? 'You are muted' : v.talk === 'hold' ? (padded(this.corner) ? 'Press the right stick to talk' : `Hold ${v.key} to talk`) : 'Your microphone is open');
  };
}
