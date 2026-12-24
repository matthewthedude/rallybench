/** How far away the other computer is and what time it is there. Small messages go to and fro all the time; the ones that were quickest tell the time best, because they have not waited anywhere. */

/** Kinds of rows of numbers besides the words about a car (rival.ts). A time is written as thousands and rest, so that small numbers keep it exact. */
export const PING = 2, PONG = 3;
const split = (t: number): [number, number] => [Math.floor(t / 1000), t % 1000], many = 24, waits = 1000;

export class Clock {
  /** round trip in ms: the middle of the last seconds, and what three out of four stay below (a lost one counts as a second); Infinity = nothing known yet */
  rtt = Infinity; slow = Infinity; /** so many questions have been answered or lost */ get many() { return this.list.length; }
  /** time over there − time here, ms */
  offset = 0;
  private list: { rtt: number; off: number }[] = []; private open = new Map<number, number>(); private n = 0; private at = -1e9;
  clear() { this.list.length = 0; this.open.clear(); this.rtt = this.slow = Infinity; this.at = -1e9; }
  /** The words take another way now: what is known about the old one does not count any more. */
  anew() { this.list.length = 0; this.at = -1e9; }

  /** Is it time to ask? Often at first, then four times a second. */
  ask(now: number): Float32Array | null {
    if (now - this.at < (this.list.length < 12 ? 70 : 250)) return null; this.at = now; for (const [id, t] of this.open) if (now - t > waits) { this.open.delete(id); this.note(waits, NaN); }
    const id = this.n = (this.n + 1) % 60000; this.open.set(id, now); return Float32Array.of(PING, id, ...split(now));
  }
  answer(m: Float32Array, now: number): Float32Array { return Float32Array.of(PONG, m[1], m[2], m[3], ...split(now)); }
  hear(m: Float32Array, now: number) {
    if (m.length !== 6 || !this.open.has(m[1])) return; const sent = this.open.get(m[1])!, there = m[4] * 1000 + m[5]; this.open.delete(m[1]); if (!Number.isFinite(there)) return; this.note(now - sent, there - (sent + now) / 2);
  }
  private note(rtt: number, off: number) {
    const L = this.list; L.push({ rtt, off }); if (L.length > many) L.shift(); const a = L.slice(-12).map(q => q.rtt).sort((x, y) => x - y); this.rtt = a[a.length >> 1]; const b = L.map(q => q.rtt).sort((x, y) => x - y); this.slow = b[Math.floor(b.length * .75)];
    let best = Infinity, o = NaN; for (const q of L) if (q.rtt < best && q.off === q.off) { best = q.rtt; o = q.off; } if (o === o) this.offset = o;
  }
}
