// Part 8: steam out of a broken engine. It leaves the openings of the bodywork (leaks.ts) as thin veils, and the air carries them: it flows around the car, warm steam rises in it, eddies fold it.
// A veil is a net of parcels: each of STRANDS nozzles along the openings sends one out every so often. Every parcel is a piece of the veil, as long and as wide as the way to its neighbours in the net, so it is stretched, folded and torn with it and never seen as a ball.
// Nothing is remembered from picture to picture: the way of a parcel is worked out anew from its birth, in steps that are always the same for it, with the car where it was then (Steam in steam.ts). So a replay can run in any direction.
// Three steps for each car: steam_move (where is everything, how much steam is in each cell of a coarse grid), steam_dense (the grid as a texture), steam_light (shape of the pieces, light through the steam around, list for the drawing).
const PARCELS = 12288u; const STRANDS = 128u; const PAST = 68; const CELLS = vec3i(32, 48, 32); const LEVELS = 6.0;
/** Seconds that a parcel lives at most; its n-th step ends n * n * STEP seconds after its birth. */
const LIFE = 3.0; const STEP = .0033;
struct Pose { p: vec3f, spin: f32, v: vec3f, spare: f32, q: vec4f }
/** One nozzle: place in an opening (car space), way out, along the opening; its share of the steam of a standing car and of a fast one; seed: metres along the opening, a number of its own for each veil. */
struct Nozzle { p: vec3f, stand: f32, out: vec3f, drive: f32, along: vec3f, seed: f32 }
struct Steam {
  at: vec3f, head: f32,                 // the car now, all places here are measured from it; rows of the net sent out up to now, counted from `first`
  air: vec3f, rate: f32,                // mean wind, the same for every picture: whoever took the gusts of the moment would shift all whirls by gust * clock; rows per second
  first: u32, count: u32, skip: u32, row: f32,        // number of the oldest row; parcels; every so-many-th row only; seconds between two of these
  every: f32, late: f32, born: f32, now: f32,         // seconds between two places of the past, between the last one and now; since it began to leak; clock
  force: f32, area: f32, seat: f32, between: f32,     // how much it leaks; m2 that the steam of one row covers; 1 = seen by the driver; how far every second row is on its way out, 0 .. 1
  ahead: vec2f, spare2: vec2f,                         // heading of the car
  box: vec3f, cell: f32,                // the grid: its corner (right, ahead, up of the car now), volume of a cell
  inv: vec3f, spare3: f32,              // 1 / its size
  epoch: vec4f,                         // which openings there were: since so many seconds before now the second set, the third
  past: array<Pose, PAST>,
}
/** p against K.at, r = how far it has spread by itself, area = m2 that it covers, reach = how long a piece of the veil can be, link = 1 the nozzle before it belongs to the same veil, 2 the next one, 3 both; rows = so many of them it stands for */
struct Parcel { p: vec3f, r: f32, v: vec3f, area: f32, reach: f32, link: u32, rows: f32, spare: f32 }
struct Blob { a: vec4f, b: vec4f, c: vec4f, d: vec4f }           // as steam_draw.wgsl reads it
@group(2) @binding(0) var<uniform> K: Steam;
@group(2) @binding(1) var<storage, read_write> parcels: array<Parcel>;
@group(2) @binding(2) var<storage, read_write> cells: array<atomic<u32>>;
@group(2) @binding(3) var<storage, read_write> blobs: array<Blob>;
@group(2) @binding(4) var<storage, read_write> draws: array<atomic<u32>>;
@group(2) @binding(5) var top: texture_2d<f32>;                           // the upper side of the car with its dents: height, how it rises to the right, how to the front
@group(2) @binding(6) var<storage, read> nozzles: array<Nozzle>;           // three sets of them
@group(3) @binding(0) var denseMade: texture_storage_3d<rgba16float, write>;
@group(3) @binding(1) var dense: texture_3d<f32>;

fn rot(q: vec4f, v: vec3f) -> vec3f { let t = 2 * cross(q.xyz, v); return v + q.w * t + cross(q.xyz, t); }
fn unrot(q: vec4f, v: vec3f) -> vec3f { return rot(vec4f(-q.xyz, q.w), v); }
struct Then { p: vec3f, v: vec3f, q: vec4f, spin: f32 }
/** The car so many seconds before now. */
fn car_at(ago: f32) -> Then {
  var i = 0; var f = 0.0; var T = K.late; if (ago < K.late) { f = max(ago, 0) / K.late; } else { let x = (ago - K.late) / K.every; let k = min(floor(x), f32(PAST - 3)); i = 1 + i32(k); f = min(x - k, 1); T = K.every; }
  let a = K.past[i]; let b = K.past[i + 1]; let g = f * f; let h = f * g; let k = 3 * g - 2 * h; var o: Then;
  o.p = a.p * (1 - k) + b.p * k - (a.v * (h - 2 * g + f) + b.v * (h - g)) * T; o.v = mix(a.v, b.v, f); o.q = normalize(mix(a.q, b.q, f)); o.spin = mix(a.spin, b.spin, f); return o;
}

