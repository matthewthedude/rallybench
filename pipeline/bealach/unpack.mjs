// Rewrites a finished pack of the game without its mesh codecs, so that read_pack of pipeline/lib/pack.py can read it.   node pipeline/bealach/unpack.mjs in.pack out.pack
import fs from 'fs'; import { parsePack } from '../../src/core/pack.ts';
const [, , src, dst] = process.argv, p = parsePack(new Uint8Array(fs.readFileSync(src)), src), arrays = {}, blobs = []; let at = 0;
for (const k of Object.keys(p.entries)) { const e = p.entry(k), b = Buffer.from(await p.bytes(k)), pad = Buffer.alloc((8 - b.length % 8) % 8); arrays[k] = { dtype: e.dtype, shape: e.shape, offset: at, bytes: b.length, rawBytes: b.length, codec: 'raw' }; blobs.push(b, pad); at += b.length + pad.length; }
let j = Buffer.from(JSON.stringify({ meta: p.meta, arrays })); j = Buffer.concat([j, Buffer.alloc((8 - (8 + j.length) % 8) % 8, 32)]); const head = Buffer.alloc(8); head.write('VPK1', 'latin1'); head.writeUInt32LE(j.length, 4); fs.writeFileSync(dst, Buffer.concat([head, j, ...blobs]));
