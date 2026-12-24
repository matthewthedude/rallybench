// The land beyond the ground of the stage: one mesh to the horizon, its colours from moor.wgsl, light and shadow from maps (pipeline/bealach/make_hills.py), and the trees that stand too far away for the plants of the stage.
// Comes after SHARED and moor.wgsl. Colours are written without the film's fog, that is a pass of its own; only the air beyond 900 m is mixed in here (far_air).

struct HillParams { at: vec4f /* corner x, y, metres per cell, free */, z: vec4f /* lowest height, metres per step, free */ }
@group(2) @binding(0) var<uniform> H: HillParams;
@group(2) @binding(1) var moorMaps: texture_2d_array<f32>;
@group(2) @binding(2) var noiseTex: texture_2d_array<f32>;
@group(2) @binding(3) var<storage, read> hillTrees: array<vec4u>;

// ---------------------------------------------------------------- light
/** Light of the sky and of the land around: like ambient_eval() on open land, dimmed by the hills that stand before the sky. leafy = share of upright blades that catch the low sun even where the ground lies flat */
fn hill_light(albedo: vec3f, n: vec3f, geo: vec3f, open: f32, sun: f32, leafy: f32) -> vec3f {
  let w = evening(); let up = .5 + .5 * n.z; let plate = (A.up.rgb * (closed_gain() * (1 - w)) + A.lateUp.rgb * w) * F.sky; let toSun = max(dot(n, F.sunDir), 0.0); let glow = sun_tint() * (haze() * .174 * toSun * open * open * sqrt(open)) * F.sky;
  let E = F.sunColor * (F.sun * sun / PI); let lit = max(dot(n, F.sunDir), 0.0) * smoothstep(-.06, .10, dot(geo, F.sunDir) + .04); let low = max(F.sunDir.z, 0.0);
  let side = plate * w * .35 * max(dot(n.xy, F.sunDir.xy), 0.0) * open; let bounce = (plate * open + E * low * 1.4) * (.11 * (1 - up)) * vec3f(1.12, 1, .78);
  return albedo * (plate * (open * up) + glow + side + bounce + E * (lit * (1 - .4 * leafy) + leafy * .30));
}

// ---------------------------------------------------------------- land
struct HillIn { @builtin(position) pix: vec4f, @location(0) rel: vec3f }
@vertex fn hills_vs(@location(0) v: vec4u) -> HillIn {
  var o: HillIn; o.rel = vec3f((H.at.xy - V.cam.xy) + vec2f(v.xy) * H.at.z, (H.z.x - V.cam.z) + f32(v.z) * H.z.y); o.pix = V.viewProj * vec4f(o.rel, 1); return o;
}
/** Colour of a wood as it is seen from above and from afar: dark spruce and pine, birches in their last gold. */
fn hill_canopy(p: vec2f, n: vec3f, f: MoorFoot) -> vec4f {
  let a = moor_noise(p, 2, 47, vec2f(.6, .8), f); let b = moor_noise(p, 3, 410, vec2f(.96, .28), f); let c = moor_noise(p, 2, 21, vec2f(.8, -.6), f); let gold = smoothstep(.35, .75, .34 + .20 * b.w + .16 * b.z + .14 * a.y);
  return vec4f(mix(vec3f(.0195, .0275, .0125), vec3f(.082, .072, .020), gold) * (1 + .28 * a.x), sat(.70 + .28 * c.x + .10 * a.z));
}
struct HillLook { color: vec3f, normal: vec3f }
fn hill_shade(rel: vec3f, cheap: bool) -> vec3f {
  let p = rel + V.cam; let fine = moor_fine(p.xy); var up = vec3f(0, 0, 1); let f0 = moor_foot(rel, normalize(vec3f(-rel.xy * (.35 / max(length(rel.xy), 1)), 1)));
  let h = moor_map(p.xy, MOOR_SHAPE, fine, f0); let g2 = h.xy * 2 - 1; let geo = vec3f(g2, sqrt(max(1 - dot(g2, g2), .02))); let f = moor_foot(rel, geo); let g = moor_map(p.xy, MOOR_GROUND, fine, f); let l = moor_map(p.xy, MOOR_LIGHT, fine, f); let sun = moor_sun(l);
  // mirror and cube, and all that lies behind 3 km of haze: only cover and shape, no noise
  let plain = select(smoothstep(3000., 3800., length(rel)), 1.0, cheap); var simple = vec3f(0);
  if (plain > 0) { let c = mix(mix(mix(vec3f(.158, .123, .066), vec3f(.080, .054, .040), g.x), vec3f(.085, .098, .030), g.w), vec3f(.150, .120, .096), g.z); simple = hill_light(mix(c, vec3f(.028, .034, .014), l.w * .85), geo, geo, l.x, sun, .3); if (plain >= 1) { return simple; } }
  let wood = smoothstep(.12, .55, l.w); var m = Moor(vec3f(0), .9, vec2f(0), 1.0, 0.0, geo, 0.0); if (wood < 1) { m = moor_mix(p, geo, g, h, f); } var n = normalize(geo - vec3f(m.slope, 0)); var c = m.color; var ao = m.ao; var leafy = .55 * (1 - m.rock);
  // under the trees: brown needles and shade; where no trees are drawn any more, the wood itself
  if (l.w > .02) {
    let d = length(rel); let k = hill_canopy(p.xy, geo, f); let far = smoothstep(1500., 2300., d); let floor_ = mix(vec3f(.046, .036, .017), k.rgb * 1.2, .35 + .4 * far); let t = moor_noise(p.xy, 4, 74, vec2f(.6, .8), f);
    c = mix(c, floor_, wood); ao = mix(ao, mix(.62, k.a, far), wood); n = normalize(mix(n, geo - vec3f(t.xy * .32, 0), wood)); leafy = mix(leafy, .5, wood);
  }
  var o = hill_light(c, n, geo, l.x, sun, leafy) * ao;
  // wet rock and pools throw the sky back
  if (m.rough < .72) { let v = -normalize(rel); let NoV = max(dot(n, v), .05); let e = env_brdf(m.rough, NoV); o += sky_color(normalize(reflect(-v, n) + vec3f(0, 0, .15))) * ((.034 * e.x + e.y) * l.x * smoothstep(.72, .5, m.rough) * .8); }
  return mix(o, simple, plain);
}
@fragment fn hills_fs(i: HillIn) -> @location(0) vec4f { return vec4f(far_air(hill_shade(i.rel, false), i.rel), 1); }
/** Mirror and cube. */
@fragment fn hills_far(i: HillIn) -> @location(0) vec4f { if (V.kind == 1 && dot(V.mirrorClip.xyz, i.rel + V.cam) + V.mirrorClip.w < 0) { discard; } return vec4f(far_air(hill_shade(i.rel, true), i.rel), 1); }

