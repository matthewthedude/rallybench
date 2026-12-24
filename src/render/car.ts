/** The car: cabin, driver, steering wheel, outside. Baked materials, light from 24 directions measured in the live surroundings, sun with shadows. */
import { WIDE } from '../world/wide';
import { SECOND, repaint } from './paint';
import type { Gpu } from '../core/gpu';
import { bufferOf, shader, target } from '../core/gpu';
import type { Loader } from '../core/loader';
import type { Textures } from '../core/textures';
import type { CarState } from '../types';
import type { BodyMeta } from './body';
import { DEPTH, HDR, depthState, entry, layoutOf } from './layouts';
import { mat4, type Mat4 } from '../core/math';
import type { Hurt } from './hurt';
import commonCode from './wgsl/car_common.wgsl?raw';
import carCode from './wgsl/car.wgsl?raw';
import floorCode from './wgsl/car_floor.wgsl?raw';

export type DrawKind = 'opaque' | 'glass' | 'visor' | 'screen' | 'led' | 'emissive' | 'cutout' | 'mirror' | 'lamp' | 'print' | 'floor';
export interface Draw { kind: DrawKind; first: number; count: number; hero?: number; lod?: number; name?: string; index?: number; color?: number[]; strength?: number; light?: string }
interface NodeMeta { name: string; parent: string | null; lo: number[]; size: number[]; pivot?: number[]; axes?: number[][]; draws: Draw[] }
interface SetMeta { nodes: NodeMeta[]; /** skeleton of the driver: the 4th value of the place of a vertex says which bone moves it */ body?: BodyMeta; morph?: { nodes: string[]; angles: number[]; scale: number; first?: number; count?: number; /** right glove: three more shapes */ grip?: { first: number; count: number } }; /** no light maps: every point is lit by the lobes it faces */ plain?: boolean; prtScale: number[]; indScale?: number[]; fillScale?: number; emitScale?: number; [k: string]: any }

/** what the first picture needs; the underbody (`floor`) comes later */
export const SETS = ['cabin', 'driver', 'wheel', 'exterior'] as const; export type SetName = typeof SETS[number] | 'floor';
/** numbers of the nodes: those of the sets, the bones of the driver, the parts of the damaged car (hurt.ts) */
const NODE_FLOATS = 32, MAX_NODES = 64, BONES = 40, ALL_NODES = 170; export const HURT_NODES = MAX_NODES + BONES;

/** Materials of a set in another livery (paint.ts). */
export interface Paint { group: GPUBindGroup; plain: () => GPUBindGroup }
interface Node { meta: NodeMeta; id: number; rest: Mat4; inv: Mat4; local: Mat4 }
export interface CarSet { name: string; meta: SetMeta; vb: GPUBuffer; ib: GPUBuffer; group: GPUBindGroup; nodes: Node[]; morph: boolean; uniform: GPUBuffer; /** the same without light maps, for parts that are no longer where these were made */ plain: () => GPUBindGroup; /** both with another colour picture */ paint: (base: GPUTexture) => Paint; /** vertices of outside and cabin, triangles of the cabin, until the damaged car is made of them */ raw?: Uint8Array; rawIndex?: Uint8Array }

/** What to draw: which sets, which level, only what the driver's eyes can see. */
export interface CarView { sets: SetName[]; lod: number; hero: boolean; kinds: DrawKind[]; /** draws whose name begins like this are left out */ without?: string[]; /** level of the outside in this view, if it is another one: the lids of the underbody are sheets of the outside turned over */ outside?: number; /** the eye is lower than the floor of the car (CarPose.low) */ low?: boolean }
/** The underbody as it is drawn into the shadow maps. */
export const BELLY: CarView = { sets: ['floor'], lod: 1, hero: false, kinds: ['floor'], without: ['floor_lid', 'floor_open'] };

