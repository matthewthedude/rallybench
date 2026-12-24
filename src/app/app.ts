/**
 * The application: start, loading, one loop, settings, pause, end. docs/app.md describes the whole.
 *
 *   input → Game.update(dt) → cameras, weather → FrameInput → Renderer.render → interface → sound
 */
import type { CarState, HudState, Phase, Settings } from '../types';
import { DEFAULT_SETTINGS } from '../types';
import { initGpu, Unsupported, type Gpu } from '../core/gpu';
import { mat4 } from '../core/math';
import { Radio } from '../audio/radio';
import { Game } from '../game/game';
import { Race, type RaceView } from '../game/race';
import { contactOf, type Contact } from '../net/contact';
import { Link } from '../net/link';
import { Online } from '../net/online';
import { Seek } from '../net/seek';
import { Voice } from '../net/voice';
import { newCode } from '../net/code';
import { STATE_SIZE, loadCar, newCarState, storeCar } from '../physics/state';
import { fingerprint } from '../game/record';
import { FINISH, START } from '../game/stage';
import { UI, chosen, loadSettings, saveSettings } from '../ui';
import { loadContact } from '../ui/contact';
import type { RaceDesk } from '../ui/race';
import { VoiceWatch } from '../ui/voice';
import { setMicrophones } from '../ui/voice_rows';
import { RACES, STAGE, STAGES } from '../stages';
import { Track, WideTrack } from '../world/track';
import { WIDE } from '../world/wide';
import { Files } from './files';
import { FilmMoment } from './film';
import type { Moment, Opponent } from './frame';
import { Loading, nextFrame } from './loading';
import { builtIn, onWindows } from './machine';
import { Pace, PRESETS, shares } from './pace';
import type { Params } from './params';
import { Robot } from './robot';
import { Scene } from './scene';
import { Sound } from './sound';
import { Stats } from './stats';

declare global { interface Window { __ready?: boolean; __fail?: string; __stats?: any; __frames?: any; __dump?: (which?: string) => Promise<{ w: number; h: number; data: string }>; __regions?: (w?: number) => Promise<{ w: number; h: number; names: string[]; data: string }>; __R?: any; __app?: any } }

/** pixels of the output while the page loads */
const MODERATE = 1920 * 1080;
/** seconds after which a stranger who was found and does not come is given up */
const PATIENCE = 40;
/** What was chosen about contact between the cars in a room, and by whom. It is kept as long as the tab is open: for a page that is loaded again, and on the way from the search to the page of the race. */
type Terms = [Contact, RaceView['touchBy']];
const TERMS = 'trollvei84.room', mine = (c: Contact): Terms => [c, c === 'auto' ? '' : 'me'];
const recall = (room: string): Terms | null => { try { const [r, c, by] = JSON.parse(sessionStorage.getItem(TERMS) ?? '[]'); return room && r === room && contactOf(c) !== 'auto' ? [contactOf(c), by === 'he' ? 'he' : 'me'] : null; } catch { return null; } };
const keep = (room: string, [c, by]: Terms) => { try { if (c === 'auto') sessionStorage.removeItem(TERMS); else sessionStorage.setItem(TERMS, JSON.stringify([room, c, by])); } catch { /* then the game decides again */ } };
/** pictures that are drawn when something has changed while the game stands still: the anti-aliasing needs some to settle */
const SETTLE = 24;

export class App {
  settings: Settings; readonly pace = new Pace(); readonly sound = new Sound(); ui: UI | null = null; gpu!: Gpu; scene!: Scene; track!: Track; stats!: Stats; game: Game | null = null; /** the online race of this page (?race=ABC234) and the line to the other player */ race: Race | null = null; link: Link | null = null; /** the search for an opponent whom nobody knows */ readonly seek = new Seek(); /** the two of a race can talk to each other */ readonly voice = new Voice(new Radio()); private watch: VoiceWatch | null = null; film: FilmMoment | null = null; times: Record<string, number> = {}; readonly files = new Files('assets/');
  private robot: Robot | null = null; private raf = 0; private last = 0; private lastDraw = 0; private time = 0; private since = 0; private pictures = 0; private settle = SETTLE; private dead = false; private faults = 0; private phase: Phase | '' = ''; private idleMouse = 0; private wake: WakeLockSentinel | null = null; private outside = mat4.create(); /** the look of the damaged car has arrived */ private damaged: Promise<void> = Promise.resolve();

