// Open Highland ground: deer grass, heather, bog, bracken, sandstone, scree and the green near the shore, by place, slope and height. One law for the land beside the road and for the hills behind it, so that there is no seam between them.
//
// INTERFACE
//   moor_ground(p, n, dist) -> vec4f     linear albedo (rgb) and roughness (a) of the ground at the place p (world, metres), n = its normal (unit, world), dist = metres to the viewer. No derivatives inside, may be called in any branch.
//   moor_look(p, n, dist)   -> Moor      the same with a bump: .slope = world slope of the small forms (add to the normal: normalize(n - vec3f(slope, 0))), .ao = light that is lost between tussocks and stones
//   far_air(c, rel)         -> vec3f     the air beyond the first 900 m (the fog of the film ends there): for things that are drawn out to the horizon
// The mirror images behind the two planes are part of the maps up to 360 m behind them: give the real place, do not fold it.
//
// THE FILE THAT INCLUDES IT DECLARES (any group and binding):
//   var moorMaps: texture_2d_array<f32>;   public/assets/bealach/hills_maps.avif: moorMaps(R, loader) in src/render/hills.ts, loaded once for all parts
//   var noiseTex: texture_2d_array<f32>;   tex/noise.avif, the same as in ground.ts
// Needs frame.wgsl and ambient.wgsl (F, V, linearClamp, linearRepeat, sky_color) in front of it.

const MOOR_NEAR = vec3f(-2700, -1748, 4096);       // corner and side of the fine maps (2 m texels) and of the coarse ones (8 m); MAPS in make_hills.py
const MOOR_FAR = vec3f(-12000, -7000, 16384);
const MOOR_GROUND = 0; const MOOR_SHAPE = 2; const MOOR_LIGHT = 4;      // layers: heather, bog, rock, green | normal x, y, scree and gravel, bracken | open sky, first sun, second sun, trees; + 1 = the coarse one
const MOOR_WALL = 6;                                                    // no map: 40 m of sandstone wall that repeat (rockface.py). slope along the wall and upwards (.5 + s / 5), colour (.5 = mean), light in the corners

/** What one pixel covers on the ground: steps to its neighbours, the longer one of them, and how much higher they are. */
struct MoorFoot { dx: vec2f, dy: vec2f, size: f32, dz: vec2f }
fn moor_foot(rel: vec3f, n: vec3f) -> MoorFoot {
  let t = max(dot(rel, V.forward), .1); let l = normalize(rel); let c = min(dot(l, n), -.035); let a = V.right * (2 * V.tanX / V.size.x * t); let b = V.up * (2 * V.tanY / V.size.y * t);
  let x = a - l * (dot(a, n) / c); let y = b - l * (dot(b, n) / c); return MoorFoot(x.xy, y.xy, max(length(x), length(y)), vec2f(x.z, y.z));
}
/** Which of the two suns shines: share of it at a place. l = open sky, first sun, second sun */
fn moor_sun(l: vec4f) -> f32 { return select(l.y, l.z, F.sunDir.x < -.8); }
fn moor_fine(p: vec2f) -> f32 { let q = abs((p - MOOR_NEAR.xy) / MOOR_NEAR.z - .5) * 2; return 1 - smoothstep(.93, .99, max(q.x, q.y)); }
fn moor_map1(p: vec2f, layer: i32, m: vec3f, f: MoorFoot) -> vec4f { return textureSampleGrad(moorMaps, linearClamp, (p - m.xy) / m.z, layer, f.dx / m.z, f.dy / m.z); }
/** One of the three kinds of maps at a place. fine = moor_fine(p) */
fn moor_map(p: vec2f, kind: i32, fine: f32, f: MoorFoot) -> vec4f {
  if (fine >= 1) { return moor_map1(p, kind, MOOR_NEAR, f); } let c = moor_map1(p, kind + 1, MOOR_FAR, f); if (fine <= 0) { return c; } return mix(c, moor_map1(p, kind, MOOR_NEAR, f), fine);
}
/** Noise with the mean 0 and a spread of about 1. turn: cosine and sine, tile: metres until it repeats. */
fn moor_noise(p: vec2f, layer: i32, tile: f32, turn: vec2f, f: MoorFoot) -> vec4f { let M = mat2x2f(turn.x, turn.y, -turn.y, turn.x) * (1 / tile); return (textureSampleGrad(noiseTex, linearRepeat, M * p, layer, M * f.dx, M * f.dy) - .5) * 13.5; }

