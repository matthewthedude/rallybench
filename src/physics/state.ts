/** Creating, copying, blending and storing the state of the car. */
import type { CarState, WheelState } from '../types.ts';

const wheel = (): WheelState => ({ spin: 0, spinVel: 0, steer: 0, heave: 0, x: 0, y: 0, z: 0, contact: true, load: 0, slipLong: 0, slipLat: 0, water: 0, dirt: 0, soft: 0 });

export function newCarState(): CarState {
  return { t: 0, s: 0, d: 0, x: 0, y: 0, z: 0, yaw: 0, pitch: 0, roll: 0, vx: 0, vy: 0, vz: 0, yawRate: 0, pitchRate: 0, rollRate: 0, speed: 0, ax: 0, ay: 0, az: 0, steerWheel: 0, throttle: 0, brake: 0, handbrake: 0, clutch: 0, gear: 1, rpm: 1000, boost: 0, limiter: false, shifting: false, wheels: [wheel(), wheel(), wheel(), wheel()], headYaw: 0, headPitch: 0, headRoll: 0, shifter: 0 };
}

const NUM = ['t', 's', 'd', 'x', 'y', 'z', 'pitch', 'roll', 'vx', 'vy', 'vz', 'yawRate', 'pitchRate', 'rollRate', 'speed', 'ax', 'ay', 'az', 'steerWheel', 'throttle', 'brake', 'handbrake', 'clutch', 'rpm', 'boost', 'headYaw', 'headPitch', 'headRoll', 'shifter'] as const;
const WNUM = ['spin', 'spinVel', 'steer', 'heave', 'x', 'y', 'z', 'load', 'slipLong', 'slipLat', 'water', 'dirt', 'soft'] as const;
/** Numbers per stored state. */
export const STATE_SIZE = NUM.length + 3 + 4 * WNUM.length;

/** Shortest way from angle a to angle b. */
export const turn = (a: number, b: number) => { const d = (b - a) % (2 * Math.PI); return d > Math.PI ? d - 2 * Math.PI : d < -Math.PI ? d + 2 * Math.PI : d; };

// ---------------------------------------------------------------- attitude
export interface Attitude { yaw: number; pitch: number; roll: number }
/** The attitude of a car as one turn (x, y, z, w). Three angles cannot be blended or added one by one: when a car lies on its roof its roll leaps from +180° to −180°, and when it stands on its nose yaw and roll leap together. */
export type Turn = Float64Array;
export const noTurn = (): Turn => new Float64Array([0, 0, 0, 1]);
export function toTurn(a: Attitude, o: Turn): Turn {
  const sz = Math.sin(-a.yaw / 2), cz = Math.cos(-a.yaw / 2), sp = Math.sin(a.pitch / 2), cp = Math.cos(a.pitch / 2), sr = Math.sin(a.roll / 2), cr = Math.cos(a.roll / 2), x = sp * cr, y = cp * sr, z = sp * sr, w = cp * cr;
  o[0] = cz * x - sz * y; o[1] = cz * y + sz * x; o[2] = cz * z + sz * w; o[3] = cz * w - sz * z; return o;
}
export function fromTurn(q: Turn, o: Attitude) { const [x, y, z, w] = q; o.yaw = Math.atan2(2 * (x * y - z * w), 1 - 2 * (x * x + z * z)); o.pitch = Math.asin(Math.min(1, Math.max(-1, 2 * (y * z + x * w)))); o.roll = Math.atan2(2 * (y * w - x * z), 1 - 2 * (x * x + y * y)); }
/** o = first b, then a; back = b the other way round. */
export function after(a: Turn, b: Turn, o: Turn, back = false): Turn { const s = back ? -1 : 1, [x, y, z, w] = a, p = b[0] * s, q = b[1] * s, r = b[2] * s, t = b[3]; o[0] = w * p + x * t + y * r - z * q; o[1] = w * q - x * r + y * t + z * p; o[2] = w * r + x * q - y * p + z * t; o[3] = w * t - x * p - y * q - z * r; return o; }
const A = noTurn(), B = noTurn();
/** o = the attitude that lies k of the way from a to b, on the shortest way. */
export function between(a: Attitude, b: Attitude, k: number, o: Attitude) {
  const dy = turn(a.yaw, b.yaw), dr = turn(a.roll, b.roll); if (Math.abs(dy) < .1 && Math.abs(dr) < .1) { const pitch = a.pitch + (b.pitch - a.pitch) * k, roll = a.roll + dr * k; o.yaw = a.yaw + dy * k; o.pitch = pitch; o.roll = roll; return; }
  toTurn(a, A); toTurn(b, B); const h = A[0] * B[0] + A[1] * B[1] + A[2] * B[2] + A[3] * B[3] < 0 ? -k : k; let l = 0; for (let i = 0; i < 4; i++) { A[i] = A[i] * (1 - k) + B[i] * h; l += A[i] * A[i]; } l = 1 / Math.sqrt(l); for (let i = 0; i < 4; i++) A[i] *= l; fromTurn(A, o);
}

export function copyCar(a: CarState, o: CarState) {
  for (let i = 0; i < NUM.length; i++) o[NUM[i]] = a[NUM[i]]; o.yaw = a.yaw; o.gear = a.gear; o.limiter = a.limiter; o.shifting = a.shifting;
  for (let w = 0; w < 4; w++) { const p = a.wheels[w], q = o.wheels[w]; for (let i = 0; i < WNUM.length; i++) q[WNUM[i]] = p[WNUM[i]]; q.contact = p.contact; }
}

/** o = a + (b − a) · k. Gear and switches come from the nearer one. */
export function lerpCar(a: CarState, b: CarState, k: number, o: CarState) {
  for (let i = 0; i < NUM.length; i++) { const n = NUM[i]; o[n] = a[n] + (b[n] - a[n]) * k; } between(a, b, k, o); const c = k < .5 ? a : b; o.gear = c.gear; o.limiter = c.limiter; o.shifting = c.shifting;
  for (let w = 0; w < 4; w++) { const p = a.wheels[w], q = b.wheels[w], r = o.wheels[w]; for (let i = 0; i < WNUM.length; i++) { const n = WNUM[i]; r[n] = p[n] + (q[n] - p[n]) * k; } r.contact = (k < .5 ? p : q).contact; }
}

/** State -> numbers (for replays) and back. 32 bit floats are exact to .06 mm at a distance of 1 km. */
export function storeCar(c: CarState, out: Float32Array, at: number) {
  for (let i = 0; i < NUM.length; i++) out[at++] = c[NUM[i]]; out[at++] = c.yaw; out[at++] = c.gear; let flags = (c.limiter ? 1 : 0) + (c.shifting ? 2 : 0); for (let w = 0; w < 4; w++) if (c.wheels[w].contact) flags += 4 << w; out[at++] = flags;
  for (let w = 0; w < 4; w++) { const p = c.wheels[w]; for (let i = 0; i < WNUM.length; i++) out[at++] = p[WNUM[i]]; }
}
export function loadCar(a: Float32Array, at: number, o: CarState) {
  for (let i = 0; i < NUM.length; i++) o[NUM[i]] = a[at++]; o.yaw = a[at++]; o.gear = a[at++]; const flags = a[at++]; o.limiter = (flags & 1) > 0; o.shifting = (flags & 2) > 0;
  for (let w = 0; w < 4; w++) { const p = o.wheels[w]; p.contact = (flags & (4 << w)) > 0; for (let i = 0; i < WNUM.length; i++) p[WNUM[i]] = a[at++]; }
}
