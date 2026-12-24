/** Proof of the online race: two games in one program, a bad line between them (race.lib.ts).
 *
 *    node test/race.test.ts              everything
 *    node test/race.test.ts same drive   only the parts whose names begin like that
 *
 *  Parts: same wide touch start drive hits news talk back away */
// @ts-nocheck – runs in Node, and the project does without the types of Node
import { World } from './race.lib.ts';
import { wideTrack } from './race.track.ts';
import { loadTrack, plane } from './physics.lib.ts';
import { Car } from '../src/physics/car.ts';
import { Driver, newInput } from '../src/physics/driver.ts';
import { copyBody, depth, newBody, overlap } from '../src/physics/meet.ts';
import { H, pose, sound, wordSize } from '../src/game/rival.ts';
import { narrow, widen } from '../src/world/wide.ts';
import { fingerprint } from '../src/game/record.ts';

const only = process.argv.slice(2), T = await wideTrack(); let bad = 0, count = 0;
const ok = (what: string, good: boolean, text = '') => { count++; if (!good) bad++; console.log(`${good ? ' ok ' : 'BAD '} ${what}${text ? '   ' + text : ''}`); }, part = async (name: string, f: () => void | Promise<void>) => { if (only.length && !only.some(o => name.startsWith(o))) return; const t = performance.now(); console.log(`\n${name}`); await f(); console.log(`     ${((performance.now() - t) / 1000).toFixed(1)} s`); };
const far = (a: any, b: any) => Math.hypot(a.x - b.x, a.y - b.y, a.z - b.z), MODE = { analogSteer: false, analogPedals: false, help: .5, gearbox: 'auto' as const }, quantile = (a: number[], q: number) => a.slice().sort((x, y) => x - y)[Math.min(a.length - 1, Math.floor(a.length * q))];

await part('same', () => {                                                              // a car that takes over the numbers of another one goes on like it
  const A = new Car(T), da = new Driver(A), B = new Car(T), db = new Driver(B), inp = newInput(), buf = new Float32Array(400), n = wordSize(A, da); let at0 = 0, at100 = 0, at200 = 0;
  for (const s0 of [20, 300, 720, 1180]) { A.place(s0, 0, 0, 22); da.reset(); for (let k = 0; k < 480 * 10; k++) {
    const t = k / 480, j = (k % 240 + 140) % 240; inp.throttle = t % 7 < 5.6 ? 1 : 0; inp.brake = t % 7 > 6 ? 1 : 0; inp.handbrake = t % 11 > 10.7 ? 1 : 0; inp.steer = Math.sin(t * 1.3) > .6 ? 1 : Math.sin(t * 1.3) < -.6 ? -1 : 0; A.step(da.step(inp, MODE)); A.events.length = 0;
    if (j === 0) { B.place(s0 + 40, 1, .3, 5); db.reset(); da.carry(buf, A.carry(buf, H.size, false), false); db.carry(buf, B.carry(buf, H.size, true), true); B.body.broken.set(A.body.broken); } else if (k >= 100) { B.step(db.step(inp, MODE)); B.events.length = 0; } const e = Math.hypot(A.pos[0] - B.pos[0], A.pos[1] - B.pos[1], A.pos[2] - B.pos[2]); if (k < 100) continue; if (j === 0) at0 = Math.max(at0, e); if (j === 48) at100 = Math.max(at100, e); if (j === 96) at200 = Math.max(at200, e);
  } } ok('a word is small enough for one packet', n * 4 < 1100, `${n} numbers, ${n * 4} bytes`); ok('the copy drives on like the car itself', at0 < .0005 && at100 < .002 && at200 < .01, `off by at most ${(at0 * 1000).toFixed(2)} mm at once, ${(at100 * 1000).toFixed(2)} mm after .1 s, ${(at200 * 1000).toFixed(1)} mm after .2 s`);
});

