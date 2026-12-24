/** Steam out of the engine of a broken car: what the shaders in steam.wgsl have to know about it. Thousands of parcels leave the openings of the bodywork (leaks.ts); which ones there are and where each of them is follows from their number and their age alone.
 * The car was somewhere else when they came out: its places of the last seconds come from the tape, so the steam stays in the air where it was left when the car brakes, turns or spins, and a replay shows the same cloud whichever way it runs.
 * Runs without a graphics card. */
import { bodyMatrix, mat4 } from '../core/math.ts';
import { ID, type DamageState } from '../damage/types.ts';
import { newCarState } from '../physics/state.ts';
import type { CarState } from '../types.ts';
import { TOP, leaksOf, topOf, type Leak } from './leaks.ts';

/** Where a car was at an earlier moment, seconds on its tape (game/tape.ts). `jumps`: pictures at which it was put somewhere else. */
export interface Past { readonly seconds: number; readonly jumps: readonly number[]; at(t: number, o: CarState): void; timeOf(k: number): number }
/** What the steam has to know about its car: car space to world, its state now, what is broken and the moment that is to be seen. past: none = as if it had always moved as it does now. lean: metres to the right and ahead by which the car of the picture stands off the one on the tape (damage/model.ts). */
export interface Broken { car: ArrayLike<number>; state: CarState; damage: { state: DamageState & { lean?(t: number): readonly number[] }; t: number }; past?: Past | null }

/** The same numbers stand in steam.wgsl. Nozzles along the openings, rows of the net that they send out, seconds that a parcel lives at most, rows per second; places of the past and the time between two of them; cells of the grid; numbers of a nozzle, sets of them; size of a Parcel and of a Blob in bytes. */
export const STRANDS = 128, ROWS = 96, PARCELS = STRANDS * ROWS, LIFE = 3, RATE = (ROWS - 1) / LIFE, PAST = 68, EVERY = .05, CELLS = [32, 48, 32] as const, NOZZLE = 12, SETS = 3, PARCEL = 48, BLOB = 64;
const HEAD = 36, POSE = 12; /** numbers of a block */ export const BLOCK = HEAD + PAST * POSE;
/** Square metres that the steam of one second would cover, for the strongest leak; one more than a step of the physics later is what the tape calls t. */
const COVER = 5.8, LATE = 1 / 480;

const clamp = (x: number, a: number, b: number) => x < a ? a : x > b ? b : x, mix = (a: number, b: number, k: number) => a + (b - a) * k;
/** Attitude of a car as a quaternion. */
function turnOf(m: ArrayLike<number>, o: number[]) {
  const a = m[0], b = m[5], c = m[10], t = a + b + c; if (t > 0) { const s = Math.sqrt(t + 1) * 2; o[3] = s / 4; o[0] = (m[6] - m[9]) / s; o[1] = (m[8] - m[2]) / s; o[2] = (m[1] - m[4]) / s; } else if (a > b && a > c) { const s = Math.sqrt(1 + a - b - c) * 2; o[3] = (m[6] - m[9]) / s; o[0] = s / 4; o[1] = (m[4] + m[1]) / s; o[2] = (m[8] + m[2]) / s; }
  else if (b > c) { const s = Math.sqrt(1 + b - a - c) * 2; o[3] = (m[8] - m[2]) / s; o[0] = (m[4] + m[1]) / s; o[1] = s / 4; o[2] = (m[9] + m[6]) / s; } else { const s = Math.sqrt(1 + c - a - b) * 2; o[3] = (m[1] - m[4]) / s; o[0] = (m[8] + m[2]) / s; o[1] = (m[9] + m[6]) / s; o[2] = s / 4; }
}

/** The nozzles that there were from one moment on. */
interface Epoch { from: number; nozzles: Float32Array }

