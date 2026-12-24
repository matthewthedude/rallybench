// Port Fearna: houses, quay, boats, gear. Data: pipeline/bealach/make_village.py. Comes after SHARED_GROUND.
struct VillageNode { lo: vec4f, size: vec4f, bob: vec4f }                  // box of the object, world; boats: direction of the bow, metres that they rise and fall, phase
@group(2) @binding(0) var villageSampler: sampler;
@group(2) @binding(1) var villageBase: texture_2d_array<f32>;              // layers: harling, slate, rubble, dressed stone, concrete, painted boards, rusty iron, net, wood, paint, signs, weather
@group(2) @binding(2) var villageNormal: texture_2d_array<f32>;
@group(2) @binding(3) var villageOrm: texture_2d_array<f32>;               // small hollows (signs: letters without a board), roughness, share of the vertex colour
@group(2) @binding(4) var<storage, read> villageNodes: array<VillageNode>;
const HARL = 0u; const SLATE = 1u; const RUBBLE = 2u; const ASHLAR = 3u; const CONCRETE = 4u; const BOARDS = 5u; const IRON = 6u; const NET = 7u; const WOOD = 8u; const PAINT = 9u; const SIGNS = 10u; const WEATHER = 11u; const GLASS = 12u; const LAMP = 13u;

struct VillageVertex {
  @location(0) pos: vec4u,      // uint16x4: place in the box; material << 10 | share of the sky that is seen past the own object
  @location(1) nrm: vec2f,      // snorm16x2, octahedral
  @location(2) tan: vec4f,      // snorm8x4: tangent (octahedral), sign of the bitangent, radius / .0005 m of a rope or a wire
  @location(3) uv: vec2f,       // snorm16x2, 32 tiles
  @location(4) tint: vec4f,     // unorm8x4: colour (sRGB) and grime. glass: kind of the curtain, how far it is drawn, light in the room, number of the window
  @location(5) at: vec4i,       // sint16x4: s * 20, d * 200, height above the ground * 100, all taken a step in front of the surface, so that no wall gets the dark of the rooms behind it; number of the object
}
struct VillageIn {
  @builtin(position) pos: vec4f,
  @location(0) rel: vec3f,
  @location(1) n: vec3f,
  @location(2) t: vec4f,
  @location(3) uv: vec2f,
  @location(4) tint: vec4f,
  @location(5) place: vec3f,                          // s, d, height
  @location(6) k: vec3f,                              // share of the pixel that a rope covers, openness, 1 = afloat
  @location(7) @interpolate(flat) mat: u32,
}

@vertex fn village_vs(v: VillageVertex, @builtin(instance_index) id: u32) -> VillageIn {                 // id: 1 = in the image behind the finish
  let box = villageNodes[v.at.w]; let end = id * 2u; var o: VillageIn; var rel = (box.lo.xyz - V.cam) + vec3f(v.pos.xyz) / 65535 * box.size.xyz; var n = oct_decode(v.nrm); var t = oct_decode(v.tan.xy);
  if (box.bob.z > 0) {                                                     // a boat rises, rolls and nods in the swell of the harbour
    let c = (box.lo.xyz + box.size.xyz * .5 - V.cam) * vec3f(1, 1, 0) + vec3f(0, 0, -V.cam.z); let x = vec3f(box.bob.xy, 0); let y = vec3f(-x.y, x.x, 0); let w = F.time * 1.15 + box.bob.w; let roll = (sin(w * .93) + .5 * sin(w * 1.61 + 1)) * box.bob.z * .22; let nod = sin(w * .71 + 2) * box.bob.z * .10; let p = rel - c;
    let turn = y * nod - x * roll; rel += cross(turn, p) + vec3f(0, 0, box.bob.z * .7 * sin(w)); n += cross(turn, n); t += cross(turn, t);
  }
  rel = world_image(rel, end); n = world_image_dir(n, end); t = world_image_dir(t, end); o.k = vec3f(1, f32(v.pos.w & 1023u) / 1023, f32(box.bob.z > 0));
  var r = v.tan.w * .0635; if (r > .0002) { if (V.kind < 3) { let least = max(dot(V.forward, rel), V.near) * V.tanX * V.size.z * 1.05; if (r < least) { o.k.x = r / least; r = least; } } rel += n * r; }
  if (V.kind == 1) { let below = dot(V.mirrorClip.xyz, rel + V.cam) + V.mirrorClip.w; if (below < 0) { rel -= V.mirrorClip.xyz * below; } }
  o.pos = V.viewProj * vec4f(rel, 1); if (o.k.x < .04) { o.pos = vec4f(0, 0, -1, 1); }
  o.rel = rel; o.n = n; o.t = vec4f(t, v.tan.z * select(1.0, -1.0, end == 2u)); o.uv = v.uv * 32; o.mat = v.pos.w >> 10u; o.tint = select(vec4f(srgb_to_linear(v.tint.rgb), v.tint.a), v.tint, o.mat == GLASS); o.place = vec3f(f32(v.at.x) * .05, f32(v.at.y) * .005, f32(v.at.z) * .01); return o;
}

