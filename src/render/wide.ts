/** Meshes and plants of the stage in their places beside the wide road of the online races (src/world/wide.ts). Every function changes the arrays of a file that was just read, before they go to the graphics card.
 *  Only x and y move. What a vertex knows about its place on the stage (d, for the light that was baked) stays as it was, but for the tarmac: its pattern is not stretched, so it gets the new d and the shader looks up the light with baked_d(). */
import { Track, WideTrack } from '../world/track';
import { END, MORE, widen } from '../world/wide';

const word = (x: number) => Math.max(-32767, Math.min(32767, Math.round(x)));
const at = { x: 0, y: 0 }, track = () => { const T = Track.last; if (!(T instanceof WideTrack)) throw new Error('the wide stage is not loaded'); return T; };

/** Rows of road.pack: 36 bytes, see road.wgsl. chunks: middle x, y, z, s0, s1, radius. */
export function wideRoad(vb: Uint8Array, chunks: Float32Array, scale: number) {
  const v = new DataView(vb.buffer, vb.byteOffset, vb.byteLength), k = 32767 / scale;
  for (let o = 0; o < vb.byteLength; o += 36) { const d = v.getFloat32(o + 12, true), w = widen(d), m = (w - d) * k, h = v.getInt16(o + 34, true) / 32767 * Math.PI; v.setInt16(o, word(v.getInt16(o, true) + Math.cos(h) * m), true); v.setInt16(o + 2, word(v.getInt16(o + 2, true) - Math.sin(h) * m), true); v.setFloat32(o + 12, w, true); }
  for (let o = 0; o < chunks.length; o += 8) chunks[o + 5] += MORE;
}

/** Rows of land.pack: 20 bytes, see land.wgsl. chunks: origin x, y, z, scale, box, first and number of indices of three levels, s0, s1. */
export function wideLand(vb: Uint8Array, ib: Uint32Array, chunks: Float32Array) {
  const v = new DataView(vb.buffer, vb.byteOffset, vb.byteLength), T = track(), n = chunks.length / 20, first = new Uint32Array(n + 1); first[n] = vb.byteLength / 20;
  for (let c = 0; c < n; c++) { const o = c * 20, a = chunks[o + 10], b = a + chunks[o + 11]; let low = Infinity; for (let i = a; i < b; i++) if (ib[i] < low) low = ib[i]; first[c] = low; }
  for (let c = 0; c < n; c++) {
    const o = c * 20, x0 = chunks[o], y0 = chunks[o + 1], k = chunks[o + 3] / 32767; chunks[o + 4] -= MORE; chunks[o + 5] -= MORE; chunks[o + 7] += MORE; chunks[o + 8] += MORE;
    for (let q = first[c] * 20, e = first[c + 1] * 20; q < e; q += 20) { if (Math.abs(v.getInt16(q + 18, true)) > (END + .2) / 160 * 32767) continue; if (!T.spread(x0 + v.getInt16(q, true) * k, y0 + v.getInt16(q + 2, true) * k, at)) continue; v.setInt16(q, word((at.x - x0) / k), true); v.setInt16(q + 2, word((at.y - y0) / k), true); }
  }
}

/** Ditch water: x, y, z, depth, s, d. */
export function wideWater(vb: Float32Array) { const T = track(); for (let o = 0; o < vb.length; o += 6) if (T.spread(vb[o], vb[o + 1], at)) { vb[o] = at.x; vb[o + 1] = at.y; } }

/** Plants, trees, stones, leaves: four words each, and s * 20, d * 200. */
export function widePlants(place: Float32Array, sd: Int16Array) { const T = track(); for (let i = 0; i < sd.length; i += 2) { if (Math.abs(sd[i + 1]) > (END + .1) * 200) continue; const o = i * 2; if (T.spread(place[o], place[o + 1], at)) { place[o] = at.x; place[o + 1] = at.y; } } }

/** Posts, signs, tape …: 20 bytes, the place in the box of its node first. pieces: 12 numbers each, the foot first. */
export function wideProps(vb: Uint8Array, ib: Uint32Array, pieces: Float32Array, nodes: { lo: number[]; size: number[]; draws: { first: number; count: number }[] }[]) {
  const v = new DataView(vb.buffer, vb.byteOffset, vb.byteLength), T = track(), done = new Uint8Array(vb.byteLength / 20), unit = 1 / 65535;
  for (const n of nodes) {
    const lo = [n.lo[0] - MORE, n.lo[1] - MORE], size = [n.size[0] + 2 * MORE, n.size[1] + 2 * MORE];
    for (const q of n.draws) for (let i = q.first; i < q.first + q.count; i++) { const k = ib[i]; if (done[k]) continue; done[k] = 1; const o = k * 20; T.spread(n.lo[0] + v.getUint16(o, true) * unit * n.size[0], n.lo[1] + v.getUint16(o + 2, true) * unit * n.size[1], at); v.setUint16(o, Math.round((at.x - lo[0]) / size[0] * 65535), true); v.setUint16(o + 2, Math.round((at.y - lo[1]) / size[1] * 65535), true); }
    n.lo[0] = lo[0]; n.lo[1] = lo[1]; n.size[0] = size[0]; n.size[1] = size[1];
  }
  for (let o = 0; o < pieces.length; o += 12) if (T.spread(pieces[o], pieces[o + 1], at)) { pieces[o] = at.x; pieces[o + 1] = at.y; }
}