/** Whirls of the air that neither gather nor thin out anything: the curl of a smooth noise. About 1 strong on average. */
fn whirl(p: vec3f) -> vec3f {
  let i = vec3i(floor(p)); let f = fract(p); let u = f * f * f * (f * (f * 6 - 15) + 10); let d = 30 * f * f * (f * (f - 2) + 1);
  let a0 = corner(i); let b0 = corner(i + vec3i(1, 0, 0)); let a1 = corner(i + vec3i(0, 1, 0)); let b1 = corner(i + vec3i(1, 1, 0)); let a2 = corner(i + vec3i(0, 0, 1)); let b2 = corner(i + vec3i(1, 0, 1)); let a3 = corner(i + vec3i(0, 1, 1)); let b3 = corner(i + vec3i(1, 1, 1));
  let x0 = mix(a0, b0, u.x); let x1 = mix(a1, b1, u.x); let x2 = mix(a2, b2, u.x); let x3 = mix(a3, b3, u.x);
  let dx = mix(mix(b0 - a0, b1 - a1, u.y), mix(b2 - a2, b3 - a3, u.y), u.z) * d.x; let dy = mix(x1 - x0, x3 - x2, u.z) * d.y; let dz = (mix(x2, x3, u.y) - mix(x0, x1, u.y)) * d.z;
  return vec3f(dy.z - dz.y, dz.x - dx.z, dx.y - dy.x) * .85;
}

/** The bodywork: which way its nearest side looks and how far outside of it a place is (car space). */
fn skin(q: vec3f) -> vec4f {
  let at = (q.xy - vec2f(-1.0, -2.2)) / vec2f(2.0, 4.48); if (any(at < vec2f(0)) || any(at > vec2f(1)) || q.z < .2) { return vec4f(0, 0, 1, 9); }
  let h = textureSampleLevel(top, linearClamp, at, 0).xyz; if (h.x < .25) { return vec4f(0, 0, 1, 9); } let n = normalize(vec3f(-h.yz, 1)); return vec4f(n, (q.z - h.x) * n.z);
}

/** 0 = inside of the cabin or the boot, 1 = clear of them (car space). */
fn outside(q: vec3f) -> f32 {
  let top = select(1.42 + min(q.y + 1.1, 0) * .62, .95 + (.75 - q.y) * .62, q.y > 0); return smoothstep(-.05, .05, max(max(abs(q.x) - .86, q.z - top), max(max(q.y - .72, -1.84 - q.y), .235 - q.z)));
}

fn grid_at(p: vec3f) -> vec3f { return (vec3f(p.x * K.ahead.y - p.y * K.ahead.x, p.x * K.ahead.x + p.y * K.ahead.y, p.z) - K.box) * K.inv; }