await part('wide', async () => {                                                        // the stage for two: only broader
  const S = await loadTrack(), P = S.sample(300), Q = T.sample(300), roads: number[] = []; for (let s = 5; s < 1600; s += 5) { const q = T.sample(s); roads.push(q.edgeL + q.edgeR); } let inverse = 0, high = 0; for (let d = -20; d <= 20; d += .01) inverse = Math.max(inverse, Math.abs(narrow(widen(d)) - d)); for (let s = 20; s < 1600; s += 7.3) for (let d = -18; d <= 18; d += .9) high = Math.max(high, Math.abs(T.height(s, d) - S.height(s, narrow(d))));
  ok('the tarmac is broad enough for two', Math.min(...roads) > 6.6, `${Math.min(...roads).toFixed(2)} to ${Math.max(...roads).toFixed(2)} m`); ok('length and middle of the road are the same', T.length === S.length && P.x === Q.x && P.y === Q.y); ok('the ground is the same, only drawn apart', inverse < 1e-9 && high < 1e-9); let near = 9; for (const q of T.solids) { const p = T.project(q.x, q.y, NaN, { s: 0, d: 0 }), e = T.sample(p.s); near = Math.min(near, Math.abs(p.d) - q.r - (p.d < 0 ? e.edgeL : e.edgeR)); }
  ok('nothing stands on the road', near > .2, `nearest thing ${near.toFixed(2)} m beside the tarmac`); ok('the stage of the solo game is not touched', fingerprint(S) === 28227 && fingerprint(T) !== 28227, `boards ${fingerprint(S)} and ${fingerprint(T)}`);
});

await part('touch', () => {                                                             // two cars that run into each other, both worked out as in a race, on an endless plane
  const P = plane(), body = newBody();
  const pair = (a: number[], b: number[], sec: number, gas = [0, 0], steer = [0, 0], brake = [0, 0]) => {
    const C = [new Car(P), new Car(P)], D = C.map(c => new Driver(c)), I = [newInput(), newInput()], push = [0, 0]; let first = -1, last = -1, stuck = 0, v: number[] = []; [a, b].forEach((q, k) => { C[k].place(q[0], q[1], q[2], q[3]); I[k].throttle = gas[k]; I[k].steer = steer[k]; I[k].brake = brake[k]; C[k].body.onTouch = t => { if (t.solid >= 2e6) push[k] += t.dv; }; });
    for (let k = 0; k < sec * 480; k++) {
      copyBody(C[1], body); const u = C[1].body.drift; if (k && Math.abs(u[0]) + Math.abs(u[1]) < .2) { body.vel[0] += u[0]; body.vel[1] += u[1]; } C[0].body.other = body; C[1].body.other = C[0].body.self; const n = push[0]; C[0].step(D[0].step(I[0], MODE)); C[1].step(D[1].step(I[1], MODE)); if (push[0] > n) { if (first < 0) first = k; last = k; } if (first >= 0 && k === first + 48) v = C.map(c => c.speed); if (overlap(C[0], C[1])) stuck++;
    } return { C, push, first: first / 480, last: last / 480, stuck: stuck / 480, v, apart: Math.hypot(C[0].pos[0] - C[1].pos[0], C[0].pos[1] - C[1].pos[1]) };
  };
  const near = (a: number, b: number, share = .05) => Math.abs(a - b) <= share * Math.max(a, b) + .03, two = (a: number[], n = 1, unit = 'm/s') => `${a.map(x => x.toFixed(n)).join(' and ')} ${unit}`;
  const A = pair([100, .2, 0, 20], [105.5, -.2, 0, 15], 1); ok('from behind: the front car gets faster, the other one slower', A.v[0] < 18.3 && A.v[1] > 15.8 && A.v[1] > A.v[0] - .1, `20 and 15 m/s → ${two(A.v)}`); ok('both feel the same push', near(A.push[0], A.push[1]), two(A.push, 2));
  const S = pair([100, 0, 0, 20], [104, 0, 0, 20], 2, [1, 0], [0, 0], [0, 1]); ok('one pushes with the engine, the other one brakes: the same push again', near(S.push[0], S.push[1]) && S.push[0] > 1 && S.C.every(c => c.R[8] > .95), `${two(S.push, 2)} in 2 s, then ${two(S.C.map(c => c.speed))}`);
  const F = pair([100, 0, 0, 15], [112, 0, Math.PI, 15], 1.5); ok('head on: both stop', F.C.every(c => Math.abs(c.speed) < 3.5) && near(F.push[0], F.push[1]), two(F.C.map(c => c.speed)));
  const N = pair([100, 0, 0, 12], [107, 6, -Math.PI / 2, 6], 1.5); ok('nose into a door: the push is the same, nobody rolls over', near(N.push[0], N.push[1], .08) && N.C.every(c => c.R[8] > .8), `${two(N.push, 2)}, up ${N.C.map(c => c.R[8].toFixed(2)).join(' ')}`);
  const G = pair([100, -.95, 0, 25], [100.4, .95, 0, 25], 2, [1, 1], [.4, -.4]); ok('side by side, both steer into each other: they rub and drive on', G.C.every(c => c.R[8] > .9 && c.speed > 20) && G.apart < 6 && G.stuck < 1.9, `${two(G.C.map(c => c.speed))}, ${G.apart.toFixed(2)} m apart`);
  const X = pair([100, 0, 0, 0], [100.6, .3, .2, 0], 2); ok('put into each other they come apart', !overlap(X.C[0], X.C[1]) && X.C.every(c => Math.abs(c.speed) < 3), `after ${X.stuck.toFixed(2)} s`);
});

