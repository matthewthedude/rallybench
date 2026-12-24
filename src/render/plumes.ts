/** Steam out of the engines of broken cars on the graphics card, for fx.ts. What is where follows from src/fx/steam.ts and the shaders steam.wgsl and steam_draw.wgsl.
 * The parcels are drawn into three small pictures, each half as large as the one before. The nearer the steam, the smaller the first of them is, so a plume costs about the same from near and from far; each parcel goes where it is a few pixels wide. From the coarsest to the finest one adds to the next, the finest one then goes over the world, and there the wisps that are finer than the parcels are put in. */
import { shader, target } from '../core/gpu';
import { TOP } from '../fx/leaks';
import { BLOB, BLOCK, CELLS, NOZZLE, PARCEL, PARCELS, SETS, STRANDS, Steam, type Broken } from '../fx/steam';
import steamCode from '../fx/steam.wgsl?raw';
import tornCode from '../fx/steam_torn.wgsl?raw';
import { HDR, entry, layoutOf } from './layouts';
import type { FrameInput } from './parts';
import type { Renderer } from './renderer';
import type { Spray } from './spray';

/** So many sizes of the small pictures, as in steam.wgsl, the largest half as large as the world, and so many of them that are in use at a time; metres that the thinnest parcels are wide. */
const LEVELS = 6, USED = 3, THREAD = .013;
/** Points along the cube with the fine wisps. */
const TORN = 64;
/** Metres up to which a plume gets all of its parcels. */
const NEAR = 3.4;

/** What the graphics card holds of the steam of one car. */
interface Plume { steam: Steam; /** the upper side of the car, and which one it is */ top: GPUTexture; shape: number; /** its nozzles, and which ones */ nozzles: GPUBuffer; sets: number; block: GPUBuffer; draws: GPUBuffer; work: GPUBindGroup; made: GPUBindGroup; read: GPUBindGroup; list: GPUBindGroup; /** it is that of the opponent */ his: boolean }

/** Half floats of numbers that are neither tiny nor huge. */
const halves = (f: Float32Array): Uint16Array<ArrayBuffer> => { const u = new Uint32Array(f.buffer, f.byteOffset, f.length), o = new Uint16Array(f.length); for (let k = 0; k < f.length; k++) { const e = (u[k] >>> 23 & 255) - 112; o[k] = u[k] >>> 16 & 0x8000 | (e <= 0 ? 0 : e > 30 ? 0x7bff : e << 10 | u[k] >>> 13 & 1023); } return o; };

export class Plumes {
  /** plumes of this picture */ count = 0; /** size of the largest of the small pictures; pixels that a parcel is wide at least in the finest one that is in use, and which one that is */ readonly size = [1, 1, 1, 0]; /** the small pictures: light, distance */ light: GPUTexture | null = null; way: GPUTexture | null = null; /** bindings of the steam in the drawing shaders */ readonly listLayout: GPUBindGroupLayout;
  private plumes: Plume[] = []; private me = {} as Broken; private broken: Broken[] = []; private rect = [0, 0, 1, 1]; private end!: GPUTexture; private ending!: GPUBindGroup; private lines: number[] = []; private levels: GPUBindGroup[] = []; private views: GPUTextureView[][] = []; private bound: unknown[] = []; private readonly zero = new Uint32Array(USED * 4).map((_, k) => k % 4 === 0 ? 8 : k % 4 === 3 ? (k >> 2) * PARCELS : 0);
  private workLayout: GPUBindGroupLayout; private madeLayout: GPUBindGroupLayout; private readLayout: GPUBindGroupLayout; private move!: GPUComputePipeline; private dense!: GPUComputePipeline; private lit!: GPUComputePipeline; private draw!: GPURenderPipeline; private up!: GPURenderPipeline; private far!: GPURenderPipeline; private cover!: GPURenderPipeline; private torn!: GPUBindGroup;

  constructor(private R: Renderer) {
    const { uni, sto, rw, tex } = entry; this.workLayout = layoutOf(R.gpu, 'fx steam, work', [uni(0, false, 4), rw(1), rw(2), rw(3), rw(4), tex(5, 'float', '2d', 4), sto(6, 4)]); this.madeLayout = layoutOf(R.gpu, 'fx steam, grid', [{ binding: 0, visibility: 4, storageTexture: { access: 'write-only', format: HDR, viewDimension: '3d' } }]); this.readLayout = layoutOf(R.gpu, 'fx steam, light', [tex(1, 'float', '3d', 4)]); this.listLayout = layoutOf(R.gpu, 'fx steam, list', [sto(0, 1)]);
  }

