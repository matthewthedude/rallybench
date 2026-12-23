// The ground beside the road in open country: colours from moor.wgsl, the law that also paints the hills behind it (no seam), with the scanned detail of land.wgsl on it; bare sandstone and shingle on the shore. Under trees it stays the forest floor of land.wgsl.
// Comes after land.wgsl and moor.wgsl; only stages with hills use it (ground.ts).
@group(2) @binding(11) var moorMaps: texture_2d_array<f32>;

/** LandIn and the fourth number of the place: > 0 bare rock, < 0 shingle. */
struct MoorIn { @builtin(position) pix: vec4f, @location(0) rel: vec3f, @location(1) normal: vec3f, @location(2) xy: vec2f, @location(3) m: vec4f, @location(4) k: vec4f, @location(5) @interpolate(flat) origin: vec2f, @location(6) @interpolate(flat) end: u32, @location(7) stone: f32 }

/** The scanned rock laid on from three sides: slope as a vector of the world, height 0 .. 1 (mean .43). */
struct RockScan { slope: vec3f, h: f32 }
fn rock_scan(p: vec3f, n: vec3f, a: vec3f, b: vec3f, size: f32) -> RockScan {
  var w = abs(n); w = w * w * w * w; w /= w.x + w.y + w.z; var o = RockScan(vec3f(0), 0); let k = 1 / size; var sum = 0.0;
  if (w.x > .05) { let t = textureSampleGrad(tileShape, sharpRepeat, p.yz * k, T_ROCKY, a.yz * k, b.yz * k); let g = slope_of(t.xy); o.slope += w.x * vec3f(0, g.x, g.y); o.h += w.x * t.b; sum += w.x; }
  if (w.y > .05) { let t = textureSampleGrad(tileShape, sharpRepeat, p.xz * k, T_ROCKY, a.xz * k, b.xz * k); let g = slope_of(t.xy); o.slope += w.y * vec3f(g.x, 0, g.y); o.h += w.y * t.b; sum += w.y; }
  if (w.z > .05) { let t = textureSampleGrad(tileShape, sharpRepeat, p.xy * k, T_ROCKY, a.xy * k, b.xy * k); let g = slope_of(t.xy); o.slope += w.z * vec3f(g, 0); o.h += w.z * t.b; sum += w.z; }
  o.slope /= sum; o.h /= sum; return o;
}