/** Both ready, the race begins; people drive. */
const race = (net: any, styles = ['good', 'good'], paces = [1, 1], fps = [60, 60]) => { const W = new World(T, net, fps); W.link(); W.run(900); W.sides.forEach((s, k) => s.person(styles[k], paces[k])); for (const s of W.sides) s.race.ready(true); return W; };

await part('start', () => {
  for (const [name, net] of [['at home', { way: 4, shake: 2, lost: 0 }], ['60 ms', { way: 60, shake: 40, lost: .02 }], ['over the server, 130 ms', { way: 130, shake: 60, lost: .01, direct: false }]] as const) {
    const W = race({ ...net }, ['good', 'good'], [1, 1], [60, 144]); let worst = 0, go = [0, 0]; W.run(9000, () => { const a = W.sides[0].game, b = W.sides[1].game; if (a.phase !== 'menu' && b.phase !== 'menu' && a.time > 1 && b.time > 1) worst = Math.max(worst, Math.abs(a.time - b.time)); W.sides.forEach((s, k) => { if (!go[k] && s.game.phase === 'drive') go[k] = W.now; }); });
    ok(`${name}: both clocks begin together`, go[0] > 0 && go[1] > 0 && Math.abs(go[0] - go[1]) < 25 + (net.shake as number) * .6, `green light ${(go[1] - go[0]).toFixed(0)} ms apart, clocks never more than ${(worst * 1000).toFixed(0)} ms`); ok(`${name}: side by side`, Math.sign(W.sides[0].race.lane) === -Math.sign(W.sides[1].race.lane) && W.sides[0].game.track === T);
  }
});

