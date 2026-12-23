/** The land beyond the ground of the stage, out to the islands on the horizon, and the trees on it that are too far away for the plants of the stage. Data: pipeline/bealach/make_hills.py, shaders: wgsl/hills.wgsl, wgsl/moor.wgsl.
 *  One mesh without levels of detail: it is made for eyes that never leave the road. Drawn after everything else and after the sky (late), so that only what can be seen is shaded. */
import type { Loader } from '../core/loader';
import { bufferOf, shader } from '../core/gpu';
import { depthState, entry, layoutOf } from './layouts';
import type { WorldPart, WorldView } from './parts';
import type { Renderer } from './renderer';
import { SHARED } from './shared';
import moor from './wgsl/moor.wgsl?raw';
import code from './wgsl/hills.wgsl?raw';

interface HillsMeta { x0: number; y0: number; cell: number; z0: number; z1: number; layers: string[]; /** from this chunk on: the strip under the ground of the stage */ under: number; /** [shape * 3 + level]: first index, indices, first vertex */ trees: { shapes: number[][] } }
const maps = new WeakMap<Renderer, Promise<GPUTexture>>();
/** The maps of the open ground for wgsl/moor.wgsl, loaded once for all parts that use them. */
export function moorMaps(R: Renderer, loader: Loader): Promise<GPUTexture> { let p = maps.get(R); if (!p) maps.set(R, p = loader.bytes('stage/hills_maps.avif').then(b => R.textures.image(b, { kind: 'data', layers: 7, label: 'maps of the moor' }))); return p; }

const CHUNK = 8, GROUP = 8, /** metres from which a tree is drawn in its second and in its third, simplest form */ SIMPLE = [260, 800], /** beyond this no trees are drawn: main picture, other pictures */ REACH = { main: 2400, other: 420 };

export class Hills implements WorldPart {
  readonly name = 'hills'; private module: GPUShaderModule; private layout: GPUBindGroupLayout; private group: GPUBindGroup | null = null; private pipes = new Map<string, GPURenderPipeline>(); private vb!: GPUBuffer; private ib!: GPUBuffer; private tvb!: GPUBuffer; private tib!: GPUBuffer; private chunks!: Float32Array; private groups!: Float32Array; private shapes: number[][] = []; private under = 0;
  /** triangles and draws in the last main picture, for tests */
  triangles = 0; draws = 0;
  /** what lies over the hills and is drawn after them: the sea */
  after: ((pass: GPURenderPassEncoder, v: WorldView) => void) | null = null;

  constructor(readonly R: Renderer) {
    const { tex, sto, uni } = entry; this.layout = layoutOf(R.gpu, 'hills', [uni(0, false, 3), tex(1, 'float', '2d-array', 3), tex(2, 'float', '2d-array', 2), sto(3, 1)]); this.module = shader(R.gpu.device, [SHARED, moor, code].join('\n'), 'hills');
  }

  async load(loader: Loader) {
    const d = this.R.gpu.device, U = GPUBufferUsage, p = await loader.pack<HillsMeta>('stage/hills.pack'), m = p.meta, j = await loader.json<Record<string, { file: string; layers: number }>>('stage/tex.json'), noise = j.noise;
    const [vb, ib, chunks, tree, groups, tvb, tib, ground, waves] = await Promise.all([p.bytes('vb'), p.bytes('ib'), p.get<Float32Array>('chunks'), p.bytes('tree'), p.get<Float32Array>('tree_groups'), p.bytes('tree_vb'), p.bytes('tree_ib'), moorMaps(this.R, loader), loader.bytes('stage/' + noise.file).then(b => this.R.textures.image(b, { kind: 'data', layers: noise.layers, label: 'noise' }))]);
    this.vb = bufferOf(d, vb, U.VERTEX, 'hills vertices'); this.ib = bufferOf(d, ib, U.INDEX, 'hills indices'); this.tvb = bufferOf(d, tvb, U.VERTEX, 'far trees vertices'); this.tib = bufferOf(d, tib, U.INDEX, 'far trees indices'); this.chunks = chunks; this.groups = groups; this.shapes = m.trees.shapes; this.under = (m.under ?? chunks.length) * CHUNK;
    const params = bufferOf(d, new Float32Array([m.x0, m.y0, m.cell, 0, m.z0, (m.z1 - m.z0) / 65535, 0, 0]), U.UNIFORM, 'hills'), all = { dimension: '2d-array' as const };
    this.group = d.createBindGroup({ layout: this.layout, label: 'hills', entries: [{ binding: 0, resource: { buffer: params } }, { binding: 1, resource: ground.createView(all) }, { binding: 2, resource: waves.createView(all) }, { binding: 3, resource: { buffer: bufferOf(d, tree, U.STORAGE, 'far trees') } }] });
    const main = this.R.main; await Promise.all((['hills', 'trees'] as const).map(async k => { this.pipes.set(key(k, main), await d.createRenderPipelineAsync(this.describe(k, main))); }));
  }

