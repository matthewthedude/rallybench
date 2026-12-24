// Takes away the triangles of the full underbody that carry no shape (error .1 mm or less), so that it can be flattened and baked quickly.
//   node pipeline/car/floor_thin.mjs in.pack out.pack
import fs from 'fs'; import { MeshoptSimplifier as S } from 'meshoptimizer/simplifier';
await S.ready;
const [, , src, dst] = process.argv, d = fs.readFileSync(src), n = d.readUInt32LE(4), h = JSON.parse(d.toString('utf8', 8, 8 + n)), base = 8 + n;
const arr = (k, T) => { const e = h.arrays[k]; return new T(d.buffer.slice(d.byteOffset + base + e.offset, d.byteOffset + base + e.offset + e.bytes)); };
const pos = arr('pos', Float32Array), nrm = arr('nrm', Float32Array), idx = arr('idx', Uint32Array), out = [];
for (const g of h.meta.groups) {
  const map = new Map(), list = [], I = new Uint32Array(g.count);
  for (let i = 0; i < g.count; i++) { const v = idx[g.first + i]; let q = map.get(v); if (q === undefined) { q = list.length; map.set(v, q); list.push(v); } I[i] = q; }
  const P = new Float32Array(list.length * 3), A = new Float32Array(list.length * 3); list.forEach((v, i) => { for (let c = 0; c < 3; c++) { P[i * 3 + c] = pos[v * 3 + c]; A[i * 3 + c] = nrm[v * 3 + c]; } });
  // a normal turned by about 7 degrees weighs as much as the allowed error
  const ext = S.getScale(P, 3), w = 8 * g.e / ext, L = I.length < 90 ? I : S.simplifyWithAttributes(I, P, 3, A, 3, [w, w, w], null, 0, g.e, ['ErrorAbsolute'])[0];
  out.push(Uint32Array.from(L, i => list[i]));
}
const t = out.reduce((s, o) => s + o.length, 0), a = new Uint32Array(t), c = new Uint32Array(out.length); let p = 0; out.forEach((o, i) => { a.set(o, p); p += o.length; c[i] = o.length; });
let off = 0; const tab = {}, blobs = []; for (const [k, q] of [['idx', a], ['count', c]]) { const b = Buffer.from(q.buffer, q.byteOffset, q.byteLength), pad = Buffer.alloc((8 - b.length % 8) % 8); tab[k] = { dtype: 'u32', shape: [q.length], offset: off, rawBytes: b.length, bytes: b.length, codec: 'raw' }; blobs.push(b, pad); off += b.length + pad.length; }
let j = Buffer.from(JSON.stringify({ meta: {}, arrays: tab })); j = Buffer.concat([j, Buffer.alloc((8 - (8 + j.length) % 8) % 8, 32)]); const head = Buffer.alloc(8); head.write('VPK1', 'latin1'); head.writeUInt32LE(j.length, 4); fs.writeFileSync(dst, Buffer.concat([head, j, ...blobs]));
console.log(idx.length / 3, '->', t / 3, 'triangles');