@compute @workgroup_size(64) fn steam_move(@builtin(global_invocation_id) id: vec3u) {
  if (id.x >= K.count) { return; } parcels[id.x].area = 0; parcels[id.x].r = 0; let strand = id.x % STRANDS; let row = f32(id.x / STRANDS * K.skip); let rows = select(1 + K.between, 1 - K.between, ((K.first / K.skip + id.x / STRANDS) & 1u) == 1u); if (rows <= 0) { return; } let age = (K.head - row - fract(f32(strand) * .618034)) / K.rate; if (age <= .002 || age > K.born) { return; }
  let c0 = car_at(age); let v0 = length(c0.v.xy); let birth = K.now - age; let kit = select(select(0u, STRANDS, age <= K.epoch.x), STRANDS * 2, age <= K.epoch.y); let N = nozzles[kit + strand]; let share = mix(N.stand, N.drive, smoothstep(3, 14, v0)); if (share <= 0) { return; } dice = hash_u((K.first + id.x / STRANDS * K.skip) * STRANDS + strand);
  // what rushes past faster than the eye can follow is a smooth stream: 0 .. 1
  let rush = v0 * v0 / (v0 * v0 + 30);
  // the engine breathes: it comes in puffs of all sizes, and never evenly along an opening. All chance is a smooth noise of the time and the place, or the veil would fall apart at once
  let s0 = N.seed; let push = .5 + .5 * noise2(birth * 1.7, s0 * 1.3) + .35 * (1 - rush) * noise2(birth * 4.3, s0 * 3.1 + 31); let puff = sq(max(push + .45 * (1 - rush) * noise2(birth * 10.5, s0 * 7 + 57), .12)) * (1 + .30 * noise2(birth * .8, 77));
  // it gushes for the first seconds, while the water boils off that was under pressure; then the hot engine makes some 40 g of steam a second out of the rest, and 8 litres last for minutes
  let since = K.born - age; let much = .62 + .20 * exp(-since / 90) + .30 * exp(-sq(since / 2.6)); let life = LIFE * mix(.40, 1, min(much, 1)) * (.72 + .28 * noise2(birth * 2.3, s0 * 2.7 + 13)) / (1 + v0 / 14); if (age >= life || puff < .01) { return; }
  let first = exp(-since / .35); let side = cross(N.along, N.out); let own = 1 - .7 * rush; let jet = (N.out + N.along * (.35 * noise2(birth * 3.1, s0 * 4 + 11) + .16 * own * gauss()) + side * (.30 * noise2(birth * 3.7, s0 * 4 + 47) + .13 * own * gauss())) * ((.60 + .20 * noise2(birth * 2.6, s0 * 3 + 5) + .20 * roll()) * (.55 + .45 * K.force) * (.70 + .60 * push) * (2.4 + 1.6 * first)); let deep = .055; let inside = deep / max(dot(jet, N.out), .12);
  var p = c0.p + rot(c0.q, N.p - N.out * deep); let arm = p - c0.p; var v = c0.v + vec3f(arm.y, -arm.x, 0) * c0.spin + rot(c0.q, jet);

  // the way through the air
  let heat = 1 + .28 * noise2(birth * 1.3, s0 * 2 + 91); let stirred = 1 / (1 + sq(v0 / 6)); let slip = .09 / (1 + v0 / 5); var a = 0.0; var c = c0; var i = 0.0; var spread = 0.0; var blur = 0.0;
  loop {
    i += 1; let next = min(STEP * i * i, age); let dt = next - a; let free = smoothstep(.8, 1.5, a / inside); let q = unrot(c.q, p - c.p); let b = skin(q); let near = exp(-max(b.w, 0) / .14); let n = rot(c.q, b.xyz);
    // the air flows around the car, close to it more slowly; behind it some of it goes along
    let clock = birth + a; var flow = K.air * ((1 + .45 * sin(clock * .83) * sin(clock * .31 + 1)) * smoothstep(-.3, 1.6, q.z)) - c.v; flow -= n * (min(dot(flow, n), 0) * near); flow *= 1 - .5 * near; let back = -1.7 - q.y; if (back > 0) { flow *= 1 - .55 * exp(-back / 5 - sq(q.x / 1.1) - sq((q.z - .7) / .9)); }
    // warm steam rises, less and less; it draws in the air around, so the streams grow together
    let out = max(a - inside, 0); let rise = 1.50 * heat * (1 - exp(-out / .22)) * pow(1 + out / 1.1, -.45) * stirred; let pull = rise * .24 * exp(-a / 1.1);
    let w0 = K.at + p - vec3f(K.air.xy * clock, clock * .85); let wild = (1 - exp(-out / .05)) * (1 + .20 * length(flow) * (near + .35 * select(0.0, 1.0, back > 0 || q.y < .8)));
    // seen from the car whirls of a size L pass by at flow / L a second. What is faster than the eye only blurs the stream
    let by = length(flow) * .05; let k = 1 / (1 + vec4f(by * by) / vec4f(.77, .152, .029, .0056)); var eddy = whirl(w0 / .88 + vec3f(0, clock * .10, 3.7)) * (.40 * k.x) + whirl(w0 / .39 + vec3f(clock * .16, 9.1, 0)) * (.39 * k.y); let k3 = k.z * (1 - a / 1.8); if (k3 > .03) { eddy += whirl(w0 / .17 + vec3f(5.3, 0, clock * .4)) * (.36 * k3); } let k4 = k.w * (1 - a / .9); if (k4 > .03) { eddy += whirl(w0 / .075 + vec3f(1.7, clock * .8, 0)) * (.28 * k4); }
    blur += dot(1 - k, vec4f(.24, .10, .04, .014)) * wild * (1 - .85 * near) * dt;
    let want = c.v + flow + eddy * wild + vec3f(0, 0, rise) - rot(c.q, vec3f(q.x * pull, 0, 0)); let lag = slip / max(free, .02); let hold = exp(-dt / lag); p += want * dt + (v - want) * (lag * (1 - hold)); v = want + (v - want) * hold; spread += length(flow) * dt * free; a = next;
    // not through the bodywork
    c = car_at(age - a); if (a > inside * 1.3) { let q1 = unrot(c.q, p - c.p); let b1 = skin(q1); let gap = .02 - b1.w; if (gap > 0) { p += rot(c.q, b1.xyz) * min(gap, dt * 2.5); let n1 = rot(c.q, b1.xyz); v -= n1 * min(dot(v - c.v, n1), 0); } let low = .04 - q1.z; if (low > 0) { p.z += low; } }
    if (a >= age) { break; }
  }
  let show = outside(unrot(c.q, p - c.p));

  // it spreads, and dry air eats it away
  let r = min(sqrt(sq(.007) + sq(.040 * pow(age, .80) + .045 * (1 - exp(-spread / 4))) + blur * .5), .6); let left = 1 - age / life; let strong = K.force * much * (1 + 1.4 * first) * (1 + .15 * v0);
  let area = K.area * rows * share * strong * puff * smoothstep(0, .04, age) * left * sqrt(left) * mix(.35 + 1.3 * roll(), 1, rush) * show; let before = strand > 0 && abs(nozzles[kit + strand - 1].seed - s0) < .3; let after = strand < STRANDS - 1 && abs(nozzles[kit + strand + 1].seed - s0) < .3;
  parcels[id.x] = Parcel(p, r, v, area, .07 + .05 * age + v0 * K.row * max(rows, 1), select(0u, 1u, before) | select(0u, 2u, after), max(rows, 1), 0); if (!(area > 0)) { return; }
  let g = grid_at(p) * vec3f(CELLS) - .5; let g0 = floor(g); let f = g - g0; let o = vec3i(g0); if (any(o < vec3i(0)) || any(o >= CELLS - 1)) { return; }
  for (var j = 0; j < 8; j++) { let s = vec3i(j & 1, (j >> 1u) & 1, j >> 2u); let t = mix(1 - f, f, vec3f(s)); let m = o + s; atomicAdd(&cells[(m.z * CELLS.y + m.y) * CELLS.x + m.x], u32(area * t.x * t.y * t.z * 1.6777216e7)); }
}

