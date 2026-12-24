/** Proof of the voice chat without a browser: when the microphone may be asked for, when it is open, what the two tell each other, and what the gate lets through. The sound itself between two real pages: test/voice.ts.
 *
 *    node test/voice.test.ts              everything
 *    node test/voice.test.ts asks gate    only the parts whose names begin like that
 *
 *  Parts: asks both keys leaves refused strangers again way sleeps late settings words gate */
// @ts-nocheck – runs in Node, and the project does without the types of Node
import { Voice, forSpeech, talkOf } from '../src/net/voice.ts';
import { Gate } from '../src/audio/gate.ts';
import { SR, add, again, engine, fan, level, talk, typing } from './voice.lib.ts';

const only = process.argv.slice(2); let bad = 0, count = 0; const wait = ms => new Promise(r => setTimeout(r, ms)), soon = () => wait(3);
const ok = (what, good, text = '') => { count++; if (!good) bad++; console.log(`${good ? ' ok ' : 'BAD '} ${what}${text ? '   ' + text : ''}`); }, part = async (name, f) => { if (only.length && !only.some(o => name.startsWith(o))) return; console.log(`\n${name}`); await f(); };
const error = (name, message = '') => Object.assign(new Error(message), { name });

/** A browser with a microphone, as far as the voice chat sees it. */
class Radio {
  able = true; /** what the browser knows of the player's will */ state = 'prompt'; /** what he answers when he is asked */ answer = 'yes'; /** what goes wrong with the device */ broken = null; slow = 0;
  /** how often the browser has asked the player; how often the device was opened; open right now; ears that listen */ questions = 0; openings = 0; mics = []; ears = []; loud = 0; ended = false; ids = [];
  async allowed() { return this.state === 'granted'; }
  async open(id) {
    this.ids.push(id); if (this.state === 'prompt') { this.questions++; await wait(this.slow || 1); if (this.answer !== 'yes') throw error('NotAllowedError', this.answer === 'system' ? 'Permission denied by system' : 'Permission denied'); this.state = 'granted'; } else await wait(this.slow || 1);
    if (this.broken) throw error(this.broken); this.openings++; const m = { track: { id: this.openings }, open: true, level: .5, is: {}, onend: null, set(o) { Object.assign(m.is, o); }, close: () => { this.mics = this.mics.filter(q => q !== m); } }; this.mics.push(m); return m;
  }
  hear(track) { const e = { track, vol: -1, level: () => this.loud, volume(v) { e.vol = v; }, close: () => { this.ears = this.ears.filter(q => q !== e); } }; this.ears.push(e); return e; }
  dispose() { this.ended = true; }
}
/** What stays on a computer. */
class Memory { a = 'off'; b = ['', 'off']; last() { return this.a; } choose(t) { this.a = t; } room() { return this.b; } stay(c, t) { this.b = t === 'off' ? ['', 'off'] : [c, t]; } }
const path = name => ({ name, sender: { track: null, async replaceTrack(t) { this.track = t; } }, receiver: { track: { from: name } } });
/** Two pages in one room. */
class Two {
  constructor(o = {}) { this.o = { code: 'ABC23', strangers: false, straight: true, ...o }; this.a = this.page(); this.b = this.page(); }
  page() { const p = { radio: new Radio(), memory: new Memory(), path: null, said: [] }; p.voice = new Voice(p.radio, p.memory); return p; }
  /** the two pages are opened, one after the other */
  open() { for (const p of [this.a, this.b]) p.voice.enter(this.o.code, this.o.strangers); this.meet(); if (this.o.straight) this.straight(); return this; }
  line(p, q) { return { direct: false, fast() {}, sure: m => { p.said.push(m); const t = JSON.stringify(m); queueMicrotask(() => q.voice.told(JSON.parse(t))); } }; }
  meet() { this.a.voice.linked(this.line(this.a, this.b)); this.b.voice.linked(this.line(this.b, this.a)); }
  straight(on = true) { for (const p of [this.a, this.b]) { p.path = on ? path('x') : null; p.voice.way(p.path); } }
  /** the page of b is loaded again: the memory stays, everything else is new */
  reload() { this.b.voice.end(); this.a.voice.gone(); this.a.voice.way(null); const m = this.b.memory, r = this.b.radio; this.b = this.page(); this.b.memory = m; this.b.radio.state = r.state; this.b.voice = new Voice(this.b.radio, m); this.b.voice.enter(this.o.code, this.o.strangers); this.meet(); this.straight(); }
  /** open microphones, tracks on the way, ears */
  get is() { return [this.a, this.b].map(p => `${p.radio.mics.length}${p.path?.sender.track ? 1 : 0}${p.radio.ears.length}`).join(' '); }
}
const SILENT = '000 000', TALKING = '111 111';