fn moorland(i: MoorIn) -> Ground {
  var o = land_ground(LandIn(i.pix, i.rel, i.normal, i.xy, i.m, i.k, i.origin, i.end)); let p = i.rel + V.cam; let geo = o.s.geo; let a = dpdx(i.rel); let b = dpdy(i.rel);
  let f = moor_foot(i.rel, geo); let fine = moor_fine(p.xy); var g = moor_map(p.xy, MOOR_GROUND, fine, f); let h = moor_map(p.xy, MOOR_SHAPE, fine, f); let light = moor_map(p.xy, MOOR_LIGHT, fine, f);
  // what is made or washed over stays as it is: shoulder, gravel, the yards of the village. The mesh knows rocks better than the map with its 2 m
  let made = smoothstep(.30, .70, max(i.m.z, i.k.y)); let wood = smoothstep(.16, .50, light.w); g.z = max(i.stone, g.z * smoothstep(60., 120., abs(i.k.w))); let m = moor_mix(p, geo, g, h, f); let open = max((1 - made) * (1 - wood), m.rock);
  // the detail of the scans: what they differ from their mean colour
  let film = o.s.albedo; var d = film / max(land_color(i.m, i.k.x), vec3f(.004)); d = clamp(mix(vec3f(dot(d, vec3f(.3, .55, .15))), d, .55), vec3f(.28), vec3f(2.3)); var c = m.color * d; var n = normalize(o.s.normal - vec3f(m.slope * (.75 * open), 0)); var ao = mix(1, m.ao, open);
  if (m.rock > .01) {
    let r1 = rock_scan(p, geo, a, b, 1.81); let r2 = rock_scan(p + vec3f(3.7, 1.9, .8), geo, a, b, 7.3); let s = r1.slope * .75 + r2.slope * (.95 - .6 * m.crag); let q = r1.h * .55 + r2.h * .45; let nb = normalize(geo - vec3f(m.slope, 0)); let nr = normalize(nb - (s - nb * dot(s, nb)));
    let mottle = mix(vec3f(.74, .67, .57), vec3f(1.24, 1.22, 1.16), smoothstep(.30, .56, r2.h + .45 * (r1.h - .43))); c = mix(c, m.color * (.30 + 1.42 * q) * mix(vec3f(1), mottle, m.crag), m.rock);         // (the scan has no colour of its own: next to the stones of the crag the bare slope looked like cloth)
    n = normalize(mix(n, nr, m.rock)); ao *= mix(1, .55 + .45 * smoothstep(.12, .45, q), m.rock); o.s.coat = mix(o.s.coat, .30 * F.rain * smoothstep(.62, .30, q), m.rock); o.s.coatRough = mix(o.s.coatRough, .34, m.rock); o.s.coatNormal = normalize(mix(n, geo, .15));
  }
  // rock beyond 35 to 80 m: the stones built on it have sunk (scatter_shade.wgsl) but their baked shadows have not, and in low sun the flutes of the mesh throw upright stripes. There it takes its share of the sun from the map, like the hills; before that a crag takes half of it from there
  o.s.geo = normalize(mix(geo, m.geo, m.rock)); sunCrag = vec2f(moor_sun(light), (1 - wood) * mix(.5 * m.rock * m.crag, smoothstep(.06, .30, g.z), smoothstep(35.0, 80.0, length(i.rel))));
  // shingle: rounded stones, darker where the last wave has been, a line of weed at high water
  let beach = smoothstep(.10, .38, -i.stone);
  if (beach > .01) {
    let u = p.xy; let t = textureSampleGrad(tileColor, sharpRepeat, u / 1.9, T_GRAVEL, a.xy / 1.9, b.xy / 1.9); let t2 = textureSampleGrad(tileShape, sharpRepeat, u / 1.9, T_GRAVEL, a.xy / 1.9, b.xy / 1.9); let e = moor_noise(u, 2, 9.3, vec2f(.8, .6), f); let z = p.z + .10 * e.x;
    let wet = 1 - smoothstep(.45, .95, z); let weed = exp(-sq((z - 1.12) / .13)) * smoothstep(-.2, .8, e.y); var s = t.rgb * vec3f(1.22, 1.06, .95); s = mix(s, s * vec3f(.42, .40, .38), wet); s = mix(s, vec3f(.030, .022, .012), weed * .85);
    c = mix(c, s, beach); n = normalize(mix(n, normalize(geo - vec3f(slope_of(t2.xy), 0)), beach)); o.s.coat = mix(o.s.coat, wet * .75, beach); o.s.coatRough = mix(o.s.coatRough, .2, beach); o.s.rough = mix(o.s.rough, .72, beach);
  }
  let k = max(open, beach); o.s.albedo = mix(film, c, k); o.s.normal = n; o.s.ao *= ao; o.s.rough = mix(o.s.rough, max(m.rough, .62), k * .7);
  // the street of the village: the slope along s and d becomes one in the world by way of the screen
  let sd = i.k.zw; let sx = dpdx(sd); let sy = dpdy(sd);
  if (yard(sd)) {
    let q = setts(sd, sx, sy); let r1 = cross(b, geo); let r2 = cross(geo, a); let det = dot(a, r1); let v = (r1 * dot(q.slope, sx) + r2 * dot(q.slope, sy)) * (sign(det) / max(abs(det), 1e-9));
    o.s.albedo = q.color; o.s.normal = normalize(geo - v); o.s.coatNormal = normalize(mix(geo, o.s.normal, .55)); o.s.rough = q.rough; o.s.f0 = .04; o.s.coat = q.film; o.s.coatRough = .24; o.s.ao = q.ao; o.lost = q.lost; o.coatLost = q.lost * .5; o.sheet = q.pool; o.sheetNormal = vec3f(0, 0, 1); o.sheetRough = .04; o.sheetF0 = .02; o.glitter = sun_glitter();
  }
  return o;
}

/** 1 where the rock beside the road is built stone by stone (FACES in assets/cut.py, metres along the road and to its right), 0 from two metres beside it on. */
fn built(sd: vec2f) -> f32 { let a = min(sd.x - 284, 414 - sd.x); let b = min(sd.x - 1084, 1312 - sd.x); return sat(.5 * min(max(min(a, 29 - sd.y), min(b, 13 - sd.y)), sd.y - 3)); }
@vertex fn moorland_vs(v: LandVertex, @builtin(instance_index) id: u32) -> MoorIn {
  // Those stones follow the slope as it is without its flutes: in 55 to 67 % of the places the land stood before them, mostly by less than .5 m. It gives way by so much, only in the depth, as long as the stones are there
  var o = land_vertex(v, id); let l = length(o.rel); o.pix.z *= l / (l + .5 * smoothstep(.2, .6, v.pos.w) * built(o.k.zw) * (1 - smoothstep(35.0, 80.0, l)) / max(abs(dot(o.rel, o.normal)) / l, .45)); return MoorIn(o.pix, o.rel, o.normal, o.xy, o.m, o.k, o.origin, o.end, v.pos.w); }
@fragment fn moorland_fs(i: MoorIn) -> @location(0) vec4f { return vec4f(shade_ground(moorland(i), i.rel, i.k.zw, i.pix.xy, 0), 1); }
@fragment fn moorland_far(i: MoorIn, @builtin(front_facing) front: bool) -> @location(0) vec4f {
  let geo = normalize(i.normal); let p = i.rel + V.cam; let f = moor_foot(i.rel, geo); let fine = moor_fine(p.xy); var g = moor_map(p.xy, MOOR_GROUND, fine, f); g.z = max(i.stone, 0); let m = moor_mix(p, geo, g, moor_map(p.xy, MOOR_SHAPE, fine, f), f); let wood = smoothstep(.16, .50, moor_map(p.xy, MOOR_LIGHT, fine, f).w);
  let open = max((1 - smoothstep(.30, .70, max(i.m.z, i.k.y))) * (1 - wood), m.rock); return vec4f(select(mix(land_color(i.m, i.k.x), m.color * m.ao, open), SETTS_MEAN, yard(i.k.zw)) * ground_light(i.k.zw, 1), select(-1.0, 1.0, front));
}