  constructor(readonly canvas: HTMLCanvasElement, readonly p: Params) {
    this.settings = p.ui && !p.test ? loadSettings() : { ...DEFAULT_SETTINGS }; if (p.quality) this.settings.quality = p.quality; if (p.grain !== null) this.settings.grain = p.grain;
    canvas.style.cssText = 'position:fixed;inset:0;width:100vw;height:100vh;display:block;touch-action:none;outline:none';
    if (p.ui) this.ui = new UI(document.body, this.settings, { start: () => this.go(() => this.game?.start()), restart: () => this.go(() => this.game?.restart()), resume: () => this.go(() => this.game?.resume()), menu: () => this.game?.toMenu(), replay: () => this.game?.replay(), settings: s => this.use(s), fullscreen: () => this.fullscreen(), friend: c => { const code = newCode(); void this.voice.takes(code).then(() => { location.href = '?race=' + code + (c === 'auto' ? '' : '&contact=' + c); }); } }, { test: p.test || undefined, race: p.race !== null && !p.test ? this.desk() : null, seek: this.seek, voice: p.test ? null : this.voice }); if (this.ui && !p.test) this.talk(this.ui);
    if (p.ui && !p.test) this.search(); Online.where = () => { const G = this.game; return RACES && G && (G.phase === 'drive' || G.phase === 'countdown') ? (G.car.s - START) / (FINISH - START) : null; };
  }

  // ---------------------------------------------------------------- start
  async start() {
    try { await this.load(); this.begin(); setTimeout(() => this.files.tidy(), 3000); } catch (e) { this.fail(e); }
  }
  private fail(e: unknown) {
    console.error(e); window.__fail = e instanceof Unsupported ? e.message : e instanceof Error ? e.stack || e.message : String(e); this.stop();
    if (e instanceof Unsupported) this.ui?.unsupported(e.message); else this.ui?.fatal('The game could not be started', /^Error: \d{3} /.test(String(e)) ? 'A part of the game did not arrive. Check the connection and load the page again.' : String(e instanceof Error ? e.message : e));
  }
  private lost(reason: string) { if (this.dead) return; window.__fail = 'device lost: ' + reason; this.stop(); this.ui?.deviceLost(reason); }
  private stop() { this.dead = true; cancelAnimationFrame(this.raf); this.sound.hide(true); this.link?.dispose(); this.seek.stop(); this.voice.end(); this.watch?.dispose(); }

  private async load() {
    const p = this.p; const loading = new Loading((x, step, detail) => this.ui?.loading(x, step, detail), () => this.files.note, () => this.files.online); this.times = loading.times; if (!navigator.gpu) throw new Unsupported('This browser has no WebGPU.'); const gpu = this.gpu = await initGpu(r => this.lost(r)), loader = this.files; loader.onProgress = loading.arrived; await loader.init();
    const track = this.track = await loading.run('Stage', 2, async () => { const [a, b] = await Promise.all([loader.pack('stage/track.pack'), STAGE === STAGES[0] ? loader.pack('stage/run.pack') : null]), [x, y, z] = await Promise.all([a.get('x'), a.get('y'), a.get('z')]); this.ui?.setTrack(x, y, z, a.meta.length); return (WIDE ? WideTrack : Track).from(a, b ?? undefined); }); if (this.ui) this.ui.board = () => fingerprint(track);
    const S = this.scene = new Scene(gpu, this.canvas, track, p, { w: p.w, h: p.h }); if (p.car) S.R.car.car.folder = p.car; this.stats = new Stats(S.R, this.pace); this.hooks();
    await Promise.all([S.load(loader, loading, p.no), p.audio ? loading.tryRun('Sound', 1, () => this.sound.load(loader, WIDE)) : null]);
    if (p.film !== null) { this.film = new FilmMoment(track, p.shot); await this.settleSize(); return; }
    this.game = new Game(track, null, this.settings); this.game.counts = !p.test && p.race === null; if (p.cam) this.game.camera = this.game.menuCamera = p.cam; await loading.run('Shaders', 2, () => this.warmUp(x => loading.part('Shaders', x))); if (p.race !== null) this.meet(); this.use(this.settings); loader.release();
  }

