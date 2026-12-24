/** What one car throws into the air: the jobs of its wheels (src/fx/emit.ts), what the graphics card holds of the drops and of the mist, the dust after its blows, the flame at its exhaust and the small picture of its mist. The shaders and the passes are in fx.ts. In an online race the opponent has a spray of his own: the same shaders, but "the car" is his (Renderer.rival). */
import { target } from '../core/gpu';
import { DROP_JOBS, Emitter, JOB, MOMENTS, SLOT, SLOTS, STRIPS } from '../fx/emit';
import { CLOUD, CLOUDS, Clouds } from '../fx/clouds';
import { centrePoint, Track } from '../world/track';
import { HDR } from './layouts';
import type { FrameInput } from './parts';
import type { Renderer } from './renderer';

export const DROPS = 65536, PUFFS = 16384, STREAKS = 163840, DROP_LIFE = 1.6, PUFF_LIFE = 2.7, WHERE: GPUTextureFormat = 'rg16float', LOW = 6;

/** Layouts, and the pictures that all sprays share: the pattern in which the sheets tear, the same smeared, "no bonnet in front". */
export interface Kit { birth: GPUBindGroupLayout; move: GPUBindGroupLayout; air: GPUBindGroupLayout; draw: GPUBindGroupLayout; pattern: GPUTexture; smeared: GPUTexture; wrap: GPUSampler; none: GPUTexture }

/** Remembers how many things were born until when, so only the living part of a ring is looked at. */
class Ring {
  total = 0; private t: number[] = []; private n: number[] = [];
  constructor(readonly size: number, readonly life: number) {}
  clear() { this.t.length = this.n.length = 0; }
  /** births at the clock t → place of the first new one, of the first living one, number of the living ones */
  add(t: number, births: number): [number, number, number] {
    const head = this.total; if (births) { this.t.push(t); this.n.push(head); this.total += births; } while (this.t.length && this.t[0] < t - this.life) { this.t.shift(); this.n.shift(); }
    const from = Math.max(this.t.length ? this.n[0] : this.total, this.total - this.size); return [head % this.size, from % this.size, this.total - from];
  }
}

export class Spray {
  readonly emit: Emitter; /** the picture as this car sees it */ i!: FrameInput; /** alive now, drops and parcels of mist: place of the first new one, of the first living one, number */ drops = [0, 0, 0]; puffs = [0, 0, 0]; /** parcels of dust after a blow */ dust = 0; /** length of the flame */ length = 0;
  readonly f = new Float32Array(68); private u = new Uint32Array(this.f.buffer); private ringD = new Ring(DROPS, DROP_LIFE); private ringP = new Ring(PUFFS, PUFF_LIFE); private clouds: Clouds | null = null; private pops: { t: number; size: number }[] = []; private at = centrePoint(); private bound: unknown[] = [];
  readonly args: GPUBuffer; readonly birth: GPUBindGroup; readonly compute: GPUBindGroup; /** the numbers of the picture alone, for the steam */ readonly air: GPUBindGroup; private uniform: GPUBuffer; private jobs: GPUBuffer; private streaks: GPUBuffer; private blobs: GPUBuffer; private slots: GPUBuffer; private strips: GPUBuffer; private cloudList: GPUBuffer;
  /** the mist, small: light, distance; bindings for making it and for everything that goes over the picture */
  light: GPUTexture | null = null; where: GPUTexture | null = null; small!: GPUBindGroup; over!: GPUBindGroup;

