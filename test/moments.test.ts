/** What must not leap from one picture to the next: the attitude of a car that turns over, and the mist behind a car that a blow has stopped.   node test/moments.test.ts */
// @ts-nocheck – looks into private parts of the game
import { loadTrack } from './physics.lib.ts';
import { bodyMatrix, mat4 } from '../src/core/math.ts';
import { Emitter } from '../src/fx/emit.ts';
import { Game } from '../src/game/game.ts';
import { Ghost } from '../src/game/tape.ts';
import { between, newCarState } from '../src/physics/state.ts';
import { DEFAULT_SETTINGS } from '../src/types.ts';

let bad = 0, all = 0; const ok = (name: string, good: boolean, note: unknown = '') => { all++; if (!good) bad++; console.log(`  ${good ? 'ok  ' : 'BAD '} ${name.padEnd(74)} ${note}`); }, DEG = 180 / Math.PI, n = (x: number, k = 1) => x.toFixed(k);
const track = await loadTrack(), game = new Game(track, null, { ...DEFAULT_SETTINGS }), G = game as any, I = game.input as any; game.counts = false; I.poll = () => { I.actions.clear(); };
const matrix = (c: any) => { const M = mat4.create(); bodyMatrix(M, c.x, c.y, c.z, c.yaw, c.pitch, c.roll); return M; }, angle = (a: any, b: any) => { let t = 0; for (const i of [0, 1, 2, 4, 5, 6, 8, 9, 10]) t += a[i] * b[i]; return Math.acos(Math.min(1, Math.max(-1, (t - 1) / 2))) * DEG; };
const drive = (steer: number, throttle: number, brake = 0) => Object.assign(I.drive, { steer, throttle, brake, handbrake: 0 }), go = (seconds: number, fps = 60, each?: () => void) => { for (let k = 0; k < seconds * fps; k++) { game.update(1 / fps); each?.(); } };

console.log('turning over'); const ways: [string, number[]][] = [['the side', [0, 7, 0]], ['the nose', [-6.5, 0, 0]], ['the tail', [6.5, 0, 0]], ['a corner', [4.5, 5, 1]]];
{ // two attitudes that are 1 to 9 degrees apart, anywhere in a turn: the one between them lies between them
  const spin = (v: number[], k: number[], a: number) => { const c = Math.cos(a), s = Math.sin(a), d = k[0] * v[0] + k[1] * v[1] + k[2] * v[2]; return [0, 1, 2].map(i => v[i] * c + (k[(i + 1) % 3] * v[(i + 2) % 3] - k[(i + 2) % 3] * v[(i + 1) % 3]) * s + k[i] * d * (1 - c)); };
  for (const [name, ax] of [...ways, ['the spot, on its wheels', [0, 0, 1]]] as [string, number[]][]) { let worst = 0, count = 0; for (let q = 0; q < 24; q++) { const yaw = q * .61, l = Math.hypot(...ax), B = [[Math.cos(yaw), -Math.sin(yaw), 0], [Math.sin(yaw), Math.cos(yaw), 0], [0, 0, 1]], axis = [0, 1, 2].map(i => (B[0][i] * ax[0] + B[1][i] * ax[1] + B[2][i] * ax[2]) / l), step = (1 + q / 3) / DEG;
      const at = (a: number) => { const r = B.map(v => spin(v, axis, a)).flat(); return Object.assign(newCarState(), { yaw: Math.atan2(r[3], r[4]), pitch: Math.asin(Math.min(1, Math.max(-1, r[5]))), roll: Math.atan2(-r[2], r[8]) }); }; for (let a = .0123; a < 6.4; a += step) for (const k of [.25, .5, .9]) { const o = newCarState(); between(at(a), at(a + step), k, o); worst = Math.max(worst, angle(matrix(at(a + step * k)), matrix(o))); count++; } }
    ok(`over ${name}: every attitude between two others is on the way`, worst < .1, `${n(worst, 3)} degrees off at most, ${count} of them`); }
}
for (const [name, rot] of ways) { // a real car, thrown into the air: seen while it happens, in slow motion, and as the ghost of the best run
  game.start(); drive(0, 0); go(.3); G.put(560, track.sample(560).lineD, 15); go(.2); G.body.vel[2] = 8.5; G.body.rot.set(rot); let last: any = null, seen = 0, most = 0, fast = 0, turned = 0; const from = game.tape.seconds;
  const look = (rate: number) => { const c = game.car, M = matrix(c), v = Math.hypot(c.pitchRate, c.rollRate, c.yawRate); if (last && Math.hypot(M[12] - last.M[12], M[13] - last.M[13]) < 3) { const a = angle(last.M, M); turned += a; seen++; most = Math.max(most, a - Math.max(v, last.v) * DEG * rate * 1.25); } last = { M, v }; fast = Math.max(fast, v); };
  go(1.4, 144, () => { look(1 / 144); G.body.rot.set(rot); }); const live = most, round = turned, to = game.tape.seconds; most = -1e9; last = null; game.replay(); game.playRate = 0; for (let t = from; t < to - .02; t += 1 / 480) { game.playT = t; game.update(0); look(1 / 480); } const slow = most, ghost = Ghost.from(game.tape, from, to), o = newCarState(); most = -1e9; last = null; for (let t = 0; t < to - from - .1; t += 1 / 240) { ghost.at(t, o); const M = matrix(o); if (last) most = Math.max(most, angle(last, M) - fast * DEG / 240 * 1.6); last = M; } game.endReplay?.();
  ok(`over ${name}: a car in the air turns steadily, live, in the replay and as a ghost`, round > 200 && live < 2 && slow < 2 && most < 2, `${n(round, 0)} degrees round, up to ${n(fast)} rad/s`);
}

