/** The second livery of an online race, so that the two cars can be told apart: other colours and another start number. It is made on the graphics card out of the picture of the first one while the page loads, nothing more has to be downloaded.
 *
 *  What is paint is told by the material: clear coat, and not as smooth as glass. So lamps, tyres, plastic and mud stay as they are, and dirt and shade of the first livery stay in the second one. The numbers are painted over and written anew in the typeface of the game. */
import { shader } from '../core/gpu';
import type { Textures } from '../core/textures';

/** Colours as #rrggbb: where the first car is cream, red and navy; the number on the roof. */
export interface Livery { number: number; body: string; stripes: string; rear: string; roof: string }
export const FIRST = 84, SECOND: Livery = { number: 17, body: '#0f4a31', stripes: '#e8e2cf', rear: '#d9a51e', roof: '#0f4a31' };

const STRIP = 1024, SHEET = 512, INK = '#16140f';
/** Fields of the picture in which the number stands. All of them are mirrored: turn 0 reads downwards, 1 upwards, 2 is upside down. x, y, w, h: what is cleaned and written anew; at: middle of each figure; high: height of the figures, all in texels. clean: 1 = white figures on paint, 2 = black ones on a plate. */
interface Field { x: number; y: number; w: number; h: number; at: [number, number][]; high: number; turn: 0 | 1 | 2; heavy: boolean; clean: 1 | 2 }
const FIELDS: Field[] = [
  { x: 162, y: 1712, w: 272, h: 440, at: [[299, 2032], [299, 1836]], high: 245, turn: 1, heavy: true, clean: 1 },            // roof
  { x: 1078, y: 2420, w: 192, h: 302, at: [[1174, 2497], [1174, 2640]], high: 172, turn: 0, heavy: true, clean: 2 },          // left door
  { x: 2866, y: 2478, w: 192, h: 302, at: [[2963, 2702], [2963, 2559]], high: 172, turn: 1, heavy: true, clean: 2 },          // right door
  { x: 3935, y: 243, w: 76, h: 99, at: [[3972, 318], [3974, 268]], high: 63, turn: 1, heavy: false, clean: 2 },               // plate at the back
  { x: 2002, y: 3092, w: 25, h: 24, at: [[2009, 3104], [2020, 3103]], high: 19, turn: 2, heavy: false, clean: 2 },            // and at the front
];
/** Stickers and lettering that keep their colours: x0, y0, x1, y1. */
const KEEP = [[84, 990, 340, 1078], [1398, 1008, 1660, 1106], [76, 150, 160, 306], [1050, 2740, 1240, 2900], [2930, 2790, 3085, 2950], [1240, 3020, 1370, 3070], [2590, 3020, 2715, 3070], [2920, 3140, 3870, 3260], [1100, 3680, 1770, 3880], [3340, 3580, 4096, 3780], [1780, 2480, 2310, 2562], [2080, 2760, 2630, 2850], [590, 1850, 730, 1990]];
/** The two plates on the doors and that at the back, whole. */
const PLATES = [[994, 2390, 1304, 2745], [2832, 2446, 3140, 2806], [3918, 200, 4030, 706]];
const box = (r: number[]) => `vec4f(${r.map(v => v.toFixed(1)).join(', ')})`;

