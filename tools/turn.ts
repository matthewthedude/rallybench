/**
 * Servers that hand on what two browsers say to each other when there is no straight way between them (TURN of Cloudflare Realtime). There is one near everybody, so this way is much shorter than the one over our own server, and the two browsers do not learn each other's address.
 * It needs a private file beside the data base with the key of such a service: { "id": "…", "token": "…" }. Without that file nothing is asked and nothing changes. The key stays here; the browsers get a name and a password that are good for some hours (src/net/link.ts).
 * https://developers.cloudflare.com/realtime/turn/generate-credentials/
 */
// @ts-nocheck – runs in Node, and the project does without the types of Node
import fs from 'node:fs';

/** How long a password is good, seconds: longer than a line may last. ms until the next one is fetched, and until another try when that did not work. */
const GOOD = 10 * 3600, NEW = 3600e3, AGAIN = 60e3;
const PLACE = id => `https://rtc.live.cloudflare.com/v1/turn/keys/${encodeURIComponent(id)}/credentials/generate-ice-servers`;

export class Turn {
  /** what RTCPeerConnection wants to have, null = there is none */
  servers = null; secret = null; timer; until = 0; ask;
  constructor(file, ask = fetch) { this.ask = ask; try { const o = JSON.parse(fs.readFileSync(file, 'utf8')); if (typeof o.id === 'string' && typeof o.token === 'string') this.secret = o; } catch { return; /* no key */ } if (this.secret) void this.fetch(); }
  async fetch() {
    let ok = false; try {
      const r = await this.ask(PLACE(this.secret.id), { method: 'POST', headers: { Authorization: 'Bearer ' + this.secret.token, 'Content-Type': 'application/json' }, body: JSON.stringify({ ttl: GOOD }), signal: AbortSignal.timeout(8000) }), o = r.ok ? await r.json() : null, list = o?.iceServers;
      if (Array.isArray(list) && list.some(s => s.username)) { this.servers = list.map(s => ({ urls: s.urls, ...(s.username ? { username: s.username, credential: s.credential } : {}) })); this.until = Date.now() + GOOD * 1000; ok = true; } else console.error('turn: no answer that can be used,', r.status);
    } catch (e) { console.error('turn:', e.message); }
    if (!ok && this.until - Date.now() < 6 * NEW) this.servers = null; this.timer = setTimeout(() => this.fetch(), ok ? NEW : AGAIN); this.timer.unref?.();
  }
  close() { clearTimeout(this.timer); }
}
