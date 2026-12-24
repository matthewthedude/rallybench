/**
 * Water in the air around the car: what the tyres throw, sheets out of puddles, mist behind the car. See docs/fx.md.
 *
 *   const fx = new Effects(renderer); await fx.load(loader);      // that is all: afterwards everything runs with every picture
 *
 * src/fx/emit.ts makes a short list of jobs out of the state of the car, compute shaders make drops and mist out of it, move and light them, and two passes draw them over the finished picture of the world
 * (after anti-aliasing and motion blur, which would wash out drops that are thinner than a pixel; edges and motion blur of their own).
 * What belongs to one car is in spray.ts: in an online race both cars have a spray.
 */
import { shader, target } from '../core/gpu';
import type { Loader } from '../core/loader';
import birthCode from '../fx/birth.wgsl?raw';
import cloudCode from '../fx/cloud.wgsl?raw';
import commonCode from '../fx/common.wgsl?raw';
import drawCode from '../fx/draw.wgsl?raw';
import lightCode from '../fx/light.wgsl?raw';
import makeCode from '../fx/make.wgsl?raw';
import moveCode from '../fx/move.wgsl?raw';
import flameCode from '../fx/flame.wgsl?raw';
import rainCode from '../fx/rain.wgsl?raw';
import sheetCode from '../fx/sheet.wgsl?raw';
import steamDrawCode from '../fx/steam_draw.wgsl?raw';
import type { Bits } from './bits';
import { DEPTH, HDR, VIEW_BYTES, depthState, entry, layoutOf } from './layouts';
import type { FrameInput, WorldView } from './parts';
import { Plumes } from './plumes';
import type { Renderer } from './renderer';
import { SHARED } from './shared';
import { Spray, WHERE, type Kit } from './spray';

const PATTERN = 1024, ROWS = 24, RAIN = 9000;
/** The spray of the opponent: metres up to which all of its drops are made and beyond which there is none. */
const NEAR = 14, FAR = 170;

export class Effects {
  /** for measurements, what is left out: 1 drops, 2 parcels of mist, 4 rain, 8 sheets, 16 everything that is computed, 32 picture of the mist, 64 all that is drawn over the world, 128 the mist over it, 256 clouds after a blow, 512 steam, 1024 the spray of the opponent */ skip = 0;
  /** what the own car throws, what the opponent throws, and those of this picture that are to be seen, the farther car first */ private own!: Spray; private his: Spray | null = null; private sprays: Spray[] = []; private kit!: Kit; private busy = false; private rain = 0; /** pictures of another size, still in use until the next picture */ private old: GPUTexture[] = [];
  private pipe!: Record<'birthDrops' | 'birthPuffs' | 'moveDrops' | 'movePuffs' | 'moveClouds' | 'settle', GPUComputePipeline>; private blobPipe!: GPURenderPipeline; private mistPipe!: GPURenderPipeline; private streakPipe!: GPURenderPipeline; private sheetPipe!: GPURenderPipeline; private rainPipe!: GPURenderPipeline; private flamePipe!: GPURenderPipeline; private smokePipe!: GPURenderPipeline; private flameWet!: GPURenderPipeline[]; private whirls!: GPUBindGroup; private veilPipe!: GPURenderPipeline;
  /** steam of broken engines */ private steam!: Plumes; private steaming = 0;
  /** solid bits share the pass that moves everything */
  private bits: Bits | undefined;

  constructor(private R: Renderer) {}

