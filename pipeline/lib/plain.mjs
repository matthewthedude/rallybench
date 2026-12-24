// Finished packs of the game with plain arrays again, for the scripts in Python (pack.py reads no mesh codecs):   node pipeline/lib/plain.mjs public/assets/car <folder> exterior under hurt
import fs from 'fs'; import zlib from 'zlib'; import { MeshoptDecoder } from 'meshoptimizer/decoder';
const [, , src, dst, ...names] = process.argv; await MeshoptDecoder.ready; fs.mkdirSync(dst, { recursive: true });
for (const n of names) {
  const d = fs.readFileSync(`${src}/${n}.pack`), m = d.readUInt32LE(4), h = JSON.parse(d.toString('utf8', 8, 8 + m)), base = 8 + m, blobs = []; let off = 0;
  for (const e of Object.values(h.arrays)) {
    let b = d.subarray(base + e.offset, base + e.offset + e.bytes); if (e.codec !== 'raw') b = zlib.gunzipSync(b); if (e.codec[0] === 'm') { const o = new Uint8Array(e.count * e.stride); (e.codec === 'mvgz' ? MeshoptDecoder.decodeVertexBuffer : MeshoptDecoder.decodeIndexBuffer)(o, e.count, e.stride, b); b = Buffer.from(o); }
    const pad = Buffer.alloc((8 - b.length % 8) % 8); Object.assign(e, { codec: 'raw', offset: off, bytes: b.length }); blobs.push(b, pad); off += b.length + pad.length;
  }
  let j = Buffer.from(JSON.stringify(h)); j = Buffer.concat([j, Buffer.alloc((8 - (8 + j.length) % 8) % 8, 32)]); const head = Buffer.alloc(8); head.write('VPK1', 'latin1'); head.writeUInt32LE(j.length, 4); fs.writeFileSync(`${dst}/${n}.raw.pack`, Buffer.concat([head, j, ...blobs])); console.log(n, Object.entries(h.arrays).map(([k, e]) => `${k} ${e.dtype}[${e.shape}]`).join('  '));
}