await part('drive', () => {                                                             // the whole stage: is the other car where it says it is?
  for (const [name, net, limit, seen] of [['at home', { way: 4, shake: 2, lost: 0 }, .12, .05], ['50 ms', { way: 25, shake: 15, lost: .01 }, .5, .15], ['120 ms', { way: 60, shake: 40, lost: .03 }, 1.4, .5], ['over the server, 250 ms', { way: 125, shake: 60, lost: .01, direct: false }, 3, 1.2]] as const) {
    const W = race({ ...net }, ['good', 'careful'], [1, .93]), [A, B] = W.sides, truth: number[][] = [], view: number[][] = []; let cuts = 0;
    // where B's car really was at every moment of the race, and where A has seen it at that moment
    W.run(100000, () => { const b = B.game, a = A.game; if (B.race.state === 'race' && b.time > (truth.at(-1)?.[0] ?? 0)) truth.push([b.time, b.car.x, b.car.y, b.car.yaw]); if (A.race.state === 'race' && a.time > (view.at(-1)?.[0] ?? 0)) view.push([a.time, A.race.rival.car.x, A.race.rival.car.y, A.race.rival.car.yaw, A.race.rival.cuts]); });
    const err: number[] = [], uneven: number[] = []; let i = 0, old: number[] | null = null; for (const q of view) { while (i < truth.length - 2 && truth[i + 1][0] < q[0]) i++; const p = truth[i], r = truth[i + 1]; if (!r || q[0] < 5.2 || q[0] > r[0]) { old = null; continue; } const k = (q[0] - p[0]) / Math.max(r[0] - p[0], 1e-6), x = p[1] + (r[1] - p[1]) * k, y = p[2] + (r[2] - p[2]) * k, e = Math.hypot(q[1] - x, q[2] - y); err.push(e); if (old && old[3] === q[4]) uneven.push(Math.hypot(q[1] - x - old[1], q[2] - y - old[2]) / (q[0] - old[0])); old = [q[0], q[1] - x, q[2] - y, q[4]]; }
    ok(`${name}: the other car is seen where it is`, quantile(err, .5) < seen && quantile(err, .99) < limit, `off by ${quantile(err, .5).toFixed(3)} m, 95 of 100 below ${quantile(err, .95).toFixed(2)}, 99 below ${quantile(err, .99).toFixed(2)} m, worst ${Math.max(...err).toFixed(2)}`);
    ok(`${name}: and moves evenly`, quantile(uneven, .95) < 2 + 40 * limit, `its speed in the picture is off by ${quantile(uneven, .5).toFixed(2)}, 95 of 100 below ${quantile(uneven, .95).toFixed(1)}, 99 below ${quantile(uneven, .99).toFixed(1)} m/s`);
    const done = W.sides.map(s => s.race.view.result), own = W.sides.map(s => s.game.hud.result); ok(`${name}: both arrive and both know it`, own.every(Boolean) && done.every(Boolean) && Math.abs(done[0]!.time - own[1].time) < 1e-9 && Math.abs(done[1]!.time - own[0].time) < 1e-9, own.map(q => q?.time.toFixed(2)).join(' and ') + ' s');
    const V = W.sides.map(s => s.race.view.gap ?? NaN), real = own[0] && own[1] ? own[0].time - own[1].time : NaN; ok(`${name}: the gap at the end is the difference of the times`, Math.abs(V[0] - real) < .15 && Math.abs(V[1] + real) < .15, `${V.map(x => x.toFixed(2)).join(' and ')}, really ${real.toFixed(2)}`);
    console.log(`       ${(W.bytes[0] / own[0].time / 1000).toFixed(1)} kB/s each way, ${(W.words[0] / own[0].time).toFixed(0)} words/s`);
  }
});
const two2 = (a: number[]) => `${quantile(a, .95).toFixed(2)} and ${quantile(a, .99).toFixed(2)} m`;
/** Each side remembers its own car every 24 steps: what is true, for both at the same moments. */
const record = (W: any) => W.sides.map((s: any) => { const m = new Map<number, any>(), r = s.race, after = r.after.bind(r), g = s.game, told = g.body.body.onTouch, q = { m, push: 0, blows: 0, deep: [] as number[] }; r.after = (tick: number, last: boolean) => { after(tick, last); if (tick % 24 === 0) { const b = newBody(); copyBody(g.body, b); m.set(tick, b); } }; g.body.body.onTouch = (t: any) => { if (t.solid >= 2e6) { q.push += t.dv; q.blows++; } told(t); }; const show = r.show.bind(r), a = newBody(), b = newBody(); r.show = (k: number, dt: number) => { show(k, dt); if (g.time > 5) q.deep.push(depth(pose(g.car, a), pose(r.rival.car, b))); }; return q; });
/** Drives well, but leans on the other one whenever he is beside. */
const bully = (s: any) => { const drive = s.drive; s.drive = (i: any, g: any) => { drive(i, g); const a = g.body, b = s.race.rival.body, ds = b.s - a.s, dd = b.d - a.d; if (Math.abs(ds) < 5 && Math.abs(dd) < 3 && a.speed > 8) i.steer = Math.sign(dd); if (ds > 4) i.throttle = 1; else if (ds < -4 && a.speed > 14) { i.throttle = 0; } }; };

