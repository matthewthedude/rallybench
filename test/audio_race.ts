/** Two cars in one sound, without a browser: how loud the opponent is against the own car, whether the sum stays below full scale, and what it costs.
 *
 *   node test/audio_race.ts [out=folder for the WAV files] [from=10] [to=16] [what=cockpit,chase] [only=1: both cars, nothing else]
 *
 * He drives the drive of the film, too, some metres ahead and beside. Loudness by ffmpeg (EBU R128). */
// @ts-nocheck – runs in Node, and the project does without the types of Node
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { C, Controls, Ears } from '../src/audio/controls.ts';
import { BLOCK, SR } from '../src/audio/dsp.ts';
import { Pair, share } from '../src/audio/pair.ts';
import { Synth } from '../src/audio/synth.ts';
import { FilmRun } from './audio_film.ts';
import { loadSound, writeWav } from './audio_render.ts';

const o = {}; for (const a of process.argv.slice(2)) { const i = a.indexOf('='); o[a.slice(0, i)] = a.slice(i + 1); }
const data = await loadSound('public/assets/audio/audio.pack'), file = JSON.parse(fs.readFileSync('test/audio_run.json', 'utf8')), from = Number(o.from ?? 10), to = Number(o.to ?? 16), dir = o.out ?? fs.mkdtempSync(path.join(os.tmpdir(), 'race-')); fs.mkdirSync(dir, { recursive: true });
const loud = f => Number(/I:\s+(-?[\d.]+) LUFS\s+Threshold/.exec(spawnSync('ffmpeg', ['-hide_banner', '-i', f, '-af', 'ebur128', '-f', 'null', '-']).stderr.toString())?.[1] ?? NaN);
/** camera to world: at (right, forward, up) of the car, looking where it drives */
const eye = (c, x, y, z) => { const s = Math.sin(c.yaw), q = Math.cos(c.yaw); return [q, -s, 0, 0, 0, 0, 1, 0, -s, -q, 0, 0, c.x + x * q + y * s, c.y - x * s + y * q, c.z + z, 1]; };
/** own: is the own car heard; ahead, beside: where he is, m, null = nobody */
function play(mode, own, ahead, beside, wav) {
  const synth = new Synth(data), pair = ahead === null ? null : new Pair(data), A = new Controls(), B = new Controls(), ea = new Ears(), eb = new Ears(), r1 = new FilmRun(file), r2 = new FilmRun(file), n = Math.ceil((to - from) * SR / BLOCK) * BLOCK, L = new Float32Array(n), R = new Float32Array(n), l = new Float32Array(BLOCK), r = new Float32Array(BLOCK); B.other = true;
  for (const c of [A, B]) { c.volumes = [.8, 1, 1]; c.open = data.arrays.open.data; c.openStep = data.meta.openStep; c.patch = data.arrays.patch.data; } let k = 0, sum = 0, worst = 0, peak = 0;
  for (let i = 0; i < n; i += BLOCK) {
    if (i / SR >= k / 60) {
      const t = from + k / 60, a = r1.at(t), m = mode === 'cockpit' ? eye(a, -.36, -.3, 1.1) : eye(a, 0, -5.6, 2); A.update(a, r1.events, r1.weather, ea.look(mode, m, a, 1 / 60, r1.wiperPhase), 1 / 60); synth.post(A.row, A.events, k / 60); A.events.length = 0;
      if (pair) { const b = r2.at(t); b.x += ahead * Math.sin(b.yaw) + beside * Math.cos(b.yaw); b.y += ahead * Math.cos(b.yaw) - beside * Math.sin(b.yaw); B.update(b, r2.events, { ...r2.weather, rain: 0 }, eb.look('free', m, b, 1 / 60, 0), 1 / 60); pair.post(B.row, B.events, k / 60, mode === 'cockpit' ? 1 : 0, share(eb.view.distance, false)); B.events.length = 0; } k++;
    }
    const t0 = performance.now(); synth.render(l, r); if (!own) { l.fill(0); r.fill(0); } pair?.add(l, r); const ms = performance.now() - t0; sum += ms; if (i > SR) worst = Math.max(worst, ms); L.set(l, i); R.set(r, i); for (let j = 0; j < BLOCK; j++) peak = Math.max(peak, Math.abs(l[j]), Math.abs(r[j]));
  }
  const f = path.join(dir, wav + '.wav'); writeWav(f, L.subarray(SR / 2), R.subarray(SR / 2)); return { lufs: loud(f), peak, cpu: sum / (n / SR) / 10, worst };
}
const say = (name, q) => console.log(`${name.padEnd(34)} ${q.lufs.toFixed(1).padStart(6)} LUFS   peak ${q.peak.toFixed(3)}   ${q.cpu.toFixed(1)} % of a core, longest block ${q.worst.toFixed(2)} ms`);
for (const mode of (o.what ?? 'cockpit,chase').split(',')) { if (o.only) { say(`${mode}: both`, play(mode, true, 0, 1.9, mode + '_both')); continue; } say(`${mode}: own car alone`, play(mode, true, null, 0, mode + '_own')); for (const [a, b] of [[0, 1.9], [5, 0], [10, 0], [20, 0], [-10, 0], [60, 0]]) say(`${mode}: he, ${a} m ahead, ${b} m right`, play(mode, false, a, b, `${mode}_he_${a}`)); say(`${mode}: both, side by side`, play(mode, true, 0, 1.9, mode + '_both')); }
