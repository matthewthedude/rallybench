// Does the steam fly smoothly in the running game? The places of all its parcels are read back from the graphics card, picture by picture: what is left over against an even way is a jerk.
//   node test/steam_motion.mjs [base=http://localhost:5199]      needs the dev server
// Once a gust of the wind moved all whirls by gust * clock: single pictures looked fine, but the longer somebody drove, the wilder the steam trembled.
import { openBrowser } from '../tools/browser.mjs';

const base = (process.argv.find(a => a.startsWith('base=')) ?? 'base=http://localhost:5199').slice(5), B = await openBrowser({ w: 960, h: 540, timeout: 100000 }); let bad = 0;
const ok = (name, good, note) => { if (!good) bad++; console.log(`  ${good ? 'ok  ' : 'BAD '} ${name.padEnd(64)} ${note}`); };
try {
  const p = await B.browser.newPage(); await p.setViewport({ width: 960, height: 540 });
  await p.evaluateOnNewDocument(() => { const P = GPUDevice.prototype, make = P.createBuffer; window.__buf = []; P.createBuffer = function (d) { const own = d.label === 'fx steam, parcels', b = make.call(this, own ? { ...d, usage: d.usage | GPUBufferUsage.COPY_SRC } : d); if (own) window.__buf.push(b); return b; }; });
  await p.goto(`${base}/?s=300&dmg=front:15&keys=ArrowUp:7-20&cam=chase&scale=1&step=60`, { waitUntil: 'domcontentloaded' }); await p.waitForFunction('window.__app?.scene?.parts?.get("fx") && window.__app.game || window.__fail', { timeout: 90000, polling: 50 });
  for (const [T, name, most, few] of [[6, 'standing', 1.5, 6], [9, 'driving away', 12, 60]]) {
    const r = await p.evaluate(async (T, N) => {
      const app = window.__app, d = app.gpu.device, G = app.game, P = app.scene.parts.get('fx').steam, next = () => new Promise(r => requestAnimationFrame(r)), all = []; while (G.damage.t < T || !P.count) await next();
      for (let was = -1; all.length < N;) { await next(); const s = P.plumes[0].steam, u = new Uint32Array(s.f.buffer); if (s.f[15] === was) continue; was = s.f[15]; const b = window.__buf[0], to = d.createBuffer({ size: b.size, usage: GPUBufferUsage.COPY_DST | GPUBufferUsage.MAP_READ }), e = d.createCommandEncoder(); e.copyBufferToBuffer(b, 0, to, 0, b.size); d.queue.submit([e.finish()]); all.push({ to, at: [...s.f.subarray(0, 3)], first: u[8], count: u[9], skip: u[10] }); }
      const maps = []; for (const q of all) { await q.to.mapAsync(GPUMapMode.READ); const f = new Float32Array(q.to.getMappedRange()), m = new Map(); for (let i = 0; i < q.count; i++) if (f[i * 12 + 7] > 0) m.set((q.first + Math.floor(i / 128) * q.skip) * 128 + i % 128, [0, 1, 2].map(k => f[i * 12 + k] + q.at[k])); maps.push(m); }
      const off = []; for (let k = 1; k < N - 1; k++) for (const [id, y] of maps[k]) { const x = maps[k - 1].get(id), z = maps[k + 1].get(id); if (x && z) off.push(Math.hypot(...y.map((v, i) => v - (x[i] + z[i]) / 2)) * 1000); } off.sort((a, b) => a - b); return { n: maps[0].size, half: off[off.length >> 1], nearly: off[Math.floor(off.length * .95)], v: G.car.speed };
    }, T, 14);
    ok(`${name}: every parcel goes its way without a jerk`, r.n > 500 && r.half < most && r.nearly < few, `${r.n} parcels at ${r.v.toFixed(1)} m/s, mm off: half ${r.half.toFixed(2)}, 95 % ${r.nearly.toFixed(2)}`);
  }
} catch (e) { bad++; console.log('  BAD ', e.message.slice(0, 400)); } finally { await B.close(); }
process.exit(bad ? 1 : 0);
