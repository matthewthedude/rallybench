/** The car of the opponent in an online race (src/game/race.ts): as solid as the own one, with a driver, colours, dents, lamps and a shadow of its own.
 *
 *  Meshes, materials and shaders are those of the own car (car.ts), only the numbers differ: they stand in a second set of frame uniforms (Renderer.rival) in which this car is "the car" and the own one "the other". It is always drawn from outside, also while the
 *  own camera sits in the cabin, and into the mirror of the wet road and the cube around the own car, so that it can be seen in the wing mirrors. When the cars cannot touch, or the connection is lost, it fades: see tag() in wgsl/car.wgsl. */
import { target } from '../core/gpu';
import type { Loader } from '../core/loader';
import { BELLY, Car, type CarView, type DrawKind } from './car';
import { DEPTH, HDR, VIEW_BYTES } from './layouts';
import type { FrameInput, WorldView } from './parts';
import { CarPose } from './pose';
import type { Renderer } from './renderer';
import { SHARED } from './shared';
import type { Broken, Windscreen } from './windscreen';

/** Texels of his shadow map; m from the camera on from which the coarse car is enough; m from the own car up to which the cube around it shows him; ball around the car, m; place of the planes around the view in ViewData.f. */
const SHADOW = 2048, NEAR = 14, REFLECTED = 45, RADIUS = 2.6, PLANES = 92;
const SOLID: DrawKind[] = ['opaque', 'mirror', 'lamp', 'emissive', 'led', 'screen', 'cutout', 'visor'], INNER: CarView['sets'] = ['cabin', 'driver', 'wheel'];

export class RivalCar {
  readonly car: Car; private pose: CarPose; readonly shadow: GPUTexture; /** his windscreen */ glass: Broken | null = null;
  private group: GPUBindGroup | null = null; private groupShadow!: GPUBindGroup; private light: { cube: GPUTextureView; lobes: GPUBuffer; pano: GPUTexture } | null = null; private none: GPUTexture; private blank: GPUTexture;

  constructor(private R: Renderer, own: Car) {
    const d = R.gpu.device; this.car = new Car(R.gpu, R.frameLayout, SHARED, own); this.pose = new CarPose(R.gpu, this.car, 'car of the opponent'); this.shadow = target(d, { w: SHADOW, h: SHADOW, format: DEPTH, label: 'shadow of the opponent on himself' }); this.none = target(d, { w: 4, h: 4, format: DEPTH, label: 'no shadow' }); this.blank = target(d, { w: 1, h: 1, format: HDR });
  }
  /** After the meshes of the own car. */
  async load(_: Loader) { this.pose.load(); await Promise.all((['ccw', 'cw'] as const).map(frontFace => this.car.warm([...SOLID, ...(frontFace === 'ccw' ? ['glass', 'print'] as const : [])], [HDR], { frontFace, fades: true }))); }
  /** The world around the cars, his share of its light, the cabin for what its panes mirror. */
  setLight(cube: GPUTextureView, lobes: GPUBuffer, pano: GPUTexture) { this.light = { cube, lobes, pano }; this.group = null; }

  /** The picture as if his car were the own one; null: he cannot be seen. */
  private get now(): FrameInput | null { return this.light && this.car.sets.size ? this.R.his : null; }
  /** How far he is from the camera, m. */
  away() { return Math.hypot(...this.pose.eye); }
  private get fades() { return this.pose.data[59] < .995; }

