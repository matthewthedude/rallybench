/** Two cars in one picture (online race).
 *
 *  The shaders of the world ask a handful of functions what the car does around it: how much sky it hides from the ground, what its lamps light up, where it throws its shadow. On the page of a race each of them is there twice, the second time for the car
 *  of the opponent (F.other…, S.car2), and under the old name stand the two together. That is done here with the text of the shaders, so there is only one place where such a function is written, and the shaders of a solo page stay as they are.
 *
 *  While the car of the opponent itself is drawn, a second set of frame uniforms is bound in which he is "the car" and the own one is "the other" (renderer.ts): so every shader of the car serves both. */

/** The text of one function. No braces in its comments. */
function textOf(code: string, name: string): string {
  const from = code.indexOf(`fn ${name}(`); if (from < 0) throw new Error(`no function ${name}`); let deep = 0; for (let k = code.indexOf('{', from); k < code.length; k++) if (code[k] === '{') deep++; else if (code[k] === '}' && !--deep) return code.slice(from, k + 1); throw new Error(`no end of ${name}`);
}
/** `names` once more as name_2, with other words in them; those in `both` become name_1, and the caller writes what stands under the old name. */
function twice(code: string, names: string[], words: [RegExp, string][], both: string[]): string {
  const second = names.map(n => { let t = textOf(code, n); for (const [a, b] of words) t = t.replace(a, b); return t.replace(/\b[a-z]\w*(?=\()/g, w => names.includes(w) ? w + '_2' : w); }).join('\n'); for (const n of both) code = code.replace(`fn ${n}(`, `fn ${n}_1(`); return `${code}\n// the same for the other car (src/render/two.ts)\n${second}\n`;
}

/** outside_light.wgsl for two cars. */
export function besideTwo(code: string): string {
  code = code.replace(textOf(code, 'beside_other'), ''); return twice(code, ['beside', 'beside_sky', 'beside_beam', 'beside_tail', 'beside_burns', 'beside_reach', 'beside_flame', 'beside_lamps_ground', 'beside_lamps'], [[/\bF\.car(Pos|X|Y|Z)\b/g, 'F.other$1'], [/\bF\.lamps\b/g, 'F.otherLamps'], [/\bF\.burns\b/g, 'F.otherBurns'], [/\bF\.flame\b/g, 'F.otherFlame']], ['beside_sky', 'beside_lamps_ground', 'beside_lamps']) + /* wgsl */`
fn beside_sky(rel: vec3f) -> f32 { let a = beside_sky_1(rel); if (F.other <= 0) { return a; } return a * mix(1, beside_sky_2(rel), F.other); }
fn beside_lamps_ground(rel: vec3f, v: vec3f, n: vec3f, albedo: vec3f, m: vec3f, coat: f32, rough: f32, w: vec3f, sheet: f32, still: f32) -> vec3f { return beside_lamps_ground_1(rel, v, n, albedo, m, coat, rough, w, sheet, still) + beside_lamps_ground_2(rel, v, n, albedo, m, coat, rough, w, sheet, still); }
fn beside_lamps(rel: vec3f, n: vec3f, soft: f32) -> vec3f { return beside_lamps_1(rel, n, soft) + beside_lamps_2(rel, n, soft); }
/** Six lamps at five metres are far brighter than the day in the wood: held back there, so that the car in front stays a picture and no white patch. */
fn beside_other(rel: vec3f, n: vec3f) -> vec3f { let c = beside_lamps_2(rel, n, 0); return c / (1 + 2.5 * lum(c)); }`;
}

/** sun.wgsl for two cars: the map of the second one is the second layer. */
export function sunTwo(code: string): string {
  code = code.replace(textOf(code, 'sun_other'), '').replace(/(carSize: vec4f,[^\n]*\n)/, '$1  car2: mat4x4f, carSize2: vec4f,   // the same for the car of the opponent, z = how clearly it can be seen\n');
  return twice(code, ['sun_car_place', 'sun_car_misses', 'sun_car_depth', 'sun_car', 'sun_car_vertex'], [[/\bS\.carSize\b/g, 'S.carSize2'], [/\bS\.car\b/g, 'S.car2'], [/\bSUN_CAR\b/g, '1']], ['sun_car', 'sun_car_vertex']) + /* wgsl */`
fn sun_car(p: vec3f, pix: vec2f) -> f32 { let a = sun_car_1(p, pix); if (S.carSize2.z <= 0) { return a; } return a * mix(1, sun_car_2(p, pix), S.carSize2.z); }
fn sun_car_vertex(p: vec3f) -> f32 { let a = sun_car_vertex_1(p); if (S.carSize2.z <= 0) { return a; } return a * mix(1, sun_car_vertex_2(p), S.carSize2.z); }
/** On a car: the shadow of the other one, its own is own_shadow(). */
fn sun_other(p: vec3f, pix: vec2f) -> f32 { if (S.carSize2.z <= 0) { return 1; } if (F.his > .5) { return sun_car_1(p, pix); } return mix(1, sun_car_2(p, pix), S.carSize2.z); }`;
}