await part('asks', async () => {
  const T = new Two().open(); await soon(); ok('opening a page or a link asks for nothing', T.a.radio.questions + T.b.radio.questions === 0 && T.is === SILENT, T.is); T.a.voice.told({ k: 'voice', on: true }); T.a.voice.settings({ voiceVolume: 1, talk: 'hold', talkKey: 'KeyT', microphone: 'x' }); T.a.voice.update(.016); T.a.voice.seen(false); T.a.voice.seen(true); await soon(); ok('nor do a word from him, the settings, or a look at another page', T.a.radio.questions === 0 && T.is === SILENT && T.a.voice.view.talk === 'off');
  const M = new Two(), m = M.a; m.memory.a = 'on'; m.voice.menu(); await soon(); ok('the last choice stands in the menu, and nobody is asked', m.voice.view.talk === 'on' && !m.radio.questions); await m.voice.takes('QWE34'); ok('the click that leads into the room asks, and the microphone is closed again', m.radio.questions === 1 && !m.radio.mics.length && m.memory.b.join() === 'QWE34,on', m.memory.b.join());
});

await part('both', async () => {
  const T = new Two().open(), { a, b } = T; a.voice.pick('on'); const asking = a.voice.view.why; await soon(); ok('one switches it on: the browser asks, the other one hears of it', asking === 'asking' && a.radio.questions === 1 && b.voice.view.his === 'on' && b.voice.view.talk === 'off'); ok('but nothing is open and nothing goes out before both have it on', T.is === SILENT && !a.voice.view.live && !a.voice.view.mic, T.is);
  b.voice.pick('on'); await soon(); await soon(); ok('both have it on: they hear each other', T.is === TALKING && a.voice.view.live && b.voice.view.live && a.voice.view.mic, T.is); ok('nobody was asked twice', a.radio.questions === 1 && b.radio.questions === 1); ok('while the browser asks, the other one is not told that it is on', !a.said.some((w, i) => i === 0 && !w.on) && a.said[0].on === true, JSON.stringify(a.said));
  b.radio.loud = a.radio.loud = .5; for (let i = 0; i < 30; i++) a.voice.update(1 / 60); ok('who speaks can be seen, and the engine steps back for him', a.voice.view.heSpeaks && a.voice.view.he > .4 && a.voice.view.speaks && a.voice.duck > .9, `${a.voice.view.he.toFixed(2)}, ${a.voice.duck.toFixed(2)}`); a.radio.loud = 0; await wait(330); for (let i = 0; i < 120; i++) a.voice.update(1 / 60); ok('and comes back after him', !a.voice.view.heSpeaks && a.voice.duck < .01);
  b.voice.pick('off'); await soon(); ok('one switches it off: both microphones are closed', T.is === SILENT && !a.voice.view.mic && a.voice.view.his === 'off' && a.voice.view.talk === 'on', T.is); b.voice.pick('on'); await soon(); await soon(); ok('and on again: nobody else has to do anything', T.is === TALKING && a.radio.questions === 1 && b.radio.questions === 1);
});