/** Nozzles along the openings: openings that continue each other make one veil, a wide or strong one gets up to three layers. The numbers of the nozzles of one layer follow each other, their seeds are metres along it. */
export function nozzlesOf(list: Leak[]): Float32Array {
  const far = (a: ArrayLike<number>, b: ArrayLike<number>) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]), veils: { leaks: Leak[]; long: number; share: number; layers: number; columns: number }[] = [];
  for (const l of list) { const v = veils[veils.length - 1], long = far(l.a, l.b), share = .6 * l.stand + .4 * l.drive; if (v && v.leaks[0].what === l.what && far(v.leaks[v.leaks.length - 1].b, l.a) < .06) { v.leaks.push(l); v.long += long; v.share += share; } else veils.push({ leaks: [l], long, share, layers: 1, columns: 1 }); }
  for (const v of veils) { const n = Math.max(2, STRANDS * v.share); v.layers = n >= 30 ? 3 : n >= 8 ? 2 : 1; v.columns = Math.max(2, Math.round(n / v.layers)); }
  const sum = () => veils.reduce((s, v) => s + v.layers * v.columns, 0); while (sum() > STRANDS) veils.reduce((a, b) => b.columns > a.columns ? b : a).columns--; for (let more = true; more;) { more = false; for (const v of [...veils].sort((a, b) => b.long / b.columns - a.long / a.columns)) if (sum() + v.layers <= STRANDS) { v.columns++; more = true; break; } }
  const o = new Float32Array(STRANDS * NOZZLE); let n = 0; veils.forEach((v, k) => {
    // more of it comes out in some places than in others, always the same ones
    const first = n, spot = (s: number) => Math.max(.1, 1 + Math.sin(s * 13 + 1.9 * Math.sin(s * 5.3))); let all = 0;
    for (let y = 0; y < v.layers; y++) for (let x = 0; x < v.columns; x++) {
      const at = (x + .5 + (y % 2 ? .25 : -.25)) / v.columns * v.long; let q = 0, d = at, l = v.leaks[0]; while (q < v.leaks.length - 1 && d > far(l.a, l.b)) { d -= far(l.a, l.b); l = v.leaks[++q]; } const long = Math.max(far(l.a, l.b), 1e-4), u = clamp(d / long, 0, 1), e = [0, 1, 2].map(i => (l.b[i] - l.a[i]) / long), c = [e[1] * l.out[2] - e[2] * l.out[1], e[2] * l.out[0] - e[0] * l.out[2], e[0] * l.out[1] - e[1] * l.out[0]], w = l.wide * ((y + .5) / v.layers - .5), part = v.long / v.columns / long / v.layers;
      for (let i = 0; i < 3; i++) { o[n + i] = mix(l.a[i], l.b[i], u) + c[i] * w; o[n + 4 + i] = l.out[i]; o[n + 8 + i] = e[i]; } const seed = o[n + 11] = at + 7 * y + 31 * k, q1 = spot(seed); all += q1; o[n + 3] = l.stand * part * q1; o[n + 7] = l.drive * part * q1; n += NOZZLE;
    }
    for (let i = first; i < n; i += NOZZLE) { o[i + 3] *= v.layers * v.columns / all; o[i + 7] *= v.layers * v.columns / all; }
  }); return o;
}

export class Steam {
  /** the numbers for the graphics card; parcels to look at, 0 = there is nothing; the part of the picture that they can cover: left, upper, right, lower edge, 0 … 1 */
  readonly f = new Float32Array(BLOCK); count = 0; /** the upper side of the car on the grid TOP: height, how it rises to the right and to the front, free; `shape` counts its changes */ readonly top = new Float32Array(TOP.nx * TOP.ny * 4); shape = 0; readonly rect = [0, 0, 1, 1];
  private u = new Uint32Array(this.f.buffer); private then = newCarState(); private B = mat4.create(); private q = [0, 0, 0, 1]; private now = 0; private from = 0; private end = 0; private hx = 0; private hy = 0; private known: DamageState | null = null; private version = -1; private epochs: Epoch[] = []; /** the nozzles for the graphics card, three sets; `sets` counts their changes */ readonly nozzles = new Float32Array(SETS * STRANDS * NOZZLE); sets = 0; private used: Epoch[] = [];

