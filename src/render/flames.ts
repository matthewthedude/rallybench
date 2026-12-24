/** Backfires of one car: unburnt fuel that goes off behind its exhaust. The numbers here serve everything that shows them, so all of it belongs together: the burning gas and its smoke (src/fx/flame.wgsl) in the picture and in the mirrored one of the wet road, the light on road, car and plants (beside_flame in outside_light.wgsl) and in drops and mist (src/fx/light.wgsl), the halo around it (outside.ts).
 *
 *  A bang drives a jet of burning gas out of the pipe within a few hundredths of a second. Then nothing follows, the flame leaves the pipe, tears and burns out, a puff of smoke is left. The air that streams past the car takes both along. */
import type { FrameInput } from './parts';

/** Mouth of the tail pipe in car space, as in flame.wgsl, light.wgsl and outside_light.wgsl. */
export const MOUTH = [.413, -1.8585, .313] as const;
/** So many can burn and so many can smoke at the same time; numbers of one of them */
export const FLAMES = 3, SMOKES = 6, FLAME = 8;
/** Reach of the jet in metres (weakest, and with the strength), its life in seconds (the same), that of the smoke, light per steradian of the strongest. */
const REACH = [.07, .80], LIFE = [.050, .070], SMOKE = [.30, .45], LIGHT = .75;
/** Way of gas that has left the pipe `t` seconds ago against the car, in metres for 1 m/s of the car: at first the wake takes it along, in the end it stands still in the world. */
const WAKE = .12, drift = (t: number) => t > 0 ? t - WAKE * (1 - Math.exp(-t / WAKE)) : 0;
const sst = (a: number, b: number, x: number) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };

export class Flames {
  private list: { born: number; strength: number; seed: number }[] = [];
  /** For each flame: how far its tip and its end are behind the mouth, brightness, pattern; how far the tip is carried to the right and up, age 0 … 1, width of the jet. Then for each puff of smoke: its middle seen from the mouth (right, behind, up), pattern; half length without its ends, half width, how dense, how bright its stuff is. */
  readonly f = new Float32Array((FLAMES + SMOKES) * FLAME);
  /** flames and puffs of smoke at this moment */ count = 0; smokes = 0; /** light of all flames per steradian */ light = 0; /** how far behind the mouth it comes from */ place = 0;

  step(i: FrameInput) {
    const s = i.state, L = this.list; this.count = this.smokes = this.light = this.place = 0; if (!s) { L.length = 0; return; } if (i.cut) L.length = 0; const now = s.t;
    // not older than a picture can show it: the flash itself must not be missed
    for (const e of i.events ?? []) if (e.type === 'backfire') L.push({ born: now - Math.min(Math.max(now - (e.t ?? now), 0), .010), strength: e.strength, seed: (e.t ?? now) * 37.7 % 61 });
    for (let k = L.length - 1; k >= 0; k--) { const q = L[k], a = now - q.born; if (a < 0 || a >= SMOKE[0] + SMOKE[1] * q.strength) L.splice(k, 1); } if (L.length > SMOKES) L.splice(0, L.length - SMOKES);
    const c = i.car, [vx, vy, vz] = [0, 4, 8].map(k => s.vx * c[k] + s.vy * c[k + 1] + s.vz * c[k + 2]);
    for (let n = L.length - 1; n >= 0; n--) {
      const { strength: p, born, seed } = L[n], life = LIFE[0] + LIFE[1] * p, a = now - born + .003, reach = REACH[0] + REACH[1] * p ** 1.15, blown = drift(a), k = a / life;
      if (k < 1 && this.count < FLAMES) {
        const front = reach * (1 - Math.exp(-a / .010)) * (1 + .15 * k) + Math.max(vy * blown, -.3 * reach), late = Math.max(0, a - .34 * life), end = Math.min(reach * .62 * sst(.30, 1, k) + Math.max(vy, 0) * drift(late), front - .3 * reach), thin = reach / Math.max(front - end, reach * .5), power = (1 + 1.3 * Math.exp(-a / .008)) * (1 - k) ** .9;
        this.f.set([front, end, power * Math.min(thin, 1.25) * (.55 + .45 * p), seed, -vx * blown, 11 * a * a - vz * blown, k, .75 + .45 * p], this.count++ * FLAME); const l = LIGHT * p ** 1.6 * power; this.light += l; this.place += l * (front + end) / 2;
      }
      // the smoke shows as the fire goes out
      const e = a / (SMOKE[0] + SMOKE[1] * p), wide = (.07 + .40 * (1 - Math.exp(-a / .32))) * (.65 + .45 * p), dense = 1.5 * p * (.13 / wide) ** 1.6 * sst(.12, .9, k) * (1 - sst(.55, 1, e));
      if (dense > .004) this.f.set([-vx * blown, reach * (.35 + .35 * (1 - Math.exp(-a / .10))) + vy * blown, .30 * a + .10 * a * a - vz * blown * .6, seed, reach * .30, wide, dense, .52], (FLAMES + this.smokes++) * FLAME);
    }
    if (this.light > 0) this.place /= this.light;
  }
}