/** Bedded sandstone on a steep place, height h. The picture hangs level and runs along the axis of the world that the wall follows; around a corner one goes over into the other. n = the wall without its small forms, tile = metres until it repeats
    -> slope of the stone as a vector of the world (its part along n does not count), colour, light */
struct MoorWall { slope: vec3f, tone: f32, light: f32 }
fn moor_wall1(way: vec3f, p: vec3f, h: f32, tile: f32, f: MoorFoot) -> MoorWall {
  let v = h / tile; let t = textureSampleGrad(moorMaps, linearRepeat, vec2f(dot(p, way) / tile + .433 * floor(v), v), MOOR_WALL, vec2f(dot(f.dx, way.xy), f.dz.x) / tile, vec2f(dot(f.dy, way.xy), f.dz.y) / tile);       // (the next one above is shifted sideways: a level cut that reads as the joint between two beds)
  let g = (t.xy - .5) * 5; return MoorWall(way * g.x + vec3f(0, 0, g.y), t.z * 2, t.w);
}
fn moor_wall(p: vec3f, h: f32, n: vec3f, tile: f32, f: MoorFoot) -> MoorWall {
  let k = smoothstep(.42, .58, n.x * n.x / max(dot(n.xy, n.xy), 1e-6)); if (k <= 0) { return moor_wall1(vec3f(1, 0, 0), p, h, tile, f); } let b = moor_wall1(vec3f(0, 1, 0), p, h, tile, f); if (k >= 1) { return b; }
  let a = moor_wall1(vec3f(1, 0, 0), p, h, tile, f); return MoorWall(mix(a.slope, b.slope, k), mix(a.tone, b.tone, k), mix(a.light, b.light, k));
}

/** geo = the normal without the upright flutes of the mesh in high crags, crag = how much of them was taken out */
struct Moor { color: vec3f, rough: f32, slope: vec2f, ao: f32, rock: f32, geo: vec3f, crag: f32 }
fn moor_look(p: vec3f, n: vec3f, dist: f32) -> Moor {
  let f = moor_foot(p - V.cam, n); let fine = moor_fine(p.xy); let g = moor_map(p.xy, MOOR_GROUND, fine, f); let h = moor_map(p.xy, MOOR_SHAPE, fine, f); return moor_mix(p, n, g, h, f);
}
fn moor_ground(p: vec3f, n: vec3f, dist: f32) -> vec4f { let m = moor_look(p, n, dist); return vec4f(m.color * m.ao, m.rough); }

