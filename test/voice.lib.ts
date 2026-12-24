/** Sounds for the tests of the voice chat, made by the test itself: words with a pitch and a hiss, a fan, somebody who types, an engine. 48000 samples a second. */
export const SR = 48000;
let seed = 5; /** the same numbers every time */ export const again = (s = 5) => { seed = s; };
const rnd = () => { seed = (seed * 1664525 + 1013904223) >>> 0; return seed / 4294967296; }, nor = () => Math.sqrt(-2 * Math.log(rnd() + 1e-12)) * Math.cos(2 * Math.PI * rnd());
/** dB → factor; several sounds at once; a sound of this loudness in dB */
export const D = (x: number) => 10 ** (x / 20), add = (...a: Float32Array[]) => a[0].map((_, i) => a.reduce((s, q) => s + q[i], 0)), level = (x: Float32Array, db: number) => { let s = 0; for (const v of x) s += v * v; const g = D(db) / Math.sqrt(s / x.length + 1e-20); return x.map(v => v * g); };

/** Six words in 1.6 s, then silence, every three seconds. on = where a voice sounds, first = where the talk begins, always with a hiss. */
export function talk(seconds: number): { y: Float32Array; on: Uint8Array; first: number[] } {
  const N = Math.round(seconds * SR), y = new Float32Array(N), on = new Uint8Array(N), first: number[] = [];
  for (let t = .8; t < seconds - 1.9; t += 3) { let u = t; for (let k = 0; k < 6; k++) {
    if (k % 3 === 0) { if (!k) first.push(Math.round(u * SR)); for (let i = Math.round(u * SR), e = i + .09 * SR; i < e; i++) { y[i] += nor() * .035; on[i] = 1; } u += .09; }
    const len = .14 + rnd() * .1, f0 = 115 + rnd() * 70, F = [[600, 80], [1300, 110], [2600, 160]].map(([f, w]) => ({ f: f * (.8 + rnd() * .4), w, a: 0, b: 0 })); let ph = 0;
    for (let i = Math.round(u * SR), i0 = i, e = i + len * SR; i < e; i++) { const s = (i - i0) / (e - i0); ph += f0 * (1 - .2 * s) / SR; let x = 0; if (ph >= 1) { ph -= 1; x = 1; } let v = 0; for (const q of F) { const r = Math.exp(-Math.PI * q.w / SR), z = x + 2 * r * Math.cos(2 * Math.PI * q.f / SR) * q.a - r * r * q.b; q.b = q.a; q.a = z; v += z; } y[i] += v * .02 * Math.sin(Math.PI * Math.min(1, s * 4) / 2) * Math.min(1, (1 - s) * 5); on[i] = 1; } u += len + .05;
  } } return { y, on, first };
}
export const fan = (N: number, db: number) => { let a = 0, b = 0; return level(Float32Array.from({ length: N }, () => { const w = nor(); a += (w - a) * .02; b += (w - b) * .2; return a * 3 + b * .6 + w * .08; }), db); };
/** peak = how loud the hardest keys are, dB */
export function typing(N: number, peak: number): Float32Array {
  const y = new Float32Array(N); for (let t = .5; t < N / SR - .6; t += .12 + rnd() * .5) for (const [d, g] of [[0, 1], [.06 + rnd() * .1, .5]]) { const f = 250 + rnd() * 500, h = 1500 + rnd() * 2500, k = Math.round((t + d) * SR), q = D(peak) * g * (.5 + rnd() * .5); for (let i = 0; i < .3 * SR && k + i < N; i++) { const s = i / SR; y[k + i] += q * (nor() * .35 * Math.exp(-s / .004) + .5 * Math.sin(6.283 * f * s) * Math.exp(-s / .012) + .4 * Math.sin(6.283 * h * s) * Math.exp(-s / .006) + nor() * .02 * Math.exp(-s / .05)); } } return y;
}
/** Revs up and down, the throttle opens and closes. */
export const engine = (N: number, db: number) => { let ph = 0, f = 120; return level(Float32Array.from({ length: N }, (_, i) => { const s = i / SR, thr = Math.sin(Math.floor(s * 10) * .17) > -.3 ? 1 : .45; f += ((s % 2.4) / 2.4 * 110 + 110 - f) * .0005; ph += f / SR; let v = nor() * .6; for (let h = 1; h < 14; h++) v += Math.sin(6.283 * ph * h + h * h) / h ** .8; return v * thr; }), db); };
/** One channel, 16 bits. */
export function wav(y: Float32Array): Uint8Array {
  const b = new DataView(new ArrayBuffer(44 + y.length * 2)), text = (at: number, t: string) => { for (let i = 0; i < t.length; i++) b.setUint8(at + i, t.charCodeAt(i)); }; text(0, 'RIFF'); b.setUint32(4, 36 + y.length * 2, true); text(8, 'WAVEfmt '); b.setUint32(16, 16, true); b.setUint16(20, 1, true); b.setUint16(22, 1, true); b.setUint32(24, SR, true); b.setUint32(28, SR * 2, true); b.setUint16(32, 2, true); b.setUint16(34, 16, true); text(36, 'data'); b.setUint32(40, y.length * 2, true);
  for (let i = 0; i < y.length; i++) b.setInt16(44 + i * 2, Math.max(-32768, Math.min(32767, Math.round(y[i] * 32767))), true); return new Uint8Array(b.buffer);
}
