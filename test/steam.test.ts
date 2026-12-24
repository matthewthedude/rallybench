/** Steam out of a broken engine, the part that the graphics card gets told: from which openings, where the car was, the same at a moment whichever way the time runs, never cut off in the picture. The openings themselves: leaks.test.ts.   node test/steam.test.ts */
import { loadTrack } from './physics.lib.ts';
import { bodyMatrix, mat4 } from '../src/core/math.ts';
import { ID } from '../src/damage/types.ts';
import { TOP, leaksOf, type Leak } from '../src/fx/leaks.ts';
import { BLOCK, CELLS, LIFE, NOZZLE, PARCELS, PAST, RATE, ROWS, SETS, STRANDS, Steam, type Broken } from '../src/fx/steam.ts';
import { Game } from '../src/game/game.ts';
import { DEFAULT_SETTINGS } from '../src/types.ts';

let bad = 0, all = 0; const ok = (name: string, good: boolean, note: unknown = '') => { all++; if (!good) bad++; console.log(`  ${good ? 'ok  ' : 'BAD '} ${name.padEnd(74)} ${note}`); }, n = (x: number, k = 2) => x.toFixed(k);
const track = await loadTrack(), game = new Game(track, null, { ...DEFAULT_SETTINGS }), G = game as any, I = game.input as any, steam = new Steam(), wind = [.8, .3, 0], eye = mat4.create(), tan = [.9, .51] as const, POSE = 12, HEAD = BLOCK - PAST * POSE; game.counts = false; I.poll = () => { I.actions.clear(); };
const go = (seconds: number, throttle = 0, brake = 0, each?: () => void, dt = (_: number) => 1 / 60) => { I.drive.steer = 0; for (let t = 0, k = 0; t < seconds - 1e-6; k++) { const d = dt(k); t += d; I.drive.throttle = throttle; I.drive.brake = brake; game.update(d); each?.(); } };
/** The own car as the picture has it, and a camera so many metres from it that looks at it. */
const own = (): Broken => { const c = game.car, M = mat4.create(); bodyMatrix(M, c.x, c.y, c.z, c.yaw, c.pitch, c.roll); return { car: M, state: c, damage: game.damage, past: game.tape }; }, look = (c: Broken, around = .6, far = 6, up = 1.4) => { const s = c.state, a = s.yaw + around, x = Math.sin(a), y = Math.cos(a), l = Math.hypot(1, up / far), f = [-x / l, -y / l, -up / far / l], r = [f[1], -f[0], 0], n = Math.hypot(r[0], r[1]); r[0] /= n; r[1] /= n; eye.set([...r, 0, r[1] * f[2], -r[0] * f[2], r[0] * f[1] - r[1] * f[0], 0, -f[0], -f[1], -f[2], 0, s.x + x * far, s.y + y * far, s.z + up, 1]); return eye; };
/** All that the graphics card gets, or null. */
const see = (c = own(), around?: number, far?: number, up?: number) => steam.set(c, wind, look(c, around, far, up), tan[0], tan[1], false) ? [steam.f, steam.nozzles, steam.top].map(x => x.slice()) : null, same = (a: Float32Array[] | null, b: Float32Array[] | null) => !a || !b ? a === b : a.every((x, i) => x.every((v, k) => v === b[i][k]));
const start = (v: number, blow: string) => { game.start(); go(.3); if (v) G.put(300, track.sample(300).lineD, v); go(.3, v ? .4 : 0); if (blow) game.strike(blow); };
/** Where the car was so many seconds ago, as steam.wgsl works it out (car_at). */
const was = (f: Float32Array, ago: number) => { const every = f[12], late = f[13]; let i = 0, u = 0, T = late; if (ago < late) u = Math.max(ago, 0) / late; else { const x = (ago - late) / every, k = Math.min(Math.floor(x), PAST - 3); i = 1 + k; u = Math.min(x - k, 1); T = every; } const a = HEAD + i * POSE, b = a + POSE, g = u * u, h = u * g, k = 3 * g - 2 * h; return [0, 1, 2].map(j => f[j] + f[a + j] * (1 - k) + f[b + j] * k - (f[a + 4 + j] * (h - 2 * g + u) + f[b + 4 + j] * (h - g)) * T); };
/** The nozzles of now: the last of the three sets. */
const nozzles = () => Array.from({ length: STRANDS }, (_, k) => Array.from(steam.nozzles.subarray(((SETS - 1) * STRANDS + k) * NOZZLE, ((SETS - 1) * STRANDS + k + 1) * NOZZLE)));

