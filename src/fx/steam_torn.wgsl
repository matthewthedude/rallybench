// The threads and folds of the steam that are finer than its parcels, made once at the start: a cube that tiles in all directions. Slope of the density and the density itself, 0 = the average, .33 = one standard deviation.
@group(0) @binding(0) var made: texture_storage_3d<rgba8snorm, write>;
@group(0) @binding(1) var rough: texture_storage_3d<r32float, write>;
@group(0) @binding(2) var finer: texture_3d<f32>;

fn mix_bits(v: u32) -> u32 { var x = v * 747796405u + 2891336453u; x = ((x >> ((x >> 28u) + 4u)) ^ x) * 277803737u; return (x >> 22u) ^ x; }
fn rnd(i: vec3i, n: i32, s: u32) -> vec3f { let q = vec3u(((i % n) + n) % n); let a = mix_bits(q.x + 7919u * q.y + 62233u * q.z + s * 104729u); let b = mix_bits(a + 1u); return vec3f(f32(a & 0xffffffu), f32(b & 0xffffffu), f32(mix_bits(b + 1u) & 0xffffffu)) / 16777216.0; }
/** Smooth noise with n waves in the cube: slope and height. */
fn swell(p: vec3f, n: i32, s: u32) -> vec4f {
  let x = p * f32(n); let i = vec3i(floor(x)); let w = fract(x); let u = w * w * w * (w * (w * 6 - 15) + 10); let d = 30 * w * w * (w * (w - 2) + 1); var g: array<vec3f, 8>; var v: array<f32, 8>;
  for (var k = 0; k < 8; k++) { let c = vec3i(k & 1, (k >> 1u) & 1, k >> 2u); g[k] = rnd(i + c, n, s) * 2 - 1; v[k] = dot(g[k], w - vec3f(c)); }
  let xy = v[0] - v[1] - v[2] + v[3]; let yz = v[0] - v[2] - v[4] + v[6]; let zx = v[0] - v[1] - v[4] + v[5]; let all = -v[0] + v[1] + v[2] - v[3] + v[4] - v[5] - v[6] + v[7];
  let slope = g[0] + u.x * (g[1] - g[0]) + u.y * (g[2] - g[0]) + u.z * (g[4] - g[0]) + u.x * u.y * (g[0] - g[1] - g[2] + g[3]) + u.y * u.z * (g[0] - g[2] - g[4] + g[6]) + u.z * u.x * (g[0] - g[1] - g[4] + g[5]) + u.x * u.y * u.z * (-g[0] + g[1] + g[2] - g[3] + g[4] - g[5] - g[6] + g[7])
    + d * (vec3f(v[1], v[2], v[4]) - v[0] + u.yzx * vec3f(xy, yz, zx) + u.zxy * vec3f(zx, xy, yz) + u.yzx * u.zxy * all);
  return vec4f(slope, v[0] + u.x * (v[1] - v[0]) + u.y * (v[2] - v[0]) + u.z * (v[4] - v[0]) + u.x * u.y * xy + u.y * u.z * yz + u.z * u.x * zx + u.x * u.y * u.z * all);
}
/** Whirls: a flow that neither gathers nor thins out. */
fn whirl(p: vec3f, n: i32, s: u32) -> vec3f { return cross(swell(p, n, s).xyz, swell(p, n, s + 1u).xyz); }
/** Clouds of all sizes that whirls have stirred: large ones first, then small ones, so they are drawn out into threads and rolled up. */
@compute @workgroup_size(4, 4, 4) fn stir(@builtin(global_invocation_id) id: vec3u) {
  var p = (vec3f(id) + .5) / vec3f(textureDimensions(rough)); for (var k = 0; k < 6; k++) { p -= whirl(p, 3, 41u) * .014; } for (var k = 0; k < 5; k++) { p -= whirl(p, 7, 43u) * .0040; }
  let h = swell(p, 2, 45u).w * .8 + swell(p, 5, 46u).w + swell(p, 11, 47u).w * .72 + swell(p, 21, 48u).w * .40; textureStore(rough, id, vec4f(h, 0, 0, 0));
}
@compute @workgroup_size(4, 4, 4) fn slopes(@builtin(global_invocation_id) id: vec3u) {
  let n = vec3i(textureDimensions(finer)); let i = vec3i(id); var g = vec3f(0); for (var a = 0; a < 3; a++) { var e = vec3i(0); e[a] = 1; g[a] = textureLoad(finer, (i + e) % n, 0).r - textureLoad(finer, (i - e + n) % n, 0).r; } textureStore(made, id, vec4f(g * 1.6, textureLoad(finer, i, 0).r) * .9);
}
@compute @workgroup_size(4, 4, 4) fn smaller(@builtin(global_invocation_id) id: vec3u) { let p = vec3i(id) * 2; var c = vec4f(0); for (var k = 0; k < 8; k++) { c += textureLoad(finer, p + vec3i(k & 1, (k >> 1u) & 1, k >> 2u), 0); } textureStore(made, id, c / 8); }
