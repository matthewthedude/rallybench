/** The car seen from outside: what it does to its surroundings. See docs/outside.md. */
import { burning } from '../damage/parts';
import { shader } from '../core/gpu';
import type { Loader } from '../core/loader';
import { HDR, VIEW_BYTES, entry, layoutOf } from './layouts';
import type { FrameInput, WorldPart } from './parts';
import type { Renderer } from './renderer';
import { SHARED } from './shared';
import { WIDE } from '../world/wide';
import { Tracks } from './outside_tracks';
import lightCode from './wgsl/outside_light.wgsl?raw';
import passCode from './wgsl/outside.wgsl?raw';
import wheelCode from './wgsl/outside_wheels.wgsl?raw';
import { GROUND_CODE } from './ground';

/** So far a wheel can rise into its arch before it would come through the metal, m. The physics goes a little further in a ditch, the picture does not. */
export const ARCH = .1;
/** Mouth of the exhaust in car space. */
const TIP = [.4125, -1.99, .33];

/** Numbers for one car. In a race the car of the opponent has them too. */
class Around {
  readonly uniform: GPUBuffer; readonly data = new Float32Array(16); private pops: { t: number; size: number }[] = []; readonly wheels = new Float32Array(32); readonly wheelBuf: GPUBuffer; group!: GPUBindGroup; bound: GPUTexture | null = null; wheelGroup!: GPUBindGroup; wheelBound: GPUTexture | null = null; flame = 0;
  constructor(private d: GPUDevice) { const usage = GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST; this.uniform = d.createBuffer({ size: this.data.byteLength, usage, label: 'outside' }); this.wheelBuf = d.createBuffer({ size: this.wheels.byteLength, usage, label: 'wheels' }); }
  /** show: how clearly the car can be seen */
  prepare(i: FrameInput, show: number) {
    const u = this.data, s = i.state, L = i.lamps, lit = burning(i.damage), brake = (s?.brake ?? 0) > .04 ? 1 : 0; for (let k = 0; k < 4; k++) u[k] = s ? Math.min(s.wheels[k].heave, ARCH) : 0;
    // unburnt fuel goes off behind the exhaust: a flash of a tenth of a second
    if (i.cut) this.pops.length = 0; for (const e of i.events ?? []) if (e.type === 'backfire') this.pops.push({ t: i.time, size: .2 + .34 * e.strength }); this.pops = this.pops.filter(p => i.time - p.t < .13 && i.time >= p.t); this.flame = 0; for (const p of this.pops) { const a = (i.time - p.t) / .13; this.flame = Math.max(this.flame, p.size * (1 - a * a)); }
    // the car drags a cloud of fine mist behind it, thicker the faster it goes
    const v = Math.abs(i.speed), wake = .0022 + .055 * Math.min(1, Math.max(0, (v - 5) / 22)); u[4] = show * 414 * .5 * ((L?.head ?? 0) * lit[0] + 2 * (L?.aux ?? 0) * lit[1]) * .0022 * .42 * i.fog; u[5] = show * 2.5 * (.0724 * (L?.tail ?? 0) + .393 * brake) * lit[2] * wake; u[6] = show * 1.6 * this.flame * wake; u[8] = 1.5; u[12] = TIP[0]; u[13] = TIP[1]; u[14] = TIP[2]; u[15] = this.flame * show;
    this.d.queue.writeBuffer(this.uniform, 0, u);
  }
  /** Where the wheels are and how far they turn while the shutter is open; false = they stand still. */
  turn(i: FrameInput): boolean {
    const s = i.state, w = this.wheels; let any = false; if (!s) return false; for (let k = 0; k < 4; k++) { const q = s.wheels[k], a = k < 2 ? q.steer : 0, turn = q.spinVel * i.shutter; w.set([k & 1 ? .78 : -.78, k < 2 ? 1.23 : -1.23, .325 + Math.min(q.heave, ARCH), turn, Math.cos(a), -Math.sin(a), 0, 0], k * 8); if (Math.abs(turn) > .015) any = true; }
    if (any) this.d.queue.writeBuffer(this.wheelBuf, 0, w); return any;
  }
}