/** What stands behind a window pane, seen through it: curtains, the sill, the dark room or a lamp in it. xyz = colour that daylight falls on, w = light of the lamp. */
struct Room { cloth: vec3f, lit: f32, glow: vec3f }
fn village_room(uv: vec2f, tint: vec4f, view: vec3f) -> Room {
  let seed = tint.a * 61.7; let slope = view.xy / max(view.z, .22); let near = uv + slope * vec2f(.07, .05); let far = uv + slope * vec2f(1.6, 1.1); let x = abs(near.x - .5) * 2; let folds = .72 + .28 * sin(near.x * 74 + sin(near.y * 5 + seed) * 1.2 + seed);
  let open = 1 - tint.g * .55; let side = smoothstep(open - .03, open + .03, x + .06 * sin(near.y * 3 + seed)); let home = step(.1, tint.r); let net = home * select(0.0, .55, fract(seed) < .45) * smoothstep(.56, .53, near.y); let blind = home * select(0.0, 1.0, fract(seed * 1.7) > .72) * smoothstep(.70, .715, near.y); let cloth = max(max(side * home, blind), net);
  let hue = fract(seed * 3.1); var c = mix(vec3f(.42, .38, .30), vec3f(.34, .16, .12), step(.55, hue)); c = mix(c, vec3f(.20, .26, .28), step(.82, hue)); c = mix(c, vec3f(.55, .53, .47), max(net, blind) * (1 - side)); let sill = home * smoothstep(.055, .035, near.y);
  // the room: a lamp somewhere in its upper half, its walls lit by it, things in front of them
  let lamp = vec2f(.5 + .5 * sin(seed * 2.3), .78); let d = length((far - lamp) * vec2f(1, 1.3)); let wall = .30 + .9 * exp(-d * d * 2.6) + 3.5 * exp(-d * d * 60); let shelf = 1 - .55 * step(.6, fract(far.x * 1.3 + seed)) * step(far.y, .35 + .3 * fract(seed * 5.3));
  var o: Room; o.cloth = mix(vec3f(.012), c * folds, cloth); o.cloth = mix(o.cloth, vec3f(.35), sill * .7); o.lit = tint.b; o.glow = vec3f(1, .56, .23) * mix(wall * shelf, .42 * folds, cloth * .92) * tint.b; return o;
}

/** Street lamps burn evenly (grime 1); the lighthouse (0) turns its two beams once in ten seconds, and everybody sees them pass. */
fn village_beacon(i: VillageIn) -> f32 { if (i.tint.a > .5) { return 1.5; } let a = F.time * .628; let d = normalize(i.rel.xy); let k = abs(d.x * cos(a) + d.y * sin(a)); return 3 + 160 * pow(k, 260.0); }