  /** name of the own driver in an online race; how far this page is with loading */
  private who = ''; private part = 0; /** the server has brought the two together */ private random = false; /** seconds that nobody has come to a race with a stranger; look for the next one as soon as somebody looks at this page */ private alone = 0; private onward = false; /** contact between the cars in this room, as it was chosen last */ private terms: Terms = mine('auto');
  /** Into a room, '' = none yet, this page looks for an opponent. The code stands in the address, so that the page can be loaded again and the link can be copied from there. The page itself stays: only the line is a new one. */
  private enterRoom(code: string, random = !code, side = 0, terms = mine('auto')) {
    const u = new URL(location.href), q = u.searchParams; q.set('race', code || 'any'); if (random && code) q.set('random', '1'); else q.delete('random'); if (side) q.set('side', '1'); else q.delete('side'); q.delete('contact'); if (u.href !== location.href) history.replaceState(null, '', u);
    this.voice.enter(code, random); this.link?.dispose(); this.random = random; this.alone = 0; this.onward = false; this.link = code ? new Link(code, random, side) : null; this.link?.voices(this.voice); this.link?.loads(this.part, this.who); this.link?.is(this.who, 'lobby'); this.terms = terms; keep(code, terms); this.race?.alone(...terms); this.listen();
  }
  /** What the interface needs of the race. The room is entered at once: the friend sees that somebody comes while the stage is still loading. */
  private desk(): RaceDesk {
    const p = this.p, none: RaceView = { there: 'nobody', name: '', ready: false, ping: 0, direct: false, me: false, other: false, no: false, starts: 0, choice: 'auto', touch: true, touchBy: '', fit: true, gap: null, fines: 0, progress: 0, hits: false, silent: false, result: null, left: false, rival: '' }, app = this; if (p.way) { Link.ways.near = p.way === 'near'; Link.ways.straight = p.way !== 'served'; }
    addEventListener('pageshow', e => { if (e.persisted) location.reload(); }); const room = p.any ? '' : p.race || newCode(); this.enterRoom(room, p.any || p.random, p.side, p.contact === 'auto' ? recall(room) ?? undefined : mine(p.contact));
    // while the page loads it knows already what is agreed here: from the own choice, or from the other one, who has told it to the race that does not exist yet
    const early = () => { const o = app.link?.unheard('touch'), [c, by] = o ? [contactOf(o.c), o.by === 1 ? 'me' : 'he'] as Terms : app.terms; none.choice = c; none.touchBy = c === 'auto' ? '' : by; none.fit = o?.fit !== false; none.touch = c === 'auto' ? none.fit : c === 'on'; return none; };
    return { get code() { return app.link?.code ?? ''; }, get address() { return `${location.origin}${location.pathname}?race=${app.link?.code ?? 'any'}`; }, get link() { return app.link?.state ?? 'opening'; }, get side() { return app.link?.side ?? 0; }, get state() { return app.race?.state ?? 'lobby'; }, get view() { return app.race?.view ?? early(); }, get far() { return app.link?.far ?? 0; }, get name() { return app.race?.view.name || app.link?.who || ''; }, loads: part => { app.part = part; app.link?.loads(part, app.who); },
      get random() { return app.random; }, seek: this.seek, get full() { return app.link?.full ?? null; }, get waiting() { return app.link?.waiting ?? 0; }, get away() { return app.link?.away ?? false; }, back: () => app.link?.back(), decline: () => app.race?.decline(), next: () => app.next(), fresh: c => { app.seek.stop(); app.enterRoom(newCode(), false, 0, mine(c ?? 'auto')); }, touch: c => { if (app.race) app.race.choose(c); else keep(app.link?.code ?? '', app.terms = mine(c)); },
      ready: on => app.go(() => app.race?.ready(on)), lobby: () => app.race?.lobby(), leave: () => location.assign(location.pathname), called: n => { app.who = n; app.race?.called(n); app.seek.called(n); app.link?.loads(app.part, n); app.link?.is(n, app.race?.state ?? 'lobby'); } };
  }
  /** The voice chat: its place in the settings, its keys, and the sign in the corner. On the page of the game for one only the switch stands there as it stood the last time; nobody is asked for a microphone, nothing is opened. */
  private talk(ui: UI) {
    const V = this.voice, names = () => { V.devices().then(d => setMicrophones(d, this.settings.microphone)); }; V.onknown = names; names(); navigator.mediaDevices?.addEventListener?.('devicechange', names); V.onmode = t => { if (t === this.settings.talk) return; const s: Settings = { ...this.settings, talk: t }; this.settings = s; ui.setSettings(s); saveSettings(s); };
    if (this.p.race === null) V.menu(); else { this.watch = new VoiceWatch(ui, V, () => this.settings.talkKey); document.addEventListener('visibilitychange', () => V.seen(!document.hidden)); } V.settings(this.settings);
  }
  /** Out of the room and on with the search. The page stays as it is, the next room comes to it. lost = the one who was found has not come, or has gone again before the race. */
  private next(lost = false) { const was = this.link?.code ?? ''; this.enterRoom(''); this.seek.start(this.who, loadContact(), was); if (lost) this.seek.view.news = 'lost'; }
  /** Something has happened while nobody looks at this page: its tab tells it. */
  private ring(text: string) { if (!document.hidden) return; this.ui?.bell(); const old = this.title ??= document.title, back = () => { if (document.hidden) return; document.title = old; document.removeEventListener('visibilitychange', back); }; document.title = text; document.addEventListener('visibilitychange', back); }
  private title: string | null = null;
  /** The race for two is ready; from now on the other player is heard. */
  private meet() { const R = this.race = new Race(this.game!); R.eyes = () => !document.hidden; R.called(this.who); document.addEventListener('visibilitychange', () => R.looked()); this.game!.toMenu(); R.alone(...this.terms); this.listen(); }
  /** A page that nobody sees gets no pictures, but the race goes on with every word from him. */
  private listen() {
    const R = this.race, L = this.link; if (!R) return; R.random = this.random; const wake = () => { if (!document.hidden) return; R.wake(); L?.is(this.who, R.state); if (R.state === 'go') this.ring('The race starts'); }, dress = () => { this.scene.R.car.wear(L?.side === 1); }; dress();
    L?.listen({ state: dress, linked: (line, side) => { dress(); this.alone = 0; R.arrives(); R.linked(line, side); this.ring(this.random ? 'Your opponent is here' : 'Your friend is here'); }, gone: () => { if (this.random && R.state !== 'race' && R.state !== 'over') this.onward = true; R.leaves(); }, heard: m => { R.heard(m); wake(); }, told: o => { R.told(o); wake(); } });
  }
  /** Once per picture on the page of a race: the server hears what this page does; a stranger who does not come is not waited for. */
  private attend(dt: number) {
    const R = this.race!, L = this.link, v = R.view, T = this.terms; L?.is(this.who, R.state); if (v.choice !== T[0] || v.touchBy !== T[1]) { this.terms = [v.choice, v.touchBy]; keep(L?.code ?? '', v.touchBy === 'me' ? this.terms : mine('auto')); } if (!this.random || !L) return; if (R.view.there === 'nobody' && R.state === 'lobby' && L.state === 'alone') this.alone += dt; else this.alone = 0; if (this.onward || this.alone > PATIENCE) this.next(true);
  }
  /** Somebody was found, or the two have agreed. */
  private search() {
    const S = this.seek, page = this.p.race !== null; S.onroom = (code, side, contact) => { const terms: Terms = [contact, contact === 'auto' ? '' : S.contact === contact ? 'me' : 'he']; if (page) { S.stop(); this.enterRoom(code, true, side, terms); return; } keep(code, terms); location.assign(`${location.pathname}?race=${code}&random=1${side ? '&side=1' : ''}`); };
    // on the page of a race everybody waits only for this; in the solo game somebody may be in the middle of a drive and is asked
    S.onfound = () => { this.ring('Opponent found'); if (page) { if (!document.hidden) S.yes(); return; } const G = this.game; if (G && (G.phase === 'drive' || G.phase === 'countdown')) G.pause(); }; document.addEventListener('visibilitychange', () => { if (page && !document.hidden) S.yes(); }); if (page && this.p.any) S.start(this.who, loadContact());
  }