  async load(_loader: Loader) {
    const R = this.R; this.bits = R.parts.find(p => p.name === 'bits') as Bits | undefined; const d = R.gpu.device, { tex, uni, sto, rw } = entry;
    const birthLayout = layoutOf(R.gpu, 'fx birth', [uni(0, false, 4), sto(1, 4), rw(2), rw(3)]), moveLayout = layoutOf(R.gpu, 'fx move', [uni(0, false, 4), sto(1, 4), rw(2), rw(3), rw(4), rw(5), rw(6)]), drawLayout = layoutOf(R.gpu, 'fx draw', [uni(0, false, 3), sto(1, 1), sto(2, 1), tex(3, 'depth', '2d', 2), tex(4, 'depth', '2d', 2), tex(5, 'float', '2d', 3), tex(6, 'float', '2d', 3), tex(7, 'float', '2d', 2), entry.smp(8), sto(9, 1), sto(10, 1), tex(11, 'float', '2d', 2), tex(12, 'float', '2d', 2), tex(13, 'float', '2d', 2)]); const air = layoutOf(R.gpu, 'fx air', [uni(0)]), whirls = layoutOf(R.gpu, 'fx whirls', [tex(0, 'float', '3d', 2), entry.smp(1)]), plumes = this.steam = new Plumes(R);
    const head = `${SHARED}\n${commonCode}\n`, mb = shader(d, head + birthCode, 'fx birth'), mm = shader(d, `${head}${lightCode}\n${moveCode}\n${cloudCode}`, 'fx move'), md = shader(d, `${head}${lightCode}\n${drawCode}\n${sheetCode}\n${rainCode}\n${flameCode}\n${steamDrawCode}`, 'fx draw'), lay = (...l: GPUBindGroupLayout[]) => d.createPipelineLayout({ bindGroupLayouts: [R.frameLayout, ...l] });
    const c = (module: GPUShaderModule, entryPoint: string, ...l: GPUBindGroupLayout[]) => d.createComputePipelineAsync({ label: entryPoint, layout: lay(...l), compute: { module, entryPoint } }), one = (dstFactor: GPUBlendFactor): GPUBlendComponent => ({ srcFactor: 'one', dstFactor });
    const draw = (vertex: string, fragment: string, targets: GPUColorTargetState[], topology: GPUPrimitiveTopology, ...more: GPUBindGroupLayout[]) => d.createRenderPipelineAsync({ label: fragment, layout: lay(drawLayout, ...more), vertex: { module: md, entryPoint: vertex }, fragment: { module: md, entryPoint: fragment, targets }, primitive: { topology } }), sum = { color: one('one'), alpha: one('one') };
    // the flames once more for the mirrored picture of the wet road, which has a depth buffer: their light, then how far away it is
    const wet = (fragment: string, target: GPUColorTargetState, marks: boolean) => d.createRenderPipelineAsync({ label: fragment, layout: lay(air, whirls), vertex: { module: md, entryPoint: 'flame_vertex' }, fragment: { module: md, entryPoint: fragment, targets: [target] }, primitive: { topology: 'triangle-strip' }, depthStencil: depthState(marks) });
    const over = (color: GPUBlendFactor): GPUColorTargetState => ({ format: HDR, writeMask: 7, blend: { color: one(color), alpha: one('one') } });
    const [birthDrops, birthPuffs, moveDrops, movePuffs, moveClouds, settle, blob, mist, streak, sheet, rain, flame, veil, made] = await Promise.all([c(mb, 'birth_drops', birthLayout), c(mb, 'birth_puffs', birthLayout), c(mm, 'move_drops', moveLayout), c(mm, 'move_puffs', moveLayout), c(mm, 'move_clouds', moveLayout), c(mm, 'settle', moveLayout), draw('blob_vertex', 'blob_fragment', [{ format: HDR, blend: sum }, { format: WHERE, blend: sum }], 'triangle-strip'),
      draw('over_vertex', 'mist_over', [over('src-alpha')], 'triangle-list'), draw('streak_vertex', 'streak_fragment', [over('one-minus-src-alpha')], 'triangle-strip'), draw('sheet_vertex', 'sheet_fragment', [over('one-minus-src-alpha')], 'triangle-strip'), draw('rain_vertex', 'rain_fragment', [over('one-minus-src-alpha')], 'triangle-strip'), draw('flame_vertex', 'flame_fragment', [over('one')], 'triangle-strip', whirls), draw('over_vertex', 'veil_fragment', [{ format: HDR, blend: sum }, { format: WHERE, blend: sum }], 'triangle-list'), this.tear(), plumes.load(`${head}${lightCode}\n`, air, draw, over('one-minus-src-alpha'))]);
    [this.smokePipe, ...this.flameWet] = await Promise.all([draw('smoke_vertex', 'smoke_fragment', [over('one-minus-src-alpha')], 'triangle-strip', whirls), wet('flame_mirrored', over('one'), false), wet('flame_mark', { format: HDR, writeMask: 0 }, true)]); this.whirls = this.corners(whirls); R.parts.push({ name: 'flames', draw() {}, late: (p, v) => this.wet(p, v) });
    this.pipe = { birthDrops, birthPuffs, moveDrops, movePuffs, moveClouds, settle }; this.blobPipe = blob; this.mistPipe = mist; this.streakPipe = streak; this.sheetPipe = sheet; this.rainPipe = rain; this.flamePipe = flame; this.veilPipe = veil; this.kit = { birth: birthLayout, move: moveLayout, air, draw: drawLayout, none: target(d, { w: 1, h: 1, format: DEPTH, label: 'fx no bonnet' }), ...made }; this.own = new Spray(R, this.kit); this.hook();
  }