struct Built { s: Surface, mirror: f32 }                                    // mirror: weight of the picture of the surroundings on the film
fn village_surface(i: VillageIn) -> Built {
  let world = i.rel + V.cam; let N = normalize(i.n); let T = normalize(i.t.xyz - N * dot(i.t.xyz, N)); let B = cross(N, T) * sign(i.t.w); let layer = min(i.mat, PAINT + 1); let flat_ = abs(N.z) > .7; let wide = vec2f(select(dot(world.xy, normalize(vec2f(-N.y, N.x) + vec2f(1e-4, 0))), world.x, flat_), select(world.z, world.y, flat_));
  let c = textureSample(villageBase, villageSampler, i.uv, layer).rgb; let m = textureSample(villageNormal, villageSampler, i.uv, layer).rg * 2 - 1; let q = textureSample(villageOrm, villageSampler, i.uv, layer).rgb; let w = textureSample(villageBase, villageSampler, wide * vec2f(.31, .17), WEATHER).rgb; let w2 = textureSample(villageBase, villageSampler, wide * vec2f(.83, .61) + .37, WEATHER).rgb;
  var o: Built; var s = surface_default(); s.geo = N;
  if (i.mat == GLASS) {
    // old panes are never quite flat
    let bend = vec2f(sin(i.uv.x * 7.3 + i.tint.a * 40), cos(i.uv.y * 5.9 + i.tint.a * 70)) * .012 + (i.tint.ar - .5) * vec2f(.02, .012); let v = normalize(-i.rel); let R = village_room(i.uv, i.tint, vec3f(-dot(v, T), -dot(v, B), max(dot(v, N), .02)));
    s.albedo = R.cloth * .75; s.emit = R.glow; s.normal = N; s.rough = .6; s.ao = i.k.y; s.f0 = .0; s.coat = 1; s.coatNormal = normalize(N + T * bend.x + B * bend.y); s.coatRough = .06; o.s = s; o.mirror = 1; return o;
  }
  if (i.mat == LAMP) { s.albedo = vec3f(.4); s.emit = i.tint.rgb * village_beacon(i); s.normal = N; s.rough = .3; s.coat = .6; s.coatNormal = N; o.s = s; o.mirror = .6; return o; }
  let stone = i.mat == RUBBLE || i.mat == ASHLAR || i.mat == CONCRETE; let plank = i.mat == WOOD || i.mat == BOARDS; let porous = select(select(select(.25, .55, i.mat == HARL || plank), .8, stone), .65, i.mat == SLATE); let painted = i.mat == PAINT; let bare = select(select(1.0, .84, i.mat == HARL), mix(.5, 1.0, sat((c.r - c.b) * 7)), i.mat == IRON); s.albedo = select(c, mix(c, vec3f(.60), .55), painted) * bare * mix(vec3f(1), i.tint.rgb, select(q.b, 1.0, painted || i.mat == HARL)); s.rough = select(q.g, mix(q.g, .72, .8), painted); s.f0 = select(.034, .025, painted); s.ao = q.r; if (i.mat == SIGNS) { s.albedo = c * i.tint.rgb; s.ao = 1; s.rough = .8; s.f0 = .02; }
  // grime: rain washes the dirt from sills, copings and gutters down the wall; blotches; moss where it is damp
  let g = i.tint.a; let up = sat(N.z); let streak = sat(g * 1.9 - .30) * smoothstep(.25, .85, w.r) * (1 - up); let blot = sat(g * 1.5 + w.g * .5 - .62); let dirt = sat(streak * .62 + blot * .50) * select(1.0, .45, i.mat == PAINT || i.mat == SIGNS); s.albedo *= mix(vec3f(1), vec3f(.40, .385, .32), dirt); s.rough = mix(s.rough, .88, dirt * .5);
  let grown = select(select(.0, .35, i.mat == HARL), 1.0, stone || i.mat == SLATE); let moss = grown * smoothstep(.42, .95, g * .9 + w2.g * .35 + up * .22 - (1 - q.r) * .1) * smoothstep(.12, .5, w2.b + .35 * w.g); s.albedo = mix(s.albedo, mix(vec3f(.040, .052, .014), vec3f(.105, .098, .030), w2.r), moss * .85); s.rough = mix(s.rough, .95, moss);
  // what the tide covers: weed, dark and slippery, with a pale line of salt and barnacles above it
  var tide = 0.0; if (i.k.z < .5) { let z = world.z + (w.g - .5) * .45 + (w2.r - .5) * .2; tide = smoothstep(1.35, .75, z) * select(.6, 1.0, stone || plank); let salt = smoothstep(1.2, 1.5, z) * smoothstep(2.2, 1.6, z) * f32(stone) * .25; s.albedo = mix(s.albedo, vec3f(.30, .29, .26), salt * w2.g); s.albedo = mix(s.albedo, mix(vec3f(.012, .014, .007), vec3f(.045, .050, .014), w2.g * w.r), tide * .92); s.rough = mix(s.rough, .42, tide); }
  let film = max(F.rain, .42 * smoothstep(.3, .9, up)); let wet = max(sat(film + (w.g - .5) * .5 * film), tide); s.albedo *= mix(1.0, .56, wet * porous); s.rough = mix(s.rough, s.rough * .5, wet * .8);
  let bump = select(select(1.0, .5, i.mat == ASHLAR && up > .7), .5, i.mat == HARL); s.normal = normalize(T * m.x * bump + B * m.y * bump + N * sqrt(max(1 - dot(m, m), .04))); s.ao *= i.k.y; s.coat = wet * smoothstep(.35, .95, up) * select(.55, .8, i.mat == SLATE) * (1 - moss); s.coatNormal = normalize(mix(s.normal, N, .55)); s.coatRough = .16; if (painted) { s.coat = max(s.coat, .12 * (1 - dirt)); s.coatRough = .4; }
  o.s = s; o.mirror = 1; return o;
}