  constructor(private R: Renderer, private kit: Kit, /** it belongs to the car of the opponent */ readonly his = false) {
    const d = R.gpu.device, U = GPUBufferUsage, name = his ? 'fx 2' : 'fx', buf = (label: string, size: number, usage: number) => d.createBuffer({ label: name + label, size, usage }), e = this.emit = new Emitter(his ? 64 : 0);
    this.uniform = buf('', this.f.byteLength, U.UNIFORM | U.COPY_DST); this.jobs = buf(' jobs', e.f.byteLength, U.STORAGE | U.COPY_DST); this.args = buf(' draws', 32, U.STORAGE | U.INDIRECT | U.COPY_DST);
    const drops = buf(' drops', DROPS * 64, U.STORAGE), puffs = buf(' mist', PUFFS * 64, U.STORAGE); this.streaks = buf(' streaks', STREAKS * 48, U.STORAGE); this.blobs = buf(' blobs', PUFFS * 48, U.STORAGE); this.slots = buf(' wheels', SLOTS * SLOT * 4, U.STORAGE | U.COPY_DST); this.strips = buf(' sheets', STRIPS * 4, U.STORAGE | U.COPY_DST); this.cloudList = buf(' clouds', CLOUDS * CLOUD * 4, U.STORAGE | U.COPY_DST);
    const b = (binding: number, buffer: GPUBuffer) => ({ binding, resource: { buffer } }); this.birth = d.createBindGroup({ label: name + ' birth', layout: kit.birth, entries: [b(0, this.uniform), b(1, this.jobs), b(2, drops), b(3, puffs)] }); this.air = d.createBindGroup({ label: name + ' air', layout: kit.air, entries: [b(0, this.uniform)] }); this.compute = d.createBindGroup({ label: name + ' move', layout: kit.move, entries: [b(0, this.uniform), b(1, this.cloudList), b(2, drops), b(3, puffs), b(4, this.streaks), b(5, this.blobs), b(6, this.args)] });
  }

  /** "The car" of the shaders. */
  get frame(): GPUBindGroup { return this.his ? this.R.rival! : this.R.group; }

  /** A new run: nothing is in the air. */
  reset() { this.emit.reset(); this.ringD.clear(); this.ringP.clear(); }

  /** What has left the wheels since the last picture. t = clock of the own car, room = how much detail there may be, 0 … 1. False: nothing of it is to be seen. */
  step(i: FrameInput, t: number, room: number, dust: boolean): boolean {
    const e = this.emit, was = e.now; this.i = i; e.room = room; e.step(i, t); if (e.fresh && !(this.his && t >= was && t - was < .4)) { this.ringD.clear(); this.ringP.clear(); }      // the water in the air stays when the opponent is put somewhere else
    this.drops = this.ringD.add(e.now, e.drops); this.puffs = this.ringP.add(e.now, e.puffs); this.dust = dust ? this.smoke(i) : 0; return this.drops[2] > 0 || this.puffs[2] > 0 || e.stripCount > 0 || this.dust > 0;
  }
  /** Dust of a damaged car: how many parcels of it there are now. */
  private smoke(i: FrameInput): number {
    const D = i.damage; if (!D || !D.state.bursts.length || !Track.last) return 0; const C = this.clouds ??= new Clouds(Track.last); C.list(D, i.rain, i.camera);
    if (C.length) this.R.gpu.queue.writeBuffer(this.cloudList, 0, C.f, 0, C.length * CLOUD); return C.parcels;
  }
  /** All that to the graphics card. */
  send() {
    const q = this.R.gpu.queue, e = this.emit; if (e.dropJobs) q.writeBuffer(this.jobs, 0, e.f, 0, e.dropJobs * JOB); if (e.puffJobs) q.writeBuffer(this.jobs, DROP_JOBS * JOB * 4, e.f, DROP_JOBS * JOB, e.puffJobs * JOB); q.writeBuffer(this.args, 0, new Uint32Array([4, 0, 0, 0, 4, 0, 0, 0]));
    if (e.stripCount) q.writeBuffer(this.strips, 0, e.strips, 0, e.stripCount); const all = e.fresh1 - e.fresh0 >= MOMENTS || e.fresh; if (all) q.writeBuffer(this.slots, 0, e.slots); else { const a = (e.fresh0 + 1) % MOMENTS, n = e.fresh1 - e.fresh0, n0 = Math.min(n, MOMENTS - a), w = 4 * SLOT; if (n0 > 0) q.writeBuffer(this.slots, a * w * 4, e.slots, a * w, n0 * w); if (n > n0) q.writeBuffer(this.slots, 0, e.slots, 0, (n - n0) * w); q.writeBuffer(this.slots, MOMENTS * w * 4, e.slots, MOMENTS * w, w); }
  }