const CODE = /* wgsl */`
struct Look { body: vec4f, stripes: vec4f, rear: vec4f, roof: vec4f, start: vec4u }                                 // start: first row of this strip
@group(0) @binding(0) var was: texture_2d<f32>; @group(0) @binding(1) var orm: texture_2d<f32>; @group(0) @binding(2) var marks: texture_2d<f32>; @group(0) @binding(3) var now: texture_storage_2d<rgba8unorm, write>; @group(0) @binding(4) var<uniform> L: Look;
const KEEP = array<vec4f, ${KEEP.length + PLATES.length}>(${[...KEEP, ...PLATES].map(box).join(', ')});
/** x, y, w, h of a field; its place on the sheet with the figures, how it is cleaned */
const FIELD = array<vec4f, ${FIELDS.length}>(${FIELDS.map(f => box([f.x, f.y, f.w, f.h])).join(', ')}); const SHEET = array<vec3f, ${FIELDS.length}>(@@);
const CREAM = select(vec3f(.7682, .7230, .6172), vec3f(.66, .64, .585), BARE); const RED = vec3f(.3467, .0065, .0091); const NAVY = select(vec3f(.0060, .0144, .0742), vec3f(.0125, .030, .088), BARE);
fn lin(c: vec3f) -> vec3f { return select(pow((c + .055) / 1.055, vec3f(2.4)), c / 12.92, c <= vec3f(.04045)); }
fn enc(c: vec3f) -> vec3f { return select(1.055 * pow(c, vec3f(1 / 2.4)) - .055, c * 12.92, c <= vec3f(.0031308)); }
fn bright(c: vec3f) -> f32 { return dot(c, vec3f(.2126, .7152, .0722)); }
@compute @workgroup_size(8, 8) fn repaint(@builtin(global_invocation_id) id: vec3u) {
  let size = textureDimensions(was); if (any(id.xy >= size)) { return; } let at = vec2u(id.x, id.y + L.start.x); let p = vec2f(at) + .5; let s = lin(textureLoad(was, id.xy, 0).rgb); let o = textureLoad(orm, at, 0).rgb; var c = s;
  var keep = KEEP; var field = FIELD; var sheet = SHEET; var kept = false; for (var k = 0; k < ${KEEP.length + PLATES.length}; k++) { let r = keep[k]; if (all(p > r.xy) && all(p < r.zw)) { kept = true; } }
  if (BARE || !kept) {
    let paint = select(smoothstep(.2, .55, o.r), smoothstep(.4, .6, o.r), BARE) * step(.1, o.g); let red = sat((s.r - max(s.g, s.b)) * 3.6) * step(s.g, .2); let blue = sat((s.b - s.r) * 14);
    c = mix(s, mix(mix(s / CREAM * L.body.rgb, L.stripes.rgb * clamp(bright(s) / bright(RED), .25, 1.2), red), L.rear.rgb * clamp(bright(s) / bright(NAVY), .25, 1.2), blue), paint);
  }
  for (var k = 0; k < ${FIELDS.length} && !BARE; k++) {
    let r = field[k]; let q = p - r.xy; if (any(q < vec2f(0)) || any(q > r.zw)) { continue; } let ink = textureLoad(marks, vec2u(sheet[k].xy + q), 0); let edge = sat(min(min(q.x, q.y), min(r.z - q.x, r.w - q.y)) / 6);
    if (sheet[k].z < 1.5) { c = mix(c, L.rear.rgb, sat((bright(s) - 1.3 * bright(NAVY)) * 40)); c = mix(c, L.roof.rgb, ink.a); }
    else { let paper = vec3f(.80, .79, .75); c = mix(s, max(s, paper * (.90 + .1 * bright(s))), edge); c = mix(c, lin(vec3f(.086, .078, .06)), ink.a * .96); }
  }
  textureStore(now, at, vec4f(enc(c), 1));
}
fn sat(x: f32) -> f32 { return clamp(x, 0, 1); }`;

const linear = (hex: string) => [1, 3, 5].map(k => { const v = parseInt(hex.slice(k, k + 2), 16) / 255; return v <= .04045 ? v / 12.92 : ((v + .055) / 1.055) ** 2.4; });
/** All fields under and beside each other on one sheet. */
function places() { const o: [number, number][] = []; let x = 0, y = 0, row = 0; for (const f of FIELDS) { if (x + f.w > SHEET) { x = 0; y += row; row = 0; } o.push([x, y]); x += f.w; row = Math.max(row, f.h); } return { at: o, high: y + row }; }

