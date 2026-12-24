/** How far away may the other computer be if the two cars are to touch each other? Two who look for contact, over a line that shakes and loses words: how far the opponent is from where he really is, how deep the real cars stand in each other, and how many blows only one of the two feels. A blow is what comes together within a tenth of a second: two who push each other along for seconds do not hit each other.
 *  FIT in src/game/race.ts comes from these numbers.   node test/race.limit.ts [ping,ping … ms] [races of each kind] */
// @ts-nocheck – looks into private parts of the game
import { copyBody, depth, newBody } from '../src/physics/meet.ts';
import { World } from './race.lib.ts';
import { wideTrack } from './race.track.ts';

const T = await wideTrack(), pings = (process.argv[2] ?? '100,200,300,400,500').split(',').map(Number), many = +(process.argv[3] ?? 3), at = (a, q) => (a.length ? a.sort((x, y) => x - y)[Math.min(a.length - 1, Math.floor(a.length * q))] : NaN);
/** Pushes [time, m/s] -> blows [time, m/s]: the strongest tenth of a second first, then the next one that is not part of it. */
const hits = p => { const w = p.map(([t], i) => { let s = 0; for (let j = i; j < p.length && p[j][0] < t + .1; j++) s += p[j][1]; return [t, s]; }).sort((a, b) => b[1] - a[1]), o = []; for (const h of w) { if (h[1] < .1) break; if (o.every(q => Math.abs(q[0] - h[0]) >= .3)) o.push(h); } return o; };
/** What the two do besides driving; k = 0, 1, t = seconds. */
const WAYS = {
  /** each leans on the other one whenever he is beside */
  lean(i, a, b) { const ds = b.s - a.s, dd = b.d - a.d; if (Math.abs(ds) < 5 && Math.abs(dd) < 3 && a.speed > 8) i.steer = Math.sign(dd); if (ds > 4) i.throttle = 1; else if (ds < -4 && a.speed > 14) i.throttle = 0; },
  /** who is in front brakes hard every now and then, who is behind stays close */
  brake(i, a, b, t) { const ds = b.s - a.s; if (ds > 5) i.throttle = 1; else if (ds < -9) i.throttle = 0; else if (ds < 0 && t % 4.3 < .7) { i.brake = 1; i.throttle = 0; } },
  /** beside each other, to and fro */
  swerve(i, a, b, t, k) { const ds = b.s - a.s, dd = b.d - a.d; if (Math.abs(ds) < 5 && Math.abs(dd) < 4 && a.speed > 8) i.steer = Math.sign(dd) * (Math.sin(t * 7 + k * 2) + Math.sin(t * 3.1 + k) > .2 ? 1 : -1); if (ds > 3) i.throttle = 1; else if (ds < -3 && a.speed > 14) i.throttle = 0; },
};
for (const ping of pings) {
  const off = [], deep = [], lone = []; let blows = 0, soft = 0, steps = 0;
  for (const way of Object.values(WAYS)) for (let race = 1; race <= many; race++) {
    const W = new World(T, { way: ping / 2, shake: 30 + ping / 13, lost: .025 }); W.seed = race * 7919; W.link(); W.run(1500); W.sides.forEach(s => s.person('good', .8)); W.sides[0].race.choose('on'); W.run(1200); for (const s of W.sides) s.race.ready(true);
    // what each computer holds for true, 20 times a second, and every push that its own car gets from the other one
    const R = W.sides.map((s, k) => { const r = s.race, g = s.game, q = { own: new Map(), his: new Map(), pushes: [] }, drive = s.drive, after = r.after.bind(r), told = g.body.body.onTouch; s.drive = (i, g) => { drive(i, g); way(i, g.body, r.rival.body, g.time, k); };
      r.after = (tick, last) => { after(tick, last); steps++; if (r.soft) soft++; if (tick % 24 || tick < 2600) return; const a = newBody(), b = newBody(); copyBody(g.body, a); copyBody(r.rival.body, b); q.own.set(tick, r.armed ? a : null); q.his.set(tick, b); }; g.body.body.onTouch = t => { if (t.solid >= 2e6) q.pushes.push([g.time, t.dv]); told(t); }; return q; });
    W.run(48000); for (const k of [0, 1]) for (const [tick, a] of R[k].own) { const b = R[1 - k].own.get(tick), c = R[k].his.get(tick); if (!a || !b || Math.hypot(a.pos[0] - b.pos[0], a.pos[1] - b.pos[1]) > 9) continue; off.push(Math.hypot(c.pos[0] - b.pos[0], c.pos[1] - b.pos[1])); if (!k) deep.push(depth(a, b)); }
    const felt = R.map(q => hits(q.pushes)); for (const k of [0, 1]) for (const [at, dv] of felt[k]) { if (dv < .5) continue; blows++; if (Math.max(0, ...felt[1 - k].filter(c => Math.abs(c[0] - at) < .6).map(c => c[1])) < dv / 3) lone.push(dv); }
  }
  console.log(`ping ${String(ping).padStart(3)} ms   close to him he is wrong by less than ${at(off, .5).toFixed(2)} m in 50 of 100 moments, ${at(off, .95).toFixed(2)} m in 95   the real cars in each other: 95 of 100 ${at(deep, .95).toFixed(2)} m   blows ${blows}, felt by one side only ${lone.length}${lone.length ? ` (${lone.sort((a, b) => b - a).map(x => x.toFixed(1)).join(', ')} m/s)` : ''}   softly ${(100 * soft / steps).toFixed(1)} % of the time`);
}
