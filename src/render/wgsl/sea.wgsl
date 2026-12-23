// The sea: a plane at z = 0 as far as the horizon. Waves of five sizes from the noise of the wind on water; what is smaller than a pixel becomes roughness, so it neither flickers nor repeats, close by or from the pass.
// Comes after SHARED, rings.wgsl and moor.wgsl. The result is laid over the ground: colour + ground * alpha, alpha = light that comes up from the ground through the water.

@group(2) @binding(0) var seaMaps: texture_2d_array<f32>;                        // fine, coarse: distance to the shore (.5 = shore, 48 m wide, up = inland), square root of depth / 36 m, shelter, square root of the height of the land / 400 m
@group(2) @binding(1) var moorMaps: texture_2d_array<f32>;
@group(2) @binding(2) var noiseTex: texture_2d_array<f32>;

const SEA_NEAR = vec3f(-1800, -900, 2048); const SEA_FAR = vec3f(-12000, -7000, 16384);                  // corner and side; SEA in make_hills.py
fn sea_map1(p: vec2f, layer: i32, m: vec3f, dx: vec2f, dy: vec2f) -> vec4f { return textureSampleGrad(seaMaps, linearClamp, (p - m.xy) / m.z, layer, dx / m.z, dy / m.z); }
fn sea_map(p: vec2f, dx: vec2f, dy: vec2f) -> vec4f {
  let a = abs((p - SEA_NEAR.xy) / SEA_NEAR.z - .5) * 2; let near = 1 - smoothstep(.90, .98, max(a.x, a.y)); let b = abs((p - SEA_FAR.xy) / SEA_FAR.z - .5) * 2; if (max(b.x, b.y) > 1) { return vec4f(0, 1, 0, 0); }
  if (near >= 1) { return sea_map1(p, 0, SEA_NEAR, dx, dy); } let c = sea_map1(p, 1, SEA_FAR, dx, dy); if (near <= 0) { return c; } return mix(c, sea_map1(p, 0, SEA_NEAR, dx, dy), near);
}

struct SeaIn { @builtin(position) pix: vec4f, @location(0) rel: vec3f }
/** Rings around the viewer, no buffers: 32 sides, 8 rings. */
@vertex fn sea_vs(@builtin(vertex_index) i: u32) -> SeaIn {
  var R = array<f32, 9>(0, 7, 35, 160, 700, 2800, 11000, 40000, 160000); var C = array<vec2u, 6>(vec2u(0, 0), vec2u(1, 0), vec2u(1, 1), vec2u(0, 0), vec2u(1, 1), vec2u(0, 1));
  let q = i / 6u; let k = C[i % 6u]; let r = R[q / 32u + k.x]; let a = f32(q % 32u + k.y) * .19634954; var o: SeaIn; o.rel = vec3f(cos(a) * r, sin(a) * r, -V.cam.z); o.pix = V.viewProj * vec4f(o.rel, 1); return o;
}

/** Slope of the waves (xy) and mean square slope of those that are too small for the pixel (z). One size: two trains that run through each other. length = metres of the longest wave, tile = metres until it repeats, speed of the train, rms slope. */
fn sea_train(p: vec2f, tile: f32, turn: vec2f, speed: f32, rms: f32, f: MoorFoot) -> vec3f {
  let wave = tile * .0714; let lost = f.size / wave; if (lost > 3.5) { return vec3f(0, 0, rms * rms); }
  let M = mat2x2f(turn.x, turn.y, -turn.y, turn.x) * (1 / tile); let t = F.time * speed / tile; let u = M * p; let dx = M * f.dx; let dy = M * f.dy; let a = textureSampleGrad(noiseTex, linearRepeat, u + vec2f(.94, .34) * t, 4, dx, dy).xy; let b = textureSampleGrad(noiseTex, linearRepeat, u * 1.17 + vec2f(.62, -.78) * t + .37, 4, dx * 1.17, dy * 1.17).zw;
  let g = (a + b - 1) * (rms * 10.0); let keep = exp(-lost * lost * .9); return vec3f(turn.x * g.x + turn.y * g.y, -turn.y * g.x + turn.x * g.y, rms * rms * (1 - keep));
}

/** Waves that are too small for the pixel still flash one by one under a low sun. Their slope, across and along the path of light, rms 1: a noise that lies still on the water, but always in waves about 11 * size pixels wide and 3 * size high. So its scale
    goes up in powers of two with the distance, and two steps are mixed in each direction. q = metres across and along the direction of the sun, foot = metres per pixel there (without the lower limit of moor_foot, or it would flicker far away), drift = tiles per second */
