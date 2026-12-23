/** The sea from the beach to the horizon. Shader: wgsl/sea.wgsl; depth, distance to the shore and shelter: pipeline/bealach/make_hills.py. It is laid over ground and hills, so it has to come after them: the hills call it at the end of their own turn. */
import type { Loader } from '../core/loader';
import { shader } from '../core/gpu';
import { depthState, entry, layoutOf } from './layouts';
import type { WorldPart, WorldView } from './parts';
import type { Renderer } from './renderer';
import { SHARED } from './shared';
import { moorMaps, type Hills } from './hills';
import rings from '../rain/rings.wgsl?raw';
import moor from './wgsl/moor.wgsl?raw';
import code from './wgsl/sea.wgsl?raw';

const CORNERS = 32 * 8 * 6;

export class Sea implements WorldPart {
  readonly name = 'sea'; private module: GPUShaderModule; private layout: GPUBindGroupLayout; private group: GPUBindGroup | null = null; private pipes = new Map<string, GPURenderPipeline>(); private called = false;

  constructor(readonly R: Renderer) { const { tex } = entry, a = (b: number) => tex(b, 'float', '2d-array', 2); this.layout = layoutOf(R.gpu, 'sea', [a(0), a(1), a(2)]); this.module = shader(R.gpu.device, [SHARED, rings, moor, code].join('\n'), 'sea'); }

  async load(loader: Loader) {
    const d = this.R.gpu.device, T = this.R.textures, noise = (await loader.json<Record<string, { file: string; layers: number }>>('stage/tex.json')).noise, all = { dimension: '2d-array' as const };
    const list = await Promise.all([loader.bytes('stage/hills_sea.avif').then(b => T.image(b, { kind: 'data', layers: 2, compress: false, label: 'maps of the sea' })), moorMaps(this.R, loader), loader.bytes('stage/' + noise.file).then(b => T.image(b, { kind: 'data', layers: noise.layers, label: 'noise' }))]);
    this.group = d.createBindGroup({ layout: this.layout, label: 'sea', entries: list.map((t, binding) => ({ binding, resource: t.createView(all) })) }); const main = this.R.main; this.pipes.set(key(main), await d.createRenderPipelineAsync(this.describe(main)));
    const hills = this.R.parts.find(p => p.name === 'hills') as Hills | undefined; if (hills) { hills.after = (pass, v) => this.paint(pass, v); this.called = true; }
  }

  private describe(v: WorldView): GPURenderPipelineDescriptor {
    return {
      label: 'sea ' + key(v), layout: this.R.gpu.device.createPipelineLayout({ bindGroupLayouts: [this.R.frameLayout, this.R.aroundLayout, this.layout] }), vertex: { module: this.module, entryPoint: 'sea_vs' },
      fragment: { module: this.module, entryPoint: v.target === 'main' ? 'sea_fs' : 'sea_far', targets: [{ format: v.format!, blend: { color: { srcFactor: 'one', dstFactor: 'src-alpha' }, alpha: { srcFactor: 'zero', dstFactor: 'one' } } }] }, primitive: { topology: 'triangle-list' }, depthStencil: depthState(),
    };
  }

  draw() {}
  late(pass: GPURenderPassEncoder, v: WorldView) { if (!this.called) this.paint(pass, v); }
  private paint(pass: GPURenderPassEncoder, v: WorldView) {
    if (!this.group || !v.format || v.target === 'shadow' || v.data.pos[2] <= .05) return; const k = key(v); let p = this.pipes.get(k); if (!p) this.pipes.set(k, p = this.R.gpu.device.createRenderPipeline(this.describe(v)));
    pass.setPipeline(p); pass.setBindGroup(1, v.around); pass.setBindGroup(2, this.group); pass.draw(CORNERS);
  }
}
const key = (v: WorldView) => `${v.format} ${v.target}`;