  /** 32 x 32 x 32 corners with three random numbers -1 … 1 each, for whirl() in flame.wgsl. */
  private corners(layout: GPUBindGroupLayout): GPUBindGroup {
    const d = this.R.gpu.device, n = 32, t = d.createTexture({ label: 'whirls', dimension: '3d', size: [n, n, n], format: 'rgba8snorm', usage: GPUTextureUsage.TEXTURE_BINDING | GPUTextureUsage.COPY_DST }), v = new Int8Array(n ** 3 * 4); let x = 0x2f6e2b1; for (let k = 0; k < v.length; k++) { x ^= x << 13; x ^= x >>> 17; x ^= x << 5; v[k] = (x >>> 8) % 255 - 127; }
    d.queue.writeTexture({ texture: t }, v, { bytesPerRow: n * 4, rowsPerImage: n }, [n, n, n]); const wrap = d.createSampler({ label: 'whirls', magFilter: 'linear', minFilter: 'linear', addressModeU: 'repeat', addressModeV: 'repeat', addressModeW: 'repeat' }); return d.createBindGroup({ layout, entries: [{ binding: 0, resource: t.createView() }, { binding: 1, resource: wrap }] });
  }

  /** The pattern in which the sheets tear, with all its smaller levels. */
  private async tear(): Promise<Pick<Kit, 'pattern' | 'smeared' | 'wrap'>> {
    const d = this.R.gpu.device, m = shader(d, makeCode, 'fx pattern'), mips = 8, make = (w: number, label: string, h = PATTERN) => d.createTexture({ label, size: [w, h], format: 'rgba8unorm', mipLevelCount: mips, usage: GPUTextureUsage.STORAGE_BINDING | GPUTextureUsage.TEXTURE_BINDING }), v = (t: GPUTexture, k: number) => t.createView({ baseMipLevel: k, mipLevelCount: 1 });
    const pattern = make(PATTERN, 'fx pattern'), smeared = make(PATTERN / 4, 'fx pattern, smeared'), wrap = d.createSampler({ label: 'fx wrap', addressModeU: 'repeat', addressModeV: 'repeat', magFilter: 'linear', minFilter: 'linear', mipmapFilter: 'linear', maxAnisotropy: 12 });
    const pipes = await Promise.all(['make', 'smear', 'half'].map(entryPoint => d.createComputePipelineAsync({ label: `fx ${entryPoint}`, layout: 'auto', compute: { module: m, entryPoint } }))), enc = d.createCommandEncoder({ label: 'fx pattern' });
    const run = (q: GPUComputePipeline, to: GPUTextureView, w: number, h: number, from?: GPUTextureView) => { const p = enc.beginComputePass(); p.setPipeline(q); p.setBindGroup(0, d.createBindGroup({ layout: q.getBindGroupLayout(0), entries: [{ binding: 0, resource: to }, ...(from ? [{ binding: 1, resource: from }] : [])] })); p.dispatchWorkgroups(Math.ceil(w / 8), Math.ceil(h / 8)); p.end(); };
    run(pipes[0], v(pattern, 0), PATTERN, PATTERN); run(pipes[1], v(smeared, 0), PATTERN / 4, PATTERN, v(pattern, 0)); for (const t of [pattern, smeared]) for (let k = 1; k < mips; k++) run(pipes[2], v(t, k), t.width >> k, t.height >> k, v(t, k - 1));
    d.queue.submit([enc.finish()]); return { pattern, smeared, wrap };
  }