fn sea_flashes(q: vec2f, foot: vec2f, size: f32, drift: f32) -> vec2f {
  let e = log2(foot * vec2f(154, 45) * size); let i = floor(e); let w = e - i; let t = F.time * drift; var s = vec2f(0);
  for (var j = 0; j < 4; j++) {
    let o = vec2f(f32(j & 1), f32(j >> 1u)); let k = exp2(i + o); let m = mix(1 - w, w, o); let u = q / k; let dx = vec2f(foot.x / k.x, 0); let dy = vec2f(0, foot.y / k.y);
    s += (textureSampleGrad(noiseTex, linearRepeat, u + vec2f(.31, .95) * t, 4, dx, dy).xy + textureSampleGrad(noiseTex, linearRepeat, u * vec2f(1.17, 1.09) + vec2f(.55, -.80) * t + .37, 4, dx, dy).zw - 1) * (m.x * m.y);
  }
  return s * (12 / sqrt((sq(w.x) + sq(1 - w.x)) * (sq(w.y) + sq(1 - w.y))));
}

/** What the water mirrors in the direction r from the place p: the sky, and in front of it the dark land of the shore. */
fn sea_mirror(p: vec2f, r: vec3f, soft: f32, plate: vec3f) -> vec3f {
  var c = sky_color(r); let flat_ = normalize(r.xy + vec2f(1e-5, 0)); let rise = r.z / max(length(r.xy), 1e-3); var cover = 0.0; var at = 14.0;
  for (var i = 0; i < 5; i++) { let q = sea_map(p + flat_ * at, vec2f(at * .22, 0), vec2f(0, at * .22)); let h = q.w * q.w * 400; cover = max(cover, smoothstep(-.20 - soft, .12 + soft, h / at - rise) * smoothstep(.0, .12, q.w)); at *= 2.6; }
  let warm = E_sun() * max(-dot(flat_, F.sunDir.xy), 0.0) * .030; return mix(c, plate * vec3f(.060, .056, .036) + warm * vec3f(1, .8, .4), cover * .92);
}
fn E_sun() -> vec3f { return F.sunColor * F.sun; }

fn sea_plate() -> vec3f { let w = evening(); return (A.up.rgb * (closed_gain() * (1 - w)) + A.lateUp.rgb * w) * F.sky; }