/** Share of the light that a metre of the steam swallows, per cell; the grid is empty again afterwards. */
@compute @workgroup_size(4, 4, 4) fn steam_dense(@builtin(global_invocation_id) id: vec3u) {
  let m = vec3i(id); let n = atomicExchange(&cells[(m.z * CELLS.y + m.y) * CELLS.x + m.x], 0u); let edge = any(m == vec3i(0)) || any(m == CELLS - 1); textureStore(denseMade, m, vec4f(select(f32(n) / 1.6777216e7 / K.cell, 0.0, edge), 0, 0, 0));
}

fn steam_there(p: vec3f) -> f32 { return textureSampleLevel(dense, linearClamp, grid_at(p), 0).r; }
/** Optical depth of the steam from p on in the direction d. */
fn steam_to(p: vec3f, d: vec3f) -> f32 { return steam_there(p + d * .11) * .20 + steam_there(p + d * .32) * .24 + steam_there(p + d * .62) * .36 + steam_there(p + d * 1.10) * .60; }

/** How far a piece reaches from its middle, against its half width; the same in steam_draw.wgsl. */
const REACH = 2.2;
/** From a parcel to its neighbours in the net, n = 1 beside it, STRANDS = before and after it. */
fn thread(i: u32, p: vec3f, n: u32, back: bool, forth: bool) -> vec3f {
  var a = p; var b = p; var k = 0.0; if (back && i >= n) { let m = parcels[i - n]; if (m.r > 0) { a = m.p; k += 1; } } if (forth && i + n < K.count) { let m = parcels[i + n]; if (m.r > 0) { b = m.p; k += 1; } } return (b - a) / max(k, 1);
}
/** A way in the world on the picture: half widths of it. */
fn flat_way(t: vec3f, now: vec4f) -> vec2f { let f = dot(t, V.forward); return vec2f(dot(t, V.right) / V.tanX - now.x * f, dot(t, V.up) / V.tanY - now.y * f) / now.z; }