  /** Everything that will be drawn is drawn once behind the loading screen: shaders are compiled, textures arrive, buffers get their size. */
  private async warmUp(tell: (done: number) => void) {
    const G = this.game!, S = this.scene, st = this.settings; await this.settleSize(); const places: [number, Settings['quality'] | null, typeof G.camera][] = this.p.test ? [[Math.max(this.p.s ?? 20, 11), null, 'cockpit']] : [[20, null, 'cockpit'], [520, null, 'cockpit'], [560, null, 'chase'], [900, null, 'trackside'], [1200, null, 'cockpit'], [1200, null, 'trackside'], [60, null, 'trackside']];
    let n = 0; const steps = places.length + 4; for (const [s, , cam] of places) { tell(n++ / steps); G.demo(s); G.camera = cam; for (let k = 0; k < 3; k++) { G.update(1 / 60); this.time += 1 / 60; if (WIDE) this.pretend(G.car, k ? 1 : .5); S.fit(st.maxPixels, this.first, this.pace.scale, performance.now()); S.draw(this.moment(G), G.hud, st, this.time, 1 / 60); } await S.done(); await nextFrame(); if (this.dead) return; }
    this.other = null; await this.calibrate(() => tell(n++ / steps)); if (this.dead) return; this.choose(); this.preset(); G.camera = this.p.cam ?? 'cockpit'; G.toMenu(); S.restart(G);
    // the pictures in the size that was chosen
    for (let k = 0; k < 3; k++) { G.update(1 / 60); this.time += 1 / 60; S.fit(st.maxPixels, this.pace.size, this.pace.scale, performance.now()); S.draw(G, G.hud, this.settings, this.time, 1 / 60); await S.done(); }
  }
  private async settleSize() {
    this.pace.fixed = this.p.scale; this.pace.hz = this.p.hz; this.preset(); await nextFrame(); const S = this.scene, c = S.canvas, k = devicePixelRatio || 1, side = Math.max(c.clientWidth, c.clientHeight) * k, seen = Math.min(1, this.settings.maxPixels / side); this.first = this.film || this.p.w || this.pace.fixed !== null ? 1 : Math.min(1, Math.sqrt(MODERATE / Math.max(1, c.clientWidth * c.clientHeight * k * k * seen * seen))); S.fit(this.settings.maxPixels, this.first, this.pace.scale, performance.now());
  }
  /** size of the output while loading: the full size of a large window would need a gigabyte only for the measurement */
  private first = 1;
  /** ?w= &h= ask for exactly this size */
  private preset(gently = false) { const q = PRESETS[this.settings.quality]; this.pace.use(this.p.w ? { ...q, size: 1 } : q, gently); this.scene.quality(q); }

