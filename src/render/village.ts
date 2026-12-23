/** Port Fearna, the fishing village at the end of `bealach`: houses, kirk, quay, pier, boats, gear, lighthouse. Data: pipeline/bealach/make_village.py, shader: wgsl/village.wgsl. */
import type { Loader } from '../core/loader';
import { bufferOf, shader } from '../core/gpu';
import { depthState, entry, layoutOf } from './layouts';
import type { Renderer } from './renderer';
import type { WorldPart, WorldView } from './parts';
import { SHARED_GROUND } from './shared';
import { STAGE } from '../stages';
import code from './wgsl/village.wgsl?raw';

/** solid = everything closed; fine = ropes, wires and letters, which cover only a part of a pixel */
type Kind = 'solid' | 'fine';
/** Ranges of the index buffer (first, count) for one level of detail of an object: closed things, ropes and wires, letters. The objects follow each other in the buffer as in meta.nodes, along the road, so that neighbours go into one draw. */
interface Level { solid: number[]; thin: number[]; sign: number[] }
interface VillageMeta { nodes: { name: string; lo: number[]; size: number[]; /** goes on behind the finish as its own mirror image */ image: boolean; /** boats: direction of the bow, metres that they rise and fall, phase */ bob: number[]; draws: Level[] }[]; lodDistance: [number, number] }
/** What a view shows: level of detail of every object, then of every image behind the finish; and the draws that this makes (pass, first index, count). Used again in every picture. */
interface List { n: number; lod: Uint8Array; runs: Uint32Array }

const A = (format: GPUVertexFormat, offset: number, shaderLocation: number): GPUVertexAttribute => ({ format, offset, shaderLocation });
const BUFFERS: GPUVertexBufferLayout[] = [{ arrayStride: 24, attributes: [A('uint16x4', 0, 0), A('snorm16x2', 8, 1), A('snorm8x4', 12, 2), A('snorm16x2', 16, 3), A('unorm8x4', 20, 4)] }, { arrayStride: 8, attributes: [A('sint16x4', 0, 5)] }];
/** The village is seen from the hill long before the car is there; its image behind the finish only from the quay. */
const FAR = 2600, IMAGE_FAR = 420, LAYERS = 12;
/** HIDDEN: not in the view. SPARE: so many indices of hidden objects between two others cost less than another draw. */
const HIDDEN = 255, SPARE = 6000;
/** Letters have no image: nobody writes backwards. */
const PASSES: { what: keyof Level; kind: Kind; image: boolean }[] = [{ what: 'solid', kind: 'solid', image: false }, { what: 'solid', kind: 'solid', image: true }, { what: 'thin', kind: 'fine', image: false }, { what: 'sign', kind: 'fine', image: false }, { what: 'thin', kind: 'fine', image: true }];

export class Village implements WorldPart {
  readonly name = 'village'; ready = false; private module: GPUShaderModule; private layout: GPUBindGroupLayout; private group!: GPUBindGroup; private meta!: VillageMeta; private vb!: GPUBuffer; private at!: GPUBuffer; private ib!: GPUBuffer; private pipes = new Map<string, GPURenderPipeline>();
  private lists = new Map<WorldView, List>();
  /** draws and triangles of the last picture, for tests */
  draws = 0; triangles = 0;

  constructor(readonly R: Renderer) {
    const { tex, smp, sto } = entry, F = 2, T = (b: number) => tex(b, 'float', '2d-array', F); this.layout = layoutOf(R.gpu, 'village', [{ ...smp(0), visibility: F }, T(1), T(2), T(3), sto(4)]); this.module = shader(R.gpu.device, SHARED_GROUND + '\n' + code, 'village');
  }

  async load(loader: Loader) {
    const d = this.R.gpu.device, U = GPUBufferUsage, image = async (n: string, kind: 'color' | 'data' | 'normal') => this.R.textures.image(await loader.bytes(`stage/village_${n}.avif`), { kind, layers: LAYERS, label: 'village ' + n }), p = await loader.pack<VillageMeta>('stage/village.pack'), m = this.meta = p.meta;
    const [vb, wh, ib, base, nrm, orm] = await Promise.all([p.bytes('vb'), p.bytes('wh'), p.bytes('ib'), image('base', 'color'), image('nrm', 'normal'), image('orm', 'data')]); this.vb = bufferOf(d, vb, U.VERTEX, 'village vertices'); this.at = bufferOf(d, wh, U.VERTEX, 'village places'); this.ib = bufferOf(d, ib, U.INDEX, 'village indices');
    const nodes = new Float32Array(m.nodes.length * 12); m.nodes.forEach((n, i) => { nodes.set(n.lo, i * 12); nodes.set(n.size, i * 12 + 4); nodes.set(n.bob, i * 12 + 8); });
    const sampler = d.createSampler({ addressModeU: 'repeat', addressModeV: 'repeat', magFilter: 'linear', minFilter: 'linear', mipmapFilter: 'linear', maxAnisotropy: 8 }), view = (t: GPUTexture) => t.createView({ dimension: '2d-array' }), list: GPUBindingResource[] = [sampler, view(base), view(nrm), view(orm), { buffer: bufferOf(d, nodes, U.STORAGE, 'village nodes') }];
    this.group = d.createBindGroup({ layout: this.layout, label: 'village', entries: list.map((resource, binding) => ({ binding, resource })) });
    try { await Promise.all((['solid', 'fine'] as const).flatMap(k => [false, true].map(async i => { this.pipes.set(this.key(k, i, this.R.main), await d.createRenderPipelineAsync(this.descriptor(k, i, this.R.main))); }))); this.ready = true; } catch (e) { console.error('village:', String(e)); }
  }