/** The mixture. g, h = the maps of the ground and of the shape at this place. */
fn moor_mix(p: vec3f, n: vec3f, g: vec4f, h: vec4f, f: MoorFoot) -> Moor {
  // forms of 200 m and 90 m, of 30 m and 13 m, of 4 m and 2 m, of 1 m and .3 m; what is smaller than a pixel fades out by itself
  let huge = moor_noise(p.xy, 3, 1730, vec2f(.8, .6), f); let big = moor_noise(p.xy, 3, 263, vec2f(.28, .96), f); let mid = moor_noise(p.xy, 3, 37, vec2f(.6, -.8), f); var small = vec4f(0); if (f.size < 1.2) { small = moor_noise(p.xy, 2, 9.3, vec2f(.96, .28), f); }
  let blur = .10 + .20 * smoothstep(.3, 4.0, f.size) + .12 * smoothstep(4.0, 30.0, f.size);          // edges get as soft as the small forms that are lost
  let steep = 1 - n.z; let level = 1 - smoothstep(.02, .10, steep);

  // deer grass: gold, bleached on the ridges, olive where it is damp
  var c = mix(vec3f(.172, .130, .062), vec3f(.222, .180, .104), sat(.35 + .30 * big.x + .22 * mid.x + .12 * small.y)); c = mix(c, vec3f(.118, .102, .036), sat(.28 + .34 * huge.y + .26 * big.y - .15 * mid.z)); var rough = .92; var bump = .85;
  // heather: dark brown, a breath of lilac, in patches with ragged edges
  let vh = g.x + .20 * big.z + .15 * mid.y + .13 * mid.x + .10 * small.x; let heather = smoothstep(.5 - blur, .5 + blur, vh); c = mix(c, mix(vec3f(.074, .048, .036), vec3f(.104, .068, .060), sat(.35 + .30 * mid.w + .2 * small.z)), heather * .92); bump = mix(bump, 1.15, heather);
  // bracken: rust
  let vb = h.w + .16 * big.w + .14 * mid.z + .10 * small.z; let fern = smoothstep(.52 - blur, .52 + blur, vb); c = mix(c, mix(vec3f(.150, .072, .021), vec3f(.200, .112, .036), sat(.4 + .3 * mid.x + .25 * small.x)), fern * .9);
  // bog: ochre and red moss, black peat between it, water in the hollows
  let vw = g.y + .15 * big.y + .14 * mid.z; let wet = smoothstep(.5 - blur, .5 + blur, vw); let hag = wet * smoothstep(.55 - blur, .75 + blur, .5 + .22 * mid.w - .18 * mid.x + .16 * small.y) * (.35 + .65 * level); c = mix(c, mix(vec3f(.124, .092, .030), vec3f(.088, .080, .026), sat(.5 + .3 * mid.y)), wet * .75); c = mix(c, vec3f(.024, .018, .013), hag * .85); rough = mix(rough, .42, hag); bump = mix(bump, .4, wet);
  // short green grass near the shore, on old fields and along the burns
  let vg = g.w + .10 * big.x + .12 * mid.x + .07 * small.y; let green = smoothstep(.45 - blur, .55 + blur, vg); c = mix(c, mix(vec3f(.074, .092, .025), vec3f(.112, .122, .038), sat(.45 + .28 * big.w + .25 * mid.y)), green * .88); bump = mix(bump, .45, green);
  // scree, gravel and the beds of the burns: pale lines and fans
  let vs = h.z + .12 * mid.y + .14 * small.w + .10 * mid.w; let scree = smoothstep(.5 - blur, .5 + blur, vs); let low = 1 - smoothstep(2.0, 6.0, p.z); c = mix(c, mix(vec3f(.158, .132, .112), vec3f(.215, .190, .155), low) * (1 + .16 * small.w + .10 * mid.x), scree * .9); rough = mix(rough, .85, scree); bump = mix(bump, .8, scree);

  // sandstone: level beds, broken faces and upright clefts from the picture of a wall; grey lichen on it, grass on the ledges. The beds follow the wall and not a fixed direction of the compass: noise that ran into the wall drew folds like those of a curtain on it
  let vr = g.z + .10 * mid.x + .12 * mid.w + .08 * small.x + .10 * smoothstep(.10, .45, steep); let rock = smoothstep(.46 - blur, .54 + blur, vr); var slope = vec2f(0); var ao = 1.0; var wall = n; var crag = 0.0;
  if (rock > .003) {
    let cliff = smoothstep(.14, .42, steep); let sea = 1 - smoothstep(.8, 2.6, p.z + .25 * mid.x); var tone = 1 + .16 * mid.w; var light = 1.0; var ledge = smoothstep(.5, 1.6, mid.y + .6 * small.x) * (1 - cliff);                  // beds show from about 35 degrees on: on gentler rock their lines would wriggle like contour lines
    if (cliff > .01) {
      // the mesh has upright flutes about 2 m wide in its crags, which look like cloth in low sun: the wall stays as steep as it is, but faces where the slope faces over 9 m. Not where a rock stands on its own and faces elsewhere
      let far = moor_map(p.xy, MOOR_SHAPE, moor_fine(p.xy), MoorFoot(vec2f(9, 0), vec2f(0, 9), 9, vec2f(0))).xy * 2 - 1; let to = n.xy / max(length(n.xy), 1e-3); let main = far / max(length(far), 1e-3); let k = .92 * smoothstep(.2, .6, dot(to, main)) * smoothstep(.2, .4, length(far)); wall = vec3f(normalize(mix(to, main, k)) * length(n.xy), n.z); crag = k * cliff;
      // from about 250 m on the beds of 1 to 3 m are lost: there the same picture is three times as large and shows the terraces of whole mountains
      let h = p.z + .9 * huge.x; let away = smoothstep(.16, .42, f.size); var w = MoorWall(vec3f(0), 1, 1); if (away < 1) { w = moor_wall(p, h, wall, 40, f); } if (away > 0) { let o = moor_wall(p, h, wall, 127, f); w = MoorWall(mix(w.slope, o.slope, away), mix(w.tone, o.tone, away), mix(w.light, o.light, away)); }
      var stone = normalize(wall - (w.slope - wall * dot(w.slope, wall))); ledge = max(ledge, smoothstep(.80, .94, stone.z) * smoothstep(.80, 1.0, w.tone) * cliff);
      // no ledge leans into the hill, and the grass on it stands upright and catches low sun: it is lit like something that leans out by 24 degrees
      let front = wall.xy / max(length(wall.xy), 1e-3); stone = normalize(stone + vec3f(front * max(.44 - dot(stone.xy, front), 0), 0)); slope += (n.xy - stone.xy * (n.z / max(stone.z, .12))) * (rock * cliff); tone = mix(tone, w.tone, cliff); light = mix(1, w.light, cliff);
    }
    var r = mix(vec3f(.128, .088, .066), vec3f(.196, .148, .116), sat(.45 + 2.1 * (tone - 1) + .10 * mid.x)); r = mix(r, vec3f(.196, .182, .158), sat(.25 + .30 * mid.w + .22 * big.z + .15 * small.z) * .7) * vec3f(1.28, 1.23, 1.05) * (.40 + .60 * light);                     // (as bright and as yellow as the stones that are built beside the road)
    r = mix(r, vec3f(.030, .026, .018), sea * .85); let k = rock * (1 - .85 * ledge * (1 - sea)); c = mix(c, r, k); rough = mix(rough, mix(.78, .5, sea), k); bump = mix(bump, 1.0, k) * (1 - .9 * cliff * rock); ao = mix(1, .3 + .7 * light, rock);            // sea: weed and black lichen between the tides. No tussocks on a wall, not on its ledges either: these forms are laid on from above and would run down it as upright stripes
  }
  // tussocks, hummocks and stones
  let s1 = moor_noise(p.xy, 4, 210, vec2f(.6, .8), f); let s2 = moor_noise(p.xy, 4, 31, vec2f(.96, -.28), f); slope += (s1.xy * .085 + s2.zw * .115) * bump; if (f.size < .8) { let s3 = moor_noise(p.xy, 4, 6.1, vec2f(.28, .96), f); slope += s3.xy * .16 * bump; }
  ao *= 1 - .22 * bump * sat(.35 - .30 * small.y - .28 * mid.x) * (1 - .5 * rock); return Moor(c, rough, slope, ao, rock, wall, crag);
}

