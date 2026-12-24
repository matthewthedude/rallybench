/** Accidents of two cars, looked at picture by picture: runs in a page of the dev server that was opened for the race, see tools/crash.mjs. Both games run in here with a line between them that is as slow as asked for; the picture is what one of the two players sees. */
// @ts-nocheck – looks into private parts of the game
import { World } from './race.lib.ts';
import { depth, newBody } from '../src/physics/meet.ts';
import { pose } from '../src/game/rival.ts';
import { mat4 } from '../src/core/math.ts';

export const NETS = { 0: { way: 3, shake: 2, lost: 0 }, 60: { way: 30, shake: 12, lost: .01 }, 100: { way: 50, shake: 20, lost: .02 }, 160: { way: 80, shake: 25, lost: .02 }, 300: { way: 150, shake: 40, lost: .02 } };
const clamp = (x, a, b) => x < a ? a : x > b ? b : x, turn = a => Math.atan2(Math.sin(a), Math.cos(a));

/** A driver with a stick: goes to d metres beside the middle of the road at v m/s. what(t, own car, the other car as he sees it) → { d, v, hand?, steer?, free? } */
const hands = what => (i, g, t, him) => {
  const c = g.body, T = c.track, q = what(t, c, him), V = Math.hypot(c.vel[0], c.vel[1]), far = clamp(4 + V * (q.sight ?? .45), 5, 24), aim = { x: 0, y: 0, z: 0 }; g.input.analogSteer = g.input.analogPedals = true; T.toWorld(c.s + far, q.d, aim);
  const course = V > 3 ? Math.atan2(c.vel[0], c.vel[1]) : c.yaw, a = turn(Math.atan2(aim.x - c.pos[0], aim.y - c.pos[1]) - course), slide = turn(c.yaw - course), u = 2 * Math.max(V, 5) ** 2 * Math.sin(a) / far / 9 - (V > 6 ? 2 * Math.sign(slide) * Math.max(0, Math.abs(slide) - .12) : 0), over = V - q.v;
  i.steer = q.steer ?? Math.sign(u) * clamp(Math.abs(u), 0, 1) ** .74; i.throttle = q.gas ?? clamp(-over * .5 + .12, 0, 1); i.brake = q.stop ?? (over > .8 ? clamp(over * .3, 0, 1) : 0); i.handbrake = q.hand ?? 0; if (q.free) i.steer = i.throttle = i.brake = i.handbrake = 0;
};
/** Where they begin [metres along the road from s, d, heading against the road, speed] and what they do. t = seconds since then. Side 0 drives the first car. */
export const CASES = {
  // ---- cutting in: he overtakes on the left and pulls over too early, his rear quarter meets the nose
  cut: { s: 300, ms: 3200, a: [0, 1.5, 0, 22], b: [-3, -1.6, 0, 27], A: () => ({ d: 1.5, v: 22 }), B: t => ({ d: t < .55 ? -1.6 : 1.7, v: 27, sight: .3 }) },
  // ---- and right in front: he brakes there
  cutbrake: { s: 300, ms: 3200, a: [0, 1.4, 0, 24], b: [-1, -1.6, 0, 28], A: () => ({ d: 1.4, v: 24 }), B: t => ({ d: t < .4 ? -1.6 : 1.4, v: t < 1.25 ? 28 : 8, sight: .3 }) },
  // ---- into the door of a car that crosses the road
  side: { s: 330, ms: 2600, a: [-22, .4, 0, 17], b: [0, -5.2, 1.45, 3.5], A: () => ({ d: .4, v: 17 }), B: () => ({ d: 9, v: 4, steer: 0 }) },
  // ---- from behind into a car that brakes
  rear: { s: 300, ms: 2600, a: [0, .3, 0, 24], b: [11, 0, 0, 24], A: () => ({ d: .3, v: 24 }), B: t => t < .25 ? { d: 0, v: 24 } : { d: 0, v: 3, stop: 1, gas: 0 } },
  // ---- head on, half of the width
  head: { s: 330, ms: 2600, a: [-20, .3, 0, 14], b: [20, -.5, Math.PI, 14], A: () => ({ d: .3, v: 14 }), B: () => ({ d: -.5, v: 14, steer: 0 }) },
  // ---- head on at speed: both radiators burst, then they stand and steam
  steam: { s: 330, ms: 6500, a: [-26, 0, 0, 23], b: [26, .3, Math.PI, 23], A: t => t < 1 ? { d: 0, v: 23 } : { d: 0, v: 0, gas: 0, stop: .5 }, B: t => ({ d: 0, v: 23, steer: 0, ...(t < 1 ? {} : { gas: 0, stop: .5 }) }) },
  // ---- door to door for some seconds, both pull into each other
  door: { s: 300, ms: 3600, a: [0, 1.5, 0, 24], b: [.6, -1.5, 0, 24], A: t => ({ d: t < 2.2 ? -.6 : 1.4, v: 25 }), B: t => ({ d: t < 2.2 ? .6 : -1.4, v: 25 }) },
  // ---- nose into the rear quarter: he spins
  pit: { s: 300, ms: 3600, a: [-3.4, -1.7, 0, 25], b: [0, .2, 0, 23], A: t => ({ d: t < .35 ? -1.7 : 1.4, v: 28, sight: .25 }), B: () => ({ d: .2, v: 23 }) },
  // ---- pushed off the road
  squeeze: { s: 300, ms: 3600, a: [0, -1.4, 0, 21], b: [.3, 1.4, 0, 21], A: () => ({ d: 7, v: 24, sight: .35 }), B: () => ({ d: 1.4, v: 22 }) },
  // ---- a car that stands is hit in the back
  parked: { s: 300, ms: 2600, a: [-16, .5, 0, 13], b: [6, 0, .12, 0], A: () => ({ d: .5, v: 13 }), B: () => ({ d: 0, v: 0, stop: 0, gas: 0, hand: 1 }) },
  // ---- no accident: right behind him, in his spray
  follow: { s: 300, ms: 4200, a: [0, .5, 0, 24], b: [9, .2, 0, 24.5], A: () => ({ d: .5, v: 24 }), B: () => ({ d: .2, v: 24.6 }) },
  // ---- he mows down the posts beside the road
  posts: { s: 304, ms: 2600, a: [2, .3, 0, 17], b: [8, 4.5, 0, 17], A: () => ({ d: .3, v: 17 }), B: () => ({ d: 4.6, v: 17, sight: .3 }) },
  // ---- the bend: he dives into the gap on the inside
  // ---- the start line with the countdown, then they go; a whole race of two who lean on each other; the replay of an accident
  start: { ms: 9000, whole: true, people: [['good', 1], ['good', .97]] },
  race: { ms: 74000, whole: true, people: [['good', .9], ['good', .9]], bully: true },
  replay: { s: 300, ms: 9000, a: [0, 1.4, 0, 24], b: [-1, -1.6, 0, 28], A: () => ({ d: 1.4, v: 24 }), B: t => ({ d: t < .4 ? -1.6 : 1.4, v: t < 1.25 ? 28 : 8, sight: .3 }), replay: 3000 },
  dive: { s: 418, ms: 3600, a: [0, -1.6, 0, 17], b: [-7, 1.9, 0, 22], A: t => ({ d: t < .7 ? -1.6 : 1.4, v: 16 }), B: t => ({ d: 1.7, v: t < .8 ? 22 : 18 }) },
};