/** Noise whose values are spread evenly in every 3 x 3 pixels, the size of the window that the anti-aliasing looks at. */
fn village_noise(pix: vec2f) -> f32 { let p = floor(pix) + 5.588238 * f32(F.frame & 63u); return fract(52.9829189 * fract(dot(p, vec2f(.06711056, .00583715)))); }
fn village_lit(i: VillageIn, b: Built) -> vec4f {
  var s = b.s; let a = ambient_fetch(i.place.xy, i.place.z); s.emit *= ambient_mean(a) * select(4.0, 5.0, i.mat == GLASS) + .02; var mirror = vec3f(0);
  if (s.coat > .01) { let v = normalize(-i.rel); let n = s.coatNormal; let r = reflect(-v, n); mirror = cube_at(i.rel, normalize(vec3f(r.xy, max(r.z, -.35))), cube_level(max(s.coatRough * s.coatRough * 2, .004))) * b.mirror * mix(1.0, s.ao, .6); }
  return vec4f(shade(s, i.rel, a, sun_visible(i.rel, s.geo, i.pos.xy), mirror), 1);
}
@fragment fn village_solid(i: VillageIn) -> @location(0) vec4f { return village_lit(i, village_surface(i)); }
@fragment fn village_fine(i: VillageIn) -> @location(0) vec4f {
  let b = village_surface(i); let letter = textureSample(villageOrm, villageSampler, i.uv, SIGNS).r; let soft = fwidth(i.uv.y) * 90; var cover = i.k.x; if (i.mat == SIGNS) { cover = sat((letter - .5) / max(soft, .15) + .5); } if (cover < village_noise(i.pos.xy)) { discard; } return village_lit(i, b);
}

/** Mirror and cube: no bumps, no gloss. */
fn village_plain(i: VillageIn) -> vec4f {
  let n = normalize(i.n); let layer = min(i.mat, PAINT + 1); var c = textureSampleBias(villageBase, villageSampler, i.uv, layer, 1).rgb; let q = textureSampleBias(villageOrm, villageSampler, i.uv, layer, 1).rgb; c *= mix(vec3f(1), i.tint.rgb, select(q.b, 1.0, i.mat == SIGNS)) * mix(1.0, .72, sat(i.tint.a * 1.3 - .3)); var ao = q.r * i.k.y; if (i.mat >= SIGNS) { ao = i.k.y; }
  let a = ambient_fetch(i.place.xy, i.place.z); let day = ambient_mean(a); var glow = vec3f(0); if (i.mat == GLASS) { let v = normalize(-i.rel); let r = reflect(-v, n); c = vec3f(.03); glow = vec3f(1, .56, .23) * 1.6 * i.tint.b * day + ambient_eval(a, r) * fresnel1(.02, max(dot(n, v), .02)); } else if (i.mat == LAMP) { glow = i.tint.rgb * 4 * day; }
  var o = c * ambient_eval(a, n) * ao + glow; if (F.sun > 0) { let NoL = dot(n, F.sunDir); if (NoL > 0) { o += F.sunColor * F.sun * sun_visible_vertex(i.rel) * NoL * c / PI; } } return vec4f(o, 1);
}
@fragment fn village_solid_far(i: VillageIn) -> @location(0) vec4f { return village_plain(i); }
@fragment fn village_fine_far(i: VillageIn) -> @location(0) vec4f { let letter = textureSample(villageOrm, villageSampler, i.uv, SIGNS).r; let cover = select(i.k.x, letter, i.mat == SIGNS); let c = village_plain(i); if (cover < village_noise(i.pos.xy)) { discard; } return c; }