  /** Bindings for drawing: small picture of a mist, depth of the world and of the bonnet, small pictures of the steam. */
  bind(light: GPUTexture, where: GPUTexture, depth: GPUTexture, front: GPUTexture, steam = this.R.white.createView(), way = this.R.white.createView()): GPUBindGroup {
    const k = this.kit; return this.R.gpu.device.createBindGroup({ label: 'fx draw', layout: k.draw, entries: [{ binding: 0, resource: { buffer: this.uniform } }, { binding: 1, resource: { buffer: this.streaks } }, { binding: 2, resource: { buffer: this.blobs } }, { binding: 3, resource: depth.createView() }, { binding: 4, resource: front.createView() }, { binding: 5, resource: light.createView() }, { binding: 6, resource: where.createView() }, { binding: 7, resource: k.pattern.createView() }, { binding: 8, resource: k.wrap }, { binding: 9, resource: { buffer: this.slots } }, { binding: 10, resource: { buffer: this.strips } }, { binding: 11, resource: k.smeared.createView() }, { binding: 12, resource: steam }, { binding: 13, resource: way }] });
  }
  /** Pictures as large as this one needs them. What is no longer used goes to `old`. */
  fit(picture: GPUTexture, front: GPUTexture | null, haze: GPUTexture | null, hazeWay: GPUTexture | null, old: GPUTexture[]) {
    const R = this.R, d = R.gpu.device, w = Math.ceil(picture.width / LOW), h = Math.ceil(picture.height / LOW), now = [picture, front, R.t.depth, picture.width, picture.height, haze]; if (this.light && now.every((v, k) => v === this.bound[k])) return; this.bound = now;
    if (!this.light || this.light.width !== w || this.light.height !== h) { if (this.light) old.push(this.light, this.where!); this.light = target(d, { w, h, format: HDR, label: 'fx mist' }); this.where = target(d, { w, h, format: WHERE, label: 'fx mist, distance' }); }
    this.small = this.bind(R.white, R.white, this.kit.none, this.kit.none); this.over = this.bind(this.light, this.where!, R.t.depth, front ?? this.kit.none, haze?.createView(), hazeWay?.createView());
  }

  /** The numbers of this picture. view = as the own car sees it, back = seconds between the two pictures, gain = exposure time / that, steam = size of its small picture. */
  write(view: FrameInput, picture: GPUTexture, back: number, gain: number, steam: ArrayLike<number>) {
    const i = this.i, R = this.R, f = this.f, u = this.u, v = R.main.data, s = i.state!, e = this.emit, c = i.car, D = this.drops, P = this.puffs, W = picture.width, H = picture.height, m = i.camera, away = (q: ArrayLike<number>) => Math.hypot(m[12] - q[12], m[13] - q[13], m[14] - q[14]), soft = e.soft(c[4], c[5]);
    // while the game stands still the drops keep the streaks of their own movement
    if (view.dt > 0 && !v.jumped && !view.cut) { f.set(v.f.subarray(32, 48), 0); f.set(v.f.subarray(68, 71), 16); } else { f.set(v.f.subarray(16, 32), 0); f[16] = f[17] = f[18] = 0; }
    f[19] = e.now; const T = Track.last, a = T ? T.sample(i.sd[0], this.at).heading : s.yaw, fx = Math.sin(a), fy = Math.cos(a); f[20] = fx; f[21] = fy; f[22] = back; f[23] = gain; f.set([W, H, 1 / W, 1 / H, R.t.depth.width, R.t.depth.height, i.near ?? .08, .04, s.vx, s.vy, s.vz, soft[0]], 24);
    u.set([e.drops, D[0], D[1], D[2], e.puffs, P[0], P[1], P[2], e.dropJobs, e.puffJobs, DROP_JOBS, this.clouds?.length ?? 0], 36); const w = this.light!.width, h = this.light!.height; f.set([w, h, 1 / w, 1 / h], 48); const far = view.cockpit ? 30 : Math.max(away(view.car) - 1, 2), near = Math.max(away(c), 1);
    if (e.fresh || i.cut) this.pops.length = 0; for (const q of i.events ?? []) if (q.type === 'backfire') this.pops.push({ t: e.now, size: .26 + .50 * q.strength }); this.pops = this.pops.filter(q => e.now >= q.t && e.now - q.t < .14); let flame = this.length = 0; for (const q of this.pops) { const a = (e.now - q.t) / .14, b = (e.now - q.t) / .045; this.length = Math.max(this.length, q.size * (1 - a * a)); flame = Math.max(flame, q.size * .36 * (1 - b * b)); }
    f.set([.0024 / i.tanX, 1 / far, i.cockpit ? 2.3 : Math.log2(near), flame > .02 ? flame : 0, this.length, Math.floor(e.now * 60) % 97 * 1.37, 1, e.room], 52); f.set(soft.slice(1), 60); f.set(steam, 64); R.gpu.queue.writeBuffer(this.uniform, 0, f);
  }
}
