/** The connection of an online race between real pages, without the game: straight, over the server, the quicker of both, a broken line; two pages of one browser; three pages and one room; the search for an opponent. Needs the dev server.   node test/link.ts [only=straight,served,quicker,broken,near,line,twice,seek]
 *  The lines are made slow by the test: every message waits before it is sent. */
// @ts-nocheck – runs in Node, and the project does without the types of Node
import { openBrowser } from '../tools/browser.mjs';

const o = Object.fromEntries(process.argv.slice(2).map(a => a.split('='))), only = (o.only ?? 'straight,served,quicker,broken,near,line,twice,seek').split(','), base = o.base ?? 'http://localhost:5199', wait = ms => new Promise(r => setTimeout(r, ms)), t0 = Date.now(); let bad = 0;
const test = (what, ok, more = '') => { if (!ok) bad++; console.log(ok ? 'ok   ' : 'WRONG', what, typeof more === 'string' ? more : JSON.stringify(more)); };

/** Before the page: how long each way takes, ms; rtc = false: a browser that knows no straight way. Every page counts as seen, although only one is in front. */
const slow = (straight, served, rtc) => {
  Object.defineProperty(document, 'hidden', { configurable: true, value: false }); const w = window; w.slow = { straight, served }; const late = (P, way) => { const send = P.send; P.send = function (x) { const d = w.slow[way], c = typeof x === 'string' ? x : x.slice(0); if (d) setTimeout(() => { try { send.call(this, c); } catch { /* closed meanwhile */ } }, d); else send.call(this, c); }; };
  late(WebSocket.prototype, 'served'); if (rtc) late(RTCDataChannel.prototype, 'straight'); else delete w.RTCPeerConnection;
};
/** In the page: a player who answers questions, counts how long they take, and writes down every sure message. */
const player = async (code, near) => {
  history.replaceState(null, '', '/'); const { Link } = await import('/src/net/link.ts'), w = window; Link.ways.near = near; w.rtt = []; w.told = []; w.states = []; w.met = 0; const L = w.L = new Link(code);
  L.listen({ state: s => w.states.push(s), linked: (line, side) => { w.line = line; w.side = side; w.met++; }, gone: () => { w.line = null; w.states.push('gone'); }, told: m => w.told.push(m.i), heard: m => { if (m[0] === 2) { const a = new Float32Array(m); a[0] = 3; w.line?.fast(a); } else if (m[0] === 3) w.rtt.push(performance.now() - m[1]); } });
  setInterval(() => w.line?.fast(new Float32Array([2, performance.now()])), 30); w.i = 0; w.talk = () => { w.talking = setInterval(() => w.line?.sure({ i: w.i++ }), 10); }; w.quiet = () => clearInterval(w.talking); w.mid = () => { const s = w.rtt.splice(0).sort((x, y) => x - y); return s.length ? Math.round(s[s.length >> 1]) : -1; };
};
const B = await openBrowser({ w: 500, h: 300, light: true }); let room = 0;
const until = (p, what, ms = 9000) => p.waitForFunction(what, { timeout: ms, polling: 50 }).then(() => true, () => false), get = (p, what) => p.evaluate(what), inOrder = a => a.every((x, i) => x === i), newRoom = () => 'TWK23' + 'ABCDEFGH'[room++];
/** An empty page of the same address; one with a player in this room. near = it may find out that the other one is a page of the same browser. */
const blank = async (straight = 0, served = 0, rtc = true) => { const p = await B.browser.newPage(); p.on('pageerror', e => { bad++; console.log('PAGE ERROR', e.message); }); await p.evaluateOnNewDocument(slow, straight, served, rtc); await p.goto(base + '/src/net/code.ts', { waitUntil: 'domcontentloaded' }); return p; };
const enter = async (code, near = false, ...ways) => { const p = await blank(...ways); await p.evaluate(player, code, near); return p; };
/** Nobody looks at the page any more, or again. */
const hide = (p, on) => p.evaluate(x => { Object.defineProperty(document, 'hidden', { configurable: true, value: x }); document.dispatchEvent(new Event('visibilitychange')); }, on);
/** Two players in a new room. */
async function pair(straight, served, rtc = true, near = false) { const code = newRoom(), A = await enter(code, near, straight, served, rtc), C = await enter(code, near, straight, served, rtc); for (const p of [A, C]) await until(p, 'window.line', 8000); return [A, C, code]; }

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
  // two pages of the same browser need no network
  async near() {
    const [A, C, code] = await pair(300, 300, true, true); test('two pages of one browser find each other without the network', (await until(A, 'L.near && L.direct', 3000)) && (await until(C, 'L.near && L.direct', 3000)) && !(await get(A, '!!L.pc')) && !(await get(C, '!!L.pc'))); await get(A, 'mid(), talk()'); await wait(1500); const ms = await get(A, 'mid()'); test('their words take next to no time', ms >= 0 && ms < 30, `${ms} ms`);
    await get(A, 'L.ws.close()'); await get(C, 'L.ws.close()'); await wait(2500); await get(A, 'quiet()'); await wait(600); const n = await get(A, 'i'), told = await get(C, 'told'); test('the server may go away, nothing is lost', told.length === n && inOrder(told) && (await get(C, 'met')) === 1 && !(await get(C, 'states')).includes('gone'), `${told.length} of ${n}`);
    await wait(1500); await C.close(); test('whoever closes his page is gone at once', await until(A, 'states.includes("gone") && L.state === "alone"', 2500), await get(A, 'states')); const D = await enter(code, true, 300, 300); test('and somebody else can come', (await until(A, 'met === 2 && L.near', 4000)) && (await until(D, 'L.near', 4000)) && (await get(A, 'side')) + (await get(D, 'side')) === 1);
  },
  // one room and more than two people
  async line() {
    const [A, C, code] = await pair(0, 0); await get(A, 'L.is("Anna", "race")'); await get(C, 'L.is("Bob", "race")'); const D = await enter(code); test('a third page waits and knows for whom', await until(D, 'L.state === "full" && L.full?.names.join() === "Anna,Bob" && L.full.racing && L.full.ahead === 0'), await get(D, '[L.state, L.full]')); test('the two are told', await until(A, 'L.waiting === 1'));
    await get(C, 'L.is("Bob", "over")'); await wait(150); const still = await get(D, 'L.full.racing'); await get(A, 'L.is("Anna", "over")'); test('it hears when the race is over', still && (await until(D, 'L.full && !L.full.racing'))); const t = Date.now(); await C.close(); test('one closes his page: the third is in, without loading again', (await until(D, 'window.line && side === 1 && L.full === null')) && (await until(A, 'met === 2')), `after ${Date.now() - t} ms`); await get(D, 'talk()'); await wait(500); await get(D, 'quiet()'); await wait(700); const told = await get(A, 'told'); test('and is understood', told.length === (await get(D, 'i')) && inOrder(told), told.length);
    // loaded again: the page is somebody new, and the room is the same
    await A.reload({ waitUntil: 'domcontentloaded' }); await A.evaluate(player, code, false); test('a page is loaded again: they find each other', (await until(A, 'window.line')) && (await until(D, 'met === 2'))); for (const p of [A, D]) await p.close(); let good = 0; for (let k = 0; k < 3; k++) { const x = await enter(code), y = await enter(code); if ((await until(x, 'window.line && side === 0')) && (await until(y, 'window.line && side === 1'))) good++; await x.close(); await y.close(); } test('both leave and two others come by the same link, three times', good === 3, String(good));
    // forgotten in the background
    const x = await enter(code), y = await enter(code); await until(y, 'window.line'); await get(x, 'L.is("Anna", "over")'); await hide(x, true); const z = await enter(code), t1 = Date.now(); test('a page that nobody looks at gives its place to somebody who waits', (await until(x, 'L.away && L.state === "off"', 26e3)) && (await until(z, 'window.line && side === 0')) && (await until(y, 'met === 2')), `after ${((Date.now() - t1) / 1000).toFixed(1)} s`); await hide(x, false); await wait(1500); test('it does not come back by itself', (await get(x, 'L.away')) && !(await get(x, 'L.ws'))); await get(x, 'L.back()'); test('but when it is asked to: now it waits', await until(x, 'L.state === "full" && !L.away')); await y.close(); test('and gets in', await until(x, 'window.line && side === 1'));
  },
  // the same person opens the room twice
  async twice() {
    const code = newRoom(), A = await enter(code, true); await until(A, 'L.state === "alone"'); await hide(A, true); const C = await enter(code, true); test('a forgotten page of the same browser steps aside: nobody meets himself', (await until(A, 'L.away')) && (await until(C, 'L.state === "alone" && L.side === 0')) && (await get(C, 'met')) === 0); const D = await enter(code); await until(D, 'window.line'); await get(C, 'L.is("Anna", "race")'); await hide(C, true); const E = await enter(code, true); test('not in the middle of a race', (await until(E, 'L.state === "full"')) && !(await get(C, 'L.away'))); await get(C, 'L.is("Anna", "over")'); await get(E, 'L.dispose()'); const F = await enter(code, true); test('but after it', (await until(C, 'L.away', 3000)) && (await until(F, 'window.line', 3000)) && (await until(D, 'met === 2', 3000)));
    const G = await enter(newRoom(), true), H = await enter(await get(G, 'L.code'), true); test('two windows that can both be seen may race each other', (await until(G, 'L.near')) && (await until(H, 'L.near')));
  },
  // two who look for an opponent
  async seek() {
    const open = async (name, contact) => { const p = await blank(); await p.evaluate(async (n, c) => { history.replaceState(null, '', '/'); const { Seek } = await import('/src/net/seek.ts'), w = window, S = w.S = new Seek(); w.rooms = []; w.found = 0; S.onroom = (...r) => w.rooms.push(r); S.onfound = () => w.found++; w.v = S.view; S.start(n, c); }, name, contact); return p; }, A = await open('Anna', 'off'); test('the search begins', await until(A, 'v.state === "looking" && v.looking >= 1 && v.time > 0'), await get(A, 'v')); await get(A, 'S.ws.close()'); test('a cut line comes back, the time goes on', (await until(A, 'v.state === "line"')) && (await until(A, 'v.state === "looking" && v.time > .8')));
    const C = await open('Bob', 'on'); test('somebody else comes: both see who it is', (await until(A, 'v.state === "found" && v.name === "Bob" && v.left > 10 && found === 1')) && (await until(C, 'v.state === "found" && v.name === "Anna"'))); test('and that there will be no contact, because one of them wants none', (await get(A, 'v.contact')) === 'off' && (await get(C, 'v.contact')) === 'off'); await get(A, 'S.yes()'); test('one says yes', (await until(C, 'v.he && !v.me')) && (await get(A, 'v.me && !v.he && v.state === "found"'))); await get(C, 'S.yes()'); test('both have: there is a room', (await until(A, 'v.state === "go" && v.room')) && (await until(C, 'v.state === "go"')) && (await get(A, 'v.room')) === (await get(C, 'v.room')));
    test('a moment later both go there, each to its own side', (await until(A, 'rooms.length')) && (await until(C, 'rooms.length')) && (await get(A, 'rooms[0].slice(1).join()')) === '0,off' && (await get(C, 'rooms[0].slice(1).join()')) === '1,off'); for (const p of [C, A]) await p.evaluate(async () => { const { Link } = await import('/src/net/link.ts'), [c, s] = window.rooms[0]; window.S.stop(); window.L = new Link(c, true, s); }); test('and get the side that they were told, whoever is there first', (await until(A, 'L.state === "linked" && L.side === 0')) && (await until(C, 'L.state === "linked" && L.side === 1')));
    const D = await open('Dan'), E = await open('Eva'); await until(D, 'v.state === "found"'); await E.close(); test('the one who was found closes his page: the search goes on', (await until(D, 'v.state === "looking" && v.news === "lost"', 2500))); await get(D, 'S.stop()'); test('and can be stopped', (await get(D, 'v.state')) === 'off' && (await get(D, 'v.time')) === 0);
  },
};
// some at the same time, but not all of them: one address may only have so many lines (FROM_ONE in tools/rooms.ts)
const GROUPS = [['straight', 'served', 'quicker', 'broken'], ['near', 'line', 'twice', 'seek']].map(g => g.filter(k => only.includes(k)));
try { for (const g of GROUPS) await Promise.all(g.map(async k => { await PARTS[k](); console.log(`-- ${k}, ${((Date.now() - t0) / 1000).toFixed(1)} s`); })); } catch (e) { bad++; console.log('ERROR', e.message); } finally { await B.close(); }
console.log(bad ? `${bad} WRONG` : 'all fine'); process.exitCode = bad ? 1 : 0;
