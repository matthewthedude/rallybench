/** Voice chat between the two of an online race.
 *
 * The sound goes through the straight way from browser to browser (link.ts). That way has a place for both voices from the beginning, which stays empty as long as nobody talks. No sound ever goes over our server, and nobody keeps any.
 * Three rules:
 *   - The browser is asked for the microphone only when the player has just switched voice chat on himself, never because a page or a link was opened.
 *   - The microphone is open, and something can be heard, only while BOTH have switched it on and are connected straight.
 *   - Two who do not know each other start with it switched off, with every new opponent again.
 * After that nothing has to be clicked any more: it goes on through all races with the same opponent.
 *
 * No DOM in here: microphone and loudspeaker belong to src/audio/radio.ts, switch, signs and keys to src/ui/voice.ts. */
import type { Device, Ear, Mic, Radio } from '../audio/radio.ts';
import type { Line } from '../game/race.ts';

/** off · on: the microphone is open all the time · hold: it is open, but something is sent only while a key is held */
export type Talk = 'off' | 'on' | 'hold';
export const talkOf = (x: unknown): Talk => (x === 'on' || x === 'hold' ? x : 'off');
/** What is wrong with the own microphone. asking: the browser asks the player just now · refused: the player or the browser has said no · system: the computer does not let the browser · again: the page was loaded, the browser would have to ask once more · none: there is no microphone · busy: another program has it · unable: this browser knows no microphone here */
export type Why = '' | 'asking' | 'refused' | 'system' | 'again' | 'none' | 'busy' | 'unable';

/** What the interface shows, the same object all the time. */
export interface VoiceView {
  /** own choice for this opponent, or on the page of the game for one: for the race that comes */ talk: Talk;
  /** the own microphone does not work: why */ why: Why;
  /** is there an opponent who can be talked to */ there: boolean;
  /** he has it switched off · on · on, but has muted himself · on, but has no microphone: he only listens */ his: 'off' | 'on' | 'mute' | 'dumb';
  /** the straight way that the sound needs: '' = nobody there · looking: not open yet · server: there is none, the two talk over the server · same: two pages of one browser */ way: '' | 'open' | 'looking' | 'server' | 'same';
  /** both have it on and the way is open: they can hear each other */ live: boolean;
  /** the own microphone is open right now, the light of the browser is on */ mic: boolean;
  /** the player has muted himself · has muted him */ mute: boolean; hush: boolean;
  /** talk = hold: the key is held */ held: boolean;
  /** the player speaks right now and it is sent · he speaks; both with a loudness 0 … 1 */ speaks: boolean; me: number; heSpeaks: boolean; he: number;
  /** the key for talking as it stands on its cap */ key: string;
}
/** The voice chat as the interface needs it. */
export interface VoiceDesk { readonly view: VoiceView; /** from a click or a key: the browser may ask for the microphone now */ pick(t: Talk): void; /** the own microphone off, and on again; does nothing while voice chat is switched off */ mute(): void; /** his voice on, off */ hush(): void }
/** Fields of the settings that belong to it. */
export interface VoiceSettings { voiceVolume: number; talk: 'on' | 'hold'; talkKey: string; microphone: string }

/** The keys that can be held to talk: free in the game and in the menus, at the same place on most keyboards. The first three for the left hand, beside the arrows; the others for the right one, beside W A S D. */
export const TALK_KEYS: readonly (readonly [code: string, name: string])[] = [['KeyT', 'T'], ['KeyG', 'G'], ['KeyX', 'X'], ['KeyU', 'U'], ['KeyO', 'O']];

/** What stays on this computer: the last choice; and in this tab: the choice for one room, so that it goes on when the page is loaded again. It never stands in the address: a link must not open a microphone. */
export interface Memory { last(): Talk; choose(t: Talk): void; room(): [code: string, t: Talk]; stay(code: string, t: Talk): void }
const LAST = 'trollvei84.voice', ROOM = 'trollvei84.voice.room';
export const MEMORY: Memory = {
  last() { try { return talkOf(localStorage.getItem(LAST)); } catch { return 'off'; } }, choose(t) { try { if (t === 'off') localStorage.removeItem(LAST); else localStorage.setItem(LAST, t); } catch { /* then it is off again the next time */ } },
  room() { try { const [c, t] = JSON.parse(sessionStorage.getItem(ROOM) ?? ''); return [String(c), talkOf(t)]; } catch { return ['', 'off']; } }, stay(code, t) { try { if (t === 'off' || !code) sessionStorage.removeItem(ROOM); else sessionStorage.setItem(ROOM, JSON.stringify([code, t])); } catch { /* then it has to be switched on once more */ } },
};