await part('keys', async () => {
  const T = new Two().open(), { a, b } = T, v = a.voice.view, is = () => a.radio.mics[0].is; a.voice.pick('on'); b.voice.pick('on'); await soon(); await soon(); a.voice.mute(); await soon(); ok('muted: the microphone is shut, he is told', is().shut === true && v.mute && b.voice.view.his === 'mute'); a.voice.update(.016); ok('nothing speaks then', !v.speaks && v.me === 0); a.voice.mute(); await soon(); ok('and open again', is().shut === false && b.voice.view.his === 'on');
  a.voice.hush(); ok('he can be muted, too', a.radio.ears[0].vol === 0 && v.hush && T.is === TALKING); a.voice.hush(); ok('and be heard again', a.radio.ears[0].vol === 1); a.voice.hold(true); ok('the key for talking means nothing while the microphone is always open', !v.held);
  a.voice.pick('hold'); ok('from "always" to "key" nobody is asked again', a.radio.questions === 1 && is().mode === 'key' && !is().held && T.is === TALKING); a.voice.hold(true); ok('the key opens it', is().held === true && v.held); a.voice.hold(false); ok('and closes it', is().held === false && !v.held); a.voice.mute(); a.voice.hold(true); await soon(); ok('whoever holds the key wants to be heard', !v.mute && is().shut === false && is().held && b.voice.view.his === 'on'); a.voice.seen(false); ok('it does not stay down when the page is left', !v.held && !is().held);
});

await part('leaves', async () => {
  const T = new Two().open(), { a, b } = T; a.voice.pick('on'); b.voice.pick('on'); await soon(); await soon(); a.voice.gone(); a.voice.way(null); await soon(); ok('he leaves: the microphone is closed', a.radio.mics.length === 0 && a.radio.ears.length === 0 && !a.voice.view.live && a.voice.view.talk === 'on'); b.voice.enter('NEW23', false); await soon(); ok('another room: closed, and switched off there', b.radio.mics.length === 0 && b.radio.ears.length === 0 && b.voice.view.talk === 'off');
  const U = new Two().open(); U.a.voice.pick('on'); U.b.voice.pick('on'); await soon(); await soon(); U.a.voice.end(); await soon(); ok('the end of the page: everything is closed', U.a.radio.mics.length === 0 && U.a.radio.ears.length === 0 && U.a.radio.ended); ok('the other one is told and closes his', U.b.radio.mics.length === 0 && U.b.voice.view.his === 'off');
});

await part('refused', async () => {
  const T = new Two().open(), { a, b } = T; b.voice.pick('on'); await soon(); a.radio.answer = 'no'; a.voice.pick('on'); await soon(); ok('no to the microphone means no: switched off again, with the reason', a.voice.view.talk === 'off' && a.voice.view.why === 'refused' && T.is === SILENT && a.memory.a === 'off'); a.radio.answer = 'system'; a.voice.pick('on'); await soon(); ok('the computer does not let the browser', a.voice.view.why === 'system'); a.radio.answer = 'yes'; a.voice.pick('on'); await soon(); await soon(); ok('allowed the next time', a.voice.view.why === '' && T.is === TALKING, T.is);
  const N = new Two().open(); N.a.radio.state = N.b.radio.state = 'granted'; N.a.radio.broken = 'NotFoundError'; N.a.voice.pick('on'); N.b.voice.pick('on'); await soon(); await soon(); ok('no microphone at all: one can still listen, the other one knows it', N.a.voice.view.why === 'none' && N.a.voice.view.live && N.is === '001 111' && N.b.voice.view.his === 'dumb', N.is); N.a.radio.broken = null; N.a.voice.pick('on'); await soon(); await soon(); ok('one is plugged in and it is chosen again', N.is === TALKING && N.b.voice.view.his === 'on', N.is);
  N.a.radio.broken = 'NotReadableError'; N.a.radio.mics[0].onend(); await wait(420); ok('it is pulled out during the talk: he goes on listening', N.a.voice.view.why === 'busy' && N.is === '001 111', N.is); const X = new Two().open(); X.a.radio.able = false; X.a.voice.pick('on'); await soon(); ok('a browser without microphones', X.a.voice.view.why === 'unable' && X.a.voice.view.talk === 'off');
});