/** Which switch of F.lamps a lamp belongs to (0 = always off). */
const LAMP: Record<string, number> = { head: 1, aux: 2, brake: 3, rear: 4, indicator: 5, reverse: 6 };
/** Which pipeline: only depth; triangles turned around; the car fades (that of the opponent, see tag() in car.wgsl). */
export interface PipeOptions { depthOnly?: boolean; frontFace?: GPUFrontFace; fades?: boolean }
export class Car {
  readonly sets: Map<string, CarSet>; /** other colours than those of the set */ readonly paint = new Map<string, Paint>(); /** the bodywork and the metal behind it in the second livery, on the page of a race */ readonly second = new Map<string, Paint>(); /** the damaged car, once it is loaded */ hurt: Hurt | null = null; /** triangles of other sets that the underbody replaces, until it is shown */ private rough: Record<string, Uint32Array> | null = null; private whole = false; /** sheets of the old engine bay that the underbody has too: triangles of the set `under`, first and count per level */ private doubles: { ib: GPUBuffer; parts: [number, number][] } | null = null; readonly setLayout: GPUBindGroupLayout; readonly code: string; readonly layout: GPUBindGroupLayout; private pipes: Map<string, GPURenderPipeline>; private module: GPUShaderModule; readonly nodeBuf: GPUBuffer; private nodeData = new Float32Array(NODE_FLOATS * (MAX_NODES + BONES)); /** bones of the driver, 3 rows each: what they have done since the straight wheel (DriverBody.bones) */ readonly bones = new Float32Array(BONES * 12); private bonesWas: Float32Array | null = null; private list: Node[] = []; private tmp = mat4.create(); private tmp2 = mat4.create();
  readonly prev = new Map<number, Mat4>(); /** folder of the sets inside the assets */ folder = 'car';
  /** like: a second car of the same kind. It shares meshes, materials and pipelines with this one; poses, dents and colours are its own. */
  constructor(private gpu: Gpu, private frameLayout: GPUBindGroupLayout, private shared: string, private like: Car | null = null) {
    const { sto, tex, uni } = entry; const d = gpu.device; this.sets = like?.sets ?? new Map(); this.pipes = like?.pipes ?? new Map();
    this.layout = like?.layout ?? layoutOf(gpu, 'car', [sto(0), sto(1), tex(2, 'float', 'cube'), tex(3), tex(4, 'depth'), uni(5), tex(6), tex(7), tex(8)]);
    this.setLayout = like?.setLayout ?? layoutOf(gpu, 'car set', [tex(0), tex(1), tex(2), tex(3, 'float', '2d-array'), tex(4, 'float', '2d-array'), tex(5), tex(6), uni(7), sto(8), sto(9)]);
    for (let b = 0; b < BONES; b++) for (let k = 0; k < 3; k++) this.bones[b * 12 + k * 5] = 1; this.nodeBuf = d.createBuffer({ size: NODE_FLOATS * ALL_NODES * 4, usage: GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_DST, label: 'car nodes' }); this.code = `${shared}\n${commonCode}\n${carCode}\n${floorCode}`; this.module = like?.module ?? shader(d, this.code, 'car');
  }
  /** All parts that move. Those of a second car are made when the first one has them. */
  private get nodes(): Node[] { const L = this.like?.list; if (L) for (let k = this.list.length; k < L.length; k++) this.list.push({ ...L[k], local: mat4.create() }); return this.list; }

