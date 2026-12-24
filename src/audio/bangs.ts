/** Backfires: recordings of bangs in open exhausts (clips.ts, bang.pack), three strengths, each as it is behind the car and as it is in the cabin.
 *
 *  A real bang is one blow of a few milliseconds, 20 to 30 dB above the engine. The compressors that hold the engine together would press it flat, so it goes past them, and the engine steps back for a moment, as it does in the ear and in the small microphone of a car.
 *  When and how hard: only the physics says so (powertrain.ts). Until the recordings are there, engine.ts makes the bangs by itself. */
import { clamp, db, FRAME, Rand, SR, sst, tanh } from './dsp.ts';
import { type Clips, Player } from './clips.ts';

const DT = FRAME / SR, F = () => new Float32Array(FRAME);
const NAMES = ['soft', 'mid', 'hard'];
/** From this strength on a bang is a middle one, a hard one; how loud the three were recorded, dB against the hard one. */
const FROM = [.34, .66], BASE = [-10.5, -5, 0];
/** Loudness of a bang of this strength, dB against the hardest one. */
const loud = (s: number) => -26 * Math.pow(1 - s, 1.2);
/** How loud all of them are, and where they are full: from there on a bang gets longer, no louder. Outside that has to be low: one needle above everything else would let the limiter at the end push down the whole sound, the rest of the bang with it. In the cabin the small microphone does the same. */
const OUT = { loud: 8, full: 1.6 }, IN = { loud: 6, full: 5 };
/** How far the engine steps back for the hardest one, how long it stays there and how fast it comes back, s. */
const DUCK = { deep: .72, hold: .050, back: .100 };

const fill = (y: Float32Array, { loud, full }: typeof OUT) => { for (let i = 0; i < FRAME; i++) y[i] = full * tanh(loud / full * y[i]); };

/** Every recording that is played here (tests). */
export const BANGS = NAMES.flatMap(n => ['bang_' + n, 'bang_in_' + n]);

export class Bangs {
  /** one metre behind the pipe; in the cabin, before the recorder */ readonly out = F(); readonly inside = F();
  /** the engine is multiplied with this, at the start and at the end of the frame */ duck0 = 1; duck1 = 1;
  /** the recordings are there */ ready = false; count = 0;
  private r = new Rand(77); private play = new Player([this.out, this.inside], this.r); private back = 0; private hold = 0; private left = 0;

  give(c: Clips) { this.play.give(c); this.ready = BANGS.every(n => this.play.has(n)); }
  clear() { this.play.clear(); this.back = this.hold = this.left = 0; this.duck0 = this.duck1 = 1; }

  /** strength 0 … 1, `late` samples into the frame */
  fire(strength: number, late = 0) {
    const s = clamp(strength, 0, 1), k = s < FROM[0] ? 0 : s < FROM[1] ? 1 : 2, r = this.r, g = db(loud(s) - BASE[k]) * r.lognormal(0, .10), step = r.lognormal(.10 * (.5 - s), .06); this.count++; this.left = .5;
    this.play.play('bang_' + NAMES[k], g, late, step, 0); this.play.play('bang_in_' + NAMES[k], g, late, step, 1);
    this.back = Math.max(this.back, DUCK.deep * sst(-.1, .8, s)); this.hold = late / SR + DUCK.hold;
  }

  /** One frame. Returns whether there is anything to hear. */
  frame(): boolean {
    this.duck0 = this.duck1; if (this.left <= 0) return false; this.left -= DT; this.out.fill(0); this.inside.fill(0); this.play.run(); fill(this.out, OUT); fill(this.inside, IN); if (this.play.active) this.left = Math.max(this.left, .3);
    if (this.hold > 0) this.hold -= DT; else this.back *= Math.exp(-DT / DUCK.back); if (this.left <= 0) this.back = 0; this.duck1 = 1 - this.back; return true;
  }
}