  private hook() { this.R.before.push((enc, i) => this.early(enc, i)); const b = this.bits; if (b) b.held = true; this.R.over.push((enc, i, picture, front) => { if (!this.late(enc, i, picture, front)) b?.over(enc, picture, front); }); }

  /** Flames in the mirrored picture. */
  private wet(p: GPURenderPassEncoder, v: WorldView) {
    if (v.target !== 'mirror' || this.skip & 64) return; const R = this.R, off = [v.slot * VIEW_BYTES];
    for (const [s, n] of [[this.own, R.input?.cockpit ? 0 : R.flames.count], [this.his, R.flames2.count]] as const) if (s && n) { p.setBindGroup(0, s.frame, off); p.setBindGroup(1, s.air); p.setBindGroup(2, this.whirls); for (const q of this.flameWet) { p.setPipeline(q); p.draw(4, n); } }
  }

  /** A new run: nothing is in the air. */
  reset() { this.own.reset(); this.his?.reset(); }

  /** Before the world is drawn: what is new, where is everything now, the picture of the mist. Nothing of this needs the world, so the graphics card can do it beside other work. */
  private early(enc: GPUCommandEncoder, i: FrameInput) {
    const R = this.R, L = this.sprays, S = this.own, H = R.his, off = [R.main.slot * VIEW_BYTES], T = R.timer, skip = this.skip; this.busy = false; L.length = 0; for (const t of this.old.splice(0)) t.destroy(); if (!i.state) return;
    const m = i.camera, far = (c: ArrayLike<number>) => Math.hypot(c[12] - m[12], c[13] - m[13], c[14] - m[14]), room = Math.min(1, (i.lodScale || 1) ** -1.5), dust = !(skip & 256), t = i.state.t, seen = S.step(i, t, room, dust); L.push(S);
    // the opponent: fewer drops with the distance, each of them stands for more water
    if (H && i.rival && !(skip & 1024)) { const r = i.rival, way = far(r.car), h = this.his ??= new Spray(R, this.kit, true); if (r.jumped) h.emit.reset(); if (way < FAR && r.show > .5) { const on = h.step(H, t, room * Math.max(.1, Math.min(1, NEAR / way)), dust); h.send(); if (on || R.flames2.smokes || R.flames2.count) { if (way > far(i.car)) L.unshift(h); else L.push(h); } } }
    const rain = this.rain = skip & 4 ? 0 : Math.round(RAIN * room * Math.min(1, i.rain * 1.25)), steam = this.steaming = skip & 512 ? 0 : this.steam.list(i, room); if (!seen && L.length < 2 && !rain && !steam && !R.flames.smokes && !R.flames.count) return; this.busy = true; S.send();
    const c = enc.beginComputePass({ label: 'fx move', timestampWrites: T.pass('fx move') as GPUComputePassTimestampWrites | undefined }), run = (p: GPUComputePipeline, n: number) => { if (n && !(skip & 16)) { c.setPipeline(p); c.dispatchWorkgroups(Math.ceil(n / 64)); } }, P = this.pipe;
    for (const s of L) { c.setBindGroup(0, s.frame, off); c.setBindGroup(1, s.birth); run(P.birthDrops, s.emit.drops); run(P.birthPuffs, s.emit.puffs); c.setBindGroup(1, s.compute); run(P.moveDrops, skip & 1 ? 0 : s.drops[2]); run(P.movePuffs, skip & 2 ? 0 : s.puffs[2]); run(P.moveClouds, s.dust); run(P.settle, 1); }
    if (steam && !(skip & 16)) this.steam.compute(c, off, S, L); c.setBindGroup(0, R.group, off); this.bits?.move(c); c.end(); if (skip & 32) return;
    for (const s of L) if (s.light) { const p = enc.beginRenderPass({ label: 'fx mist', colorAttachments: [s.light, s.where!].map(t => ({ view: t.createView(), loadOp: 'clear', storeOp: 'store', clearValue: [0, 0, 0, 0] })), timestampWrites: T.pass('fx mist') }); p.setBindGroup(0, s.frame, off); p.setBindGroup(1, s.small); p.setPipeline(this.blobPipe); p.drawIndirect(s.args, 16); if (s.emit.veil > .05 && !s.i.cockpit && !(skip & 2)) { p.setPipeline(this.veilPipe); p.draw(3); } p.end(); }
  }