  /** What does the picture cost on this machine? Three sizes, a third of a second each. The car stands at the start line and the camera sits in it: what the player sees first. */
  private async calibrate(tell: () => void) {
    const P = this.pace, G = this.game!, S = this.scene, T = S.R.timer, st = this.settings, lo = .6; if (P.fixed !== null) return; G.restart(); G.camera = 'cockpit'; S.restart(G);
    // the quarter of the quickest pictures: other programs can only make them slower
    const time = async (size: number, scale: number) => {
      tell();
      const one = () => { G.update(1 / 60); this.time += 1 / 60; S.fit(st.maxPixels, size, scale, performance.now()); S.draw(G, G.hud, st, this.time, 1 / 60); return S.done(); }, list: number[] = [], t0 = performance.now(); for (let k = 0; k < 4; k++) await one();
      for (let n = 0; n < 20 && (n < 6 || performance.now() - t0 < 350); n++) { delete T.ms['(gpu)']; const t1 = performance.now(); await one(); const wall = performance.now() - t1; if (T.ms['(gpu)'] === undefined) await new Promise(r => setTimeout(r)); list.push(T.ms['(gpu)'] ?? wall); } await nextFrame(); return list.sort((x, y) => x - y)[list.length >> 2];
    };
    // the small size tells what does not depend on the number of pixels
    const Z = this.first, small = Z * .35, a = await time(Z, 1), b = await time(Z, lo), c = this.p.w ? b * .3 : await time(small, lo); if (this.dead) return; P.learn(shares(a, b, c, Z, this.p.w ? 0 : small, lo));
  }
  /** As long as nobody has chosen the graphics: the finest preset that reaches 60 pictures a second with something to spare, all pixels of a large display when that costs little. */
  private choose() {
    if (!this.free) return; const P = this.pace, S = this.scene, side = Math.max(S.canvas.clientWidth, S.canvas.clientHeight) * devicePixelRatio, full = side > 2600 ? 3840 : 2560, grow = Math.max(1, Math.min(side, full) / Math.min(side, 2560)), s = this.settings;
    if (P.fits(PRESETS.ultra, .9, 1.6, grow)) { s.quality = 'ultra'; s.maxPixels = full; } else s.quality = P.fits(PRESETS.high, .55) ? 'high' : P.fits(PRESETS.medium, .5, .85) ? 'medium' : 'low'; this.ui?.setSettings(s);
  }
  private get free() { return !(this.p.test || this.p.quality || this.pace.fixed !== null || chosen()); }
  /** During a drive: the machine was busy when it was measured and can do more now. Only ever a finer preset. */
  private finer() {
    const P = this.pace, all = ['low', 'medium', 'high', 'ultra'] as const, fits = [() => true, () => P.fits(PRESETS.medium, .5, .85), () => P.fits(PRESETS.high, .55), () => P.fits(PRESETS.ultra, .9, 1.6)], now = all.indexOf(this.settings.quality); if (!this.free) return;
    for (let k = 3; k > now; k--) if (fits[k]()) { this.settings.quality = all[k]; this.ui?.setSettings(this.settings); this.preset(true); return; }
  }

