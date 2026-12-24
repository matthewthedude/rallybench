/** Two cars, for an online race. The own synthesiser (synth.ts) runs as it does alone; a second one is the car of the opponent. He is always heard from outside, from where he drives. When one sits in the own car he comes through glass and sheet metal. Both lean on one limiter.
 *  Like Synth it runs in the audio thread and in Node (test/audio_race.ts). */
import { Biquad, BLOCK, db, design, Limiter } from './dsp.ts';
import type { SoundData } from './kit.ts';
import { Synth } from './synth.ts';

/** Through the closed cabin: what is left of him, dB, and from which frequency on the highs go, Hz. */
const WALL = -2, DULL = 850;
/** How loud he is against the own car. A camera that stands hears both as they are. While one drives, the own car leads, and he gets quieter faster than the synthesiser alone would have it, because its compressor holds against the distance. d = metres to him. */
export const share = (d: number, stands: boolean): number => (stands ? 1 : db(-3.5 - 10 * Math.log10(Math.max(d, 1.5) / 5)));
/** From here on he is not heard any more, m. */
export const reach = (stands: boolean): number => (stands ? 260 : 150);

export class Pair {
  /** the car of the opponent */ readonly his: Synth;
  private l = new Float32Array(BLOCK); private r = new Float32Array(BLOCK); private dl = new Float32Array(BLOCK); private dr = new Float32Array(BLOCK); private dull = [0, 1].map(() => [new Biquad(design.lp1(DULL)), new Biquad(design.lp1(3 * DULL))]); private limiter = new Limiter(db(-1)); private now = [0, 0]; private to = [0, 0];

  /** The wood around the listener is heard once already, so it is left out here. */
  constructor(d: SoundData) { this.his = new Synth({ ...d, meta: { ...d.meta, gains: { ...d.meta.gains, forest: 0 } } }); }

  /** closed: how much of the own car is between him and the ears, 0 … 1; gain: see share() */
  post(row: ArrayLike<number>, events: ArrayLike<number>, time: number, closed: number, gain: number) { this.his.post(row, events, time); this.to[0] = closed; this.to[1] = gain; }

  /** Adds him to the next 128 samples of the own car. */
  add(l: Float32Array, r: Float32Array) {
    const [c0, g0] = this.now, c1 = c0 + Math.max(-.034, Math.min(.034, this.to[0] - c0)), g1 = g0 + (this.to[1] - g0) * .03, dc = (c1 - c0) / BLOCK, dg = (g1 - g0) / BLOCK, w = db(WALL); this.now[0] = c1; this.now[1] = g1; this.his.render(this.l, this.r);
    for (const [x, q, y, f] of [[this.l, this.dl, l, this.dull[0]], [this.r, this.dr, r, this.dull[1]]] as const) { f[0].run(x, q); f[1].run(q, q); for (let i = 0; i < BLOCK; i++) y[i] += (g0 + dg * i) * (x[i] + (c0 + dc * i) * (w * q[i] - x[i])); }
    this.limiter.run(l, r);
  }
}
