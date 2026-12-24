/** A short sound for somebody who may be looking somewhere else: an opponent was found, he wants to race again. Two notes of a small bell, made here, because the sound of the game may not be loaded yet or belongs to a car that stands still. */
let ctx: AudioContext | null = null, last = -1e9;
/** From a click or a key: browsers allow sound only then. */
export function tune() { try { ctx ??= new AudioContext(); if (ctx.state === 'suspended') ctx.resume().catch(() => {}); } catch { /* then it stays silent */ } }
/** The notes, Hz, and when they begin; the partials of a bell: frequency, loudness, seconds until it has died away. */
const NOTES = [[783.99, 0], [1174.66, .17]], PARTS = [[1, .5, 1.1], [2.01, .16, .6], [2.76, .12, .4], [5.4, .05, .15]];
/** volume = 0 … 1, as in the settings. Works in a hidden tab, too. Twice within a second and a half = once. */
export function bell(volume: number): boolean {
  const c = ctx, now = performance.now(); if (!c || c.state !== 'running' || volume <= 0 || now - last < 1500) return false; last = now; const out = c.createGain(), t0 = c.currentTime + .02; out.gain.value = .3 * volume; out.connect(c.destination);
  for (const [f, at] of NOTES) for (const [k, loud, long] of PARTS) { const o = c.createOscillator(), g = c.createGain(), t = t0 + at; o.frequency.value = f * k; g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(loud, t + .004); g.gain.exponentialRampToValueAtTime(1e-4, t + long); o.connect(g).connect(out); o.start(t); o.stop(t + long + .02); }
  setTimeout(() => out.disconnect(), 1800); return true;
}
