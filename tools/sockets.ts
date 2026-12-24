/** WebSockets without a package: as much of RFC 6455 as the rooms of the online race need (rooms.ts). Texts and rows of bytes, whole or in pieces, up to a limit; signs of life; the end in good order. */
// @ts-nocheck – runs in Node, and the project does without the types of Node
import { createHash } from 'node:crypto';

const MAGIC = '258EAFA5-E914-47DA-95CA-C5AB0DC85B11', TEXT = 1, BYTES = 2, CLOSE = 8, PING = 9, PONG = 10;
const utf8 = new TextDecoder('utf-8', { fatal: true });

export class Socket {
  /** a text or a Buffer has arrived; it is over (told once) */
  onmessage = (_data) => {}; onclose = () => {}; /** when something was heard last, ms */ heard = Date.now(); /** the other side has said goodbye; otherwise the line was cut */ polite = false;
  stream; most; rest = Buffer.alloc(0); parts = []; kind = 0; size = 0; over = false;
  constructor(stream, head, most) {
    this.stream = stream; this.most = most; stream.setNoDelay(true); stream.setTimeout(0); stream.on('data', b => this.take(b)); for (const e of ['close', 'end', 'error']) stream.on(e, () => this.end()); if (head?.length) queueMicrotask(() => this.take(head));
  }
  /** bytes that the other side has not taken yet */
  get waiting() { return this.stream.writableLength; }
  send(data) { if (typeof data === 'string') this.frame(TEXT, Buffer.from(data)); else this.frame(BYTES, data); }
  ping() { this.frame(PING, Buffer.alloc(0)); }
  /** Says why, then hangs up. */
  close(code = 1000, why = '') { if (this.over) return; const b = Buffer.alloc(2 + Buffer.byteLength(why)); b.writeUInt16BE(code); b.write(why, 2); this.frame(CLOSE, b); this.stream.end(); const s = this.stream; setTimeout(() => s.destroy(), 2000).unref(); this.end(); }
  end() { if (this.over) return; this.over = true; this.parts = []; this.rest = Buffer.alloc(0); this.stream.end(); this.onclose(); }

  frame(kind, body) {
    if (this.over || !this.stream.writable) return; const n = body.length, h = n < 126 ? Buffer.from([0x80 | kind, n]) : n < 65536 ? Buffer.from([0x80 | kind, 126, n >> 8, n & 255]) : Buffer.concat([Buffer.from([0x80 | kind, 127, 0, 0, 0, 0]), (() => { const b = Buffer.alloc(4); b.writeUInt32BE(n); return b; })()]); this.stream.write(Buffer.concat([h, body]));
  }
  take(b) {
    if (this.over) return; this.heard = Date.now(); this.rest = this.rest.length ? Buffer.concat([this.rest, b]) : b;
    while (!this.over) {
      const r = this.rest; if (r.length < 2) return; const last = r[0] & 0x80, kind = r[0] & 15; let n = r[1] & 127, at = 2; if (r[0] & 0x70 || !(r[1] & 0x80)) return this.close(1002, 'protocol');             // what a browser sends is always masked
      if (n === 126) { if (r.length < 4) return; n = r.readUInt16BE(2); at = 4; } else if (n === 127) { if (r.length < 10) return; if (r.readUInt32BE(2)) return this.close(1009, 'too long'); n = r.readUInt32BE(6); at = 10; }
      if (kind >= 8 ? n > 125 || !last : n + this.size > this.most) return this.close(kind >= 8 ? 1002 : 1009, 'too long'); if (r.length < at + 4 + n) return;
      const body = Buffer.from(r.subarray(at + 4, at + 4 + n)); for (let i = 0; i < n; i++) body[i] ^= r[at + (i & 3)]; this.rest = r.subarray(at + 4 + n);
      if (kind === CLOSE) { this.polite = true; return this.close(1000); } if (kind === PING) { this.frame(PONG, body); continue; } if (kind === PONG) continue; if (kind === 0 ? !this.kind : this.kind || (kind !== TEXT && kind !== BYTES)) return this.close(1002, 'protocol');
      if (kind) this.kind = kind; this.parts.push(body); this.size += n; if (!last) continue; const all = this.parts.length > 1 ? Buffer.concat(this.parts) : body, k = this.kind; this.parts = []; this.kind = this.size = 0;
      if (k === BYTES) this.onmessage(all); else { let s; try { s = utf8.decode(all); } catch { return this.close(1007, 'text'); } this.onmessage(s); }
    }
  }
}

/** Answers the wish of a browser (event 'upgrade' of the server). null = that was none, the connection is closed. most = longest message, bytes. */
export function accept(req, stream, head, most) {
  const h = req.headers, key = h['sec-websocket-key'] ?? ''; stream.on('error', () => {}); const no = s => { stream.end(`HTTP/1.1 ${s}\r\nConnection: close\r\nContent-Length: 0\r\n\r\n`); return null; };
  if (req.method !== 'GET' || !/\bwebsocket\b/i.test(h.upgrade ?? '') || !/^[A-Za-z0-9+/]{22}==$/.test(key)) return no('400 Bad Request'); if (h['sec-websocket-version'] !== '13') { stream.end('HTTP/1.1 426 Upgrade Required\r\nSec-WebSocket-Version: 13\r\nConnection: close\r\nContent-Length: 0\r\n\r\n'); return null; }
  stream.write(`HTTP/1.1 101 Switching Protocols\r\nUpgrade: websocket\r\nConnection: Upgrade\r\nSec-WebSocket-Accept: ${createHash('sha1').update(key + MAGIC).digest('base64')}\r\n\r\n`); return new Socket(stream, head, most);
}
