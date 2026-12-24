/** Where the road is under a car, and what that does to the light from below.
 *
 *  A car on its wheels hides the sky from the road below it, and next to nothing comes up from there. In a jump, on its side or on its roof it is different: then one looks at the underside, and road, grass or the whole sky light it. The light maps of the
 *  underbody (wgsl/car_floor.wgsl) are baked without a ground, those of the bodywork for a car that stands on its wheels; here are the numbers with which the shaders put both right. */
import { transformPoint, type Mat4, type Vec3 } from '../core/math';
import { StageFloor } from '../damage/fall';
import { Track } from '../world/track';

/** The rays, the plate and its height as in car_floor.wgsl. */
const RAYS = [[-.809, .588, .73], [-.358, .934, .27]], HALF = [.85, 1.92], UP = .21, sst = (a: number, b: number, x: number) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
/** How the picture of the surroundings fills the lowest lobes (lobe_share in probe_light.wgsl): sine, cosine of the elevation, weight. */
const SEEN = (() => { const L = [-85, -75, -65, -55, -45, -35, -25, -15, -5, 5].map(e => { const a = e * Math.PI / 180, w = Math.cos(Math.PI / 2 * Math.min(1, Math.max(0, (e + 25) / 33))) ** 2 * Math.cos(a); return [Math.sin(a), Math.cos(a), w]; }), sum = L.reduce((s, q) => s + q[2], 0); return L.map(([z, r, w]) => [z, r, w / sum]); })();
/** Places of the wheel arches: there the bodywork asks for its light from below. */
const ARCHES = [[-.7, 1.23, .3], [.7, 1.23, .3], [-.7, -1.23, .3], [.7, -1.23, .3]];
/** Middle of the picture of the surroundings in car space: top of the windscreen; m that it keeps from the road at least. */
const CENTRE = [0, .3, 1.35], CLEAR = .65;

/** Share of its light that the road (normal n, the origin h above it; car space) still has where the ray from p along l meets it: floor_road() of the shader. */
function road(n: number[], h: number, p: ArrayLike<number>, l: number[]): number {
  const down = -(l[0] * n[0] + l[1] * n[1] + l[2] * n[2]); if (down < .004) return 1; const t = Math.max(p[0] * n[0] + p[1] * n[1] + p[2] * n[2] + h, .015) / down, q = [p[0] + l[0] * t, p[1] + l[1] * t, p[2] + l[2] * t];
  const c = [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([x, y]) => { const v = [x * HALF[0] - q[0], y * HALF[1] - q[1], UP - q[2]], k = Math.max(.004 - (v[0] * n[0] + v[1] * n[1] + v[2] * n[2]), 0); for (let j = 0; j < 3; j++) v[j] += n[j] * k; const s = 1 / Math.hypot(v[0], v[1], v[2]); return [v[0] * s, v[1] * s, v[2] * s]; }); let sum = 0;
  for (let k = 0; k < 4; k++) { const a = c[k], b = c[(k + 1) & 3], x = Math.min(1, Math.max(-1, a[0] * b[0] + a[1] * b[1] + a[2] * b[2])); sum += ((a[1] * b[2] - a[2] * b[1]) * n[0] + (a[2] * b[0] - a[0] * b[2]) * n[1] + (a[0] * b[1] - a[1] * b[0]) * n[2]) * Math.acos(x) / Math.sqrt(Math.max(1 - x * x, 1e-6)); } return 1 - .97 * Math.min(1, Math.abs(sum) / (2 * Math.PI));
}
/** The same for one of the lowest eight lobes (0 = ahead, then clockwise), over several rays. */
function lobe(n: number[], h: number, p: ArrayLike<number>, k: number, rays: number[][]) { const a = k * Math.PI / 4, x = Math.sin(a), y = Math.cos(a); let s = 0; for (const [z, r, w] of rays) s += w * road(n, h, p, [x * r, y * r, z]); return s; }

export class Below {
  private floor: StageFloor | null = null;
  /** Height of the road at a place and its normal; null as long as there is no stage. */
  private at(x: number, y: number): [number, Vec3] | null {
    const T = Track.last; if (!T) return null; if (this.floor?.track !== T) this.floor = new StageFloor(T); const f = this.floor!, e = .9; f.near(x, y); const a = (f.height(x + e, y) - f.height(x - e, y)) / (2 * e), b = (f.height(x, y + e) - f.height(x, y - e)) / (2 * e), l = 1 / Math.hypot(a, b, 1); return [f.height(x, y), [-a * l, -b * l, l]];
  }
  /** Where the picture of the surroundings is taken, world. On its roof the car would have that place in the road. */
  lookout(car: Mat4): Vec3 { const c = transformPoint(car, CENTRE); if (car[10] < .6) { const R = this.at(c[0], c[1]); if (R) c[2] = Math.max(c[2], R[0] + CLEAR); } return c; }
  /** Writes into the uniforms of a car (CarU) from number `at` on: road in car space (normal, height of the origin above it), factors of the lowest lobes for the underbody, the same for the bodywork: 0 while the car is on its wheels. */
  write(f: Float32Array, at: number, car: Mat4) {
    const R = this.at(car[12], car[13]), w = R?.[1] ?? [0, 0, 1], n = [0, 1, 2].map(k => w[0] * car[k * 4] + w[1] * car[k * 4 + 1] + w[2] * car[k * 4 + 2]), h = R ? (car[14] - R[0]) * w[2] : 0, c = this.lookout(car), d = [c[0] - car[12], c[1] - car[13], c[2] - car[14]], eye = [0, 1, 2].map(k => d[0] * car[k * 4] + d[1] * car[k * 4 + 1] + d[2] * car[k * 4 + 2]), off = Math.max(sst(.06, .35, 1 - n[2]), sst(.18, .8, h));
    // that picture shows the road with the shade of the car on it: this is taken back here, then every point gets the shade that belongs to it
    f.set(n, at); f[at + 3] = h; for (let k = 0; k < 8; k++) { const seen = 1 / Math.max(lobe(n, h, eye, k, SEEN), .3); let s = 0; if (off > 0) for (const p of ARCHES) s += lobe(n, h, p, k, RAYS) / ARCHES.length; f[at + 4 + k] = seen; f[at + 12 + k] = off * seen * s; }
  }
}

/** Which level of the underbody a picture wants, null = none. eye: camera in car space; road: as written above; metre: one metre at the car in pixels; fine = false: weak graphics cards. From above only a few edges of it can be seen, close to the ground or when the car is off its wheels it is looked at. */
export function bellyLevel(eye: ArrayLike<number>, road: ArrayLike<number>, metre: number, fine: boolean): 0 | 1 | null {
  if (metre < 9) return null; if (!fine || metre < 95) return 1; const h = eye[0] * road[0] + eye[1] * road[1] + eye[2] * road[2] + road[3]; return road[2] < .94 || road[3] > .3 || h < .6 ? 0 : 1;
}