  /** head = what all shaders of the effects share, air = layout with the numbers of a spray alone, draw = makes a pipeline out of the drawing shaders */
  async load(head: string, air: GPUBindGroupLayout, draw: (vertex: string, fragment: string, targets: GPUColorTargetState[], topology: GPUPrimitiveTopology, ...more: GPUBindGroupLayout[]) => Promise<GPURenderPipeline>, over: GPUColorTargetState) {
    const R = this.R, d = R.gpu.device, module = shader(d, head + steamCode, 'fx steam'), c = (entryPoint: string, ...l: GPUBindGroupLayout[]) => d.createComputePipelineAsync({ label: entryPoint, layout: d.createPipelineLayout({ bindGroupLayouts: [R.frameLayout, air, this.workLayout, ...l] }), compute: { module, entryPoint } });
    const one: GPUBlendComponent = { srcFactor: 'one', dstFactor: 'one' }, sum = [HDR, HDR].map(format => ({ format, blend: { color: one, alpha: one } }));
    const fine = layoutOf(R.gpu, 'fx steam, wisps', [entry.tex(1, 'float', '3d', 2), entry.smp(2)]);
    [this.move, this.dense, this.lit, this.draw, this.up, this.far, this.cover] = await Promise.all([c('steam_move'), c('steam_dense', this.madeLayout), c('steam_light', this.readLayout), draw('steam_vertex', 'steam_fragment', sum, 'triangle-strip', this.listLayout), draw('over_vertex', 'steam_up', sum, 'triangle-list'), draw('over_vertex', 'steam_end', [{ format: 'r16float' }], 'triangle-list'), draw('over_vertex', 'steam_over', [over], 'triangle-list', fine), this.tear(fine)]);
  }
  /** The cube with the fine wisps and all its smaller levels. */
  private async tear(layout: GPUBindGroupLayout) {
    const d = this.R.gpu.device, module = shader(d, tornCode, 'fx steam, wisps'), mips = 5, cube = (label: string, format: GPUTextureFormat, mipLevelCount: number) => d.createTexture({ label, size: [TORN, TORN, TORN], dimension: '3d', format, mipLevelCount, usage: GPUTextureUsage.STORAGE_BINDING | GPUTextureUsage.TEXTURE_BINDING }), rough = cube('fx steam, wisps, rough', 'r32float', 1), made = cube('fx steam, wisps', 'rgba8snorm', mips), at = (t: GPUTexture, k: number) => t.createView({ baseMipLevel: k, mipLevelCount: 1 });
    const [stir, slopes, smaller] = await Promise.all(['stir', 'slopes', 'smaller'].map(entryPoint => d.createComputePipelineAsync({ label: `fx steam ${entryPoint}`, layout: 'auto', compute: { module, entryPoint } }))), enc = d.createCommandEncoder({ label: 'fx steam, wisps' });
    const run = (q: GPUComputePipeline, slot: number, to: GPUTextureView, n: number, from?: GPUTextureView) => { const p = enc.beginComputePass(); p.setPipeline(q); p.setBindGroup(0, d.createBindGroup({ layout: q.getBindGroupLayout(0), entries: [{ binding: slot, resource: to }, ...(from ? [{ binding: 2, resource: from }] : [])] })); p.dispatchWorkgroups(Math.ceil(n / 4), Math.ceil(n / 4), Math.ceil(n / 4)); p.end(); };
    run(stir, 1, at(rough, 0), TORN); run(slopes, 0, at(made, 0), TORN, at(rough, 0)); for (let k = 1; k < mips; k++) run(smaller, 0, at(made, k), TORN >> k, at(made, k - 1)); d.queue.submit([enc.finish()]); rough.destroy();
    this.torn = d.createBindGroup({ label: 'fx steam, wisps', layout, entries: [{ binding: 1, resource: made.createView() }, { binding: 2, resource: d.createSampler({ label: 'fx steam, wisps', addressModeU: 'repeat', addressModeV: 'repeat', addressModeW: 'repeat', magFilter: 'linear', minFilter: 'linear', mipmapFilter: 'linear' }) }] });
  }