/** The film's fog counts only the last 900 m of the way. Up to about 3 km it simply goes on here, so that a slope is never clearer than the trees before it. But in the evening this fog is brighter than the sky: islands on the horizon would be
    pale cut-outs. Out there the haze takes the colour of the sky low over the horizon, and what the fog pass will add later is taken off: they get paler and bluer with the distance and stay a little darker than the sky behind them. */
fn far_air(c: vec3f, rel: vec3f) -> vec3f {
  let len = length(rel); if (len < 900) { return c; } let dir = rel / len; let f = fog_between(V.cam, V.cam + rel); let far = smoothstep(2800., 6800., len); let above = evening() * smoothstep(.01, .13, dir.z); var on = c;       // above: 1 where one looks up at a mountain in the evening. Behind it stand the dark clouds, not the bright strip over the horizon
  if (far < 1) {
    // the first metres of the way, which the film's fog leaves out here, run through the ground mist round the eye: only this low part is added (the thin part would wash out the mountains), or trees at 800 m would stand pale before a dark slope
    let way = min(len - 900, 900.); let near = fog_between(V.cam, V.cam + dir * way); let low = sat(1 - (1 - near.amount) * exp(.0006 * way * F.fog));
    on = mix(c, (f.sky + f.sun) * (1 - .28 * above), 1 - (1 - low) * exp((900 - len) * .00024 * F.fog * (1 - .5 * above))); if (far <= 0) { return on; }
  }
  let clear = max(1 - f.amount, .04); let through = clear * exp(-(len - 900) * vec3f(.000070, .000088, .000115) * (.35 + .65 * F.fog));
  let sky = sky_color(normalize(vec3f(dir.xy, .035))) * vec3f(.93, .97, 1.02) * (1 - .44 * above); let glow = f.sun * (f.amount * .55 * (1 - .5 * above)); var want = mix(sky + glow, c, through);
  // mist lies low over the sea: the feet of the islands are lost in it
  let z = rel.z + V.cam.z; if (z > .5) { let m = exp(z * -.024) * smoothstep(1500., 6000., len) * .92; if (m > .01) { let g = fog_between(V.cam, vec3f(rel.xy + V.cam.xy, .5)); want = mix(want, mix(sky, g.sky + g.sun, g.amount), m); } }
  // what the fog pass adds cannot be taken away again: where that is too much red, green goes along, or the evening islands turn purple
  let veil = (f.sky + f.sun) * f.amount; var last = max(want, veil); last.g = max(last.g, (last.r + last.b) * .492);
  return mix(on, (last - veil) / clear, far);
}
