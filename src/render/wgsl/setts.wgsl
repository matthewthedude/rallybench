// The made ground of a village street: rows of worn setts between the tarmac and the pavement or the edge of the quay. Comes after road_common.wgsl. The road mesh and the land mesh both draw it by the place on the stage, so there is no seam between them.

/** Where the street of the village begins. The first stage has no village. Numbers: pipeline/bealach/make_village.py (pavement from s = 1387, quay from 1398) and route.street_paved. */
const STREET_FROM = 1385.0;
fn street(sd: vec2f) -> bool { return STAGE == 1 && sd.x >= STREET_FROM; }
/** Half width of the tarmac there, and what it is wider than before the village: it widens over 16 m. */
const STREET = 3.12;
fn wider_road(sd: vec2f) -> f32 { if (STAGE != 1) { return 0; } return (STREET - 2.45) * smoothstep(STREET_FROM - 16, STREET_FROM, sd.x); }
/** Is a place on the land paved with setts? They end below the kerb (d = 5.6) and below the timber of the quay (d = -7.4), before the quay where the bank to the beach begins. */
fn yard(sd: vec2f) -> bool { return street(sd) && abs(sd.y) > STREET && sd.y > select(-6.35, -7.4, sd.x > 1396.5) && sd.y < 5.75; }
const SETTS_MEAN = vec3f(.098, .090, .078);

/** slope = gradient of the height along the street and across it; film = share of wet stone; pool = water that stands in the joints and hollows. */
struct Setts { color: vec3f, slope: vec2f, rough: f32, film: f32, pool: f32, ao: f32, lost: f32 }
/** sd = place on the stage in metres, dx, dy = its derivatives. A course is 11.8 cm deep, a stone about 20 cm long. */
fn setts(sd: vec2f, dx: vec2f, dy: vec2f) -> Setts {
  const P = vec2f(.118, .205); let foot = max(vec2f(length(vec2f(dx.x, dy.x)), length(vec2f(dx.y, dy.y))), vec2f(1e-5)); let q = sd - vec2f(1380.0, 0);
  let n = textureSampleGrad(noiseTex, softRepeat, q / 7.3, N_ROAD, dx / 7.3, dy / 7.3); let m = textureSampleGrad(noiseTex, softRepeat, q / 1.13, N_ROAD, dx / 1.13, dy / 1.13);
  // two rows of longer stones along the edge of the tarmac, courses across the street behind them
  let a = abs(q.y) - STREET; let edge = a < .30; var c = vec2f(q.x / P.x + (n.x - .5) * .5, q.y / P.y); if (edge) { c = vec2f(a / .15, q.x / .30); } let size = select(P, vec2f(.15, .30), edge); let f = select(foot, foot.yx, edge);
  let row = floor(c.x); let r = u32(i32(row) + 4096); let x = c.y + hash1(r) * 7.3; var col = floor(x); let e0 = (hash1(r * 977u + u32(i32(col) + 512)) - .5) * .24; if (x < col + e0) { col -= 1; } else if (x > col + 1 + (hash1(r * 977u + u32(i32(col) + 513)) - .5) * .24) { col += 1; }
  let id = r * 977u + u32(i32(col) + 512); let left = x - col - (hash1(id) - .5) * .24; let right = 1 - left + (hash1(id + 1u) - .5) * .24; let u = c.x - row - .5; let ey = (.5 - abs(u)) * size.x; let ex = min(left, right) * size.y;
  let kr = 1 - smoothstep(.28, .95, f.x / size.x); let kc = 1 - smoothstep(.28, .95, f.y / size.y); let k = kr * kc;
  let jr = mix(.13, 1 - smoothstep(.003, .014 + f.x * .7, ey), kr); let jc = mix(.08, 1 - smoothstep(.003, .014 + f.y * .7, ex), kc); let joint = 1 - (1 - jr) * (1 - jc);
  // worn stones: round shoulders, each a little tilted, granite and sandstone mixed
  let h1 = hash_u(id); let a1 = f32(h1 & 255u) / 255; let a2 = f32((h1 >> 8u) & 255u) / 255; let a3 = f32((h1 >> 16u) & 255u) / 255; let g1 = -sign(u) * (1 - smoothstep(.0, .034, ey)) * .62 * kr + (a2 - .5) * .13 * k; let g2 = select(-1.0, 1.0, left < right) * (1 - smoothstep(.0, .030, ex)) * .55 * kc + (a3 - .5) * .10 * k;
  let t = textureSampleGrad(tileShape, sharpRepeat, q / 1.7 + vec2f(a1, a2) * select(0.0, 1.0, k > .02), T_ROCKY, dx / 1.7, dy / 1.7); let fine = slope_of(t.xy) * .34;
  var o: Setts; var s = mix(vec3f(.128, .122, .112), vec3f(.150, .108, .080), smoothstep(.55, .95, a2)) * mix(1.0, .62 + .72 * a1, k) * (.62 + .88 * t.b); let dirt = smoothstep(.46, .78, n.y + (m.x - .5) * .3); s = mix(s, vec3f(.112, .088, .060), dirt * .55);
  let damp = smoothstep(.30, .62, n.z + (m.y - .5) * .25); let gap = mix(vec3f(.030, .026, .019), vec3f(.026, .034, .011), smoothstep(.5, .7, n.w)); o.color = mix(s, gap, joint * .85) * mix(1.0, .56, damp);
  let along = select(vec2f(g1, g2), vec2f(g2, g1 * sign(q.y)), edge); o.slope = along + fine * (1 - joint); o.rough = mix(.62, .44, damp); o.film = mix(.22, .85, damp) * (1 - .5 * joint);
  let dome = mix(.62, min(min(ey, ex) / .026, 1.0) * .75 + a3 * .25, k); let level = (n.w - .60) * 5.5 + (m.z - .5) * .8; o.pool = smoothstep(-.06, .10 + .5 * (1 - k), level - dome) * smoothstep(0.0, .25, a); o.ao = 1 - .45 * joint * k; o.lost = .035 * (1 - k) + .012; return o;
}