  async load(loader: Loader, textures: Textures, name: string) {
    const d = this.gpu.device, p = await loader.pack<SetMeta>(`${this.folder}/${name}.pack`), m = p.meta, U = GPUBufferUsage, f = (x: string) => `${this.folder}/${name}_${x}.avif`;
    const tiny = (c: number[], srgb = false, layers = 1) => { const t = d.createTexture({ size: [1, 1, layers], format: srgb ? 'rgba8unorm-srgb' : 'rgba8unorm', usage: 6 }); for (let l = 0; l < layers; l++) d.queue.writeTexture({ texture: t, origin: [0, 0, l] }, new Uint8Array(c), { bytesPerRow: 256 }, [1, 1]); return t; };
    const one = async (x: string, kind: 'color' | 'data' | 'normal', fallback: () => GPUTexture) => { try { return await textures.image(await loader.bytes(f(x)), { kind, label: `${name} ${x}` }); } catch (e) { console.warn(`${name}: no ${x}`); return fallback(); } };
    const many = async (x: string, fallback: () => GPUTexture) => { try { return await textures.array(await Promise.all([0, 1, 2, 3, 4, 5, 6, 7].map(k => loader.bytes(f(x + k)))), { kind: 'data', label: `${name} ${x}` }); } catch (e) { console.warn(`${name}: no ${x}`); return fallback(); } };
    const [vb, ib, base, nrm, orm, prt, ind, emit, fill, mp, mn] = await Promise.all([p.bytes('vb'), p.bytes('ib'), one('base', 'color', () => tiny([128, 128, 128, 255], true)), one('nrm', 'data', () => tiny([128, 128, 255, 255])), one('orm', 'data', () => tiny([0, 150, 0, 255])), m.plain ? Promise.resolve(tiny([90, 90, 90, 255], false, 8)) : many('prt', () => tiny([90, 90, 90, 255], false, 8)), m.indScale ? many('ind', () => tiny([0, 0, 0, 255], false, 8)) : Promise.resolve(tiny([0, 0, 0, 255], false, 8)), m.emitScale ? one('emit', 'color', () => tiny([0, 0, 0, 255], true)) : Promise.resolve(tiny([0, 0, 0, 255], true)), m.fillScale || name === 'exterior' ? one(m.fillScale ? 'fill' : 'below', 'data', () => tiny([0, 0, 0, 255])) : Promise.resolve(tiny([0, 0, 0, 255])), m.morph ? p.bytes('morph_pos') : Promise.resolve(null), m.morph ? p.bytes('morph_nrm') : Promise.resolve(null)]);
    for (const n of m.nodes) if (!n.parent && n.name.startsWith('wheel_') && m.nodes.some(h => h.name === n.name.replace('wheel', 'hub'))) n.parent = n.name.replace('wheel', 'hub');       // a wheel steers and moves with its hub
    for (const n of m.nodes) for (const x of n.draws) { if (x.kind === 'lamp') x.index = LAMP[x.light ?? ''] ?? 0; if (x.kind === 'glass') x.index = (x as { tint?: number[] }).tint?.every(k => k === 1) ? 1 : 0; }
    // light scales, morph table
    const u = new Float32Array(64), uu = new Uint32Array(u.buffer); for (let i = 0; i < 24; i++) { u[i] = m.prtScale?.[i] ?? 1; u[24 + i] = m.indScale?.[i] ?? 1; } u[48] = m.fillScale ?? 0; u[49] = m.emitScale ?? 0; u[51] = m.plain ? 1 : 0; u[58] = name === 'exterior' ? 1 : 0;
    if (m.morph) { uu[52] = m.morph.first ?? 0; uu[53] = m.morph.count ?? p.shape('morph_pos')[1]; u[54] = m.morph.scale; uu[55] = m.morph.angles.length; uu[56] = m.morph.grip?.first ?? 0; uu[57] = m.morph.grip?.count ?? 0; }
    const nodes: Node[] = m.nodes.map(meta => { const a = meta.axes ?? [[1, 0, 0], [0, 1, 0], [0, 0, 1]], c = meta.pivot ?? [0, 0, 0], rest = mat4.create(); for (let k = 0; k < 3; k++) for (let i = 0; i < 3; i++) rest[k * 4 + i] = a[k][i]; rest[12] = c[0]; rest[13] = c[1]; rest[14] = c[2]; return { meta, id: 0, rest, inv: mat4.invert(mat4.create(), rest), local: mat4.create() }; });
    for (const n of nodes) { n.id = this.nodes.length; this.nodes.push(n); if (n.id >= MAX_NODES) throw new Error('too many car nodes'); }
    const uniform = bufferOf(d, u, U.UNIFORM), pad = (x: Uint8Array | null) => bufferOf(d, x ?? new Uint8Array(16), U.STORAGE), views = [base, nrm, orm].map(t => t.createView());
    const bind = (u: GPUBuffer, from = views) => d.createBindGroup({ layout: this.setLayout, label: name, entries: [...from.map((resource, binding) => ({ binding, resource })), { binding: 3, resource: prt.createView({ dimension: '2d-array' }) }, { binding: 4, resource: ind.createView({ dimension: '2d-array' }) }, { binding: 5, resource: emit.createView() }, { binding: 6, resource: fill.createView() }, { binding: 7, resource: { buffer: u } }, { binding: 8, resource: { buffer: pad(mp) } }, { binding: 9, resource: { buffer: pad(mn) } }] });
    const plain = (from = views) => { const v = u.slice(); v[51] = 1; v[58] = 0; return bind(bufferOf(d, v, U.UNIFORM), from); }, paint = (t: GPUTexture): Paint => { const from = [t.createView(), views[1], views[2]]; return { group: bind(uniform, from), plain: () => plain(from) }; };
    this.sets.set(name, { name, meta: m, vb: bufferOf(d, vb, U.VERTEX | U.STORAGE, name + ' vertices'), ib: bufferOf(d, ib, U.INDEX, name + ' indices'), group: bind(uniform), nodes, morph: !!m.morph, uniform, plain: () => plain(), paint, ...(name === 'exterior' ? { raw: vb } : name === 'cabin' ? { raw: vb, rawIndex: ib } : {}) });
    if (p.has('cut_exterior')) { const a = await p.all('cut_exterior', 'cut_hurt', 'cut_under', 'over'); this.rough = { exterior: a.cut_exterior as Uint32Array, hurt: a.cut_hurt as Uint32Array, under: a.cut_under as Uint32Array }; this.doubles = { ib: bufferOf(d, a.over, U.INDEX, 'engine bay above the underbody'), parts: m.over! }; }
    if (WIDE && (name === 'exterior' || name === 'under')) try { const b = await createImageBitmap(new Blob([await loader.bytes(f('base')) as BlobPart]), { colorSpaceConversion: 'none', premultiplyAlpha: 'none' }); this.second.set(name, paint(await repaint(d, textures, b, orm, SECOND, name === 'under'))); b.close(); } catch (e) { console.warn('both cars look the same:', String(e)); }
  }