fn sea_color(rel: vec3f, pix: vec2f) -> vec4f {
  let p = rel.xy + V.cam.xy; const up = vec3f(0, 0, 1); let f = moor_foot(rel, up); let len = length(rel); let v = -rel / len; let m = sea_map(p, f.dx, f.dy); let shore = (m.x - .5) * 48; let deep = m.y * m.y * 36; let shelter = m.z;
  // gusts: long patches of rough and of smooth water
  let gust = moor_noise(p + vec2f(1.9, .7) * F.time, 3, 1370, vec2f(.94, .34), f); let gust2 = moor_noise(p + vec2f(1.4, 1.1) * F.time, 3, 5200, vec2f(.34, -.94), f); let wind = clamp(.86 + .26 * gust.y + .30 * gust2.y + .10 * gust.x, .25, 1.6) * mix(1.0, .20, shelter) * smoothstep(-.2, 2.2, deep + .6); let swell = mix(1.0, .10, shelter) * smoothstep(.2, 6.0, deep);
  var w = sea_train(p, 2.3, vec2f(.96, .28), .45, .072 * wind, f) + sea_train(p, 7.9, vec2f(.8, -.6), .85, .070 * wind, f) + sea_train(p, 27, vec2f(.95, .31), 1.7, .058 * wind, f) + sea_train(p, 103, vec2f(.89, -.45), 3.2, .042 * swell, f) + sea_train(p, 390, vec2f(.98, .20), 6.0, .024 * swell, f);
  if (F.rain > 0 && len < 26) { let near = 1 - smoothstep(12., 26., len); let k = rain_rings(p - 64 * floor(p / 64), f.dx, f.dy, F.time, F.rain); w += vec3f(k.xy * near * .8, k.z * near * .7); } w.z += .0004 + .004 * F.rain * smoothstep(12., 40., len);
  var n = normalize(vec3f(-w.xy, 1)); let back = dot(n, v); if (back < .02) { n = normalize(n + v * (.02 - back)); } let NoV = max(dot(n, v), .02); let alpha2 = clamp(2 * w.z, .00025, .2); let sigma = sqrt(w.z);

  // light on the place
  let fine = moor_fine(p); let l = moor_map(p, MOOR_LIGHT, fine, f); let sun = moor_sun(l); let plate = sea_plate();
  // mirror image; waves that are too small lift the mean direction and take some of the glancing reflection away
  var r = reflect(-v, n); r.z = abs(r.z) + sigma * .55 + .004; r = normalize(r); let a2 = sqrt(alpha2); let fres = .02 + .98 * pow(1 - NoV, 5.0) / (1 + 14 * a2 * sqrt(a2) * 2.2); var c = sea_mirror(p, r, sigma * .8 + .02, plate) * fres;
  // the road of light under the sun: every flash is a piece of water that happens to lie right for it (want = that slope). Four fifths of the lost slopes are flashes that can be seen, small ones on longer swell, the rest is the softness of a flash.
  // Their brightness is not that of the real sun (hundreds of times white, a solid pillar) but a few times white, so that the gaps between them stay water
  if (sun > 0 && F.sun > 0) {
    let h = normalize(F.sunDir + v); let want = -h.xy / h.z - w.xy; let spread = max(w.z, .0014); let out = dot(want, want) / spread;
    if (out < 22) {
      let to = normalize(F.sunDir.xy); let side = vec2f(to.y, -to.x); let q = vec2f(dot(p, side), dot(p, to)); let px = 2 * V.tanX / V.size.x * len; let foot = vec2f(px, px / max(v.z, .0004));
      let g = (sea_flashes(q, foot, 1.0, .045) * .78 + sea_flashes(q, foot, 4.6, .021) * .62) * sqrt(spread * .80); let rest = spread * .40; let d = want - (side * g.x + to * g.y);
      c += E_sun() * (sun * fresnel1(.02, sat(dot(v, h))) * 4.5 * clamp(sqrt(.0045 / rest), .8, 2.5) / sq(1 + dot(d, d) / rest) * smoothstep(22., 14., out));
    }
  }
  // body: dark blue-grey where it is deep, greener and brown with peat near the shore; the ground shines through where it is shallow
  let path = 1 / max(sqrt(1 - (1 - v.z * v.z) / 1.78), .2); let through = exp(-.62 * max(deep, 0.0) * (1 + path) * .5) * (1 - fres); let near = exp(-deep * .16); let E = plate * mix(.5, 1.0, l.x) + E_sun() * (sun * max(F.sunDir.z, .05) * .55 / PI);
  let body = mix(vec3f(.0085, .0200, .0250), vec3f(.0170, .0270, .0185), near); let lit = E * body * (1 + 2.2 * max(dot(w.xy, -F.sunDir.xy), 0.0) * F.sun); c += lit * (1 - fres) * (1 - through);
  // foam: a seam that breathes with the swell, broken bands outside of it, a few white caps on the open sea
  let open_ = 1 - shelter; let lace = moor_noise(p + vec2f(.12, .05) * F.time + w.xy * 1.5, 2, 5.3, vec2f(.8, .6), f); let slow = moor_noise(p, 3, 61, vec2f(.6, .8), f); let breath = sin(F.time * .62 + slow.y * 1.9) * .9 * open_ + sin(F.time * .37 + slow.x * 2.1) * .5 * open_; let e = shore + breath + slow.z * .5; let web = lace.x * .55 + lace.w * .35 + slow.w * .25;
  var foam = (1 - smoothstep(.0, mix(.9, 4.6, open_), -e)) * smoothstep(-1.2, .6, web + .6 * open_) * mix(.30, 1.0, open_); let bar = exp(-sq((-e - 7.5 - slow.y * 2.2 + 2.5 * sin(F.time * .23 + slow.x)) / 2.1)); foam = max(foam, bar * smoothstep(.35, 1.4, web + .2) * .75 * open_);
  let cap = smoothstep(2.35, 3.3, gust.x * .55 + slow.x * .9 + lace.y * .8 + wind) * smoothstep(8., 20., deep); foam = max(foam, cap * .7 * open_); foam *= 1 - smoothstep(-.2, 2.0, shore) * .5;
  if (foam > .002) { let white = (plate * (.4 + .6 * l.x) + E_sun() * (sun * (max(dot(n, F.sunDir), 0.0) + .12) / PI)) * .62; let k = sat(foam) * mix(1.0, .8, smoothstep(300., 2000., len)); return vec4f(mix(c, white, k), through * (1 - k)); }
  return vec4f(c, through);
}
@fragment fn sea_fs(i: SeaIn) -> @location(0) vec4f { let c = sea_color(i.rel, i.pix.xy); return vec4f(far_air(c.rgb, i.rel), c.a); }

/** Mirror and cube: sky, body and the light of the sun, without waves. */
@fragment fn sea_far(i: SeaIn) -> @location(0) vec4f {
  if (V.kind == 1 && dot(V.mirrorClip.xyz, i.rel + V.cam) + V.mirrorClip.w < 0) { discard; } let v = -normalize(i.rel); let fres = .02 + .60 * pow(1 - max(v.z, .02), 5.0); let r = normalize(vec3f(-v.xy, max(v.z, .02) + .06)); let h = normalize(F.sunDir + v);
  var c = sky_color(r) * fres + sea_plate() * vec3f(.0085, .0200, .0250) * (1 - fres); if (F.sun > 0) { c += E_sun() * (fresnel1(.02, sat(dot(v, h))) * min(ggx(max(h.z, 0.0), max(F.sunDir.z, .02), max(v.z, .02), .48), 30.0) * max(F.sunDir.z, .02) * (1 - .55 * evening())); } return vec4f(far_air(c, i.rel), 0);
}