  /** Over the finished picture of the world. The bits of a blow come last, in the same pass: one more over the whole picture would cost as much as they do. False = nothing to draw. */
  private late(enc: GPUCommandEncoder, i: FrameInput, picture: GPUTexture, front: GPUTexture | null) {
    if (!this.busy || this.skip & 64) return false; const R = this.R, L = this.sprays, S = this.own, rain = this.rain, off = [R.main.slot * VIEW_BYTES], T = R.timer, steam = this.steaming, W = picture.width, H = picture.height, vapour = this.steam; vapour.fit(picture, S, front ?? this.kit.none, this.old); for (const s of L) s.fit(picture, front, vapour.light, vapour.way, this.old);
    const moves = i.dt > 0 && !R.main.data.jumped && !i.cut, back = moves ? i.dt : Math.max(i.shutter, 1e-4), gain = moves ? i.shutter / Math.max(i.dt, 1 / 240) : i.shutter > 0 ? 1 : 0; for (const s of L) s.write(i, picture, back, gain, vapour.size); if (steam) vapour.pictures(enc, off);
    // the plumes are one picture: it comes right behind the mist of the nearest car that has one
    const p = enc.beginRenderPass({ label: 'fx over', colorAttachments: [{ view: picture.createView({ baseMipLevel: 0, mipLevelCount: 1 }), loadOp: 'load', storeOp: 'store' }], timestampWrites: T.pass('fx over') }), last = steam ? L.find(s => s.his === vapour.his) ?? L[L.length - 1] : null;
    for (const s of L) {
      p.setBindGroup(0, s.frame, off); p.setBindGroup(1, s.over); if (!s.i.cockpit) { const { count, smokes } = s.flames; if (smokes || count) p.setBindGroup(2, this.whirls); if (smokes) { p.setPipeline(this.smokePipe); p.draw(4, smokes); } if (count) { p.setPipeline(this.flamePipe); p.draw(4, count); } } if (!(this.skip & 128)) { p.setPipeline(this.mistPipe); p.draw(3); }
      if (s === last) vapour.over(p, W, H);
      if (s.emit.stripCount && !(this.skip & 8)) { p.setPipeline(this.sheetPipe); p.draw(ROWS * 2 + 2, s.emit.stripCount); } p.setPipeline(this.streakPipe); p.drawIndirect(s.args, 0);
    }
    if (L.length > 1) { p.setBindGroup(0, R.group, off); p.setBindGroup(1, S.over); } if (rain) { p.setPipeline(this.rainPipe); p.draw(4, rain); } this.bits?.fly(p, front, [S.light!, S.where!]); p.end(); return true;
  }
}