await part('hits', () => {
  for (const [name, net, on] of [['at home', { way: 4, shake: 2, lost: 0 }, true], ['100 ms', { way: 50, shake: 20, lost: .02 }, true], ['160 ms', { way: 80, shake: 25, lost: .02 }, true], ['300 ms', { way: 150, shake: 40, lost: .02 }, false]] as const) {
    const W = race({ ...net }, ['good', 'good'], [.8, .8]), R = record(W), deep: number[] = []; W.sides.forEach(bully); W.run(45000); let n = 0; for (const [tick, a] of R[0].m) { const b = R[1].m.get(tick); if (b && tick >= 2400) deep.push(depth(a, b)); } const seen = R.flatMap((q: any) => q.deep);
    const V = W.sides.map(s => s.race.view.hits), P = R.map((q: any) => q.push);
    if (on) { ok(`${name}: the cars hit each other`, V.every(Boolean) && P[0] > 2 && P[1] > 2, `pushes add up to ${P.map((x: number) => x.toFixed(1)).join(' and ')} m/s`); ok(`${name}: they do not drive through each other`, quantile(deep, .99) < .35 && quantile(seen, .99) < .12, `in each other, 95 and 99 of 100 moments: really ${two2(deep)}, in the picture ${two2(seen)}, worst ${Math.max(...seen).toFixed(2)} m`); } else ok(`${name}: too far away, the game leaves it out`, !V.some(Boolean) && P[0] === 0 && P[1] === 0);
  }
  // the line gets bad and better again
  const W = race({ way: 20, shake: 5, lost: 0 }), log: string[] = []; let was = ''; const look = () => { const v = W.sides.map(s => s.race.view.hits ? 1 : 0).join(''); if (v !== was) { was = v; log.push(`${(W.now / 1000).toFixed(1)} s ${v}`); } }; W.run(9000, look); const good = was; W.net.way = 170; W.run(8000, look); const worse = was; W.net.way = 25; W.run(9000, look); ok('it follows the line', good === '11' && worse === '00' && was === '11' && log.length < 9, log.join(', '));
  // one is put back on the road while the other one stands there
  const Z = race({ way: 30, shake: 5, lost: 0 }), Q = record(Z); Z.run(12000); const [a, b] = Z.sides; a.drive = b.drive = i => { i.steer = i.throttle = i.brake = 0; i.handbrake = 1; }; Z.run(6000); a.game.put(b.game.body.s, b.game.body.d, 0); const p0 = Q.map((q: any) => q.push); Z.run(4000); const flags = [a.race.rival.flags, b.race.rival.flags]; ok('put back into the other car: nobody is thrown away', Q.every((q: any, k: number) => q.push - p0[k] < .1) && b.game.body.speed < .5 && (flags[1] & 16) > 0, `flags ${flags}`);
  a.drive = i => { i.steer = i.brake = i.handbrake = 0; i.throttle = 1; }; Z.run(4000); ok('and once they are apart they can touch again', (b.race.rival.flags & 16) === 0);
});

await part('news', () => {                                                              // dents, glass and posts on the other screen
  const W = race({ way: 45, shake: 30, lost: .03 }, ['good', 'good'], [1, .97]), [A, B] = W.sides, heard: any[] = [[], []], own: any[] = [[], []]; W.sides.forEach((s, k) => { const picture = s.picture.bind(s); s.picture = () => { picture(); if (s.game.phase === 'replay') return; for (const e of s.game.events) if (['hit', 'crunch', 'shatter', 'torn'].includes(e.type)) own[k].push(e.type); for (const e of s.race.rival.events) if (['hit', 'crunch', 'shatter', 'torn'].includes(e.type)) heard[1 - k].push(e); }; });
  // both run over a post
  const posts = T.solids.filter(q => q.type === 'post').map(q => ({ ...T.project(q.x, q.y, NaN, { s: 0, d: 0 }) })).filter(p => p.s > 200 && Math.abs(p.d) < 6).slice(0, 2);
  W.run(15000); W.sides.forEach((s, k) => { const p = posts[k], drive = s.drive; s.game.put(p.s - 7, p.d, 14); s.drive = i => { i.steer = i.throttle = i.brake = i.handbrake = 0; }; (s as any).old = drive; }); W.run(1500); W.sides.forEach(s => { s.drive = (s as any).old; }); W.run(3000); for (const [s, what] of [[A, 'front:12,left:6:.3'], [B, 'right:7,rear:8'], [A, 'scrapeleft:2'], [B, 'front:20:.4']] as const) { s.game.strike(what); W.run(1500); } W.run(60000);
  for (const [k, s, o] of [[0, A, B], [1, B, A]] as const) {
    const mine = s.game.damage.state, his = o.race.damage.state, same = (x: any, y: any, keys: string[]) => x.length === y.length && x.every((q: any, i: number) => keys.every(n => q[n] === y[i][n] || Math.abs(q[n] - y[i][n]) < 1e-3)); ok(`dents, cracks and lost parts of car ${k + 1} look the same over there`, mine.dents.length > 3 && same(mine.dents, his.dents, ['x', 'y', 'z', 'depth', 't0', 't1', 'nx', 'top', 'scratch']) && same(mine.stars, his.stars, ['x', 'y', 'z', 't']) && same(mine.fate, his.fate, ['loose', 'gone', 'force', 'side']) && same(mine.bursts, his.bursts, ['t', 'x', 'force', 'part', 'floor']) && same(mine.bent, his.bent, ['t', 'camber', 'toe']) && (mine.steam === his.steam || Math.abs(mine.steam - his.steam) < 1e-3), `${mine.dents.length} dents, ${mine.stars.length} cracks, ${mine.fate.filter((f: any) => f.gone < Infinity).length} parts off, ${mine.bursts.length} bursts`);
    ok(`its blows are heard over there`, heard[k].length === own[k].length && own[k].length > 5, `${heard[k].length} of ${own[k].length}`);
  }
  const down = W.sides.map(s => s.game.body.body.brokenList.slice().sort().join()); ok('the same posts lie on the ground', down[0] === down[1] && A.game.body.body.brokenList.length >= 2, `${A.game.body.body.brokenList.length}`);
  // the replay shows both
  A.game.replay(); const seen: number[] = []; let most = 0; W.run(20000, () => { if (A.game.phase !== 'replay') return; const p = A.race.rival.car; seen.push(p.s); most = Math.max(most, A.race.rival.events.length); }); ok('the replay has the other car as well', seen.length > 500 && Math.max(...seen) - Math.min(...seen) > 200, `${seen.length} pictures, s ${Math.min(...seen).toFixed(0)} to ${Math.max(...seen).toFixed(0)}`); ok('and the other player is not lost meanwhile', B.race.view.there === 'here' && !B.race.view.silent);
});