  private begin() {
    const p = this.p, G = this.game; if (this.dead) return;
    if (G) {
      G.input.attach(window, this.canvas); const unlock = () => this.sound.unlock(); for (const e of ['keydown', 'pointerdown', 'touchend']) addEventListener(e, unlock, true); if (p.test) unlock();
      addEventListener('keydown', e => { if (e.code === 'KeyF' && !e.repeat && !e.ctrlKey && !e.metaKey && !e.altKey && !this.ui?.modal) this.fullscreen(); }); document.addEventListener('visibilitychange', () => { this.sound.hide(document.hidden); this.pace.fresh(); this.last = 0; this.keepAwake(); }); addEventListener('blur', () => { if (!this.p.test && !G.input.analogSteer && !G.input.analogPedals) G.pause(); }); addEventListener('pointermove', () => { this.idleMouse = 0; });
      if (p.auto) G.demo(p.s ?? undefined); else if (p.s !== null) { G.demo(p.s); G.auto = false; if (p.ghost) { this.stand(p.s + p.ghost); const c = new Float32Array(STATE_SIZE); storeCar(G.car, c, 0); loadCar(c, 0, this.parked = newCarState()); } this.stand(p.s); if (p.dmg) G.strike(p.dmg); } else if (p.keys) G.start(); if (p.keys) this.robot = new Robot(p.keys); this.ui?.ready(); this.damaged = this.scene.R.car.loadDamage(this.files).catch(e => console.warn('damage will not be seen:', String(e)));
    }
    this.raf = requestAnimationFrame(this.tick);
  }
  /** The car stands on the road at s, engine running, nobody drives. */
  private stand(s: number) { const G = this.game!, P = this.track.sample(s); G.body.place(s, P.lineD, 0, 0); for (let k = 0; k < 90; k++) G.update(1 / 60); }

  // ---------------------------------------------------------------- the loop
  /** pictures that were sent to the graphics card and are not finished */
  private flying = 0; private landed = () => { this.flying--; };
  private sent() { this.flying++; this.gpu.queue.onSubmittedWorkDone().then(this.landed, this.landed); }
  private tick = (now: number) => {
    if (this.dead) return; this.raf = requestAnimationFrame(this.tick); if (!this.pace.refresh(now, this.flying)) return;
    try { if (this.film) this.drawFilm(now); else this.drawGame(now); this.faults = 0; } catch (e) { if (++this.faults === 1) console.error(e); if (this.faults > 20) this.fail(e); }
  };