console.log('both sides mean the same'); {
  const { readFileSync } = await import('node:fs' as string), text = (f: string): string => readFileSync(new URL(`../src/${f}`, import.meta.url), 'utf8'), move = text('fx/steam.wgsl'), draw = text('fx/steam_draw.wgsl'), plumes = text('render/plumes.ts'), said = [`PARCELS = ${PARCELS}u`, `STRANDS = ${STRANDS}u`, `PAST = ${PAST};`, `CELLS = vec3i(${CELLS.join(', ')})`, `LIFE = ${LIFE}.0`];
  ok('numbers of the shader and of the program', said.every(s => move.includes(s)) && draw.includes(`k / ${PARCELS}u`) && steam.f.length === BLOCK && steam.nozzles.length === SETS * STRANDS * NOZZLE, said.filter(s => !move.includes(s)).join(' '));
  const reach = [move, draw].map(s => s.match(/const REACH = ([\d.]+)/)?.[1]), levels = [move.match(/LEVELS = (\d+)/)?.[1], plumes.match(/LEVELS = (\d+)/)?.[1]]; ok('size of the pieces, number of the small pictures', !!reach[0] && reach[0] === reach[1] && !!levels[0] && levels[0] === levels[1], `${reach} ${levels}`);
  const grid = move.match(/q\.xy - vec2f\((-?[\d.]+), (-?[\d.]+)\)\) \/ vec2f\(([\d.]+), ([\d.]+)\)/)!.slice(1).map(Number), want = [TOP.x0 - TOP.step / 2, TOP.y0 - TOP.step / 2, TOP.nx * TOP.step, TOP.ny * TOP.step]; ok('the grid with the bodywork', grid.every((x, k) => Math.abs(x - want[k]) < 1e-9), grid.join(' '));
}

console.log('where it comes from'); start(0, ''); go(.5); ok('a whole car does not steam', see() === null); start(0, 'left:6'); go(1); ok('nor one that was hit from the side', see() === null); {
  let off = 0, last = 0, rises = true; const notes: string[] = [], to = (p: number[], l: Leak) => { const e = l.b.map((x, i) => x - l.a[i]), w = p.map((x, i) => x - l.a[i]), L = e.reduce((s, x) => s + x * x, 0), u = Math.min(Math.max((w[0] * e[0] + w[1] * e[1] + w[2] * e[2]) / L, 0), 1); return Math.hypot(...w.map((x, i) => x - e[i] * u)) - l.wide / 2; };
  for (const blow of ['front:7', 'front:12', 'front:16:.2', 'front:20', 'front:28']) {
    start(0, blow); go(2.5); const f = see()?.[0]; if (!f) { off = 9; continue; } const S = game.damage.state, L = leaksOf(S, Infinity), all = nozzles(), share = all.reduce((s, q) => s + q[3], 0); for (const q of all) { off = Math.max(off, Math.min(...L.filter(l => Math.hypot(...l.out.map((x, i) => x - q[4 + i])) < .01).map(l => to(q.slice(0, 3), l)), 9)); if (!(q[3] >= 0 && q[7] >= 0)) off = 9; }
    if (blow !== 'front:28' && blow !== 'front:16:.2') { if (!(f[16] >= last)) rises = false; last = f[16]; } notes.push(`${blow} ${n(f[16])} x ${n(share)}${S.fate[ID.bonnet].gone < Infinity ? ', open bay' : ''}`);
  } ok('every nozzle lies in an opening of the bent car and blows out of it', off < .004, `${n(off * 1000, 1)} mm beside it at most`); ok('the harder the blow, the stronger the leak', rises, notes.join(' | '));
}