await part('talk', () => {                                                              // nothing that comes from outside can break the game
  const W = race({ way: 10, shake: 0, lost: 0 }), A = W.sides[0], r = A.race, seedy = () => W.rnd(), size = wordSize(A.game.body, A.game.driver); W.run(9000); const junk = [null, 5, 'x', [], {}, { k: 'news' }, { k: 'news', n: 1, c: 7, b: 'x', e: [1, [2]] }, { k: 'news', n: 1, c: { d: [[0, NaN], [-1], ['a'], [900, 1]], s: [[]], b: [[9, 9]], f: [[1, null, null, 0, 0, 0, 0, 0, 0, 1]], w: ['x'], x: [[null, 'a', 0, 0]] }, b: [-1, 1e9, 2.5, 'x', null], e: [[0, 0, 1e9, 0, 0, 0, 0, 0, 0, 0, 0], [77, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0]] }, { k: 'done', n: 1, time: -5 }, { k: 'done', n: 1, time: 'x' }, { k: 'hi', name: '<b>x</b>', board: {}, ready: 'yes' }, { k: 'go', n: 'x', t0: null }, { k: '__proto__' }];
  let broke = ''; for (const q of junk) try { r.told(q); } catch (e) { broke = String(e); } for (let k = 0; k < 3000; k++) { const m = new Float32Array(k % 3 ? size : 1 + (seedy() * 300 | 0)); for (let i = 0; i < m.length; i++) m[i] = seedy() < .05 ? [NaN, Infinity, -1e30, 1e9][seedy() * 4 | 0] : (seedy() - .5) * 200; m[0] = [1, 2, 3, 4][k % 4]; m[H.race] = 1; m[H.tick] = A.game.time * 480 | 0; m[H.help] = 50; try { r.heard(m); } catch (e) { broke = String(e); } } W.run(3000);
  const c = r.rival.car; ok('junk is thrown away', !broke && Object.values(c).every(x => typeof x !== 'number' || Number.isFinite(x)) && [...A.game.body.pos, ...A.game.body.vel].every(Number.isFinite), broke); ok('a name keeps to the rules', !/[<>]/.test(r.view.name), r.view.name); const w = new Float32Array(size); A.game.word(w, 1, 0, false); ok('a real word is taken', sound(w, size)); w[H.size + 3] = 200; ok('a car at 720 km/h is not', !sound(w, size));
});