  private plume(): Plume {
    const d = this.R.gpu.device, U = GPUBufferUsage, buf = (label: string, size: number, usage: number) => d.createBuffer({ label: 'fx steam' + label, size, usage }), b = (binding: number, buffer: GPUBuffer) => ({ binding, resource: { buffer } }), g = (label: string, layout: GPUBindGroupLayout, entries: GPUBindGroupEntry[]) => d.createBindGroup({ label: 'fx steam' + label, layout, entries });
    const block = buf('', BLOCK * 4, U.UNIFORM | U.COPY_DST), draws = buf(', draws', USED * 16, U.STORAGE | U.INDIRECT | U.COPY_DST), blobs = buf(', list', PARCELS * USED * BLOB, U.STORAGE), nozzles = buf(', nozzles', SETS * STRANDS * NOZZLE * 4, U.STORAGE | U.COPY_DST), grid = d.createTexture({ label: 'fx steam, grid', size: [...CELLS], dimension: '3d', format: HDR, usage: GPUTextureUsage.STORAGE_BINDING | GPUTextureUsage.TEXTURE_BINDING }).createView(), top = d.createTexture({ label: 'fx steam, bodywork', size: [TOP.nx, TOP.ny], format: HDR, usage: GPUTextureUsage.TEXTURE_BINDING | GPUTextureUsage.COPY_DST });
    return { his: false, top, shape: -1, nozzles, sets: -1, steam: new Steam(), block, draws, work: g('', this.workLayout, [b(0, block), b(1, buf(', parcels', PARCELS * PARCEL, U.STORAGE)), b(2, buf(', cells', CELLS[0] * CELLS[1] * CELLS[2] * 4, U.STORAGE)), b(3, blobs), b(4, draws), { binding: 5, resource: top.createView() }, b(6, nozzles)]), made: g(', grid', this.madeLayout, [{ binding: 0, resource: grid }]), read: g(', light', this.readLayout, [{ binding: 1, resource: grid }]), list: g(', list', this.listLayout, [b(0, blobs)]) };
  }

  /** Steam of the cars whose radiator leaks, the farthest one first. room = how much detail there may be, 0 … 1. */
  list(i: FrameInput, room: number): number {
    const q = this.R.gpu.queue, L = this.broken, c = this.me, r = this.rect; this.count = L.length = 0; if (i.damage && i.state) { c.car = i.car; c.state = i.state; c.damage = i.damage; c.past = i.past; L.push(c); } if (i.others) L.push(...i.others);
    const far = (q: Broken) => Math.hypot(q.car[12] - i.camera[12], q.car[13] - i.camera[13], q.car[14] - i.camera[14]); if (L.length > 1) L.sort((a, b) => far(b) - far(a)); r[0] = r[1] = 1; r[2] = r[3] = 0; let near = 1e9;
    for (const k of L) {
      if (!(k.damage.t > k.damage.state.steam)) continue; const p = this.plumes[this.count] ??= this.plume(), s = p.steam; if (!s.set(k, i.breeze ?? i.wind, i.camera, i.tanX, i.tanY, i.cockpit && k === c, room * Math.min(1, NEAR / Math.max(far(k), 1)))) continue;
      if (p.shape !== s.shape) { p.shape = s.shape; q.writeTexture({ texture: p.top }, halves(s.top), { bytesPerRow: TOP.nx * 8 }, [TOP.nx, TOP.ny]); } if (p.sets !== s.sets) { p.sets = s.sets; q.writeBuffer(p.nozzles, 0, s.nozzles); } q.writeBuffer(p.block, 0, s.f); q.writeBuffer(p.draws, 0, this.zero); p.his = k !== c; this.count++; near = Math.min(near, Math.max(far(k) - 2, .8)); r[0] = Math.min(r[0], s.rect[0]); r[1] = Math.min(r[1], s.rect[1]); r[2] = Math.max(r[2], s.rect[2]); r[3] = Math.max(r[3], s.rect[3]);
    }
    // the finest picture that is worth it: there the thinnest parcels are one or two pixels wide. They get thinner bit by bit, so nobody sees when the next picture takes over
    const thin = THREAD * this.size[0] * .5 / (i.tanX * near); this.size[3] = Math.max(0, Math.min(LEVELS - USED, Math.floor(Math.log2(thin)))); this.size[2] = Math.max(.75, thin / 2 ** this.size[3]); return this.count;
  }
  /** The nearest plume belongs to the opponent. */
  get his() { return this.plumes[this.count - 1]?.his ?? false; }