  private drawGame(now: number) {
    const G = this.game!, S = this.scene, p = this.p, t0 = performance.now(), real = this.last ? now - this.last : 1000 / 60; this.last = now; const dt = p.step ? 1 / p.step : Math.min(this.pace.smooth(real), 100) / 1000; this.since += dt; this.robot?.update(this.since);
    G.input.enabled = !this.ui?.modal; const hudKey = G.input.actions; if (this.race) { this.race.update(dt); this.attend(dt); } else G.update(dt); if (hudKey.has('hud')) this.toggleHud(); const h: HudState = G.hud; if (h.phase !== this.phase) this.enter(h.phase); this.ui?.update(h, G.playRate); if (p.audio) this.sound.update(G, h, dt, G.flow === 0, S.wiperPhase, WIDE ? this.opponent() : null); this.sound.talk(this.voice.duck); G.input.talks = this.voice.view.talk === 'hold'; this.mouse(dt);
    const sized = S.fit(this.settings.maxPixels, this.pace.size, this.pace.scale, now); if (sized) this.settle = SETTLE;
    // in the pause the picture stays as it is; it is drawn again only when something has changed
    const paused = h.phase === 'pause'; if (paused && this.settle <= 0) { this.lastDraw = 0; if (p.stats) this.stats.show(now); return; } if (paused) this.settle--; const step = paused ? 0 : dt * G.flow; this.time += step; S.frame.flow = G.flow;
    G.open = S.draw(this.moment(G), h, this.settings, this.time, step).tanY; this.sent(); const cpu = performance.now() - t0, ms = this.lastDraw ? now - this.lastDraw : real; this.lastDraw = now; const T = S.R.timer.ms, gpu = T['(gpu)'] ?? 0; this.stats.add(ms, cpu, gpu, G.car.s);
    if (!paused) { this.pace.step(gpu, ms, now, h.phase === 'menu' || h.phase === 'finish' || h.phase === 'countdown' || G.view.cut, h.phase === 'replay' ? 'replay' : G.view.mode === 'cockpit' ? 'seat' : 'outside'); if (this.pace.relearn()) this.finer(); this.slow(ms); } if (p.stats) this.stats.show(now, `${h.phase} s ${G.car.s.toFixed(1)}  d ${G.car.d.toFixed(2)}  ${(G.car.speed * 3.6).toFixed(0)} km/h`); if (++this.pictures === p.frames) this.ready();
  }

  /** ?ghost=12: it stands there and does not move. In a race it is the car of the opponent. */
  private parked: CarState | null = null; /** tests put a car of the opponent here */ other: Opponent | null = null; private his: Opponent | null = null;
  /** Behind the loading screen he stands in front of the own car, so that everything for him is ready before he comes. */
  private pretend(own: CarState, show: number) { const c = new Float32Array(STATE_SIZE); storeCar(own, c, 0); const h = this.other?.car ?? newCarState(); loadCar(c, 0, h); h.x += Math.sin(own.yaw) * 6; h.y += Math.cos(own.yaw) * 6; this.other = { car: h, events: [], damage: null, show, cuts: 0 }; }
  /** The car of the opponent, on the page of a race. */
  private opponent(): Opponent | null {
    if (this.other) return this.other; const R = this.race, h = this.his ??= { car: null as unknown as CarState, events: [], damage: null, show: 1, cuts: 0 }; if (this.parked && WIDE) { h.car = this.parked; return h; } if (!R || !(R.on || R.seen > 0)) return null;
    h.car = R.rival.car; h.events = R.rival.events; h.damage = R.damage; h.show = R.seen; h.cuts = R.rival.cuts; h.quiet = R.quiet; h.tape = R.tape; return h;
  }
  /** ?out=200&dist=6&up=1.6: another camera, degrees around the car (0 = in front of it) */
  private moment(g: Moment): Moment {
    const p = this.p, rival = WIDE ? this.opponent() : null; if (p.out === null && !rival && !this.parked) return g; const m: Moment = { car: g.car, events: g.events, weather: g.weather, damage: g.damage, tape: g.tape, ghost: this.parked ?? g.ghost, ghostShow: this.parked ? 1 : g.ghostShow, rival, view: g.view }; if (p.out === null) return m;
    const c = g.car, a = p.out * Math.PI / 180 + c.yaw, x = c.x + Math.sin(a) * p.dist, y = c.y + Math.cos(a) * p.dist, z = c.z + p.up; mat4.lookAlong(this.outside, [x, y, z], [c.x - x, c.y - y, c.z + .6 - z], [0, 0, 1]); m.view = { mode: 'free', matrix: this.outside, fov: g.view.fov, inCar: null, car: g.view.car, cut: g.view.cut }; return m;
  }