await part('strangers', async () => {
  const T = new Two({ strangers: true }), { a, b } = T; a.memory.a = 'on'; a.memory.b = ['ABC23', 'on']; a.radio.state = 'granted'; T.open(); await soon(); ok('with a stranger it is off, whatever was chosen before', a.voice.view.talk === 'off' && !a.said.length && T.is === SILENT); a.voice.pick('on'); await soon(); ok('he hears of the wish', b.voice.view.his === 'on' && b.voice.view.talk === 'off'); b.voice.mute(); b.voice.hold(true); b.voice.hold(false); await soon(); await soon(); ok('the keys open nothing as long as he has it switched off', T.is === SILENT && !b.radio.questions && b.voice.view.talk === 'off' && !b.voice.view.mute, T.is); b.voice.pick('on'); await soon(); await soon(); ok('with the switch he says yes', T.is === TALKING && b.radio.questions === 1, T.is);
  a.voice.gone(); a.voice.way(null); await soon(); const c = T.page(); c.voice.enter('ABC23', true); T.b = c; T.meet(); T.straight(); await soon(); ok('the next stranger: off again on both sides', a.voice.view.talk === 'off' && c.voice.view.his === 'off' && T.is === SILENT, T.is); ok('nothing of it is kept for the room', a.memory.b.join() === 'ABC23,on'); a.voice.pick('on'); await soon(); c.voice.mute(); await soon(); ok('nor does "mute", not even when the other one wants to talk', c.radio.questions === 0 && c.voice.view.talk === 'off' && c.voice.view.his === 'on');
});

await part('again', async () => {
  const T = new Two().open(); T.a.voice.pick('on'); T.b.voice.pick('hold'); await soon(); await soon(); ok('they talk', T.is === TALKING); T.reload(); await soon(); await soon(); ok('a friend loads his page again: it goes on without a click', T.is === TALKING && T.b.voice.view.talk === 'hold' && T.a.radio.questions === 1 && T.b.radio.questions === 0, T.is);
  T.b.radio.state = 'prompt'; T.reload(); await soon(); ok('but not when the browser would have to ask', T.b.voice.view.talk === 'off' && T.b.voice.view.why === 'again' && T.b.radio.questions === 0 && T.is === SILENT, T.is); T.b.voice.pick('on'); await soon(); await soon(); ok('one click', T.is === TALKING && T.b.voice.view.why === '');
});

await part('way', async () => {
  const look = Voice.times.look; Voice.times.look = 30; const T = new Two({ straight: false }).open(), { a, b } = T; a.voice.pick('on'); b.voice.pick('on'); await soon(); await soon(); a.voice.update(.016); ok('no straight way yet: nothing is open', T.is === SILENT && a.voice.view.way === 'looking'); await wait(40); a.voice.update(.016); ok('only over the server: said so, and no sound', a.voice.view.way === 'server' && T.is === SILENT); T.straight(); await soon(); await soon(); a.voice.update(.016); ok('the way opens: they talk', T.is === TALKING && a.voice.view.way === 'open', T.is);
  T.straight(false); await soon(); ok('it breaks: closed', T.is === SILENT && a.radio.mics.length === 0); T.straight(); await soon(); await soon(); ok('a new one: it goes on', T.is === TALKING && a.radio.ears[0].track === a.path.receiver.track, T.is); const p = path('y'); a.voice.way(p); await soon(); ok('from one way to the next', p.sender.track === a.radio.mics[0].track && a.radio.ears.length === 1 && a.radio.ears[0].track === p.receiver.track);
  const N = new Two({ straight: false }).open(); N.a.voice.linked({ direct: true, fast() {}, sure() {} }); N.a.voice.update(.016); ok('two pages of one browser', N.a.voice.view.way === 'same'); Voice.times.look = look;
});

await part('sleeps', async () => {
  const away = Voice.times.away; Voice.times.away = 40; const T = new Two().open(), { a, b } = T; a.voice.pick('on'); b.voice.pick('on'); await soon(); await soon(); a.voice.seen(false); await wait(15); a.voice.seen(true); await wait(40); ok('a short look at another page changes nothing', T.is === TALKING); a.voice.seen(false); await wait(60); ok('nobody looks at the page for long: the microphone is closed', a.radio.mics.length === 0 && !a.path.sender.track && b.voice.view.his === 'mute', T.is); ok('he can still be heard', a.radio.ears.length === 1); a.voice.seen(true); await soon(); await soon(); ok('it comes back with the player', T.is === TALKING && b.voice.view.his === 'on'); Voice.times.away = away;
});

