/** The connection of an online race between two real pages, without the game: straight, over the server, the quicker of both, a broken line. Needs the dev server.   node test/link.ts [only=straight,served,quicker,broken]
 *  The lines are made slow by the test: every message waits before it is sent. */
// @ts-nocheck – runs in Node, and the project does without the types of Node
import { openBrowser } from '../tools/browser.mjs';

const o = Object.fromEntries(process.argv.slice(2).map(a => a.split('='))), only = (o.only ?? 'straight,served,quicker,broken').split(','), base = o.base ?? 'http://localhost:5199', wait = ms => new Promise(r => setTimeout(r, ms)), t0 = Date.now(); let bad = 0;
const test = (what, ok, more = '') => { if (!ok) bad++; console.log(ok ? 'ok   ' : 'WRONG', what, typeof more === 'string' ? more : JSON.stringify(more)); };

/** Before the page: how long each way takes, ms; rtc = false: a browser that knows no straight way. */
const slow = (straight, served, rtc) => {
  const w = window; w.slow = { straight, served }; const late = (P, way) => { const send = P.send; P.send = function (x) { const d = w.slow[way], c = typeof x === 'string' ? x : x.slice(0); if (d) setTimeout(() => { try { send.call(this, c); } catch { /* closed meanwhile */ } }, d); else send.call(this, c); }; };
  late(WebSocket.prototype, 'served'); if (rtc) late(RTCDataChannel.prototype, 'straight'); else delete w.RTCPeerConnection;
};
/** In the page: a player who answers questions, counts how long they take, and writes down every sure message. */
const player = async code => {
  history.replaceState(null, '', '/'); const { Link } = await import('/src/net/link.ts'), w = window; w.rtt = []; w.told = []; w.states = []; w.met = 0; const L = w.L = new Link(code);
  L.listen({ state: s => w.states.push(s), linked: (line, side) => { w.line = line; w.side = side; w.met++; }, gone: () => { w.line = null; w.states.push('gone'); }, told: m => w.told.push(m.i), heard: m => { if (m[0] === 2) { const a = new Float32Array(m); a[0] = 3; w.line?.fast(a); } else if (m[0] === 3) w.rtt.push(performance.now() - m[1]); } });
  setInterval(() => w.line?.fast(new Float32Array([2, performance.now()])), 30); w.i = 0; w.talk = () => { w.talking = setInterval(() => w.line?.sure({ i: w.i++ }), 10); }; w.quiet = () => clearInterval(w.talking); w.mid = () => { const s = w.rtt.splice(0).sort((x, y) => x - y); return s.length ? Math.round(s[s.length >> 1]) : -1; };
};
const B = await openBrowser({ w: 500, h: 300, light: true }); let room = 0;
/** Two players in a new room. */
async function pair(straight, served, rtc = true) {
  const code = 'TWK23' + 'ABCDEFGH'[room++], open = async () => { const p = await B.browser.newPage(); p.on('pageerror', e => { bad++; console.log('PAGE ERROR', e.message); }); await p.evaluateOnNewDocument(slow, straight, served, rtc); await p.goto(base + '/test/ui.html?screen=menu', { waitUntil: 'domcontentloaded' }); await p.evaluate(player, code); return p; };
  const A = await open(), C = await open(); for (const p of [A, C]) await p.waitForFunction('window.line', { timeout: 8000, polling: 50 }).catch(() => {}); return [A, C];
}
const until = (p, what, ms = 9000) => p.waitForFunction(what, { timeout: ms, polling: 50 }).then(() => true, () => false), get = (p, what) => p.evaluate(what), inOrder = a => a.every((x, i) => x === i);

const PARTS = {
  // without a slow line the straight way has to be found. In some networks it is a long one, so the server is made slower still
  async straight() {
    const [A, C] = await pair(0, 600); test('they find each other, one has each side', (await get(A, 'line && side')) === 0 && (await get(C, 'line && side')) === 1); test('the straight way opens', (await until(A, 'L.direct')) && (await until(C, 'L.direct'))); await get(A, 'mid()'); await wait(4000);
    const ms = await get(A, 'mid()'); test('it stays the one that is taken', (await get(A, 'L.direct')) && ms < 590, `${ms} ms`); await get(A, 'L.dispose()'); test('whoever leaves is gone at once', await until(C, 'states.includes("gone")', 2500));
  },
  async served() {
    const [A, C] = await pair(0, 40, false); await get(A, 'talk()'); await wait(2500); const ms = await get(A, 'mid()'); await get(A, 'quiet()'); await wait(300); const n = await get(A, 'i'), told = await get(C, 'told'); test('a browser without a straight way talks over the server', !(await get(A, 'L.direct')) && ms >= 80 && ms < 200, `${ms} ms`); test('everything arrives there, in order', told.length === n && inOrder(told), `${told.length} of ${n}`);
  },
  async quicker() {
    const [A, C] = await pair(150, 10); await until(A, 'L.straight'); await get(A, 'talk()'); test('a long straight way is left for the server', (await until(A, '!L.direct && L.straight && L.around')) && (await until(C, 'L.around'))); await get(A, 'mid()'); await wait(800); const quick = await get(A, 'mid()'); test('that is quicker', quick < 150, `${quick} ms`);
    for (const p of [A, C]) await p.evaluate(() => { window.slow.straight = 0; window.slow.served = 600; }); test('and taken back when the server gets slow', (await until(A, 'L.direct', 12000)) && (await until(C, 'L.direct', 12000))); await wait(900); await get(A, 'quiet()'); await wait(1500);
    const n = await get(A, 'i'), told = await get(C, 'told'); test('no sure message is lost or doubled on the way', told.length === n && inOrder(told), `${told.length} of ${n}`);
  },
  async broken() {
    const [A, C] = await pair(0, 300); await until(A, 'L.direct'); await until(C, 'L.direct'); await get(A, 'talk()'); await wait(500); await get(A, 'L.pc.close(); L.fell(true)'); await wait(700); test('the straight way breaks: over the server at once', !(await get(A, 'L.direct')) && (await get(C, 'met')) === 1);
    test('a new one is found', (await until(A, 'L.direct', 9000)) && (await until(C, 'L.direct', 9000))); await get(A, 'L.ws.close()'); await wait(600); test('without the server they stay together', (await get(A, 'L.direct')) && (await get(C, 'met')) === 1 && !(await get(C, 'states')).includes('gone')); await get(A, 'quiet()'); await wait(1500);
    const n = await get(A, 'i'), told = await get(C, 'told'); test('no sure message is lost or doubled', told.length === n && inOrder(told), `${told.length} of ${n}`);
  },
};
try { await Promise.all(only.map(async k => { await PARTS[k](); console.log(`-- ${k}, ${((Date.now() - t0) / 1000).toFixed(1)} s`); })); } catch (e) { bad++; console.log('ERROR', e.message); } finally { await B.close(); }
console.log(bad ? `${bad} WRONG` : 'all fine'); process.exitCode = bad ? 1 : 0;