console.log('on its way'); {
  const uneven = (k: number) => [.0041, .0213, .0094, .0167, .0301, .0119][k % 6]; const off: number[] = []; let wrong = 0, count = 0, cut = 0, seen = 0, most = 0;
  for (const v of [0, 3, 8, 17, 28, 36]) {
    start(v, 'front:12'); const path: [number, number, number, number][] = []; let k = 0;
    go(3.4, v ? .5 : 0, 0, () => {
      const c = own(), a = ++k * .7, far = 2 + k % 5 * 1.7, s = see(c, a, far, .8 + k % 3); if (!s) { if (game.damage.t > game.damage.state.steam + .02) wrong++; return; } const f = s[0]; path.push([f[15], game.car.x, game.car.y, game.car.z]); if (k % 9) return; count++; if (steam.count > PARCELS || f.some((x, i) => (i < 8 || i > 10) && !Number.isFinite(x))) wrong++; most = Math.max(most, steam.count);
      // the steam begins where the car was at that time
      for (const [t, x, y, z] of path) { const ago = f[15] - t; if (ago > 2.9 || t < game.damage.state.steam + .05) continue; const p = was(f, ago); off.push(Math.hypot(p[0] - x, p[1] - y, p[2] - z)); }
      // and nothing of it lies outside of the part of the picture that is drawn: right at the openings, and where it has risen to
      const M = eye, R = steam.rect; for (let ago = 0; ago < Math.min(f[14], LIFE / (1 + v / 14)); ago += .1) { const p = was(f, ago), cy = f[21], sy = f[20]; for (const [x, y, z] of [[-.8, 1, .6], [.8, 1, .6], [-.6, 2, .7], [.6, 2, .7], [0, 1.6, .9 + 1.2 * ago], [.5, .9, .95 + ago]]) { const q = [p[0] + x * cy + y * sy + wind[0] * ago * .5 - M[12], p[1] - x * sy + y * cy + wind[1] * ago * .5 - M[13], p[2] + z - M[14]], d = -(M[8] * q[0] + M[9] * q[1] + M[10] * q[2]); if (d < .4) continue; const u = .5 + .5 * (M[0] * q[0] + M[1] * q[1] + M[2] * q[2]) / (d * tan[0]), w = .5 - .5 * (M[4] * q[0] + M[5] * q[1] + M[6] * q[2]) / (d * tan[1]); if (u < 0 || u > 1 || w < 0 || w > 1) continue; seen++; if (u < R[0] || u > R[2] || w < R[1] || w > R[3]) cut++; } }
    }, uneven);
  }
  ok('0 to 36 m/s: always steam, never more than there is room for', !wrong && count > 100, `${count} pictures, ${most} of ${PARCELS} parcels`); off.sort((a, b) => a - b); const [half, nearly, worst] = [.5, .97, 1].map(k => off[Math.floor((off.length - 1) * k)] * 1000); ok('it knows where the car was, however uneven the pictures come', nearly < 3 && worst < 40, `mm off: half ${n(half, 1)}, 97 % ${n(nearly, 1)}, in the moment of a blow ${n(worst, 0)}`); ok('nothing is cut off in the picture', !cut && seen > 3000, `${seen} places looked at`);
}
{ start(20, 'front:12'); go(.8, .4); see(); const t = steam.f[15], x = game.car.x, y = game.car.y; I.drive.handbrake = 0; for (let k = 0; k < 400 && Math.hypot(game.car.vx, game.car.vy) > .6; k++) go(1 / 60, 0, 1); const f = see()![0], ago = f[15] - t, p = was(f, Math.min(ago, 2.9)), way = Math.hypot(game.car.x - x, game.car.y - y); ok('hard braking: what came out before stays behind in the air', ago > 2.9 || Math.hypot(p[0] - x, p[1] - y) < .05, `${n(way, 1)} m behind after ${n(ago, 1)} s`); }
{ start(0, 'front:12'); go(4); const c = own(), rows = [1, .5, .25, .12].map(fine => { steam.set(c, wind, look(c), tan[0], tan[1], false, fine); return [steam.count / STRANDS, steam.f[17]]; }), sum = rows.map(([r, a]) => r * a); ok('fewer parcels are as much steam', rows[0][0] >= ROWS - 1 && rows[3][0] <= ROWS / 7 && sum.every(x => Math.abs(x / sum[0] - 1) < .09), `${rows.map(r => r[0]).join(', ')} rows of ${n(RATE, 1)} a second`); }

console.log('time'); { start(18, 'front:12'); go(1.4, .5); go(3, 0, 1); const end = game.damage.t, kept = new Map<number, Float32Array[] | null>(); let good = 0, other = 0; game.replay(); const at = (t: number) => { game.playT = t; game.update(0); return see(); }, T: number[] = []; for (let t = end - 4.2; t < end - .02; t += .07) T.push(t); for (const t of T) kept.set(t, at(t)); for (const list of [T.slice().reverse(), T.map((_, k) => T[k * 23 % T.length])]) for (const t of list) if (same(at(t), kept.get(t)!)) good++; else other++; ok('replay backwards and in leaps: the same steam to the last bit', other === 0 && good > 100, `${good} moments`); game.endReplay(); }
{ let other = 0, count = 0; for (const [v, blow] of [[0, 'front:12'], [18, 'front:12'], [8, 'front:28']] as const) { start(v, blow); go(3.2, v ? .4 : 0, 0, () => { const c = own(), a = see(c), fresh = new Steam(); if (!a || !fresh.set(c, wind, look(c), tan[0], tan[1], false)) return; count++; if (!same(a, [fresh.f, fresh.nozzles, fresh.top])) other++; }); } ok('nothing is left over from the picture before', !other && count > 400, `${count} pictures`); }
{ start(18, 'front:12'); go(1.5, .5); const t = game.tape.seconds; game.reset(); go(.4); const f = see()?.[0]; ok('put back on the road: no trail to the old place', !!f && f[14] < .5, `it begins anew ${n(f?.[14] ?? 9)} s ago, ${game.tape.jumps.length} leaps on the tape of ${n(t, 1)} s`); }
{ const c = { ...own(), past: null }; ok('a car without a tape steams too', see(c) !== null); }
{ start(18, 'front:12'); go(2, .5); const c = own(), L = look(c); steam.set(c, wind, L, tan[0], tan[1], false); let ms = 99; for (let j = 0; j < 20; j++) { const t0 = performance.now(); for (let k = 0; k < 20; k++) steam.set(c, wind, L, tan[0], tan[1], false); ms = Math.min(ms, (performance.now() - t0) / 20); } ok('it takes next to no time', ms < .3, `${n(ms, 3)} ms per picture`); }
console.log(`\n${all - bad} of ${all} fine`); if (bad) (globalThis as any).process.exitCode = 1;