await part('late', async () => {                                                        // answers that come when nobody wants them any more
  const T = new Two().open(), { a, b } = T; b.voice.pick('on'); await soon(); a.radio.slow = 20; a.voice.pick('on'); await wait(5); a.voice.pick('off'); await wait(40); ok('switched off while the browser still asks: the microphone is closed at once', T.is === SILENT && a.voice.view.talk === 'off' && a.voice.view.why === ''); a.voice.pick('on'); await wait(5); a.voice.enter('NEW23', false); await wait(40); ok('out of the room while it opens', a.radio.mics.length === 0 && a.voice.view.talk === 'off');
  const U = new Two().open(); U.a.voice.pick('on'); U.b.voice.pick('on'); U.a.radio.slow = 20; await wait(10); U.b.voice.pick('off'); await wait(60); ok('he switches it off while the own microphone opens', U.is === SILENT, U.is); for (let i = 0; i < 9; i++) U.a.voice.pick(i & 1 ? 'on' : 'off'); U.b.voice.pick('on'); await wait(90); ok('on and off in a hurry: the last word counts, one microphone at most', U.a.radio.mics.length === 0 && U.a.voice.view.talk === 'off', U.is);
});

await part('settings', async () => {
  const T = new Two().open(), { a, b } = T, S = { voiceVolume: 1, talk: 'on', talkKey: 'KeyT', microphone: '' }; let mode = ''; a.voice.onmode = t => { mode = t; a.voice.settings({ ...S, talk: t }); }; a.voice.pick('hold'); b.voice.pick('on'); await soon(); await soon(); ok('the switch in the room changes the settings, too', mode === 'hold' && a.voice.view.talk === 'hold' && T.is === TALKING); a.voice.settings({ ...S, voiceVolume: .4 }); ok('and the settings the switch', a.voice.view.talk === 'on' && a.radio.mics[0].is.mode === 'voice' && a.memory.a === 'on'); ok('loudness', a.radio.ears[0].vol === .4);
  a.voice.settings({ ...S, microphone: 'usb' }); await soon(); await soon(); ok('another microphone: the old one is closed', a.radio.ids.at(-1) === 'usb' && T.is === TALKING, T.is); a.voice.settings({ ...S, microphone: 'usb', talkKey: 'KeyG' }); ok('the key has a name', a.voice.view.key === 'G'); ok('nobody was asked again for all that', a.radio.questions === 1); ok('unknown words', talkOf('loud') === 'off' && a.voice.told({ k: 'go' }) === false && a.voice.told(null) === false && a.voice.told({ k: 'voice', on: 'yes' }) === true && a.voice.view.his === 'off');
});

await part('words', () => {                                                             // what one browser asks of the other for a voice
  const chrome = 'v=0\r\nm=audio 9 UDP/TLS/RTP/SAVPF 111 63 9\r\na=rtpmap:111 opus/48000/2\r\na=rtcp-fb:111 transport-cc\r\na=fmtp:111 minptime=10;useinbandfec=1\r\na=rtpmap:63 red/48000/2\r\na=fmtp:63 111/111\r\n', fox = 'm=audio 9 UDP/TLS/RTP/SAVPF 109 9\r\na=rtpmap:109 opus/48000/2\r\na=fmtp:109 maxplaybackrate=48000;stereo=1;useinbandfec=1\r\n', bare = 'm=audio 9 RTP 96\r\na=rtpmap:96 opus/48000/2\r\na=mid:0\r\n', data = 'v=0\r\nm=application 9 UDP/DTLS/SCTP webrtc-datachannel\r\n';
  const get = s => Object.fromEntries(/^a=fmtp:(?:111|109|96) (.*)\r$/m.exec(forSpeech(s))[1].split(';').map(q => q.split('='))), a = get(chrome), f = get(fox), b = get(bare), good = o => o.usedtx === '1' && o.stereo === '0' && +o.maxaveragebitrate <= 32000 && o.useinbandfec === '1'; ok('Chrome: one channel, few bits, silence costs nothing', good(a) && a.minptime === '10', JSON.stringify(a)); ok('Firefox', good(f) && f.maxplaybackrate === '48000'); ok('without a line for it', good(b));
  ok('everything else stays as it was', forSpeech(chrome).includes('a=fmtp:63 111/111\r\n') && forSpeech(chrome).split('\r\n').length === chrome.split('\r\n').length && forSpeech(data) === data && forSpeech(forSpeech(chrome)) === forSpeech(chrome));
});

