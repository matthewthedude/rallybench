/**
 * How many people have the game open right now. While its page can be seen the browser says "still here" every half minute and gets the number back; a page that is hidden or closed says goodbye.
 * It sends a random number that belongs to this one visit and is written down nowhere, neither here nor on the server (tools/online.ts), and during a drive the place on the stage: whoever looks for an opponent sees all who drive right now as lights on the map. Nothing here throws: without a server that counts there is no number, and nobody asks again.
 */
/** Beside the page of the game, like api/scores. */
const URL = 'api/online';
/** Milliseconds between two signs of life, and after how many the server forgets a visit: two may get lost. */
export const BEAT = 30e3, GONE = 75e3;
const PATIENCE = 4000;

export class Online {
  private id = [...crypto.getRandomValues(new Uint8Array(8))].map(b => b.toString(16).padStart(2, '0')).join(''); private tell: (n: number | null, race: boolean, looking: number) => void;
  private timer: ReturnType<typeof setInterval> | undefined; /** the server may know of this visit */ private here = false; private over = false;
  /** Where the own car is on the stage, 0 … 1; null = nobody drives. Set by the app. */
  static where: () => number | null = () => null;
  /** tell: this many are here, null = not known; does the server have rooms for an online race (tools/rooms.ts), and how many look for an opponent? */
  constructor(tell: (n: number | null, race: boolean, looking: number) => void) { this.tell = tell; document.addEventListener('visibilitychange', this.look); this.look(); }
  private look = () => { clearInterval(this.timer); if (document.hidden) this.bye(); else { void this.beat(); this.timer = setInterval(() => void this.beat(), BEAT); } };
  private bye() { if (!this.here) return; this.here = false; try { navigator.sendBeacon(URL, JSON.stringify({ id: this.id, gone: true })); } catch { /* then the server forgets it by itself */ } }
  private async beat() {
    let n: number | null = null, race = false, looking = 0; const at = Online.where(), s = at === null ? undefined : Math.round(Math.min(1, Math.max(0, at)) * 1000); this.here = true;
    try {
      const r = await fetch(URL, { method: 'POST', body: JSON.stringify({ id: this.id, s }), signal: AbortSignal.timeout(PATIENCE), credentials: 'omit' }); if (this.over) return;
      if (r.status === 404 || r.status === 405) { this.here = false; this.dispose(); }                      // only files here, as at Cloudflare Pages: nobody counts
      else if (r.ok) { const o = await r.json(); if (Number.isSafeInteger(o?.n) && o.n > 0) n = o.n; race = o?.race === true; if (Number.isSafeInteger(o?.looking) && o.looking > 0) looking = o.looking; }
    } catch { /* no network: the next sign of life may get through */ }
    if (!this.over || n === null) this.tell(n, race, looking);
  }
  dispose() { this.over = true; clearInterval(this.timer); document.removeEventListener('visibilitychange', this.look); this.bye(); }
}