  /** Is there an underbody to be drawn? */
  get belly(): boolean { return this.like?.belly ?? this.whole; }
  /** What the open engine bay only shows to eyes above the floor of the car, once the underbody is there. */
  get over(): Car['doubles'] { return this.like ? this.like.over : this.whole ? this.doubles : null; }
  /** After everything has been loaded, between two pictures: the underbody takes the place of the rough parts that the whole car, the damaged one and what lies under its bodywork had there. Their triangles collapse. */
  bottom(damaged?: GPUBuffer) {
    if (this.whole || !this.sets.has('floor')) return; const none = new Uint32Array(3 * 64), q = this.gpu.queue; for (const [name, list] of Object.entries(this.rough ?? {})) { const ib = name === 'hurt' ? damaged : this.sets.get(name)?.ib; if (ib) for (let a = 0, b = 0; a < list.length; a = b) { b = a + 1; while (b < list.length && b - a < 64 && list[b] === list[b - 1] + 1) b++; q.writeBuffer(ib, list[a] * 12, none, 0, (b - a) * 3); } }
    this.rough = null; this.whole = true;
  }
  node(name: string): Node | undefined { return this.nodes.find(n => n.meta.name === name); }

  /** Set the turn of a node about the axes of its own frame: rotation vector in radians, and a shift. */
  pose(name: string, rx = 0, ry = 0, rz = 0, tx = 0, ty = 0, tz = 0) {
    for (const n of this.nodes) if (n.meta.name === name) {
      const a = Math.hypot(rx, ry, rz), m = this.tmp; if (a > 1e-9) mat4.axisAngle(m, rx / a, ry / a, rz / a, a); else mat4.translation(m, 0, 0, 0); m[12] = tx; m[13] = ty; m[14] = tz;
      mat4.mul(this.tmp2, n.rest, m); mat4.mul(n.local, this.tmp2, n.inv);
    }
  }

  /** Matrices of all nodes to the graphics card, and the step of each node since the last frame (now -> then) for the anti-aliasing. */
  upload() {
    const f = this.nodeData; for (const n of this.nodes) {
      const o = n.id * NODE_FLOATS, parent = n.meta.parent ? this.node(n.meta.parent) : undefined, w = parent && parent !== n ? mat4.mul(this.tmp, parent.local, n.local) : n.local, was = this.prev.get(n.id) ?? mat4.copy(mat4.create(), w), st = mat4.mul(this.tmp2, was, mat4.invRigid(this.tmp2, w));
      f.set([n.meta.lo[0], n.meta.lo[1], n.meta.lo[2], 0, n.meta.size[0], n.meta.size[1], n.meta.size[2], 0, w[0], w[4], w[8], w[12], w[1], w[5], w[9], w[13], w[2], w[6], w[10], w[14]], o);
      f.set([st[0], st[4], st[8], st[12], st[1], st[5], st[9], st[13], st[2], st[6], st[10], st[14]], o + 20); this.prev.set(n.id, mat4.copy(was, w));
    }
    const b = this.bones, was = this.bonesWas ?? b; for (let k = 0; k < BONES; k++) { const o = (MAX_NODES + k) * NODE_FLOATS + 8; f.set(b.subarray(k * 12, k * 12 + 12), o); f.set(was.subarray(k * 12, k * 12 + 12), o + 12); } (this.bonesWas ??= new Float32Array(b.length)).set(b); this.gpu.queue.writeBuffer(this.nodeBuf, 0, f);
  }

