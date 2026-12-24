/** A gate for the microphone of the voice chat: a voice goes through, a fan, the keys and what is left of the own game do not. The browser has taken out the echo and most of the steady noise before (radio.ts).
 *
 * It looks at frames of 10 ms. Loud is what lies clearly above the quietest moment of the last second and a half and is not the fading rest of a short blow. The gate opens when that lasts (the hiss at the beginning of a word) or when it has a pitch (every vowel).
 * A key that is hit is over after a few hundredths of a second and has no pitch. The sound itself leaves 50 ms after the decision, so the beginning of a word is not lost; behind the last sound the gate stays open for a moment, so words do not fall apart.
 * No DOM and no Web Audio in here: radio.worklet.ts runs it in the audio thread, test/voice.test.ts in Node. */

/** Seconds: a frame; the sound is so much later than the decision; open after the last sound, and after the key was let go; how fast it opens, closes, and is shut by the player. */
const FRAME = .010, LATE = .050, HOLD = .35, TAIL = .20, OPENS = .005, CLOSES = .14, SHUTS = .012;
/** dB: so far above the quietest moment is loud, and is still loud while the gate is open; nothing below this can be a voice; a frame so far below the loudest one just before, or so far below the last one, is the rest of a blow; the quietest moment is never taken for louder than this. */
const ABOVE = 10, STILL = 6, LEAST = -56, FALLS = 12, DROPS = 5, CALM = -34;
/** The quietest moment is looked for in so many pieces of so many frames. While the gate is open it may only rise by so many dB at once and so many a second: a long cry is not taken for a fan. That holds for so many seconds after the last pitch: a noise without any is no voice. */
const PIECES = 8, PIECE = 20, STEP = 6, RISE = 3, DUMB = .8;
/** Pitch, Hz: lowest and highest; how much alike two periods have to be; samples a second for this question; seconds that are compared. */
const LOW = 75, HIGH = 400, ALIKE = .55, COARSE = 8000, SPAN = .025;

const dB = (power: number) => 10 * Math.log10(power + 1e-12);

export class Gate {
  /** voice: it opens by itself · key: as long as `held` */ mode: 'voice' | 'key' = 'voice'; held = false; /** the player has muted himself */ shut = false;
  /** something goes through now */ open = false; /** how loud that is, 0 … 1 */ level = 0;
  private frame: number; private late: Float32Array; private at = 0; private gain = 0; private left = 0; private ups: number; private downs: number; private shuts: number;
  // the frame that is being filled: power, samples; a high pass takes out rumble, a low pass prepares the search for a pitch
  private sum = 0; private n = 0; private hx = 0; private hy = 0; private hk: number; private l1 = 0; private l2 = 0; private lk: number; private every: number; private skip = 0;
  private coarse: Float32Array; private lagMin: number; private lagMax: number; private span: number;
  // the last frames: loudness, was it loud, had it a pitch
  private past = new Float32Array(10).fill(-120); private loud: boolean[] = []; private pitch: boolean[] = [];
  private quiet: number[] = []; private piece = 0; private least = 0; private base = 0; private since = 0; private sung = 0; private soft = -120;

  constructor(rate: number) {
    this.frame = Math.round(rate * FRAME); this.late = new Float32Array(Math.round(rate * LATE)); this.ups = 1 / (rate * OPENS); this.downs = 1 / (rate * CLOSES); this.shuts = 1 / (rate * SHUTS); this.hk = Math.exp(-2 * Math.PI * 110 / rate); this.lk = 1 - Math.exp(-2 * Math.PI * 1000 / rate);
    this.every = Math.max(1, Math.round(rate / COARSE)); const r = rate / this.every; this.lagMin = Math.floor(r / HIGH); this.lagMax = Math.ceil(r / LOW); this.span = Math.round(r * SPAN); this.coarse = new Float32Array(this.span + this.lagMax + 1); this.reset();
  }
  /** Another microphone, or the same one after a while: nothing is known about the room. */
  reset() { this.quiet = []; this.piece = 0; this.least = 200; this.left = 0; this.open = false; this.level = 0; this.gain = 0; this.loud = []; this.pitch = []; this.past.fill(-120); this.late.fill(0); this.soft = -120; }