  /** The steam of this picture. wind = its mean, m/s in the world, and the same in all pictures; camera = camera to world, seat: seen by the driver, fine = share of the parcels that is worth it, 0 … 1; each of them then stands for more steam. */
  set(c: Broken, wind: ArrayLike<number>, camera: ArrayLike<number>, tanX: number, tanY: number, seat: boolean, fine = 1): number {
    this.count = 0; const D = c.damage, S = D.state, { f, u, q } = this, P = c.past, M = c.car, s = c.state; if (!(D.t - S.steam > .01) || !(fine > 0)) return 0;
    // the picture lies between two steps of the physics: its own moment follows from the time that the states carry
    let now = D.t; if (P && P.seconds > 0) { const at = Math.min(now, P.seconds); P.at(at, this.then); const own = at + s.t - this.then.t + LATE; if (Math.abs(own - now) < 4 * LATE) now = own; }
    this.now = now; this.from = -Infinity; this.end = P && P.seconds > 0 ? P.seconds : -Infinity; if (P) for (const k of P.jumps) { const at = P.timeOf(k) + 1e-6; if (at <= now && at > this.from) this.from = at; }
    const lean = S.lean?.(D.t), cy = Math.cos(s.yaw), sy = Math.sin(s.yaw); this.hx = M[12] - (lean ? lean[0] * cy + lean[1] * sy : 0); this.hy = M[13] - (lean ? lean[1] * cy - lean[0] * sy : 0); const born = now - Math.max(S.steam, this.from); if (!(born > .004)) return 0;
    // only every so-many-th row, a power of two: the pieces of the veil get longer then. On the way to the next power every second row fades out, the others take over its steam
    let skip = 1; while (fine <= .5 / skip && skip < 8) skip *= 2; const between = clamp(2 - 2 * fine * skip, 0, 1); const first = Math.max(0, Math.ceil((now - Math.min(LIFE, born)) * RATE / skip) * skip), rows = Math.min(ROWS, Math.floor((now * RATE - first) / skip) + 1), count = rows * STRANDS; if (!(count > 0)) return 0;

    // where the car was: now, at the last full twentieth of a second, and so on into the past
    const last = Math.floor(now / EVERY) * EVERY, late = Math.max(now - last, 1e-4), need = Math.min(PAST, 3 + Math.ceil(Math.min(LIFE, born) / EVERY)); let qx = 0, qy = 0, qz = 0, qw = 1;
    for (let k = 0; k < PAST; k++) {
      const o = HEAD + k * POSE; if (k >= need) { f.copyWithin(o, o - POSE, o); continue; } const t = this.then; let m: ArrayLike<number> = M; if (k) { this.car(c, last - (k - 1) * EVERY); bodyMatrix(this.B, t.x, t.y, t.z, t.yaw, t.pitch, t.roll); m = this.B; } const v = k ? t : s;
      f[o] = m[12] - M[12]; f[o + 1] = m[13] - M[13]; f[o + 2] = m[14] - M[14]; f[o + 3] = v.yawRate; f[o + 4] = v.vx; f[o + 5] = v.vy; f[o + 6] = v.vz; turnOf(m, q); const g = q[0] * qx + q[1] * qy + q[2] * qz + q[3] * qw < 0 ? -1 : 1; f[o + 8] = qx = q[0] * g; f[o + 9] = qy = q[1] * g; f[o + 10] = qz = q[2] * g; f[o + 11] = qw = q[3] * g;
    }

    // the openings of the last seconds
    if (this.known !== S || this.version !== S.version) { this.known = S; this.version = S.version; this.epochs = this.list(S); this.bend(S); } const E = this.epochs; let e = E.length - 1; if (e < 0) return 0; while (e > 0 && E[e].from > now) e--;
    const three = [E[Math.max(0, e - 2)], E[Math.max(0, e - 1)], E[e]]; if (three.some((x, k) => x !== this.used[k])) { this.used = three; three.forEach((x, k) => this.nozzles.set(x.nozzles, k * STRANDS * NOZZLE)); this.sets++; }

    const v = Math.hypot(s.vx, s.vy), wide = 4.2, long = Math.min(4.8 + v * .35, 12), high = 4.4;
    f[0] = M[12]; f[1] = M[13]; f[2] = M[14]; f[3] = now * RATE - first; f[4] = wind[0]; f[5] = wind[1]; f[6] = wind[2]; f[7] = RATE; u[8] = first; u[9] = count; u[10] = skip; f[11] = skip / RATE; f[12] = EVERY; f[13] = late; f[14] = born; f[15] = now; f[16] = .5 + .5 * S.leak; f[17] = COVER / RATE * skip; f[18] = seat ? 1 : 0; f[19] = between; f[20] = sy; f[21] = cy; f[22] = f[23] = 0;
    f[24] = -wide / 2; f[25] = 4.2 - long; f[26] = .1; f[27] = wide * long * high / (CELLS[0] * CELLS[1] * CELLS[2]); f[28] = 1 / wide; f[29] = 1 / long; f[30] = 1 / high; f[31] = 0; f[32] = now - three[1].from; f[33] = now - three[2].from; f[34] = f[35] = 0; this.frame(camera, tanX, tanY, born); return this.count = count;
  }

