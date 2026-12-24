/** Bangs in the exhaust: the recordings are whole, a harder bang is louder, never twice the same, the engine steps back and returns, many at once do no harm.   node test/bangs.test.ts (about 10 s) */
// @ts-nocheck – runs in Node, and the project does without the types of Node
import fs from 'node:fs';
import { BANGS } from '../src/audio/bangs.ts';
import { unpackClips } from '../src/audio/clips.ts';
import { SR } from '../src/audio/dsp.ts';
import { Synth } from '../src/audio/synth.ts';
import { listen, loudness } from './audio_crash.ts';
import { loadSound } from './audio_render.ts';

let bad = 0, all = 0; const ok = (name: string, good: boolean, note: unknown = '') => { all++; if (!good) bad++; console.log(`  ${good ? 'ok  ' : 'BAD '} ${name.padEnd(76)} ${note}`); };
const LIMIT = Math.pow(10, -1.5 / 20), data = await loadSound('public/assets/audio/audio.pack'), mean = (a: number[]) => a.reduce((p, q) => p + q, 0) / a.length, at = (t: number) => Math.round(t * SR), list = (a: number[]) => a.map(v => v.toFixed(1)).join(' ');
const like = (x: Float32Array, a: number, b: number, long: number) => { let best = 0; for (let d = -96; d <= 96; d += 2) { let p = 0, q = 0, r = 0; for (let k = 0; k < at(long); k++) { const u = x[at(a) + k], v = x[at(b) + d + k]; p += u * v; q += u * u; r += v * v; } best = Math.max(best, Math.abs(p) / Math.sqrt(q * r + 1e-12)); } return best; };
const top = q => { let m = 0; for (const x of [q.L, q.R]) for (const v of x) { if (!Number.isFinite(v)) return Infinity; m = Math.max(m, Math.abs(v)); } return m; }, pops = (a: [number, number][]) => a.map(([t, s]) => [t, 'backfire', s, 0, 'nose']);

console.log('the recordings');
{ const C = data.bangs, have = Object.keys(C.at), every = Object.values(C.at).flat(); ok('every bang that is played is in bang.pack, and nothing else', BANGS.every(n => have.includes(n)) && have.every(n => BANGS.includes(n)), `${have.length} sounds, ${every.length} versions`); ok('at least five versions of each', Object.values(C.at).every(v => v.length >= 5));
  const start = every.map(([from, n]) => { let m = 0; for (let i = 0; i < n; i++) m = Math.max(m, Math.abs(C.data[from + i])); let i = 0; while (Math.abs(C.data[from + i]) < m / 4) i++; return i / SR * 1000; }); ok('each of them begins at once: the click was found, nothing lies beside its place', Math.max(...start) < 2, `a quarter of the height after ${Math.max(...start).toFixed(2)} ms at most`);
  const bytes = new Uint8Array(fs.readFileSync('public/assets/audio/bang.pack')), whole = new Float32Array(C.data.length); for (let i = 0; i < whole.length; i++) whole[i] = C.data[i] / 32767; const cut = await unpackClips(bytes, () => whole.subarray(0, whole.length - 9000)), late = await unpackClips(bytes, () => { const x = new Float32Array(whole.length + 312); x.set(whole, 312); return x; });
  ok('a decoder that loses the end: silence there, no holes', every.every(([from, n]) => from + n + 2 < cut.data.length)); ok('a decoder that begins late: the same samples', every.every(([from]) => Math.abs(late.data[from + 40] - C.data[from + 40]) <= 1)); }

const S = [.12, .3, .45, .62, .8, 1], TIMES = 4, GAP = .6; for (const cam of ['in', 'out'] as const) {
  console.log(cam === 'in' ? 'from the seat' : 'from outside'); const when = (i: number) => Array.from({ length: TIMES }, (_, k) => .5 + (i * TIMES + k) * GAP), c = { name: '', seconds: .8 + S.length * TIMES * GAP, events: pops(S.flatMap((s, i) => when(i).map(t => [t, s]))) }, synth = new Synth(data), duck = [], Z = synth.bangs, frame = Z.frame; Z.frame = () => { const on = frame.call(Z); duck.push(Z.duck1); return on; };
  const q = listen(data, c, cam, synth), loud = S.map((_, i) => mean(when(i).map(t => loudness(q, t, t + .15, .05)))), near = (i: number) => Math.min(...when(i).map(t => Math.min(...duck.slice(Math.round(t * SR / 256), Math.round((t + .1) * SR / 256))))); ok(`louder with the strength, ${S.join(', ')}`, loud.every((v, i) => !i || v > loud[i - 1] - .3) && loud[5] - loud[0] > 5, `${list(loud)} LUFS`);
  ok('no two bangs are the same', Math.max(...S.flatMap((_, i) => when(i).slice(1).map((t, k) => like(q.L, when(i)[k] + .003, t + .003, .03)))) < .9, `at most ${Math.max(...S.flatMap((_, i) => when(i).slice(1).map((t, k) => like(q.L, when(i)[k] + .003, t + .003, .03)))).toFixed(2)} alike`);
  ok('the engine steps back, more for a hard one, and returns', near(5) < .35 && near(0) > .7 && duck.at(-1) > .97, `to ${near(5).toFixed(2)} and ${near(0).toFixed(2)}`); ok('no holes, no overload', top(q) <= LIMIT + 1e-3, `peak ${top(q).toFixed(3)}`);
  const run = { name: '', seconds: 1.6, v: 25, rpm: 6800, throttle: 0, gear: 4, keep: true }, still = listen(data, run, cam), bang = listen(data, { ...run, events: pops([[.8, .9]]) }, cam), more = loudness(bang, .8, .95, .05) - loudness(still, .8, .95, .05); ok('a hard one when the driver lifts at 6800 rpm is louder than the engine', more > (cam === 'in' ? 4 : 1.5), `${more.toFixed(1)} dB`);
}
console.log('many, and none');
{ const c = { name: '', seconds: 4, v: 25, rpm: 7000, throttle: .3, gear: 4, keep: true }, quiet = listen(data, c, 'out'), many = listen(data, { ...c, events: pops(Array.from({ length: 60 }, (_, i) => [.3 + i * .05, .2 + .8 * (i * .37 % 1)])) }, 'out'); ok('twenty a second for three seconds', top(many) <= LIMIT + 1e-3 && many.load < quiet.load + .03, `${(100 * quiet.load).toFixed(1)} -> ${(100 * many.load).toFixed(1)} % of one core`); }
{ const c = { name: '', seconds: 1.5 }, bare = { ...data, bangs: undefined }, a = listen(bare, c, 'out'), b = listen(bare, { ...c, events: pops([[.8, .9]]) }, 'out'); ok('until the recordings are there, the engine makes its own', loudness(b, .8, 1, .05) > loudness(a, .8, 1, .05) + 3 && top(b) < 1, `${(loudness(b, .8, 1, .05) - loudness(a, .8, 1, .05)).toFixed(1)} dB`); }
{ const x = new Synth(data), Z = x.bangs; Z.fire(1); let k = 0; while (Z.frame() && k < 2000) k++; ok('then it ends', k < 400, `${(k * 256 / SR).toFixed(2)} s later`); }
console.log(`\n${all - bad} of ${all} fine`); if (bad) process.exitCode = 1;
