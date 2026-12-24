// The underbody (set `floor`). Its light maps are baked without a ground, for the car can jump, lie on its side or on its roof. What the road sends up is worked out here, from where it is now: bright beside the car, dark below it (src/render/below.ts). Needs car.wgsl in front of it.
struct FloorOut { @builtin(position) pos: vec4f, @location(0) p: vec3f, @location(1) normal: vec3f, @location(2) tangent: vec4f, @location(3) uv: vec2f, @location(4) @interpolate(flat) id: u32, @location(5) rel: vec3f, @location(6) low0: vec4f, @location(7) low1: vec4f }   // low: share of their light that the lowest eight lobes still have for this point

/** Two rays stand for each of the lowest lobes: sine and cosine of their elevation, weight. below.ts has the same numbers. */
const FLOOR_RAYS = array<vec3f, 2>(vec3f(-.809, .588, .73), vec3f(-.358, .934, .27));
const FLOOR_HALF = vec2f(.85, 1.92);                                        // the car seen from the road: a plate of this half size
const FLOOR_UP = .21;                                                       // and at this height in car space

/** One edge of a polygon of light (Lambert), a and b = unit vectors to its ends. The fraction stands for angle / sine. */
fn floor_edge(a: vec3f, b: vec3f, n: vec3f) -> f32 { let x = dot(a, b); let y = abs(x); let k = (5.42031 + (3.12829 + .0902326 * y) * y) / (3.45068 + (4.18814 + y) * y); return dot(cross(a, b), n) * select(PI * inverseSqrt(max(1 - x * x, 1e-6)) - k, k, x > 0); }
/** From a corner of the plate to the place q on the road, never below the road. */
fn floor_corner(x: f32, y: f32, q: vec3f, n: vec3f) -> vec3f { let v = vec3f(x * FLOOR_HALF.x, y * FLOOR_HALF.y, FLOOR_UP) - q; return normalize(v + n * max(.004 - dot(v, n), 0)); }
/** Share of its light that the road has where the ray from p in the direction l meets it; 1 where the ray goes to the sky. */
fn floor_road(p: vec3f, l: vec3f) -> f32 {
  let n = C.road.xyz; let down = -dot(l, n); if (down < .004) { return 1; } let q = p + l * (max(dot(n, p) + C.road.w, .015) / down);
  let a = floor_corner(-1, -1, q, n); let b = floor_corner(1, -1, q, n); let c = floor_corner(1, 1, q, n); let d = floor_corner(-1, 1, q, n); return 1 - .97 * sat(abs(floor_edge(a, b, n) + floor_edge(b, c, n) + floor_edge(c, d, n) + floor_edge(d, a, n)) * .15915494);
}
@vertex fn floor_vertex(v: CarIn) -> FloorOut {
  let N = nodes[v.id & 255u]; var o: FloorOut; o.p = apply(N, N.lo.xyz + N.size.xyz * v.pos.xyz); o.normal = turn(N, oct_decode(v.nrm)); o.tangent = vec4f(turn(N, oct_decode(v.tan.xy)), sign(v.tan.z)); o.uv = v.uv; o.id = v.id; o.rel = to_world(o.p - C.cam); if (V.kind >= 1) { o.rel = to_world(o.p) + (F.carPos - V.cam); } o.pos = V.viewProj * vec4f(o.rel, 1);
  let lit = 1 - v.pos.w;                                                      // second side behind the open nose: the engine bay stands above it
  for (var k = 0u; k < 8u; k++) {
    let l = lobes[24u + k].xyz; let s = l.xy / max(length(l.xy), 1e-4); var w = 0.0; for (var j = 0u; j < 2u; j++) { let r = FLOOR_RAYS[j]; w += r.z * floor_road(o.p, vec3f(s * r.y, r.x)); } w *= lit;
    if (k < 4u) { o.low0[k] = w * C.low0[k]; } else { o.low1[k - 4u] = w * C.low1[k - 4u]; }
  }
  return o;
}