  /** Every blow that opens the nose further, and the moment at which the bonnet gets loose or goes, begins a new list of openings. */
  private list(S: DamageState): Epoch[] {
    const F = S.fate[ID.bonnet], when = [S.steam, ...S.dents.filter(d => d.y > .6).map(d => d.t0), F.loose, F.gone].filter(t => t < Infinity).map(t => Math.max(t, S.steam)).sort((a, b) => a - b).filter((t, k, l) => k === l.length - 1 || l[k + 1] - t > .08), o: Epoch[] = [];
    for (let k = 0; k < when.length; k++) { const leaks = leaksOf(S, Math.min(k + 1 < when.length ? when[k + 1] - 1e-3 : Infinity, when[k] + .3)); if (leaks.length) o.push({ from: when[k], nozzles: nozzlesOf(leaks) }); } if (o.length) o[0].from = -1e9; return o;
  }

  /** The upper side of the car as it is bent now, with its slopes. */
  private bend(S: DamageState) {
    const { nx, ny, step } = TOP, h = topOf(S, Infinity), o = this.top; for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) { const k = j * nx + i, z = h[k], l = h[k - (i > 0 ? 1 : 0)], r = h[k + (i < nx - 1 ? 1 : 0)], b = h[k - (j > 0 ? nx : 0)], f = h[k + (j < ny - 1 ? nx : 0)], n = 4 * k; o[n] = z; o[n + 1] = z > .25 ? clamp((r - l) / (2 * step), -3, 3) : 0; o[n + 2] = z > .25 ? clamp((f - b) / (2 * step), -3, 3) : 0; } this.shape++;
  }

  /** Which part of the picture can be covered: a box around the places of the car since the oldest steam came out, and the way that the steam makes from there (measured on the graphics card, with some room). */
  private frame(camera: ArrayLike<number>, tanX: number, tanY: number, born: number) {
    const f = this.f, r = this.rect, s = f[20], c = f[21], at = [f[0] - camera[12], f[1] - camera[13], f[2] - camera[14]], lo = [0, 0, 0], hi = [0, 0, 0], drift = [(f[4] * c - f[5] * s) * 1.5, (f[4] * s + f[5] * c) * 1.5, 0];
    for (let k = 1; k < PAST; k += 2) { const o = HEAD + k * POSE, age = f[13] + (k - 1) * EVERY; if (age - EVERY > Math.min(born, LIFE / (1 + Math.hypot(f[o + 4], f[o + 5]) / 14))) continue; [f[o] * c - f[o + 1] * s, f[o] * s + f[o + 1] * c, f[o + 2]].forEach((x, i) => { lo[i] = Math.min(lo[i], x); hi[i] = Math.max(hi[i], x); }); }
    [-1.6, -.8, .1].forEach((x, i) => { lo[i] += x + Math.min(drift[i], 0); }); [1.7, 3.9, 5].forEach((x, i) => { hi[i] += x + Math.max(drift[i], 0); }); let x0 = 1, y0 = 1, x1 = 0, y1 = 0, whole = false;
    for (let k = 0; k < 8; k++) {
      const x = k & 1 ? hi[0] : lo[0], y = k & 2 ? hi[1] : lo[1], z = k & 4 ? hi[2] : lo[2], a = at[0] + x * c + y * s, b = at[1] - x * s + y * c, h = at[2] + z, d = -(camera[8] * a + camera[9] * b + camera[10] * h); if (d < .3) { whole = true; break; }
      const p = .5 + .5 * (camera[0] * a + camera[1] * b + camera[2] * h) / (d * tanX), q = .5 - .5 * (camera[4] * a + camera[5] * b + camera[6] * h) / (d * tanY); x0 = Math.min(x0, p); x1 = Math.max(x1, p); y0 = Math.min(y0, q); y1 = Math.max(y1, q);
    }
    if (whole) { x0 = y0 = 0; x1 = y1 = 1; } r[0] = clamp(x0, 0, 1); r[1] = clamp(y0, 0, 1); r[2] = clamp(x1, 0, 1); r[3] = clamp(y1, 0, 1);
  }

  /** Where the car was at the moment b, into `then`. */
  private car(c: Broken, b: number) {
    const o = this.then, s = c.state, P = c.past, M = c.car, now = this.now, end = this.end + LATE;
    if (P && this.end > 0) {
      if (b <= end || now <= end + 1e-4) P.at(Math.max(b - LATE, this.from), o);
      // between the last place on the tape and the picture it has moved evenly
      else { P.at(this.end, o); const k = this.from > this.end ? 1 : clamp((b - end) / (now - end), 0, 1); let turn = (s.yaw - o.yaw) % (2 * Math.PI); if (turn > Math.PI) turn -= 2 * Math.PI; if (turn < -Math.PI) turn += 2 * Math.PI; o.x = mix(o.x, this.hx, k); o.y = mix(o.y, this.hy, k); o.z = mix(o.z, M[14], k); o.yaw += turn * k; o.pitch = mix(o.pitch, s.pitch, k); o.roll = mix(o.roll, s.roll, k); o.vx = mix(o.vx, s.vx, k); o.vy = mix(o.vy, s.vy, k); o.vz = mix(o.vz, s.vz, k); o.yawRate = s.yawRate; }
    } else {
      // no tape: it has always turned and driven as it does now
      const a = now - b, w = s.yawRate, half = w * a / 2, co = Math.cos(half), sn = Math.sin(half), l = Math.abs(half) < 1e-4 ? a : a * sn / half; o.yaw = s.yaw - w * a; o.pitch = s.pitch; o.roll = s.roll; o.x = this.hx - (s.vx * co - s.vy * sn) * l; o.y = this.hy - (s.vy * co + s.vx * sn) * l; o.z = M[14] - s.vz * a; o.vx = s.vx * Math.cos(w * a) - s.vy * Math.sin(w * a); o.vy = s.vy * Math.cos(w * a) + s.vx * Math.sin(w * a); o.vz = s.vz; o.yawRate = w;
    }
    const L = c.damage.state.lean?.(b); if (L) { const co = Math.cos(o.yaw), sn = Math.sin(o.yaw); o.x += L[0] * co + L[1] * sn; o.y += L[1] * co - L[0] * sn; }
  }
}