export class Outside implements WorldPart {
  readonly name = 'outside'; private layout: GPUBindGroupLayout; private shade!: GPURenderPipeline; private air!: GPURenderPipeline; private box = [0, 0, 0, 0]; private own: Around; private his: Around | null; private wheelLayout: GPUBindGroupLayout; private wheelPipe!: GPURenderPipeline;
  /** shade: the pass that darkens the finished picture, only as long as the ground does not ask beside_sky() itself; tracks: only when the ground reads them */
  readonly options = { shade: !GROUND_CODE.includes('beside_sky('), glow: true, wheels: true, tracks: GROUND_CODE.includes('tyre_tracks(') };
  /** length of the exhaust flame at this moment, metres */
  get flame() { return this.own.flame; }

  constructor(private R: Renderer) { this.layout = layoutOf(R.gpu, 'outside', [entry.tex(0, 'depth', '2d', 2), entry.uni(1, false, 2)]); this.wheelLayout = layoutOf(R.gpu, 'wheels', [entry.tex(0, 'depth', '2d', 2), entry.tex(1, 'float', '2d', 2), entry.uni(2, false, 2)]); this.own = new Around(R.gpu.device); this.his = WIDE ? new Around(R.gpu.device) : null; }

  async load(_: Loader) {
    const R = this.R, d = R.gpu.device, module = shader(d, [SHARED, SHARED.includes('fn beside_sky(') ? '' : lightCode, passCode].join('\n'), 'outside'), layout = d.createPipelineLayout({ bindGroupLayouts: [R.frameLayout, this.layout] });
    // the alpha of the picture stays in both: it tells what moves with the car
    const pipe = (label: string, entryPoint: string, color: GPUBlendComponent) => d.createRenderPipelineAsync({ label, layout, vertex: { module, entryPoint: 'fs_vertex' }, fragment: { module, entryPoint, targets: [{ format: HDR, blend: { color, alpha: { srcFactor: 'zero', dstFactor: 'one' } } }] } });
    [this.shade, this.air] = await Promise.all([pipe('shade of the car', 'outside_shade', { srcFactor: 'zero', dstFactor: 'src' }), pipe('glow of the lamps', 'outside_air', { srcFactor: 'one', dstFactor: 'one' })]); R.air.push((enc, i) => this.encode(enc, i)); const tracks = new Tracks(R); R.before.push((enc, i) => { if (this.options.tracks) tracks.encode(enc, i); });
    const wheels = shader(d, SHARED + '\n' + wheelCode, 'wheels'); this.wheelPipe = await d.createRenderPipelineAsync({ label: 'wheels in motion', layout: d.createPipelineLayout({ bindGroupLayouts: [R.frameLayout, this.wheelLayout] }), vertex: { module: wheels, entryPoint: 'wheel_vertex' }, fragment: { module: wheels, entryPoint: 'wheel_blur', targets: [{ format: HDR, writeMask: 7 }] } }); R.over.unshift((enc, i, picture) => { if (!i.cockpit) this.spin(enc, i, picture, this.own, R.group); });
    if (this.his) R.behind.push((enc, i, picture) => { if (R.his && R.rival && i.rival!.show > .7) this.spin(enc, R.his, picture, this.his!, R.rival); });
  }
  draw() { /* everything happens in passes of its own */ }

  prepare(i: FrameInput) { this.own.prepare(i, 1); const his = this.R.his; if (his) this.his?.prepare(his, i.rival!.show); }

  /** Part of the picture that a box in car space covers, in pixels; false = nothing of it can be seen. */
  private covers(i: FrameInput, lo: number[], hi: number[], W = this.R.rw, H = this.R.rh): boolean {
    const m = this.R.main.data.f, c = i.car, cam = this.R.main.data.pos; let x0 = 1e9, y0 = 1e9, x1 = -1e9, y1 = -1e9, behind = 0;
    for (let k = 0; k < 8; k++) {
      const a = k & 1 ? hi[0] : lo[0], b = k & 2 ? hi[1] : lo[1], e = k & 4 ? hi[2] : lo[2], x = c[0] * a + c[4] * b + c[8] * e + c[12] - cam[0], y = c[1] * a + c[5] * b + c[9] * e + c[13] - cam[1], z = c[2] * a + c[6] * b + c[10] * e + c[14] - cam[2];
      const w = m[3] * x + m[7] * y + m[11] * z + m[15]; if (w < .05) { behind++; continue; } const u = (m[0] * x + m[4] * y + m[8] * z + m[12]) / w, v = (m[1] * x + m[5] * y + m[9] * z + m[13]) / w; x0 = Math.min(x0, u); x1 = Math.max(x1, u); y0 = Math.min(y0, v); y1 = Math.max(y1, v);
    }
    if (behind === 8) return false; if (behind) { x0 = y0 = -1; x1 = y1 = 1; }
    const px = Math.max(0, Math.floor((x0 * .5 + .5) * W) - 1), py = Math.max(0, Math.floor((.5 - y1 * .5) * H) - 1), qx = Math.min(W, Math.ceil((x1 * .5 + .5) * W) + 1), qy = Math.min(H, Math.ceil((.5 - y0 * .5) * H) + 1); this.box = [px, py, qx - px, qy - py]; return qx > px && qy > py;
  }

