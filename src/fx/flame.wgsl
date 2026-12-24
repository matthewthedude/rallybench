// Part 7: unburnt fuel that goes off behind the exhaust: a torn tongue of glowing gas and the smoke it leaves, both summed up along the ray in the full resolution of the picture. Their numbers: src/render/flames.ts. The flame is drawn over the finished picture and into the mirrored one of the wet road.
const MOUTH = vec3f(.4130, 1.8585, .3130);                                  // of the tail pipe in car space: to the right, behind, up
// noise3() of common.wgsl from a picture of its corners (Effects.whirls): the filter of the texture unit does the sums. A pixel in the flame asks for it some two hundred times
@group(2) @binding(0) var corners: texture_3d<f32>;
@group(2) @binding(1) var cornerWrap: sampler;
fn whirl(p: vec3f) -> vec3f { let i = floor(p); let f = p - i; return textureSampleLevel(corners, cornerWrap, (i + f * f * (3 - 2 * f) + .5) / 32, 0).xyz; }
struct FlameOut { @builtin(position) pos: vec4f, @location(0) at: vec2f, @location(1) @interpolate(flat) k: u32 }
/** A place seen from the mouth of the pipe: to the right, behind, up. */
fn from_mouth(p: vec3f) -> vec3f { return vec3f(dot(p, F.carX), -dot(p, F.carY), dot(p, F.carZ)) - MOUTH; }
/** The same the other way round, relative to the camera. */
fn at_mouth(q: vec3f) -> vec3f { let p = q + MOUTH; return F.carPos - V.cam + F.carX * p.x - F.carY * p.y + F.carZ * p.z; }
/** A place on the axis of flame k, u metres behind the mouth. The air that streams past the car bends it. */
fn flame_axis(k: u32, u: f32) -> vec3f { let b = X.flames[2 * k + 1]; let w = sq(u / max(X.flames[2 * k].x, .05)); return at_mouth(vec3f(b.x * w, u, b.y * w)); }
/** Half width of the jet u metres behind the mouth. */
fn flame_wide(k: u32, u: f32) -> f32 { let b = X.flames[2 * k + 1]; return (.030 + .235 * u / (1 + 1.1 * u)) * b.w * (1 + .35 * b.z); }
/** A box on the screen that holds the whole flame. */
@vertex fn flame_vertex(@builtin(vertex_index) i: u32, @builtin(instance_index) k: u32) -> FlameOut {
  var o: FlameOut; o.k = k; o.pos = vec4f(0, 0, -1, 1); var lo = vec2f(1e9); var hi = vec2f(-1e9); var z = 0.0; let a = X.flames[2 * k];
  for (var j = 0; j < 4; j++) { let u = mix(a.y, a.x, f32(j) / 3); let c = V.viewProjStill * vec4f(flame_axis(k, u), 1); if (c.w < .12) { return o; } let r = (flame_wide(k, u) * 1.7 + .04) / c.w * vec2f(1 / V.tanX, 1 / V.tanY); lo = min(lo, c.xy / c.w - r); hi = max(hi, c.xy / c.w + r); z += c.z / c.w * .25; }
  o.at = mix(lo, hi, vec2f(f32(i & 1u), f32(i >> 1u))); o.pos = vec4f(o.at, sat(z), 1); return o;
}
/** The gas at a place (from the mouth): how far inside the flame it lies (0 = its edge), folds of the glowing sheets, place along the pipe, (distance from the axis / half width)^2. fine = share of the smallest whirls. */
fn flame_field(k: u32, q0: vec3f, fine: f32) -> vec4f {
  let a = X.flames[2 * k]; let b = X.flames[2 * k + 1]; var u = q0.y; let long = max(a.x - a.y, .03); let s0 = (u - a.y) / long; if (u < -.03 || s0 < -.25 || s0 > 1.3) { return vec4f(-1, 0, u, 9); }
  let bend = sq(u / max(a.x, .05)); let R = flame_wide(k, max(u, 0)); var q = vec2f(q0.x - b.x * bend, q0.z - b.y * bend); if (dot(q, q) > 4.4 * R * R) { return vec4f(-1, 0, u, 9); }
  // whirls of three sizes, drawn out along the stream; each size is carried by the one before, so they curl. Near the pipe the jet is still smooth
  let free = smoothstep(0, .20, u) * (.70 + .60 * b.z); let run = a.w * 1.7 - a.x * 2.2; let n = whirl(vec3f(q.x * 11, u * 5.0 + run, q.y * 11) + vec3f(a.w, 0, a.w * 2.3)); q += n.xz * (.55 * R * free); u += n.y * .035 * free;
  let m = whirl(vec3f(q.x * 25, u * 12 + run * 2.6, q.y * 25) + vec3f(a.w * 3.1, 0, a.w)); q += m.xz * (.40 * R * free); u += m.y * .012 * free; var e = vec3f(0); if (fine > 0) { e = whirl(vec3f(q.x * 62, u * 27 + run * 6.1, q.y * 62) + vec3f(a.w, 0, a.w * 1.9)) * fine; q += e.xz * (.12 * R * free); }
  let r2 = dot(q, q) / (R * R); let s = (u - a.y) / long;
  // round head, an end that thins out once the pipe gives nothing more, holes that grow with the age
  let tail = select(0.0, sq(max(.45 - s, 0) / .45), a.y > .004); return vec4f(1 - r2 - sq(max(s - .55, 0) / .55) - tail + (n.y * .40 + m.y * .36 + e.y * .18) * (.20 + .80 * free) - .50 * b.z, (m.y + .5 * e.y) * sat(free * 1.2), q0.y, r2);
}
/** Its light per metre. */
fn flame_glow(k: u32, f: vec4f) -> vec3f {
  let g = smoothstep(-.05, 1.0, f.x); if (g <= 0) { return vec3f(0); } let old = X.flames[2 * k + 1].z;
  // the gas glows in folded sheets, not evenly
  let sheets = 1.4 - 1.05 * (1 - sq(1 - min(abs(f.y), 1))); let hot = g * sheets * (1.05 - .50 * old); let color = mix(vec3f(1, .115, .007), mix(vec3f(1, .285, .030), vec3f(1, .60, .19), smoothstep(.50, 1.05, hot)), smoothstep(.08, .55, hot));
  // where it leaves the pipe the mixture burns blue
  let root = exp(-f.z * f.z * 200 - f.w * 1.6) * (1 - smoothstep(.10, .45, old)); return (color * (g * g * (.30 + .70 * g) * sheets) + vec3f(.10, .22, 1) * (.24 * root)) * smoothstep(-.02, .004, f.z);
}
/** Everything along the ray to a place of the box, up to the distance `wall` along the view, in steps of about `step`. Between two steps the gas changes evenly, but its light does not: that is why it is asked for three times on the way, otherwise the edges would be grainy. */
fn flame_ray(i: FlameOut, wall: f32, step: f32, most: f32) -> vec3f {
  let ray = V.forward + V.right * (i.at.x * V.tanX) + V.up * (i.at.y * V.tanY); let far = length(ray); let d = ray / far; let a = X.flames[2 * i.k]; var t0 = 1e9; var t1 = -1e9;
  for (var j = 0; j < 4; j++) { let u = mix(a.y, a.x, f32(j) / 3); let r = flame_wide(i.k, u) * 1.6 + .02; let p = flame_axis(i.k, u); let t = dot(p, d); let h = r * r - dot(p, p) + t * t; let w = select(.25 * r, sqrt(max(h, 0)), h > 0); t0 = min(t0, t - w); t1 = max(t1, t + w); }
  t0 = max(t0, .02); t1 = min(t1, wall * far); if (t1 <= t0) { return vec3f(0); } let n = i32(clamp((t1 - t0) / step, 6, most)); let dt = (t1 - t0) / f32(n); let shift = noise4(i.pos.xy, F.frame).x; let q0 = from_mouth(V.cam - F.carPos); let qd = vec3f(dot(d, F.carX), -dot(d, F.carY), dot(d, F.carZ));
  let fine = smoothstep(.0085, .0035, t0 / V.size.x * 2 * V.tanX); var c = vec3f(0); var last = flame_field(i.k, q0 + qd * (t0 + (shift - 1) * dt), fine);
  for (var j = 0; j < n; j++) { let next = flame_field(i.k, q0 + qd * min(t0 + (f32(j) + shift) * dt, t1), fine); if (max(last.x, next.x) > -.05) { c += flame_glow(i.k, mix(last, next, 1.0 / 6)) + flame_glow(i.k, mix(last, next, .5)) + flame_glow(i.k, mix(last, next, 5.0 / 6)); } last = next; }
  return c * (dt * 10 * a.z);
}
@fragment fn flame_fragment(i: FlameOut) -> @location(0) vec4f { return vec4f(flame_ray(i, solid_at(vec2f(i.at.x * .5 + .5, .5 - i.at.y * .5)), .007, 96), 0); }
/** In the mirrored picture: the depth buffer hides what is behind the car. */
@fragment fn flame_mirrored(i: FlameOut) -> @location(0) vec4f { return vec4f(flame_ray(i, 1e4, .03, 20), 0); }
/** Its distance, where it is bright: the road blurs near things less than far ones. */
@fragment fn flame_mark(i: FlameOut) -> @location(0) vec4f { if (lum(flame_ray(i, 1e4, .06, 8)) < .4) { discard; } return vec4f(0); }