console.log('the mist behind the car'); const input = (rain = .65): any => ({ state: game.car, car: matrix(game.car), rain, events: [] }), old = (e: Emitter) => { const c = game.car, sp = Math.hypot(c.vx, c.vy), v = Math.max(sp, 6); return [sp > 2.5 ? Math.atan2(-c.vx, -c.vy) : Math.atan2(-Math.sin(c.yaw), -Math.cos(c.yaw)), e.veil / v, Math.max(-.05, Math.min(.05, c.yawRate / v)), sp, 1.1 + Math.min(v * 1.1, 26)]; }, apart = (a: number, b: number) => Math.abs(Math.atan2(Math.sin(a - b), Math.cos(a - b))) * DEG;
{ const e = new Emitter(); game.start(); drive(0, 0); go(.2); G.put(200, track.sample(200).lineD, 20); let off = 0, less = 0, count = 0; const A = G.auto; G.auto = true; go(25, 60, () => { const i = input(); e.step(i); const a = e.soft(i.car[4], i.car[5]), b = old(e); if (b[3] < 5 || e.fresh) return; count++; off = Math.max(off, apart(a[0], b[0])); less = Math.max(less, Math.abs(a[1] / Math.max(b[1], 1e-9) - 1)); }); G.auto = A; ok('a car that nothing hits: the mist lies on the way that it has come', count > 600 && off < 3 && less < .03, `${n(off, 2)} degrees and ${n(100 * less, 2)} % off at most, ${count} pictures`); }
for (const [name, blow] of [['head on', (B: any) => { B.vel[0] *= -.25; B.vel[1] *= -.25; }], ['from the side', (B: any) => { const x = B.vel[0]; B.vel[0] = -B.vel[1] * .5; B.vel[1] = x * .5; B.rot[2] += 4; }], ['a wall', (B: any) => { B.vel[0] = B.vel[1] = 0; }]] as [string, (B: any) => void][]) { const T: string[] = []; let good = true; for (const fps of [30, 60, 144]) {
  const e = new Emitter(); game.start(); drive(0, 0); go(.2); G.put(300, track.sample(300).lineD, 24); drive(0, .6); const all_ = () => { const i = input(); e.step(i); return e.soft(i.car[4], i.car[5]); }; let a = [0, 0, 0, 0, 0]; go(.9, fps, () => { a = all_(); }); const full = a[1]; blow(G.body); G.body.write(G.a); G.body.write(G.b); drive(0, 0, 1); let swing = 0, shrink = 0, first = 0, was = old(e);
  go(1.6, fps, () => { const b = all_(), share = Math.max(a[1], b[1]) / full; swing = Math.max(swing, apart(a[0], b[0]) * Math.min(1, share)); shrink = Math.max(shrink, (a[4] - b[4]) * fps); if (!first) { const q = old(e); first = apart(q[0], was[0]); } a = b; }); good &&= full > 0 && swing < 200 / fps + 1 && shrink < 18 && a[1] < .2 * full; T.push(`${fps}: ${n(swing)}°`); if (fps === 144) T.push(`the car itself ${n(first, 0)}°`); }
  ok(`${name}: it thins out where it is, no leap from one picture to the next`, good, T.join(', ')); }
console.log(`${all - bad} of ${all} fine`); process.exit(bad ? 1 : 0);