  prepare() {
    const i = this.now; if (!i) return; this.pose.prepare(i, 1, 0, Math.min(1, Math.max(.001, this.R.input!.rival!.show))); this.pose.send(); if (this.group) return; const { cube, lobes, pano } = this.light!;
    const bind = (label: string, shadow: GPUTexture) => this.R.gpu.device.createBindGroup({ label, layout: this.car.layout, entries: [{ buffer: this.car.nodeBuf }, { buffer: lobes }, cube, pano.createView(), shadow.createView(), { buffer: this.pose.uniform }, this.blank.createView(), this.blank.createView(), this.blank.createView()].map((resource, binding) => ({ binding, resource })) }); this.group = bind('car of the opponent', this.shadow); this.groupShadow = bind('car of the opponent, shadow', this.none);
  }
  /** His shadow on himself; sun.ts makes the one on the world of it. */
  encodeShadow(enc: GPUCommandEncoder, offsets: number[], lod: number) {
    const i = this.now, R = this.R; if (!i || i.sun <= 0) return; const p = enc.beginRenderPass({ label: 'shadow of the opponent', colorAttachments: [], depthStencilAttachment: { view: this.shadow.createView(), depthLoadOp: 'clear', depthClearValue: 0, depthStoreOp: 'store' }, timestampWrites: R.timer.pass('shadow of the opponent') });
    this.car.draw(p, R.rival!, offsets, this.groupShadow, { sets: ['cabin', 'driver', 'wheel', 'exterior'], lod, hero: false, kinds: ['opaque', 'lamp', 'mirror'], without: this.pose.rim }, [], { depthOnly: true }); if (this.car.belly) this.car.draw(p, R.rival!, offsets, this.groupShadow, BELLY, [], { depthOnly: true }); this.car.hurt?.world(p, R.rival!, offsets, this.groupShadow, 1, [], { depthOnly: true }); p.end();
  }

  /** Is a part of him in this view? */
  private within(v: WorldView, i: FrameInput) { const f = v.data.f, c = v.data.pos, x = i.car[12] - c[0], y = i.car[13] - c[1], z = i.car[14] + .7 - c[2]; if (Math.hypot(x, y, z) > Math.min(v.far, v.target === 'cube' ? REFLECTED : 1e9)) return false; for (let o = PLANES; o < PLANES + 20; o += 4) if (f[o] * x + f[o + 1] * y + f[o + 2] * z + f[o + 3] < -RADIUS) return false; return true; }
  draw(pass: GPURenderPassEncoder, v: WorldView) {
    const i = this.now, g = this.R.rival; if (!i || !g || !this.group || v.target === 'shadow') return; const main = v.target === 'main', off = [v.slot * VIEW_BYTES], o = { frontFace: v.frontFace, fades: this.fades }, near = main && this.away() < NEAR ? 0 : 1, look = (sets: CarView['sets'], lod: number, kinds = SOLID) => this.car.draw(pass, g, off, this.group!, { sets, lod, outside: near, low: v.target !== 'cube' && this.pose.low(v.target === 'mirror'), hero: false, kinds, without: this.pose.rim }, [HDR], o);
    if (v.target !== 'cube') this.car.hurt?.world(pass, g, off, this.group, main ? 0 : 1, [HDR], o); if (!this.within(v, i)) return; look(['exterior'], near); look(INNER, 1);
    const low = this.car.belly && v.target !== 'cube' ? this.pose.belly(this.R.rh / (2 * this.R.input!.tanY * Math.max(this.away(), 1)), main && !this.R.car.options.shadowLod) : null; if (low !== null) look(['floor'], low, ['floor']);
  }
  /** What one can look through, over everything that is solid. */
  late(pass: GPURenderPassEncoder, v: WorldView, wet: Windscreen | null, behind: GPUTextureView, cube: GPUTextureView) {
    const i = this.now, g = this.R.rival; if (!i || !g || !this.group || !this.within(v, i)) return; const off = [v.slot * VIEW_BYTES], o = { frontFace: v.frontFace, fades: this.fades }, look = (sets: CarView['sets'], kinds: DrawKind[], lod: number) => this.car.draw(pass, g, off, this.group!, { sets, lod, hero: false, kinds, without: this.pose.rim }, [HDR], o);
    const shell = () => { if (this.glass) wet?.shell(pass, off, this.group!, behind, cube, g, this.glass, this.fades); }, last = !!this.car.hurt?.on && !!wet?.inFront(this.pose.eye); if (!last) shell(); look(INNER, ['glass'], 1); look(['exterior'], ['glass', 'print'], this.away() < NEAR ? 0 : 1); if (last) shell();
  }
}