/** The figures of all fields, turned and mirrored as the picture wants them. */
async function sheet(n: number): Promise<HTMLCanvasElement> {
  const c = document.createElement('canvas'), P = places(); c.width = SHEET; c.height = P.high; const g = c.getContext('2d')!, text = String(n).padStart(2, '0'); await Promise.all(['700', '500'].map(w => document.fonts.load(`${w} 200px Trollvei`, text))).catch(() => {});
  FIELDS.forEach((f, k) => {
    const [ox, oy] = P.at[k], size = f.high / (f.heavy ? .795 : .72), stroke = f.heavy ? size * .075 : 0; g.save(); g.beginPath(); g.rect(ox, oy, f.w, f.h); g.clip(); g.fillStyle = g.strokeStyle = INK; g.lineJoin = 'miter'; g.lineWidth = stroke; g.font = `${f.heavy ? 700 : 500} ${size}px Trollvei, sans-serif`; g.textBaseline = 'alphabetic';
    [...text].forEach((t, j) => {
      const m = g.measureText(t), u = -(m.actualBoundingBoxRight - m.actualBoundingBoxLeft) / 2, v = (m.actualBoundingBoxAscent - m.actualBoundingBoxDescent) / 2, x = ox + f.at[j][0] - f.x, y = oy + f.at[j][1] - f.y;
      if (f.turn === 0) g.setTransform(0, 1, 1, 0, x, y); else if (f.turn === 1) g.setTransform(0, -1, -1, 0, x, y); else g.setTransform(1, 0, 0, -1, x, y); g.fillText(t, u, v); if (stroke) g.strokeText(t, u, v);
    }); g.restore();
  }); return c;
}

/** The picture of the first livery to that of another one. orm: clear coat, roughness, metal of the same car. bare: it is that of the metal behind the bodywork, which has no numbers and no stickers. */
export async function repaint(d: GPUDevice, textures: Textures, picture: ImageBitmap, orm: GPUTexture, look: Livery, bare = false): Promise<GPUTexture> {
  const SIZE = bare ? 2048 : 4096; if (picture.width !== SIZE || picture.height !== SIZE || orm.width !== SIZE) throw new Error('the livery has another size'); const P = places(), c = await sheet(look.number), U = GPUTextureUsage;
  const marks = d.createTexture({ size: [c.width, c.height], format: 'rgba8unorm', usage: U.TEXTURE_BINDING | U.COPY_DST | U.RENDER_ATTACHMENT, label: 'start number' }); d.queue.copyExternalImageToTexture({ source: c }, { texture: marks, premultipliedAlpha: false }, [c.width, c.height]);
  const pipe = await d.createComputePipelineAsync({ label: 'livery', layout: 'auto', compute: { module: shader(d, `const BARE = ${bare};\n` + CODE.replace('@@', FIELDS.map((f, k) => `vec3f(${P.at[k][0]}.0, ${P.at[k][1]}.0, ${f.clean}.0)`).join(', ')), 'livery'), entryPoint: 'repaint' } }), strip = d.createTexture({ size: [SIZE, STRIP], format: 'rgba8unorm', usage: U.TEXTURE_BINDING | U.COPY_DST, label: 'livery, strip' }), trash: (GPUBuffer | GPUTexture)[] = [marks, strip];
  const t = textures.source(picture, { kind: 'color', label: `${bare ? 'under' : 'exterior'}, second livery`, change: (enc, tmp) => {
    for (let y = 0; y < SIZE; y += STRIP) {
      const u = d.createBuffer({ size: 80, usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST }); trash.push(u); d.queue.writeBuffer(u, 0, new Float32Array([look.body, look.stripes, look.rear, look.roof].flatMap(h => [...linear(h), 0]))); d.queue.writeBuffer(u, 64, new Uint32Array([y, 0, 0, 0])); enc.copyTextureToTexture({ texture: tmp, origin: [0, y] }, { texture: strip }, [SIZE, STRIP]);
      const p = enc.beginComputePass({ label: 'livery' }); p.setPipeline(pipe); p.setBindGroup(0, d.createBindGroup({ layout: pipe.getBindGroupLayout(0), entries: [strip.createView(), orm.createView(), marks.createView(), tmp.createView({ baseMipLevel: 0, mipLevelCount: 1 }), { buffer: u }].map((resource, binding) => ({ binding, resource })) })); p.dispatchWorkgroups(SIZE / 8, STRIP / 8); p.end();
    }
  } }); d.queue.onSubmittedWorkDone().then(() => trash.forEach(x => x.destroy())); return t;
}