// ---------------------------------------------------------------- trees
struct TreeIn { @builtin(position) pix: vec4f, @location(0) rel: vec3f, @location(1) color: vec3f, @location(2) @interpolate(flat) fade: f32 }
const TREES_FROM = 296.0;            // the plants of the stage end at 320 m
fn tree_vertex(at: vec3f, paint: vec4f, id: u32) -> TreeIn {
  let t = hillTrees[id]; let foot = bitcast<vec3f>(t.xyz); let tall = f32(t.w & 255u) * .1; let a = f32((t.w >> 8u) & 255u) * .0245437; let tone = f32((t.w >> 16u) & 255u) / 255; let beside = (t.w >> 24u) == 1u; var o: TreeIn; let c = cos(a); let s = sin(a);
  let q = vec3f(at.x * c - at.y * s, at.x * s + at.y * c, at.z); let base = foot - V.cam; let away = length(base); o.fade = 1; if (beside) { o.fade = smoothstep(TREES_FROM, TREES_FROM + 22, away); }
  // the wind: tops move a little, slower than those of small trees
  let bend = q.z * q.z * .006 * tall * sin(F.time * 1.1 + foot.x * .07 + foot.y * .05); o.rel = base + q * tall + vec3f(bend * .9, bend * .4, 0); o.pix = V.viewProj * vec4f(o.rel, 1); if (o.fade <= 0) { o.pix = vec4f(0, 0, -1, 1); }
  let r = max(length(q.xy), .02); let n = normalize(vec3f(q.xy / r * min(r * 14, 1.0), (q.z - .42) * 1.25 + .15)); let fine = moor_fine(foot.xy); let m = select(MOOR_FAR, MOOR_NEAR, fine > .5); let l = textureSampleLevel(moorMaps, linearClamp, (foot.xy - m.xy) / m.z, select(MOOR_LIGHT + 1, MOOR_LIGHT, fine > .5), 0.0);
  let sun = moor_sun(l); let leaf = paint.rgb * paint.rgb * (.72 + .56 * tone) * shot_tone(.4); let dark = paint.a * mix(1.0, .55 + .45 * q.z, sat(l.w * 1.4)); o.color = hill_light(leaf, n, n, mix(l.x, 1.0, .2 * q.z), sun * mix(1.0, sat(q.z * 1.7 - .25), sat(l.w * 1.3)), .35) * dark; return o;
}
@vertex fn trees_vs(@location(0) at: vec3f, @location(1) paint: vec4f, @builtin(instance_index) id: u32) -> TreeIn { return tree_vertex(at, paint, id); }
@fragment fn trees_fs(i: TreeIn) -> @location(0) vec4f {
  if (i.fade < 1 && i.fade < fract(52.9829189 * fract(dot(floor(i.pix.xy) + 5.588238 * f32(F.frame & 63u), vec2f(.06711056, .00583715))))) { discard; }
  // lumps of leaves: light and dark by the angle of the little faces
  let n = normalize(cross(dpdx(i.rel), dpdy(i.rel))); let len = length(i.rel); var k = .82 + .30 * abs(n.z) + .14 * n.x * F.sunDir.x;
  // close by: tufts of 40 cm with light and dark, and gaps where a face is seen from the side, so that the outline is ragged; gone where a tuft is smaller than a pixel. Not on the brown stems
  let tuft = 1 - smoothstep(.12, .34, 2 * V.tanX / V.size.x * len);
  if (tuft > 0 && i.color.r < i.color.g * 1.2) { let r = fract(sin(dot(floor((i.rel + V.cam) * 2.5), vec3f(12.9898, 78.233, 37.719))) * 43758.547); if (r < (.72 - 1.35 * abs(dot(n, i.rel)) / len) * tuft) { discard; } k *= 1 + (r - .5) * .55 * tuft; }
  return vec4f(far_air(i.color * k, i.rel), 1);
}
@fragment fn trees_far(i: TreeIn) -> @location(0) vec4f { if (V.kind == 1 && dot(V.mirrorClip.xyz, i.rel + V.cam) + V.mirrorClip.w < 0) { discard; } return vec4f(far_air(i.color, i.rel), 1); }