  pipe(kind: string, formats: GPUTextureFormat[], o: PipeOptions & { blend?: boolean }) {
    const key = this.key(kind, formats, o); let p = this.pipes.get(key); if (!p) this.pipes.set(key, p = this.gpu.device.createRenderPipeline(this.describe(kind, formats, o))); return p;
  }
  /** Pipelines that will be wanted in the middle of a drive. */
  async warm(kinds: DrawKind[], formats: GPUTextureFormat[], o: PipeOptions) { await Promise.all(kinds.map(async kind => { const q = { ...o, blend: kind === 'glass' }, key = this.key(kind, formats, q); if (!this.pipes.has(key)) this.pipes.set(key, await this.gpu.device.createRenderPipelineAsync(this.describe(kind, formats, q))); })); }
  private key(kind: string, formats: GPUTextureFormat[], o: PipeOptions) { return `${kind} ${formats} ${o.depthOnly} ${o.frontFace}${o.fades ? ' fades' : ''}`; }
  private describe(kind: string, formats: GPUTextureFormat[], o: PipeOptions & { blend?: boolean }): GPURenderPipelineDescriptor {
    const d = this.gpu.device, key = this.key(kind, formats, o), blend: GPUBlendState | undefined = o.blend ? { color: { srcFactor: 'one', dstFactor: 'one-minus-src-alpha' }, alpha: { srcFactor: 'zero', dstFactor: 'one' } } : undefined;
    return { label: `car ${key}`, layout: d.createPipelineLayout({ bindGroupLayouts: [this.frameLayout, this.layout, this.setLayout] }),
      vertex: { module: this.module, entryPoint: o.depthOnly ? 'car_depth' : kind === 'floor' ? 'floor_vertex' : 'car_vertex', buffers: [{ arrayStride: 20, attributes: [{ shaderLocation: 0, offset: 0, format: 'unorm16x4' }, { shaderLocation: 1, offset: 8, format: 'snorm16x2' }, { shaderLocation: 2, offset: 12, format: 'snorm8x4' }, { shaderLocation: 3, offset: 16, format: 'unorm16x2' }] }] },
      ...(o.depthOnly ? {} : { fragment: { module: this.module, entryPoint: `car_${kind}${formats.length > 1 && !blend ? '_two' : ''}`, ...(o.fades ? { constants: { FADES: 1 } } : {}), targets: formats.map((format, i) => ({ format, ...(blend ? i ? { writeMask: 0 } : { blend } : {}), ...(kind === 'print' ? { writeMask: 8 } : {}) })) } }), primitive: { topology: 'triangle-list', cullMode: o.depthOnly || kind === 'glass' || kind === 'print' ? 'none' : 'back', frontFace: o.frontFace ?? 'ccw' }, depthStencil: o.depthOnly ? { ...depthState(), depthBias: -2, depthBiasSlopeScale: -2 } : depthState(!o.blend && kind !== 'print') };
  }

  draw(pass: GPURenderPassEncoder | GPURenderBundleEncoder, frame: GPUBindGroup, offsets: number[], group: GPUBindGroup, v: CarView, formats: GPUTextureFormat[], o: PipeOptions = {}) {
    pass.setBindGroup(0, frame, offsets); pass.setBindGroup(1, group);
    for (const name of v.sets) {
      const s = this.sets.get(name), hurt = this.hurt?.on ? this.hurt : null, bent = name === 'exterior' ? hurt : null, walls = name === 'cabin' ? hurt?.cabin : null, belly = name === 'floor' ? hurt?.belly : null; if (!s) continue; pass.setBindGroup(2, this.paint.get(name)?.group ?? s.group); pass.setVertexBuffer(0, walls?.vb ?? belly ?? s.vb); pass.setIndexBuffer(walls?.ib ?? s.ib, 'uint32'); const has = s.nodes.some(n => n.meta.draws.some(x => (x.lod ?? 0) === v.lod)), lod = has ? v.lod : 0;
      for (const kind of v.kinds) { let set = false; for (const n of s.nodes) if (!bent || n.meta.name !== 'body' && !bent.lost.has(n.meta.name)) for (const x of n.meta.draws) { if ((kind === 'print' ? x.kind !== 'glass' : x.kind !== kind) || (x.lod ?? 0) !== (x.name?.startsWith('floor_lid') ? v.outside ?? lod : lod) || (v.hero && x.hero === 0) || v.without?.some(w => x.name?.startsWith(w)) || (belly ? hurt!.hides(x.name, v.low) : x.name?.startsWith('floor_open'))) continue; if (!set) { pass.setPipeline(this.pipe(kind, formats, { ...o, blend: kind === 'glass' })); set = true; } const id = n.id | (((x.index ?? 0) & 255) << 8), more = x.name && walls?.more.get(x.name); pass.drawIndexed(x.count, 1, x.first, 0, id); if (more) pass.drawIndexed(more[1], 1, more[0], 0, id); } }
      bent?.draw(pass, v, lod, formats, o);
    }
  }
}