const why = (e: unknown): Why => { const { name = '', message = '' } = (e ?? {}) as Error; return name === 'NotAllowedError' ? (/system/i.test(message) ? 'system' : 'refused') : name === 'NotFoundError' || name === 'OverconstrainedError' ? 'none' : name === 'NotReadableError' || name === 'AbortError' ? 'busy' : 'unable'; };
/** A microphone that nobody has forbidden: without it one can still listen. */
const deaf = (w: Why) => w === 'none' || w === 'busy';
/** Louder than this he speaks; seconds that this lasts after the last sound. */
const HEARD = .07, LASTS = .3;

export class Voice implements VoiceDesk {
  /** ms: so long nobody may look at the page until the microphone is closed; so long the straight way is looked for before the page says that there is none */ static times = { away: 45e3, look: 9e3 };
  readonly view: VoiceView = { talk: 'off', why: '', there: false, his: 'off', way: '', live: false, mic: false, mute: false, hush: false, held: false, speaks: false, me: 0, heSpeaks: false, he: 0, key: 'T' };
  /** how far engine and road step back for him, 0 … 1 */ duck = 0;
  /** the switch in the room has chosen how to talk: the settings follow */ onmode: ((t: 'on' | 'hold') => void) | null = null; /** the browser has allowed the microphone: now the microphones have names */ onknown: (() => void) | null = null;
  private radio: Radio; private memory: Memory; private line: Line | null = null; private path: RTCRtpTransceiver | null = null; private code = ''; private strangers = false; private since = 0;
  private mic: Mic | null = null; private ear: Ear | null = null; /** every wish for the microphone has a number, an answer to an old one does not count */ private turn = 0; private opening = false; private asleep = false; private nap: ReturnType<typeof setTimeout> | undefined; private known = false;
  private device = ''; private volume = 1; private said = ''; private until = 0; private over = false;

  constructor(radio: Radio, memory: Memory = MEMORY) { this.radio = radio; this.memory = memory; }

  // ---------------------------------------------------------------- the player
  /** The page of the game for one: the switch stands where it was the last time. Nothing is opened, nobody is asked. */
  menu() { this.view.talk = this.memory.last(); }
  pick(t: Talk) {
    const v = this.view; if (t !== 'off') this.onmode?.(t); if (t === v.talk && !v.why) return; this.memory.choose(t); if (this.code && !this.strangers) this.memory.stay(this.code, t); const was = v.talk; v.talk = t; v.mute = v.held = false;
    if (t === 'off') { this.turn++; this.opening = false; v.why = ''; v.hush = false; this.settle(); } else if (was !== 'off' && (!v.why || v.why === 'asking')) { this.tune(); this.settle(); } else void this.ask();
  }
  /** Asks for the microphone, from a click. Resolves with the answer, also when it is no. */
  async ask(): Promise<void> {
    const v = this.view, turn = ++this.turn; if (v.talk === 'off') return; if (!this.radio.able) { this.fails('unable'); return; } v.why = 'asking'; this.settle(); this.opening = true; let mic: Mic | null = null, bad: Why = ''; try { mic = await this.radio.open(this.device); } catch (e) { bad = why(e); }
    if (turn !== this.turn || this.over) { mic?.close(); return; } this.opening = false; if (!mic) { this.fails(bad); return; } this.known = true; this.onknown?.(); v.why = ''; this.gets(mic);
  }
  /** The own microphone off, and on again. A voice chat that is switched off stays off: a key that is called "mute" must never open a microphone. */
  mute() { const v = this.view; if (v.talk === 'off') return; v.mute = !v.mute; this.tune(); this.tell(); }
  hush() { const v = this.view; if (v.talk === 'off') return; v.hush = !v.hush; this.ear?.volume(v.hush ? 0 : this.volume); }
  /** The key for talking goes down or up. Whoever holds it wants to be heard. */
  hold(down: boolean) { const v = this.view; if (down && v.talk !== 'hold') return; if (down === v.held) return; v.held = down; if (down && v.mute) { v.mute = false; this.tell(); } this.tune(); }
  settings(s: VoiceSettings) {
    const v = this.view; v.key = TALK_KEYS.find(k => k[0] === s.talkKey)?.[1] ?? 'T'; this.volume = s.voiceVolume; if (!v.hush) this.ear?.volume(this.volume); if (v.talk !== 'off' && v.talk !== s.talk) { v.talk = s.talk; v.held = false; this.memory.choose(s.talk); if (this.code && !this.strangers) this.memory.stay(this.code, s.talk); this.tune(); }
    if (s.microphone !== this.device) { this.device = s.microphone; if (deaf(v.why)) v.why = ''; this.closes(); this.settle(); }
  }