@compute @workgroup_size(64) fn steam_light(@builtin(global_invocation_id) id: vec3u) {
  if (id.x >= K.count) { return; } let m = parcels[id.x]; if (!(m.area > 0)) { return; } let p = K.at + m.p; let rel = p - V.cam; let s = seen(rel, m.v); if (!s.ok) { return; } let was = X.prevVP * vec4f(rel - m.v * X.back + X.camStep, 1);
  let here = steam_there(m.p); let area = m.area * (here + .02) / (here + .16);                                  // a lonely wisp dissolves sooner than the middle of a cloud
  // its piece of the veil: half the way to the neighbours on every side, and what it has spread by itself; drawn out by its movement, at least by all of it from one picture to the next, or a fast stream would flicker
  var t0 = thread(id.x, m.p, STRANDS, true, true) * (.5 * m.rows); var t1 = thread(id.x, m.p, 1u, (m.link & 1u) != 0, (m.link & 2u) != 0) * .5; t0 *= min(1, m.reach / max(length(t0), 1e-4)); t1 *= min(1, m.reach / max(length(t1), 1e-4));
  let half0 = X.steam.xy * .5; let a0 = flat_way(t0, s.now) * half0; let a1 = flat_way(t1, s.now) * half0; let way = (s.now.xy - was.xy / max(was.w, .06)) * max(X.gain, 1.2); let a2 = way * half0 * .2887; let mid = s.now.xy - way * .5; let round = m.r * half0.x / (V.tanX * s.now.z);
  let xx = sq(round) + a0.x * a0.x + a1.x * a1.x + a2.x * a2.x; let yy = sq(round) + a0.y * a0.y + a1.y * a1.y + a2.y * a2.y; let xy = a0.x * a0.y + a1.x * a1.y + a2.x * a2.y; let half1 = (xx - yy) * .5; let far = sqrt(half1 * half1 + xy * xy); let most = (xx + yy) * .5 + far; let least = max((xx + yy) * .5 - far, 0);
  let e = normalize(select(vec2f(xy, far - half1), vec2f(half1 + far, xy), half1 >= 0) + vec2f(1e-9, 0));
  // into the small picture in which it is one or two pixels wide
  let level = clamp(floor(.5 * log2(max(least, 1e-6)) - .07), X.steam.w, min(X.steam.w + 2, LEVELS - 1)); let scale = exp2(-level); let hs = half0 * scale; let thin = select(.75, X.steam.z, level == X.steam.w); let small = max(sqrt(least) * scale, thin); let long = max(sqrt(most) * scale, thin); if (any(abs(mid) > 1 + (long * REACH + 1) / hs)) { return; }
  let px = hs.x / (V.tanX * s.now.z); let near = smoothstep(.15 + m.r, .75 + 2 * m.r, s.now.z) * (1 - .5 * K.seat); let tau = area * near * px * px * 3 / (3.14159265 * REACH * REACH * small * long); if (tau < .001) { return; }

  // light from the six sides, each through the steam that lies there; the sun; the lamps
  let dir = normalize(rel); let off = p - F.carPos; let amb = ambient_fetch(F.carSD + vec2f(dot(off.xy, X.along), dot(off.xy, vec2f(X.along.y, -X.along.x))), max(off.z, .2));
  let sides = vec4f(steam_to(m.p, vec3f(1, 0, 0)), steam_to(m.p, vec3f(-1, 0, 0)), steam_to(m.p, vec3f(0, 1, 0)), steam_to(m.p, vec3f(0, -1, 0))); let z = vec2f(steam_to(m.p, vec3f(0, 0, 1)), steam_to(m.p, vec3f(0, 0, -1)));
  let a = exp(-.9 * sides); let b = exp(-.9 * z); let open = dot(a, vec4f(1)) + b.x + b.y; let deep = open / 6;
  var c = (amb.xp * a.x + amb.xn * a.y + amb.yp * a.z + amb.yn * a.w + amb.zp * b.x + amb.zn * b.y) / max(open, 1e-3) * (.78 + .58 * sqrt(deep)); c = c * .80 + ambient_eval(amb, dir) * (.24 * (1 - exp(-1 / max(here, .3))));
  if (F.sun > 0) { let cs = dot(dir, F.sunDir); let o = steam_to(m.p, F.sunDir); c += F.sunColor * (F.sun * sun_visible_vertex(rel) * (phase(cs, .55) * .50 * exp(-o) + phase(cs, .15) * .72 * exp(-.45 * o) + .06 * exp(-.18 * o))); }
  c = (c + lamps_in_air(p, dir, .55)) * vec3f(.985, .99, 1.0); let l = u32(level - X.steam.w); let n = atomicAdd(&draws[l * 4u + 1u], 1u); blobs[l * PARCELS + n] = Blob(vec4f(mid, log2(s.now.z) - X.lens.z, m.r / s.now.z * 1.4427), vec4f(e * long, vec2f(-e.y, e.x) * small) / vec4f(hs, hs), vec4f(in_fog(c, p), tau), vec4f(dot(m.v, V.right), dot(m.v, V.up), 0, 0));
}