  private describe(kind: 'hills' | 'trees', v: WorldView): GPURenderPipelineDescriptor {
    const d = this.R.gpu.device, module = this.module, tree = kind === 'trees'; return {
      label: key(kind, v), layout: d.createPipelineLayout({ bindGroupLayouts: [this.R.frameLayout, this.R.aroundLayout, this.layout] }),
      vertex: { module, entryPoint: kind + '_vs', buffers: tree ? [{ arrayStride: 16, attributes: [{ shaderLocation: 0, offset: 0, format: 'float32x3' }, { shaderLocation: 1, offset: 12, format: 'unorm8x4' }] }] : [{ arrayStride: 8, attributes: [{ shaderLocation: 0, offset: 0, format: 'uint16x4' }] }] },
      fragment: { module, entryPoint: kind + (v.target === 'main' ? '_fs' : '_far'), targets: [{ format: v.format! }] }, primitive: { topology: 'triangle-list', cullMode: tree ? 'none' : 'back', frontFace: v.frontFace }, depthStencil: depthState(),
    };
  }
  private pipe(kind: 'hills' | 'trees', v: WorldView) { const k = key(kind, v); let p = this.pipes.get(k); if (!p) this.pipes.set(k, p = this.R.gpu.device.createRenderPipeline(this.describe(kind, v))); return p; }

  draw() {}

  late(pass: GPURenderPassEncoder, v: WorldView) {
    if (!this.group || !v.format || v.target === 'shadow') return; const f = v.data.f, cx = f[64], cy = f[65], cz = f[66], main = v.target === 'main'; let triangles = 0, draws = 0;
    pass.setBindGroup(1, v.around); pass.setBindGroup(2, this.group); pass.setPipeline(this.pipe('trees', v)); pass.setVertexBuffer(0, this.tvb); pass.setIndexBuffer(this.tib, 'uint32');
    const G = this.groups, reach = main ? REACH.main : REACH.other, levels = this.shapes.length / 9;
    // long lenses bring things closer: f[75] = tangent of half the width of the picture, .65 in the cockpit; the small pictures for mirror and cube need less
    const lens = main ? Math.min(1, Math.max(f[75] / .65, .15)) : 4;
    for (let i = 0; i < G.length; i += GROUP) {
      const x = G[i + 4] - cx, y = G[i + 5] - cy, z = G[i + 6] - cz, r = G[i + 7], a = Math.sqrt(x * x + y * y + z * z); if (a - r > reach || (G[i + 3] > 0 && a + r < 296)) continue; let out = false;
      for (let o = 92; o < 112; o += 4) if (f[o] * x + f[o + 1] * y + f[o + 2] * z + f[o + 3] < -r) { out = true; break; } if (out) continue;
      const d = Math.max(a - r * .5, G[i + 3] > 0 ? 296 : 0) * lens, s = this.shapes[G[i + 2] * levels + Math.min(levels - 1, d > SIMPLE[1] ? 2 : d > SIMPLE[0] || !main ? 1 : 0)]; pass.drawIndexed(s[1], G[i + 1], s[0], s[2], G[i]); triangles += s[1] / 3 * G[i + 1]; draws++;
    }
    pass.setPipeline(this.pipe('hills', v)); pass.setVertexBuffer(0, this.vb); pass.setIndexBuffer(this.ib, 'uint32'); const C = this.chunks; let first = -1, count = 0;
    for (let i = 0; i < C.length; i += CHUNK) {
      const x0 = C[i + 2] - cx, y0 = C[i + 3] - cy, z0 = C[i + 4] - cz, x1 = C[i + 5] - cx, y1 = C[i + 6] - cy, z1 = C[i + 7] - cz; let out = false;
      for (let o = 92; o < 112; o += 4) if ((f[o] > 0 ? x1 : x0) * f[o] + (f[o + 1] > 0 ? y1 : y0) * f[o + 1] + (f[o + 2] > 0 ? z1 : z0) * f[o + 2] + f[o + 3] < 0) { out = true; break; } if (out) continue;
      // the strip along the road only where the ground of the stage is no longer drawn
      if (i >= this.under) { const x = Math.max(-x0, x1), y = Math.max(-y0, y1), z = Math.max(-z0, z1); if (x * x + y * y + z * z < v.far * v.far) continue; }
      if (first + count === C[i]) { count += C[i + 1]; continue; } if (count) { pass.drawIndexed(count, 1, first); triangles += count / 3; draws++; } first = C[i]; count = C[i + 1];
    }
    if (count) { pass.drawIndexed(count, 1, first); triangles += count / 3; draws++; } if (main) { this.triangles = triangles; this.draws = draws; }
    this.after?.(pass, v);
  }
}
const key = (kind: string, v: WorldView) => `${kind} ${v.format} ${v.frontFace} ${v.target}`;