  /** From every click and key: without one the browser lets nothing sound. */
  wake() { this.radio.wake(); }
  /** The microphones of this computer, as soon as the browser may tell them. */
  async devices(): Promise<Device[]> { return this.known || await this.radio.allowed() ? this.radio.devices() : []; }

  // ---------------------------------------------------------------- the room and the other one
  /** Into the room for a friend, from the page of the game for one: the browser is asked now if it has to be, and the choice goes along. */
  async takes(code: string): Promise<void> { const v = this.view; if (v.talk === 'off') { this.memory.stay('', 'off'); return; } if (!this.known && !(await this.radio.allowed())) await this.ask(); this.memory.stay(code, v.talk); }
  /** Another room, '' = none. What was chosen for it in this tab goes on, but only when the browser need not ask for that. */
  enter(code: string, strangers: boolean) {
    const v = this.view; this.gone(); this.path = null; this.code = code; this.strangers = strangers; this.turn++; this.opening = false; v.talk = 'off'; v.why = ''; v.mute = v.hush = v.held = false; this.settle(); const [room, t] = this.memory.room(), on = !strangers && !!code && room === code && t !== 'off';
    void this.radio.allowed().then(ok => { if (ok) this.known = true; if (!on || this.code !== code || v.talk !== 'off' || v.why || this.over) return; if (ok) { v.talk = t; this.settle(); } else v.why = 'again'; });
  }
  /** Somebody can be talked to: somebody new, or the same one after his page was loaded again. */
  linked(line: Line) { const v = this.view; this.line = line; v.there = true; v.his = 'off'; v.hush = false; this.said = ''; this.since = Date.now(); if (this.strangers) { this.turn++; this.opening = false; v.talk = 'off'; v.why = ''; v.mute = v.held = false; } this.tell(); this.settle(); }
  gone() { const v = this.view; this.line = null; v.there = false; v.his = 'off'; v.way = ''; this.settle(); }
  /** The place for the two voices in the straight way, null = there is none now. */
  way(t: RTCRtpTransceiver | null) { if (t === this.path) return; this.path = t; if (this.ear) { this.ear.close(); this.ear = null; } if (t && this.mic) void this.sends(); this.settle(); }
  /** A word from him. false = it is about something else. */
  told(o: unknown): boolean { const m = o as { k?: unknown; on?: unknown; mute?: unknown; dumb?: unknown } | null; if (m?.k !== 'voice') return false; this.view.his = m.on !== true ? 'off' : m.dumb === true ? 'dumb' : m.mute === true ? 'mute' : 'on'; this.settle(); return true; }
  /** What he has to know. */
  private tell() { const v = this.view, w = { k: 'voice', on: v.talk !== 'off' && v.why !== 'asking', mute: v.mute || this.asleep, dumb: deaf(v.why) }, t = JSON.stringify(w); if (!this.line || t === this.said || (!this.said && !w.on)) return; this.said = t; this.line.sure(w); }
  /** Does anybody look at this page? After a while the microphone is closed, and it comes back with the player. */
  seen(on: boolean) { clearTimeout(this.nap); if (!on) { this.hold(false); this.nap = setTimeout(() => { this.asleep = true; this.tell(); this.settle(); }, Voice.times.away); } else if (this.asleep) { this.asleep = false; this.tell(); this.settle(); } }
  /** The page is over. */
  end() { this.over = true; this.turn++; clearTimeout(this.nap); this.view.talk = 'off'; this.settle(); this.radio.dispose(); }