/** Drives well, but leans on the other one whenever he is beside. */
const lean = s => { const drive = s.drive; s.drive = (i, g) => { drive(i, g); const a = g.body, b = s.race.rival.body, ds = b.s - a.s, dd = b.d - a.d; if (Math.abs(ds) < 5 && Math.abs(dd) < 3 && a.speed > 8) i.steer = Math.sign(dd); if (ds > 4) i.throttle = 1; else if (ds < -4 && a.speed > 14) i.throttle = 0; }; };

/** Between the centres of the two cars and how deep the outlines stand in each other in the picture. */
const A = newBody(), B = newBody();
export const inside = (a, b) => depth(pose(a, A), pose(b, B));

/** One accident as player k sees it. look: 'own' cockpit, 'chase', or [degrees round the road, metres, height, on whom: 0 the first car, 1 the second one, .5 between]. */
export async function shoot(app, name, net, k, look, o) {
  const C = CASES[name], W = new World(app.track, { ...NETS[net] }), S = app.scene, { w = 480, h = 270, cols = 4, rows = 4, from = 0, every = 4, from2 = null } = o, sheet = o.sheet ?? new OffscreenCanvas(w * cols, h * rows), g = sheet.getContext('2d'), log = []; W.link(); W.run(700); if (C.people) W.sides.forEach((s, j) => { s.person(...C.people[j]); if (C.bully) lean(s); }); for (const s of W.sides) s.race.ready(true); W.run(C.whole ? 1100 : 8200);
  let t0 = W.now, last = null, n = 0, shown = 0, deepest = 0, jump = 0, blow = [null, null], cuts = 0; const me = W.sides[k], he = W.sides[1 - k];
  W.sides.forEach((s, j) => {
    if (C.whole) return; const q = j ? C.b : C.a, f = hands(j ? C.B : C.A), G = s.game; if (G.phase !== 'drive') throw new Error('not driving yet: ' + G.phase); G.put(C.s + q[0], q[1], q[3]); if (q[2]) { G.body.place(C.s + q[0], q[1], q[2], q[3]); G.body.write(G.a); G.body.write(G.b); } s.race.looseTo = 0; s.race.loose = false; s.drive = (i, g) => f(i, g, (W.now - t0) / 1000, s.race.rival.car);
    const told = G.body.body.onTouch; G.body.body.onTouch = u => { if (u.solid >= 2e6 && blow[j] === null && u.dv > .05) blow[j] = W.now - t0; told(u); };
  });
  S.R.car.wear(k === 1); S.restart(me.game); const cam = mat4.create(), G = me.game, R = me.race, st = app.settings; if (typeof look === 'string') G.camera = look === 'own' ? 'cockpit' : look; const frames = [], fell = [new Set(), new Set()]; let time = 0, draws = 0, idle = false; const picture = me.picture.bind(me);
  const seen = me.picture = () => {
    picture(); const c = G.car, r = R.rival, b = r.car, t = W.now - t0; frames.push(t); const dt = last ? Math.min((W.now - last.at) / 1000, .1) : 1 / 60; time += dt; for (const [j, E] of [G.events, r.events].entries()) for (const e of E) if (e.type === 'hit' && e.solid !== undefined && e.solid >= 0 && e.solid < 2e6) fell[j].add(`${e.solid} at ${Math.round(t)}`); if (t < -1) return;
    const m = { car: c, events: G.events, weather: G.weather, damage: G.damage, view: G.view, ghost: null, ghostShow: 0, rival: { car: b, events: r.events, damage: R.damage, show: R.seen, cuts: r.cuts } };
    if (typeof look !== 'string') { const [deg, dist, up, on] = look, first = k ? b : c, second = k ? c : b, x = first.x + (second.x - first.x) * on, y = first.y + (second.y - first.y) * on, z = first.z + (second.z - first.z) * on, a = deg * Math.PI / 180 + app.track.sample(C.whole ? c.s : C.s + 20).heading, p = [x + Math.sin(a) * dist, y + Math.cos(a) * dist, z + up]; mat4.lookAlong(cam, p, [x - p[0], y - p[1], z + .5 - p[2]], [0, 0, 1]); m.view = { mode: 'free', matrix: cam, fov: 52, inCar: null, car: G.view.car, cut: !last }; }
    const deep = inside(c, b); if (R.seen > .5) deepest = Math.max(deepest, deep); if (last && r.cuts === last.cuts) { const dx = b.x - last.x - b.vx * dt, dy = b.y - last.y - b.vy * dt; jump = Math.max(jump, Math.hypot(dx, dy)); log.push([Math.round(t), +c.speed.toFixed(1), +b.speed.toFixed(1), +deep.toFixed(2), +Math.hypot(dx, dy).toFixed(3), +R.seen.toFixed(2), R.armed ? 1 : 0, G.damage.state.dents.length, R.damage.state.dents.length]); } last = { at: W.now, x: b.x, y: b.y, cuts: r.cuts }; cuts = r.cuts;
    // between pictures that are far apart nothing is drawn: a dozen before each one is enough to settle
    const i = n++ - Math.round(from * 60 / 1000), rest = every - 1 - (i - 1 + every * 9999) % every; if (every > 40 && rest > 12) { idle = true; return; } if (idle) { m.view = { ...m.view, cut: true }; m.rival.cuts = -2; idle = false; } S.draw(m, G.hud, st, time, dt); draws++; if (i >= 0 && i % every === 0 && shown < cols * rows) { const x = shown % cols * w, y = Math.floor(shown / cols) * h; g.drawImage(app.canvas, x, y, w, h); g.fillStyle = '#000a'; g.fillRect(x, y, 78, 16); g.fillStyle = '#fff'; g.font = '12px sans-serif'; g.fillText(`${Math.round(t)} ms`, x + 4, y + 12); shown++; }
  };
  if (C.replay) { me.picture = picture; W.run(C.replay); me.game.replay(); me.picture = seen; t0 = W.now; }
  const fx = S.parts.get('fx'); if (fx) fx.skip = o.skip ?? 0; for (const k in S.R.timer.ms) delete S.R.timer.ms[k];
  const end = W.now + (o.ms || C.ms); while (W.now < end && (shown < cols * rows || !o.quick)) { W.run(1000 / 60); if (draws % 3 === 0) await S.done(); } await S.done();
  const dents = W.sides.map(s => [s.game.damage.state.dents.length, s.race.damage.state.dents.length]); return { sheet, log, sum: { case: name, net, side: k, look: String(look), hits: W.sides.map(s => s.race.view.hits), firstBlow: blow.map(x => x === null ? null : Math.round(x)), deepest: +deepest.toFixed(2), jump: +jump.toFixed(2), cuts, dents: `own ${dents[k][0]} (there ${dents[1 - k][1]}), his ${dents[1 - k][0]} (here ${dents[k][1]})`, solids: fell.map(f => [...f].join(', ')), seen: +R.seen.toFixed(2), gpu: Object.entries(S.R.timer.ms).filter(([k]) => /^(\(gpu\)|fx|rain)/.test(k)).map(([k, v]) => `${k} ${v.toFixed(2)}`).join(', ') } };
}
export const data = async sheet => { const b = await sheet.convertToBlob({ type: 'image/jpeg', quality: .9 }), a = new Uint8Array(await b.arrayBuffer()); let s = ''; for (let i = 0; i < a.length; i += 0x8000) s += String.fromCharCode(...a.subarray(i, i + 0x8000)); return btoa(s); };
