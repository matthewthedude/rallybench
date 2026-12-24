// Part 9: drawing the steam of part 8. All parcels go into small pictures of several sizes: sums of light, optical depth and distance, so the order does not matter. Then the finest one goes over the world, and every pixel of the large picture decides itself what stands in front.
@group(1) @binding(12) var steamSeen: texture_2d<f32>;                     // light * optical depth, optical depth: the next smaller picture, or the finished one
@group(1) @binding(13) var steamWay: texture_2d<f32>;                      // log2 of the distance against that of the car * optical depth, the square of it * optical depth
@group(1) @binding(5) var steamEnd: texture_2d<f32>;                       // the farthest solid thing that a pixel of the small pictures shows, in the same measure: one picture below the other
@group(2) @binding(0) var<storage, read> steamBlobs: array<SteamBlob>;
@group(2) @binding(1) var steamTorn: texture_3d<f32>;                      // steam_torn.wgsl
@group(2) @binding(2) var steamWrap: sampler;
/** a: middle (clip), log2 of the distance against that of the car, its spread; b: both half axes (clip); c: colour, optical depth in the middle; d: speed to the right and up */
struct SteamBlob { a: vec4f, b: vec4f, c: vec4f, d: vec4f }

const REACH = 2.2;
/** Line of steamEnd at which the picture of this level begins. */
fn end_line(level: u32) -> i32 { var y = 0; for (var k = 0u; k < level; k++) { y += max(i32(X.steam.y) >> k, 1); } return y; }
@fragment fn steam_end(i: FsOut) -> @location(0) vec4f {
  let e = vec2f(dpdx(i.uv.x), dpdy(i.uv.y)) * .33; var z = solid_at(i.uv); for (var k = 0; k < 4; k++) { z = max(z, solid_at(i.uv + e * vec2f(f32(k & 1) * 2 - 1, f32(k >> 1u) * 2 - 1))); } return vec4f(log2(z) - X.lens.z, 0, 0, 0);
}

struct PuffOut { @builtin(position) pos: vec4f, @location(0) at: vec2f, @location(1) @interpolate(flat) c: vec4f, @location(2) @interpolate(flat) z: vec4f, @location(3) @interpolate(flat) line: i32 }
/** An octagon around the ellipse: a strip from one side to the other. */
@vertex fn steam_vertex(@builtin(vertex_index) i: u32, @builtin(instance_index) k: u32) -> PuffOut {
  let b = steamBlobs[k]; let turn = (f32((i + 1u) >> 1u) * select(-1.0, 1.0, (i & 1u) == 1u) + .5) * .78539816; let q = vec2f(cos(turn), sin(turn)) * 1.0823922; var o: PuffOut; o.pos = vec4f(b.a.xy + (b.b.xy * q.x + b.b.zw * q.y) * REACH, .5, 1); o.at = q; o.c = b.c; o.z = vec4f(b.a.z, 1 / b.a.w, b.d.xy); o.line = end_line(k / 12288u + u32(X.steam.w)); return o;
}
@fragment fn steam_fragment(i: PuffOut) -> BlobSum {
  let g = 1 - dot(i.at, i.at); if (g <= 0) { discard; }
  // no steam behind the farthest solid thing that this pixel shows
  let t = i.c.w * g * g * sat(.5 + .42 * (textureLoad(steamEnd, vec2i(i.pos.xy) + vec2i(0, i.line), 0).r - i.z.x) * i.z.y); var o: BlobSum; o.light = vec4f(i.c.rgb * t, t); o.way = vec4f(i.z.x, i.z.x * i.z.x, i.z.zw) * t; return o;
}
/** Four places half a pixel of the small picture around. */
fn soft(t: texture_2d<f32>, at: vec2f, level: f32) -> vec4f { let e = .5 / vec2f(textureDimensions(t, u32(level))); return .25 * (textureSampleLevel(t, linearClamp, at - e, level) + textureSampleLevel(t, linearClamp, at + e, level) + textureSampleLevel(t, linearClamp, at + vec2f(e.x, -e.y), level) + textureSampleLevel(t, linearClamp, at + vec2f(-e.x, e.y), level)); }
@fragment fn steam_up(i: FsOut) -> BlobSum { var o: BlobSum; o.light = soft(steamSeen, i.uv, 0); if (o.light.a < 1e-5) { discard; } o.way = soft(steamWay, i.uv, 0); return o; }
/** Seconds that a wisp keeps its shape. */
const DRIFT = .5;
/** Wisps finer than the parcels, carried along with the steam: slope and density. p = place on a plane across the view, m in the world; v = speed of the steam there; size = length of the cube, px = size of a pixel, m. Two of them that begin and end in turns, each stands still in the steam while it is there. */
fn wisps(p: vec3f, v: vec3f, size: f32, px: f32) -> vec4f {
  let lod = log2(max(px * 64 / size, 1)); var o = vec4f(0); var s = 0.0;
  for (var j = 0; j < 2; j++) { let f = X.now / DRIFT + f32(j) * .5; let c = floor(f); let a = f - c; let w = 1 - abs(2 * a - 1); o += textureSampleLevel(steamTorn, steamWrap, (p - v * ((a - .5) * DRIFT)) / size + fract(vec3f(.371, .713, .137) * (c + f32(j) * .5)), lod) * w; s += w * w; } return o / sqrt(s);
}
@fragment fn steam_over(i: FsOut) -> @location(0) vec4f {
  let m = soft(steamSeen, i.uv, X.steam.w); if (m.a < .004) { discard; } let w = soft(steamWay, i.uv, X.steam.w) / m.a; let v = V.right * w.z + V.up * w.w;
  // the wisps lie on a plane across the view at the bonnet: on one that followed the distance of the steam they would slide whenever that changes
  let mid = F.carPos + F.carY * 1.3 + vec3f(0, 0, 1.0); let deep = max(dot(mid - V.cam, V.forward), 1.0); let p = V.cam + (V.forward + V.right * ((i.uv.x * 2 - 1) * V.tanX) + V.up * ((1 - i.uv.y * 2) * V.tanY)) * deep; let px = 2 * V.tanX * deep * X.size.z;
  // what moves farther during a picture than a wisp is long is only a smooth stream
  let way = length(v * X.back - X.camStep) * max(X.gain, 1); let calm = 1 / (1 + sq(way / .095));
  var n = wisps(p, v, .95, px); if (px < .010) { n += wisps(p.yzx, v.yzx, .28, px).zxyw * (.30 * (1 - px / .010)); }
  // thin steam is torn into wisps, thick steam is soft
  let wisp = mix(1.6, .5, sat(m.a / 1.4)) * calm; let more = exp(n.w * wisp - .06 * wisp * wisp); let shade = 1 - .24 * calm * dot(n.xyz, normalize(vec3f(0, 0, 1) + F.sunDir * (F.sun * 2)));
  let t = exp(-m.a * more * before(log2(solid_at(i.uv)) - X.lens.z, w.xy)); return vec4f(m.rgb / m.a * shade * (1 - t), 1 - t);
}
