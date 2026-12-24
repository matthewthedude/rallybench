/** One car in the picture: where its moving parts are, its driver at work, and the numbers that the shaders of the car want (CarU in wgsl/car_common.wgsl). The own car and that of the opponent each have one. */
import type { Gpu } from '../core/gpu';
import { mat4, transformPoint } from '../core/math';
import { Below, bellyLevel } from './below';
import { DriverBody } from './body';
import type { Car } from './car';
import type { FrameInput } from './parts';

/** how far the pedals go (rad), so that they stay under the soles */ const PEDAL = { gas: .21, brake: .17, clutch: .24 };

/** height of the plate below the engine in car space, m: it can only be seen from above */ const FLOOR = .25;

export class CarPose {
  readonly data = new Float32Array(88); private ints = new Uint32Array(this.data.buffer); readonly uniform: GPUBuffer; /** the driver at work */ body: DriverBody | null = null;
  /** camera in car space, now and in the last picture */ readonly eye = [0, 0, 0]; eyeWas = [0, 0, 0]; private steerWas = 0; private armWas = 0; private gripWas = [0, 0, 0, 0];
  /** the rim of the steering wheel under the right hand has its shadow baked in: a second piece takes its place while the hand is away */ rim = ['hands_rim_free']; /** the road under the car */ private below = new Below();

  constructor(private gpu: Gpu, readonly car: Car, label = 'car') { this.uniform = gpu.device.createBuffer({ size: this.data.byteLength, usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST, label }); }
  /** The skeleton of the driver comes with his mesh. */
  load() { const skeleton = this.car.sets.get('driver')?.meta.body; if (skeleton) this.body = new DriverBody(skeleton); }

  /** Pose of all moving parts to the graphics card; the numbers wait for send(). fill: light in the cabin that the baked maps do not have; seen: 0 = the own car, else how clearly that of the opponent can be seen. */
  prepare(i: FrameInput, gain: number, fill: number, seen = 0) {
    const c = this.car, s = i.state, rad = Math.PI / 180, b = this.body;
    if (s) {
      const turn = -s.steerWheel * rad; for (const n of ['hands', 'rim', 'screen_spin', 'paddle_l', 'paddle_r']) c.pose(n, 0, 0, turn);
      // gear lever, handbrake and pedals move only with the hand and the feet of the driver
      const h = b?.head ?? [0, 0, 0]; b?.step(s); c.pose('head', s.headPitch, s.headRoll, -s.headYaw, h[0], h[1], h[2]); c.pose('shifter', b ? b.lever : s.shifter); c.pose('handbrake', b ? b.handbrake : s.handbrake * .35); if (b) for (const k of ['gas', 'brake', 'clutch'] as const) c.pose('pedal_' + k, -PEDAL[k] * b.pedals[k]);
      (['fl', 'fr', 'rl', 'rr'] as const).forEach((n, k) => { const w = s.wheels[k], up = Math.min(w.heave, .1), e = i.damage?.state.bent[k], bad = e && c.hurt && e.t <= i.damage!.t ? e : null; c.pose('hub_' + n, 0, bad ? (k & 1 ? 1 : -1) * bad.camber : 0, -w.steer + (bad?.toe ?? 0), 0, bad?.back ?? 0, up); c.pose('wheel_' + n, -w.spin); c.pose('arm_' + n, 0, (k & 1 ? -1 : 1) * Math.asin(Math.max(-.4, Math.min(.4, up / .37)))); c.pose('flap_' + n, -Math.min(.55, (i.speed / 30) ** 2 * .42) - Math.sin(i.time * (31 + k * 3)) * .05 * Math.min(1, i.speed / 25)); });
    }
    if (b) { c.bones.set(b.bones); this.rim = [b.grip[0] + b.grip[1] + b.grip[2] > .5 ? 'hands_rim_held' : 'hands_rim_free']; } c.upload(); c.hurt?.prepare(i); const inv = mat4.invRigid(mat4.create(), i.car), eye = transformPoint(inv, [i.camera[12], i.camera[13], i.camera[14]]); this.eye[0] = eye[0]; this.eye[1] = eye[1]; this.eye[2] = eye[2];
    const l = [0, 1, 2].map(k => i.sunDir[0] * i.car[k * 4] + i.sunDir[1] * i.car[k * 4 + 1] + i.sunDir[2] * i.car[k * 4 + 2]), cam = mat4.lookAlong(mat4.create(), [l[0] * 6, .1 + l[1] * 6, .75 + l[2] * 6], [-l[0], -l[1], -l[2]], [0, 0, 1]), m = mat4.mul(mat4.create(), mat4.ortho(mat4.create(), -2.6, 2.6, -2.6, 2.6, 3, 9), mat4.invRigid(mat4.create(), cam));
    const f = this.data, angles = c.sets.get('driver')?.meta.morph?.angles, shape = (steer: number) => { let at = 0; if (angles) { const a = Math.min(Math.max(steer, angles[0]), angles[angles.length - 1]); while (at + 2 < angles.length && angles[at + 1] <= a) at++; at += (a - angles[at]) / (angles[at + 1] - angles[at]); } return at; }, at = shape(s?.steerWheel ?? 0), arm = shape(b?.sleeve ?? s?.steerWheel ?? 0), grip = b ? [...b.grip, 0] : [0, 0, 0, 0];
    f.set([...eye, fill, ...l, i.sun, ...i.sunColor, at]); f.set(m, 12); const rpm = s?.rpm ?? 0; this.ints[28] = rpm > 5200 ? (1 << Math.min(10, Math.ceil((rpm - 5200) / 260))) - 1 : 0; f[29] = gain; f[30] = i.rain; f[31] = s && s.brake > .05 ? 1 : 0; f.set([0, .25, 1.05, 0, ...this.eyeWas, .2], 32);
    f[56] = this.steerWas; f[57] = arm; f[58] = this.armWas; f[59] = seen; f.set(grip, 60); f.set(this.gripWas, 64); this.below.write(f, 68, i.car); this.steerWas = at; this.armWas = arm; this.gripWas = grip;
  }
  /** Level of the underbody for a picture in which one metre at the car is so many pixels; null: not wanted. */
  belly(metre: number, fine: boolean) { return bellyLevel(this.eye, this.data.subarray(68, 72), metre, fine); }
  /** Is the eye lower than the floor of the car: in the picture itself, or in what the wet road mirrors of it? Then one looks at its underside. */
  low(mirrored: boolean) { const f = this.data, e = this.eye; return e[2] - (mirrored ? 2 * (e[0] * f[68] + e[1] * f[69] + e[2] * f[70] + f[71]) * f[70] : 0) < FLOOR; }
  send() { this.gpu.queue.writeBuffer(this.uniform, 0, this.data); this.eyeWas = [...this.eye]; }
}