  private key(k: Kind, image: boolean, v: WorldView) { return `${k} ${image} ${v.format} ${v.frontFace} ${v.target === 'main'}`; }
  private descriptor(k: Kind, image: boolean, v: WorldView): GPURenderPipelineDescriptor {
    const module = this.module, face: GPUFrontFace = image === (v.frontFace === 'ccw') ? 'cw' : 'ccw'; return { label: `village ${k} ${v.name}`, layout: this.R.gpu.device.createPipelineLayout({ bindGroupLayouts: [this.R.frameLayout, this.R.aroundLayout, this.layout] }), vertex: { module, entryPoint: 'village_vs', buffers: BUFFERS }, primitive: { topology: 'triangle-list', cullMode: 'back', frontFace: face }, depthStencil: depthState(), ...(v.format ? { fragment: { module, entryPoint: `village_${v.target === 'main' ? k : k + '_far'}`, targets: [{ format: v.format }] } } : {}) };
  }
  private pipe(k: Kind, image: boolean, v: WorldView) { const key = this.key(k, image, v); let p = this.pipes.get(key); if (!p) this.pipes.set(key, p = this.R.gpu.device.createRenderPipeline(this.descriptor(k, image, v))); return p; }

  /** Which objects the view shows, and in which detail. Runs many times per picture: makes no objects. */
  cull(_: GPUCommandEncoder, v: WorldView) {
    if (!this.ready) return; const m = this.meta, N = m.nodes.length; let L = this.lists.get(v); if (!L) this.lists.set(v, L = { n: 0, lod: new Uint8Array(N * 2), runs: new Uint32Array(N * PASSES.length * 3) }); L.n = 0; if (v.target === 'shadow') return; const f = v.data.f, at = v.data.pos, main = v.target === 'main', scale = f[83] || 1, far = main ? FAR : v.far, near = m.lodDistance;
    const E = STAGE.finish, tx = E.tx, ty = E.ty, off = (at[0] - E.x) * tx + (at[1] - E.y) * ty; L.lod.fill(HIDDEN);
    for (let i = 0; i < N * 2; i++) {
      const image = i >= N, n = m.nodes[image ? i - N : i]; if (image && !n.image) continue; const hx = n.size[0] / 2, hy = n.size[1] / 2, hz = n.size[2] / 2; let x = n.lo[0] + hx - at[0], y = n.lo[1] + hy - at[1], ex = hx, ey = hy; const z = n.lo[2] + hz - at[2];
      if (image) { const k = 2 * (x * tx + y * ty + off); x -= k * tx; y -= k * ty; const a = Math.abs(1 - 2 * tx * tx), b = Math.abs(2 * tx * ty), c = Math.abs(1 - 2 * ty * ty); ex = a * hx + b * hy; ey = b * hx + c * hy; }
      let out = false; for (let q = 92; q < 112; q += 4) if (f[q] * x + f[q + 1] * y + f[q + 2] * z + Math.abs(f[q]) * ex + Math.abs(f[q + 1]) * ey + Math.abs(f[q + 2]) * hz + f[q + 3] < 0) { out = true; break; } if (out) continue;
      const dx = Math.max(Math.abs(x) - ex, 0), dy = Math.max(Math.abs(y) - ey, 0), dz = Math.max(Math.abs(z) - hz, 0), dist = Math.sqrt(dx * dx + dy * dy + dz * dz); if (dist > (image ? Math.min(far, IMAGE_FAR) : far)) continue; if (dist > 60 && (hx + hy + hz) / dist < .0012) continue;
      const q = dist * scale; L.lod[i] = main ? (q > near[1] ? 2 : q > near[0] ? 1 : 0) : q > near[0] ? 2 : 1;
    }
    this.join(L); if (main) { this.draws = L.n; this.triangles = 0; for (let k = 0; k < L.n; k++) this.triangles += L.runs[k * 3 + 2] / 3; }
  }
  /** Makes the draws: neighbours in the same detail become one, also across a few hidden ones, but not across an object that is drawn in another detail. */
  private join(L: List) {
    const nodes = this.meta.nodes, N = nodes.length, r = L.runs; let n = 0;
    for (let p = 0; p < PASSES.length; p++) for (let l = 0; l < 3; l++) {
      const { what, image } = PASSES[p]; let end = -1;                                                       // where the last draw ends, -1 = it cannot go on
      for (let i = 0; i < N; i++) {
        const d = nodes[i].draws[l][what], first = d[0], count = d[1], q = L.lod[image ? N + i : i]; if (!count) continue; if (q !== l) { if (q !== HIDDEN) end = -1; continue; }
        if (end >= 0 && first - end <= SPARE) r[n * 3 - 1] = first + count - r[n * 3 - 2]; else { r[n * 3] = p; r[n * 3 + 1] = first; r[n * 3 + 2] = count; n++; } end = first + count;
      }
    }
    L.n = n;
  }

  draw(pass: GPURenderPassEncoder, v: WorldView) {
    const L = this.lists.get(v); if (!this.ready || !L?.n) return; pass.setBindGroup(1, v.around); pass.setBindGroup(2, this.group); pass.setVertexBuffer(0, this.vb); pass.setVertexBuffer(1, this.at); pass.setIndexBuffer(this.ib, 'uint32'); let last = -1;
    for (let k = 0; k < L.n; k++) { const p = L.runs[k * 3], { kind, image } = PASSES[p]; if (p !== last) { pass.setPipeline(this.pipe(kind, image, v)); last = p; } pass.drawIndexed(L.runs[k * 3 + 2], 1, L.runs[k * 3 + 1], 0, image ? 1 : 0); }
  }
}