await part('gate', () => {                                                              // what goes through the microphone's gate
  again(); const N = SR * 12;
  const run = (x, set = {}) => { const g = Object.assign(new Gate(SR), set), y = new Float32Array(N); let open = 0; for (let i = 0; i + 128 <= N; i += 128) { g.process(x.subarray(i, i + 128), y.subarray(i, i + 128)); if (g.open) open++; } return { y, open: open / (N / 128), g }; }, late = Math.round(.05 * SR);
  const T = talk(12), voice = level(T.y, -26), through = noise => { const x = add(voice, noise), { y, open } = run(x); let all = 0, got = 0; for (let i = 0; i + late < N; i++) if (T.on[i]) { all += x[i] ** 2; got += Math.min(x[i] ** 2, y[i + late] ** 2); } const lost = T.first.map(i => { let k = 0; while (k < SR * .3 && Math.abs(y[i + late + k]) < .5 * Math.abs(x[i + k])) k++; return k / SR * 1000; }), still = []; for (const i of T.first) { let e = 0; for (let k = 0; k < .5 * SR; k++) e += Math.abs(y[i - .6 * SR + k] ?? 0); still.push(e); } return { got: got / all, lost: Math.max(...lost), open, still: Math.max(...still) }; };
  for (const [name, noise] of [['a quiet room', fan(N, -70)], ['a fan', fan(N, -52)], ['somebody who types', add(fan(N, -60), typing(N, -16))], ['a rest of the own engine', add(fan(N, -62), engine(N, -52))]]) { const r = through(noise); ok(`${name}: words come through whole`, r.got > .985 && r.lost < 25, `${(r.got * 100).toFixed(1)} % of the voice, the first ${r.lost.toFixed(0)} ms of a word missing at most, open ${(r.open * 100).toFixed(0)} %`); if (name === 'a quiet room') ok('between them nothing at all is sent', r.still === 0 && r.open < .85); }
  for (const [name, x, most] of [['silence', fan(N, -74), 0], ['a fan', fan(N, -44), .005], ['typing', add(fan(N, -62), typing(N, -12)), .05], ['quiet typing', add(fan(N, -64), typing(N, -28)), .05], ['the own engine', add(fan(N, -66), engine(N, -46)), .02]]) { const r = run(x); ok(`without a voice the gate stays closed: ${name}`, r.open <= most, `open ${(r.open * 100).toFixed(1)} %`); }
  const start = add(fan(N, -68), fan(N, -44).map((v, i) => (i > 4 * SR ? v : 0))), s = run(start); ok('a fan that is switched on is known after a moment', s.open < .3, `open ${(s.open * 12).toFixed(1)} s of 8`); const cry = level(Float32Array.from({ length: N }, (_, i) => { const t = i / SR; let v = 0; if (t > 2 && t < 5) for (let h = 1; h < 12; h++) v += Math.sin(6.283 * 210 * t * h) / h; return v; }), -24), c = run(add(cry, fan(N, -68))); let cut = 0; for (let i = Math.round(2.1 * SR); i < 4.9 * SR; i++) if (Math.abs(c.y[i + late] - cry[i]) > .01) cut++; ok('a cry of three seconds is no fan', cut === 0, `${cut} samples missing`);
  const key = run(add(voice, fan(N, -60)), { mode: 'key', held: false }), down = run(add(voice, fan(N, -60)), { mode: 'key', held: true }), shut = run(voice, { shut: true }), zero = q => q.y.every(v => v === 0); ok('key: nothing without it, everything while it is held', zero(key) && down.open > .99); ok('muted: not a single sample', zero(shut) && shut.g.level === 0); const t0 = performance.now(); run(voice); ok('it costs the audio thread next to nothing', (performance.now() - t0) / 12000 < .02, `${((performance.now() - t0) / 120).toFixed(2)} % of the time`); const g16 = new Gate(16000), y16 = new Float32Array(16000); for (let i = 0; i + 128 <= 16000; i += 128) g16.process(voice.subarray(i, i + 128), y16.subarray(i, i + 128)); ok('any rate of the device will do', y16.every(Number.isFinite));
});

console.log(`\n${count - bad} of ${count} good`); process.exit(bad ? 1 : 0);