  /** x = what the microphone hears, y = what is sent; any number of samples, both the same. */
  process(x: Float32Array, y: Float32Array) {
    const D = this.late, m = D.length, c = this.coarse; for (let i = 0; i < x.length; i++) {
      const s = x[i], h = this.hk * (this.hy + s - this.hx); this.hx = s; this.hy = h; this.sum += h * h; this.l1 += (h - this.l1) * this.lk; this.l2 += (this.l1 - this.l2) * this.lk; if (++this.skip >= this.every) { this.skip = 0; c.copyWithin(0, 1); c[c.length - 1] = this.l2; }
      if (++this.n >= this.frame) { this.judge(dB(this.sum / this.n)); this.sum = this.n = 0; }
      const to = this.open && !this.shut ? 1 : 0; this.gain = to ? Math.min(1, this.gain + this.ups) : Math.max(0, this.gain - (this.shut ? this.shuts : this.downs)); const g = this.gain; y[i] = D[this.at] * g * g * (3 - 2 * g); D[this.at] = s; if (++this.at >= m) this.at = 0;
    }
  }

  /** One frame more; e = its loudness in dB. */
  private judge(e: number) {
    const P = this.past, last = P[P.length - 1]; let top = -120; for (let i = 0; i < P.length; i++) top = Math.max(top, P[i]); P.copyWithin(0, 1); P[P.length - 1] = e;
    // the quietest moment: of a short mean, a single frame says nothing
    this.soft = this.soft < -119 ? e : this.soft + (e - this.soft) * .35; this.least = Math.min(this.least, this.soft); if (++this.piece >= PIECE) { this.piece = 0; this.quiet.push(this.least); if (this.quiet.length > PIECES) this.quiet.shift(); this.least = this.soft; }
    let floor = Math.min(this.least, ...this.quiet, CALM); if (this.open) { this.since += FRAME; if (this.sung < DUMB) floor = Math.min(floor, this.base + STEP + RISE * this.since); }
    const near = Math.max(top, e) - FALLS, is = e > Math.max(floor + (this.open ? STILL : ABOVE), LEAST) && e > near && e > last - DROPS; this.loud.push(is); if (this.loud.length > 6) this.loud.shift(); this.pitch.push(is && this.voiced()); if (this.pitch.length > 4) this.pitch.shift();
    const count = (a: boolean[]) => { let n = 0; for (const q of a) if (q) n++; return n; }, lasts = count(this.loud), sings = count(this.pitch); this.sung = sings >= 3 ? 0 : this.sung + FRAME;
    if (this.mode === 'key') { if (this.held) this.left = TAIL; else this.left -= FRAME; } else if (sings >= 3 || lasts >= 5) this.left = HOLD; else this.left -= FRAME;
    const open = this.left > 0; if (open && !this.open) { this.base = floor; this.since = this.sung = 0; } this.open = open; const l = open && !this.shut ? Math.min(1, Math.max(0, (e + 52) / 36)) : 0; this.level += (l - this.level) * (l > this.level ? .5 : .16);
  }

  /** Does what was heard last repeat itself, as often a second as a voice does? */
  private voiced(): boolean {
    const c = this.coarse, n = this.span, end = c.length - n, a = c.subarray(end); let own = 0; for (let i = 0; i < n; i++) own += a[i] * a[i]; if (own < 1e-10) return false;
    let best = 0, low = 1, dip = 1; for (let lag = this.lagMin; lag <= this.lagMax; lag++) { let both = 0, his = 0; for (let i = 0, k = end - lag; i < n; i++, k++) { both += a[i] * c[k]; his += c[k] * c[k]; } const r = both / Math.sqrt(own * his + 1e-20); low = Math.min(low, r); if (r > best) { best = r; dip = low; } }
    return best > ALIKE && best - dip > .3;
  }
}