/** As lobe_light(), but the lowest lobes bring the whole lower half of the world, less what the road has lost under the car. */
fn floor_light(i: FloorOut, n: vec3f, g: vec3f, v: vec3f, rough: f32, NoV: f32) -> Lit {
  var o: Lit; let a2 = min(rough * rough * rough * rough + .035, 1.0); var D = vec3f(0); var W = 0.0; var low = array<vec3f, 8>(i.low0.xyz, vec3f(i.low0.w, i.low1.xy), vec3f(i.low1.zw, 1), vec3f(1), vec3f(1), vec3f(1), vec3f(1), vec3f(1));
  for (var k = 0u; k < 8u; k++) {
    let q = textureSample(tPrt, linearClamp, i.uv, k).rgb; let q2 = q * q * low[k];
    for (var c = 0u; c < 3u; c++) {
      let j = k * 3u + c; let T = q2[c] * U.prt[j >> 2u][j & 3u]; let L = lobes[j]; let l = lobes[24u + j].xyz; let e = L.rgb * T; o.diffuse += e; let w = L.w * T; D += l * w; W += w; o.open += T;
      let NoL = max(dot(n, l), .08); let h = normalize(l + v); let NoH = sat(dot(n, h)); let d = (NoH * a2 - NoH) * NoH + 1; let G = .5 / (NoL * sqrt(NoV * NoV * (1 - a2) + a2) + NoV * sqrt(NoL * NoL * (1 - a2) + a2)); let m = 1 - sat(dot(v, h)); let m2 = m * m; o.spec += e * (a2 / (d * d) * G) * (1 + (24.0 * m2 * m2 * m));
    }
  }
  let len = length(D); let f = len / max(W, 1e-6); if (len > 1e-7) { let d = D / len; o.diffuse *= max((1 - f) + f * max(dot(n, d), 0), .05) / max((1 - f) + f * max(dot(g, d), 0), .15); } return o;
}
fn shade_floor(i: FloorOut) -> vec4f {
  var q: CarOut; q.pos = i.pos; q.p = i.p; q.normal = i.normal; q.tangent = i.tangent; q.uv = i.uv; q.id = i.id; q.rel = i.rel; let m = material(q); let v = normalize(to_car(-i.rel)); var n = m.n; if (dot(n, v) < .02) { n = normalize(n + v * (.02 - dot(n, v)) * 1.02); }
  let NoV = max(dot(n, v), .02); let F0 = mix(vec3f(.04), m.base, m.metal); let body = m.base * (1 - m.metal); let L = floor_light(i, n, m.g, v, m.rough, NoV); let r = reflect(-v, n); let hor = sat(1 + 1.2 * dot(r, m.g)); let eb = env_brdf(m.rough, NoV); let F1 = F0 * eb.x + eb.y;
  // wide reflections of rough metal come from the lobes, which know what is hidden from this point; sharp ones from the picture of the surroundings, as dark as the road is where they meet it
  let mirror = outside_mirror(r, m.rough) * (m.cavity * hor * hor * sat(L.open * 1.15 + .05) * floor_road(i.p, r)); let wide = smoothstep(.28, .5, m.rough) * .65; var c = body * L.diffuse * mix(1, m.cavity, .6) + mix(mirror * F1, L.spec * F0 * mix(1, m.cavity, .8) + mirror * F1 * .35, wide);
  if (C.sun > 0) {
    let l = C.sunDir; let NoL = dot(n, l); if (NoL > 0 && dot(m.g, l) > -.05) { let sh = own_shadow(i.p, m.g, i.pos.xy); if (sh > .002) { let h = normalize(l + v); c += C.sunColor * (C.sun * sh * NoL * sun_visible(i.rel, vec3f(0), i.pos.xy)) * (body / PI + fresnel(F0, sat(dot(v, h))) * ggx(sat(dot(n, h)), NoL, NoV, max(m.rough, .09))); } }
  }
  c += m.cavity * (body * beside_other(i.rel, to_world(n)) + beside_flame_car(i.p, n, v, body, F0, m.rough)); if (faded(i.pos.xy)) { discard; } return vec4f(c, select(.5, .875, C.rival > 0));
}
@fragment fn car_floor(i: FloorOut) -> @location(0) vec4f { return shade_floor(i); }