  /** A frame of the film: with motion blur the drive runs up to it, else everything stands still. After `frames` pictures the last one stays. */
  private drawFilm(now: number) {
    const p = this.p, F = this.film!, S = this.scene, moving = (p.mb ?? 0) > 0, n = this.pictures; if (S.fit(1e5, 1, this.pace.scale, now) && n >= p.frames) this.settle = SETTLE; if (n >= p.frames && !p.live && (moving || --this.settle < 0)) return;
    const dt = 1 / 60, left = Math.max(0, p.frames - 1 - n), f = p.film! - (moving ? left * F.shot.fps * dt : 0); F.set(f); F.view.cut = n === 0; this.time = F.car.t; const t0 = performance.now(); S.draw(this.moment(F), F.hud, this.settings, this.time + (moving ? 0 : n * dt), dt, true); this.sent(); this.stats.add(this.lastDraw ? now - this.lastDraw : 0, performance.now() - t0, S.R.timer.ms['(gpu)'] ?? 0, F.car.s); this.lastDraw = now;
    if (p.stats) this.stats.show(now, `${F.name} ${f.toFixed(1)}  s ${F.car.s.toFixed(1)}`); if (++this.pictures === p.frames) this.ready();
  }
  private ready() { this.damaged.then(() => this.scene.done()).then(nextFrame).then(() => { window.__ready = true; }); }

  // ---------------------------------------------------------------- changes
  private go(f: () => void) { f(); this.canvas.focus?.(); this.sound.unlock(); this.keepAwake(); }
  private enter(ph: Phase) { const old = this.phase; this.phase = ph; if (ph === 'pause') this.settle = 0; if (old === 'pause') { this.pace.fresh(); this.lastDraw = 0; } else if (ph === 'countdown' || ph === 'replay' || ph === 'menu') this.scene.restart(this.game!); this.keepAwake(); }
  /** New settings, also while driving. */
  use(s: Settings) { this.settings = { ...s }; if (this.p.grain !== null) this.settings.grain = this.p.grain; this.preset(); this.game?.setSettings(this.settings); this.sound.settings(this.settings); this.voice.settings(this.settings); this.settle = SETTLE; }
  private toggleHud() { const s = { ...this.settings, hud: !this.settings.hud }; this.settings = s; this.ui?.setSettings(s); saveSettings(s); this.game?.setSettings(s); }
  private fullscreen() { const d = document, nav = navigator as any; if (d.fullscreenElement) { nav.keyboard?.unlock?.(); d.exitFullscreen().catch(() => {}); } else d.documentElement.requestFullscreen?.({ navigationUI: 'hide' }).then(() => nav.keyboard?.lock?.(['Escape'])).catch(() => {}); }
  /** The mouse pointer goes away while driving. */
  private mouse(dt: number) { const hide = !this.ui?.modal && (this.idleMouse += dt) > 1.5; const c = hide ? 'none' : ''; if (this.canvas.style.cursor !== c) this.canvas.style.cursor = c; }
  /** The screen must not go dark while somebody drives with a gamepad. */
  private keepAwake() { const want = !document.hidden && (this.phase === 'drive' || this.phase === 'countdown' || this.phase === 'replay'); if (want && !this.wake) navigator.wakeLock?.request('screen').then(w => { this.wake = w; w.addEventListener('release', () => { this.wake = null; }); }).catch(() => {}); else if (!want && this.wake) { this.wake.release().catch(() => {}); this.wake = null; } }

  /** Six seconds of slow pictures with the coarsest picture: perhaps the wrong graphics card is at work. Told once. */
  private slow(ms: number) { const P = this.pace; if (this.told || !P.live) return; this.slowFor = P.struggling ? this.slowFor + ms : Math.max(0, this.slowFor - ms); if (this.slowFor < 6000) return; this.told = true; const name = onWindows() ? builtIn(this.gpu) : null; if (name) this.ui?.slowGpu(name); }
  private told = false; private slowFor = 0;

  /** For tests and tools. */
  private hooks() { Object.defineProperty(window, '__stats', { configurable: true, get: () => this.stats.summary }); Object.defineProperty(window, '__frames', { configurable: true, get: () => this.stats.last }); window.__dump = which => this.stats.dump(which); window.__regions = async w => (await import('./regions')).regions(this.scene.R, this.track, w); window.__R = this.scene.R; window.__app = this; }
}