  /** Where all parcels are, how much light reaches them. own = the spray of the own car, L = those that are to be seen. */
  compute(p: GPUComputePassEncoder, off: number[], own: Spray, L: Spray[]) {
    for (let k = 0; k < this.count; k++) {
      const q = this.plumes[k], s = q.his ? L.find(s => s.his) ?? own : own, n = Math.ceil(q.steam.count / 64); p.setBindGroup(0, s.frame, off); p.setBindGroup(1, s.air); p.setBindGroup(2, q.work); p.setPipeline(this.move); p.dispatchWorkgroups(n);
      p.setBindGroup(3, q.made); p.setPipeline(this.dense); p.dispatchWorkgroups(CELLS[0] / 4, CELLS[1] / 4, CELLS[2] / 4); p.setBindGroup(3, q.read); p.setPipeline(this.lit); p.dispatchWorkgroups(n);
    }
  }

  /** Small pictures as large as this one needs them. What is no longer used goes to `old`. */
  fit(picture: GPUTexture, own: Spray, front: GPUTexture, old: GPUTexture[]) {
    if (!this.count && !this.light) return; const R = this.R, d = R.gpu.device, w = Math.ceil(picture.width / 2), h = Math.ceil(picture.height / 2), depth = R.t.depth;
    if (this.light?.width !== w || this.light.height !== h) { if (this.light) old.push(this.light, this.way!, this.end); let y = 0; this.lines = Array.from({ length: LEVELS }, (_, k) => { const at = y; y += Math.max(1, h >> k); return at; }); this.end = target(d, { w, h: y, format: 'r16float', label: 'fx steam, behind' }); this.light = target(d, { w, h, format: HDR, mips: LEVELS, label: 'fx steam' }); this.way = target(d, { w, h, format: HDR, mips: LEVELS, label: 'fx steam, distance' }); this.size[0] = w; this.size[1] = h; }
    const now = [this.light, front, depth]; if (now.every((v, k) => v === this.bound[k])) return; this.bound = now; const at = (t: GPUTexture, k: number) => t.createView({ baseMipLevel: k, mipLevelCount: 1 });
    this.views = Array.from({ length: LEVELS }, (_, k) => [at(this.light!, k), at(this.way!, k)]); this.ending = own.bind(R.white, R.white, depth, front); this.levels = this.views.map((_, k) => own.bind(this.end, R.white, depth, front, ...(k + 1 < LEVELS ? this.views[k + 1] as [GPUTextureView, GPUTextureView] : [])));
  }

  private scissor(p: GPURenderPassEncoder, w: number, h: number, more: number, line = 0) { const [x0, y0, x1, y1] = this.rect, x = Math.max(0, Math.floor(x0 * w) - more), y = Math.max(0, Math.floor(y0 * h) - more); p.setScissorRect(x, y + line, Math.max(0, Math.min(w, Math.ceil(x1 * w) + more) - x), Math.max(0, Math.min(h, Math.ceil(y1 * h) + more) - y)); }

  /** The small pictures, the coarsest one first. */
  pictures(enc: GPUCommandEncoder, off: number[]) {
    const R = this.R, base = this.size[3], last = Math.min(base + USED, LEVELS) - 1, w = (k: number) => Math.max(1, this.size[0] >> k), h = (k: number) => Math.max(1, this.size[1] >> k);
    const e = enc.beginRenderPass({ label: 'fx steam, behind', colorAttachments: [{ view: this.end.createView(), loadOp: 'clear', storeOp: 'store', clearValue: [0, 0, 0, 0] }], timestampWrites: R.timer.pass('fx steam') }); e.setBindGroup(0, R.group, off); e.setBindGroup(1, this.ending); e.setPipeline(this.far); for (let k = base; k <= last; k++) { e.setViewport(0, this.lines[k], w(k), h(k), 0, 1); this.scissor(e, w(k), h(k), 2, this.lines[k]); e.draw(3); } e.end();
    for (let k = last; k >= base; k--) {
      const p = enc.beginRenderPass({ label: 'fx steam', colorAttachments: this.views[k].map(view => ({ view, loadOp: 'clear', storeOp: 'store', clearValue: [0, 0, 0, 0] })), timestampWrites: R.timer.pass('fx steam') }); this.scissor(p, w(k), h(k), 2);
      p.setBindGroup(0, R.group, off); p.setBindGroup(1, this.levels[k]); if (k < last) { p.setPipeline(this.up); p.draw(3); } p.setPipeline(this.draw); for (let n = 0; n < this.count; n++) { const q = this.plumes[n]; p.setBindGroup(2, q.list); p.drawIndirect(q.draws, (k - base) * 16); } p.end();
    }
  }
  /** Over the world, with the bindings of a spray. */
  over(p: GPURenderPassEncoder, W: number, H: number) { this.scissor(p, W, H, 0); p.setPipeline(this.cover); p.setBindGroup(2, this.torn); p.draw(3); p.setScissorRect(0, 0, W, H); }
}