// ---- the smoke of a bang: a soft body that swells, thins out and stays behind
struct SmokeOut { @builtin(position) pos: vec4f, @location(0) at: vec2f, @location(1) @interpolate(flat) k: u32, @location(2) @interpolate(flat) day: vec3f }
@vertex fn smoke_vertex(@builtin(vertex_index) i: u32, @builtin(instance_index) k: u32) -> SmokeOut {
  var o: SmokeOut; o.k = k; o.pos = vec4f(0, 0, -1, 1); let a = X.smokes[2 * k]; let b = X.smokes[2 * k + 1]; let mid = at_mouth(a.xyz); var lo = vec2f(1e9); var hi = vec2f(-1e9); if (b.z <= .002) { return o; }
  for (var j = -1; j < 2; j++) { let c = V.viewProjStill * vec4f(mid - F.carY * (f32(j) * b.x), 1); if (c.w < .15) { return o; } let r = b.y * 1.25 / c.w * vec2f(1 / V.tanX, 1 / V.tanY); lo = min(lo, c.xy / c.w - r); hi = max(hi, c.xy / c.w + r); }
  let p = V.cam + mid; let off = p - F.carPos; let sd = F.carSD + vec2f(dot(off.xy, X.along), dot(off.xy, vec2f(X.along.y, -X.along.x))); let light = ambient_fetch(sd, max(p.z - F.carPos.z, .1)); o.day = ambient_mean(light) * .5 + ambient_eval(light, normalize(mid)) * .5; if (F.sun > 0) { o.day += F.sunColor * (F.sun * sun_visible_vertex(mid) * .08); }
  o.at = mix(max(lo, vec2f(-1)), min(hi, vec2f(1)), vec2f(f32(i & 1u), f32(i >> 1u))); o.pos = vec4f(o.at, .5, 1); return o;
}
@fragment fn smoke_fragment(i: SmokeOut) -> @location(0) vec4f {
  let a = X.smokes[2 * i.k]; let b = X.smokes[2 * i.k + 1]; let ray = V.forward + V.right * (i.at.x * V.tanX) + V.up * (i.at.y * V.tanY); let far = length(ray); let d = ray / far; let size = vec3f(b.y, b.x + b.y, b.y) * 1.2;
  // the part of the ray inside the body
  let o = (from_mouth(V.cam - F.carPos) - a.xyz) / size; let w = vec3f(dot(d, F.carX), -dot(d, F.carY), dot(d, F.carZ)) / size; let A = dot(w, w); let B = dot(o, w); let D = B * B - A * (dot(o, o) - 1); if (D <= 0) { discard; }
  let wall = solid_at(vec2f(i.at.x * .5 + .5, .5 - i.at.y * .5)) * far; let t0 = max((-B - sqrt(D)) / A, .1); let t1 = min((-B + sqrt(D)) / A, wall); if (t1 <= t0) { discard; } let n = 14; let dt = (t1 - t0) / f32(n); let shift = noise4(i.pos.xy, F.frame).y; var tau = 0.0; var glow = vec3f(0);
  for (var j = 0; j < n; j++) {
    let t = t0 + (f32(j) + shift) * dt; let q = o + w * t; let big = whirl(q * vec3f(2.1, 1.7, 2.1) + a.w); let small = whirl(q * vec3f(5.2, 4.1, 5.2) + big * .8 + a.w * 2.7); let c = 1 - dot(q, q) * 1.25 + big.x * .60 + small.y * .34 - .22; let g = smoothstep(0, .9, c) * sat((1 - dot(q, q)) * 4);
    if (g > 0) { let e = g * dt * b.z / b.y; tau += e; if (F.flame.x > 0) { glow += flame_in_air(q * size + a.xyz + MOUTH, F.flame) * e; } }
  }
  let near = smoothstep(.5, 1.6, t0); let hide = (1 - exp(-tau)) * near; if (hide < .002) { discard; } return vec4f(i.day * (b.w * hide) + glow * (near * .9), hide);
}