await part('back', () => {                                                              // the line was dead for so long that both have given each other up; then it is there again
  const W = race({ way: 30, shake: 10, lost: 0 }, ['good', 'careful'], [1, .97]), [A, B] = W.sides, same = (x: any, y: any, keys: string[]) => x.length === y.length && x.every((q: any, i: number) => keys.every(n => q[n] === y[i][n] || Math.abs(q[n] - y[i][n]) < 1e-3)), alike = () => ([[A, B], [B, A]] as const).every(([s, o]) => { const m = s.game.damage.state, h = o.race.damage.state; return m.dents.length > 0 && same(m.dents, h.dents, ['x', 'y', 'depth', 't0']) && same(m.stars, h.stars, ['x', 'y', 't']) && same(m.bursts, h.bursts, ['t', 'part']) && same(m.fate, h.fate, ['loose', 'gone']); });
  W.run(14000); A.game.strike('front:9'); W.run(1500); W.sides.forEach(s => { s.open = false; s.race.leaves(); }); B.game.strike('front:12,left:6:.3'); W.run(9000); const gone = W.sides.every(s => s.race.view.left && s.race.seen === 0); W.link(); W.run(3000); ok('back in the same race: he is seen again, with every dent', gone && W.sides.every(s => !s.race.view.left && s.race.seen > .9 && !s.race.view.silent) && alike(), `${A.game.damage.state.dents.length} and ${B.game.damage.state.dents.length} dents`);
  W.run(4000); ok('and the cars can touch again', W.sides.every(s => s.race.view.hits)); W.run(70000); ok('both know both times', W.sides.every((s, k) => s.race.view.result?.time === W.sides[1 - k].game.hud.result?.time), W.sides.map(s => s.game.hud.result?.time.toFixed(2)).join(' and ') + ' s');
  // the next race begins while one still watches the last one
  A.game.replay(); W.run(2000); const watched = A.game.phase; for (const s of W.sides) s.race.ready(true); W.run(8000); ok('the next race fetches the one who watches the replay', watched === 'replay' && W.sides.every(s => s.race.state === 'race' && s.game.phase === 'drive' && s.race.view.result === null && !s.game.damage.state.dents.length && !s.race.damage.state.dents.length) && Math.sign(A.race.lane) === -Math.sign(B.race.lane) && Math.abs(A.game.time - B.game.time) < .05, `${A.game.phase}, clocks ${((A.game.time - B.game.time) * 1000).toFixed(0)} ms apart`);
  // he has loaded his page again: he is in the room, not in the race
  W.sides.forEach(s => { s.open = false; s.race.leaves(); }); (B.race as any).state = 'lobby'; (B.race as any).n = 0; W.link(); W.run(1500); ok('somebody who comes back without the race has left it', A.race.view.left && A.race.view.there === 'here' && A.game.phase === 'drive');
});

await part('away', () => {
  // one page is hidden: no pictures, but the words of the other one keep it going
  const W = race({ way: 30, shake: 10, lost: 0 }), [A, B] = W.sides; W.run(15000); const s0 = B.game.body.s, heard = B.race.heard.bind(B.race); B.awake = false; (B as any).picture = () => { B.next = W.now + 1e4; }; (B.race as any).heard = (m: any) => { heard(m); B.race.wake(); }; W.run(6000); ok('a hidden page goes on: the car rolls out, nobody loses it', Math.abs(A.game.time - B.game.time) < .3 && !A.race.view.silent && B.game.body.s > s0 + 20 && A.race.rival.body.speed < 12, `clocks ${((A.game.time - B.game.time) * 1000).toFixed(0)} ms apart`);
  // the line is cut for three seconds, then for good
  const Z = race({ way: 30, shake: 10, lost: 0 }, ['good', 'careful'], [1, .9]), [P, Q] = Z.sides; Z.run(15000); Z.sides.forEach(s => { s.open = false; }); Z.run(700); const quiet = P.race.view.silent && !P.race.view.hits; Z.run(2300); const faded = P.race.seen; Z.sides.forEach(s => { s.open = true; }); Z.run(1500); ok('three seconds without a line: he fades and comes back', quiet && faded < .5 && P.race.seen > .9 && !P.race.view.silent, `seen ${faded.toFixed(2)}, then ${P.race.seen.toFixed(2)}`);
  Q.race.leaves(); P.race.leaves(); Z.sides.forEach(s => { s.open = false; }); Z.run(65000); ok('he has gone: the own race goes on to the finish', P.game.phase === 'finish' && P.race.view.left && P.race.seen === 0 && P.game.hud.result.time > 30, `${P.game.hud.result?.time.toFixed(2)} s`);
  // once more: he comes back, both are ready, the sides are changed
  const lane = P.race.lane; Z.link(); Z.run(1500); Z.sides.forEach(s => s.race.ready(true)); Z.run(9000); ok('the next race: sides changed, everything new', P.race.state === 'race' && Q.race.state === 'race' && P.race.lane === -lane && P.game.time < 10 && P.race.view.result === null && Math.abs(P.game.time - Q.game.time) < .05, `lane ${lane} → ${P.race.lane}`);
});

if (bad) console.log(`\n${bad} of ${count} BAD`); else console.log(`\nall ${count} well`); process.exit(bad ? 1 : 0);