  // ---------------------------------------------------------------- microphone and loudspeaker follow from all that
  private settle() {
    const v = this.view, live = v.there && v.talk !== 'off' && v.why !== 'asking' && v.his !== 'off' && !!this.path && !this.over; v.live = live; this.tell();
    if (live && !this.ear) { this.ear = this.radio.hear(this.path!.receiver.track); this.ear.volume(v.hush ? 0 : this.volume); } else if (!live && this.ear) { this.ear.close(); this.ear = null; }
    if (!live || this.asleep || v.why) { if (v.why !== 'asking') this.closes(); } else if (!this.mic && !this.opening) void this.opens();
  }
  private async opens() {
    const turn = ++this.turn; this.opening = true; let mic: Mic | null = null, bad: Why = ''; try { mic = await this.radio.open(this.device); } catch (e) { bad = why(e); }
    if (turn !== this.turn || this.over) { mic?.close(); return; } this.opening = false; if (mic) this.gets(mic); else this.fails(bad);
  }
  /** It is open. When nobody can hear it, it is closed at once: the player was only asked. */
  private gets(mic: Mic) { this.closes(); this.mic = mic; this.view.mic = true; mic.onend = () => { if (this.mic !== mic) return; this.closes(); setTimeout(() => this.settle(), 400); }; this.tune(); this.settle(); if (this.mic) void this.sends(); }
  private async sends() { try { await this.path?.sender.replaceTrack(this.mic?.track ?? null); } catch (e) { console.warn('voice:', String(e)); } }
  private closes() { const m = this.mic; this.mic = null; this.view.mic = this.view.speaks = false; this.view.me = 0; if (!m) return; void this.sends(); m.onend = null; m.close(); }
  private fails(w: Why) { const v = this.view; v.why = w || 'unable'; if (!deaf(v.why)) { v.talk = 'off'; this.memory.choose('off'); if (this.code && !this.strangers) this.memory.stay(this.code, 'off'); } this.settle(); }
  private tune() { const v = this.view; this.mic?.set({ mode: v.talk === 'hold' ? 'key' : 'voice', held: v.held, shut: v.mute }); }

  /** Once per picture. */
  update(dt: number) {
    const v = this.view, m = this.mic, now = Date.now(); v.speaks = !!m?.open && !v.mute; v.me = v.speaks ? m!.level : 0; const he = this.ear && !v.hush ? this.ear.level() : 0; if (he > HEARD) this.until = now + LASTS * 1000; v.heSpeaks = !!this.ear && now < this.until; v.he = v.heSpeaks ? v.he + (he - v.he) * (1 - Math.exp(-dt * 18)) : 0;
    this.duck += ((v.heSpeaks ? 1 : 0) - this.duck) * (1 - Math.exp(-dt * (v.heSpeaks ? 14 : 3.5))); if (this.duck < .004 && !v.heSpeaks) this.duck = 0; v.way = !v.there ? '' : this.path ? 'open' : this.line?.direct ? 'same' : now - this.since < Voice.times.look ? 'looking' : 'server';
  }
}

/** The description of the straight way as it comes from the other browser: what it wants to get for a voice. One channel, few bits, and next to nothing while nobody speaks. */
export function forSpeech(sdp: string): string {
  const pt = /^a=rtpmap:(\d+) opus\/48000/im.exec(sdp)?.[1]; if (!pt) return sdp; const want: Record<string, string> = { usedtx: '1', stereo: '0', 'sprop-stereo': '0', maxaveragebitrate: '28000' }, line = new RegExp(`^a=fmtp:${pt} (.*)$`, 'm'), old = line.exec(sdp)?.[1].trim();
  const all = new Map((old ?? 'minptime=10;useinbandfec=1').split(';').map(q => { const [k, ...x] = q.trim().split('='); return [k, x.join('=')] as const; }).filter(q => q[0])); for (const k in want) all.set(k, want[k]); const text = `a=fmtp:${pt} ` + [...all].map(([k, x]) => `${k}=${x}`).join(';');
  return old === undefined ? sdp.replace(new RegExp(`^(a=rtpmap:${pt} .*)$`, 'm'), (_, a) => a.replace(/\r$/, '') + '\r\n' + text + (a.endsWith('\r') ? '\r' : '')) : sdp.replace(line, a => text + (a.endsWith('\r') ? '\r' : ''));
}