  private encode(enc: GPUCommandEncoder, i: FrameInput) {
    const R = this.R, o = this.options, t = R.t, p = enc.beginRenderPass({ label: 'around the car', colorAttachments: [{ view: t.color.createView(), loadOp: 'load', storeOp: 'store' }], timestampWrites: R.timer.pass('car around') });
    const use = (c: Around, frame: GPUBindGroup) => { if (c.bound !== t.depth) { c.group = R.gpu.device.createBindGroup({ layout: this.layout, entries: [{ binding: 0, resource: t.depth.createView() }, { binding: 1, resource: { buffer: c.uniform } }] }); c.bound = t.depth; } p.setBindGroup(0, frame, [R.main.slot * VIEW_BYTES]); p.setBindGroup(1, c.group); };
    const glow = (c: Around, i: FrameInput) => { if (o.glow && c.data[4] + c.data[5] + c.data[6] > 0 && this.covers(i, [-9, -9, -2], [9, 45, 5])) { const [x, y, w, h] = this.box; p.setPipeline(this.air); p.setScissorRect(x, y, w, h); p.draw(3); } };
    use(this.own, R.group); if (o.shade && this.covers(i, [-4.4, -6, -1.5], [4.4, 6, .8])) { const [x, y, w, h] = this.box; p.setPipeline(this.shade); p.setScissorRect(x, y, w, h); p.draw(3); }
    if (!i.cockpit) glow(this.own, i); if (this.his && R.his && R.rival) { use(this.his, R.rival); glow(this.his, R.his); } p.end();
  }

  /** Rims and tyres are spread along their way around the axle, like the shutter of a camera does it. Before the spray is drawn over them. */
  private spin(enc: GPUCommandEncoder, i: FrameInput, picture: GPUTexture, c: Around, frame: GPUBindGroup) {
    const R = this.R, t = R.t, w = c.wheels; if (!this.options.wheels || i.shutter <= 0 || !c.turn(i)) return;
    if (c.wheelBound !== t.depth) { c.wheelGroup = R.gpu.device.createBindGroup({ layout: this.wheelLayout, entries: [{ binding: 0, resource: t.depth.createView() }, { binding: 1, resource: t.blurA.createView() }, { binding: 2, resource: { buffer: c.wheelBuf } }] }); c.wheelBound = t.depth; }
    const p = enc.beginRenderPass({ label: 'wheels in motion', colorAttachments: [{ view: picture.createView({ baseMipLevel: 0, mipLevelCount: 1 }), loadOp: 'load', storeOp: 'store' }], timestampWrites: R.timer.pass('wheels in motion') }); p.setPipeline(this.wheelPipe); p.setBindGroup(0, frame, [R.main.slot * VIEW_BYTES]); p.setBindGroup(1, c.wheelGroup);
    for (let k = 0; k < 4; k++) { const x = w[k * 8], y = w[k * 8 + 1], z = w[k * 8 + 2], r = .34, b = .13 + .34 * Math.abs(w[k * 8 + 5]); if (Math.abs(w[k * 8 + 3]) < .015 || !this.covers(i, [x - b, y - r, z - r], [x + b, y + r, z + r], picture.width, picture.height)) continue; const [a, e, f, g] = this.box; p.setScissorRect(a, e, f, g); p.draw(3, 1, 0, k); }
    p.end();
  }
}
