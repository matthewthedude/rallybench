/** The picture side of the game: canvas, renderer and everything that hangs on it. The game and the still pictures of the film both draw through here. */
import type { HudState, Settings } from '../types';
import { DEFAULT_SETTINGS } from '../types';
import type { Gpu } from '../core/gpu';
import type { Loader } from '../core/loader';
import { Renderer } from '../render/renderer';
import type { FrameInput } from '../render/parts';
import { Game } from '../game/game';
import { DashDisplay } from '../ui';
import { STAGE } from '../stages';
import type { Track } from '../world/track';
import { FilmMoment } from './film';
import { FrameBuilder, type Moment, type Overrides } from './frame';
import { inTurn } from './gate';
import { brief, remember, tryOut } from './guard';
import type { Loading } from './loading';
import type { Preset } from './pace';

/** A part of the picture that hooks itself into the renderer: `new C(renderer)`, `await load(loader)`. */
interface Part { name: string; title: string; load: () => Promise<any>; cls: string; weight: number; /** the test picture is taken with sun */ sun?: boolean; /** only for the stages that ask for it (StageInfo.extra) */ extra?: boolean; /** metres: a place from which it can be seen, for the test picture of a stage without a film */ at?: number }
const PARTS: Part[] = [
  { name: 'ground', title: 'Road', load: () => import('../render/ground'), cls: 'Ground', weight: 3 },
  { name: 'props', title: 'Land', load: () => import('../render/props'), cls: 'Props', weight: 1 },
  { name: 'hills', title: 'Land', load: () => import('../render/hills'), cls: 'Hills', weight: 1, extra: true },
  { name: 'sea', title: 'Water and smoke', load: () => import('../render/sea'), cls: 'Sea', weight: 1, extra: true, at: 1200 },
  { name: 'village', title: 'Land', load: () => import('../render/village'), cls: 'Village', weight: 1, extra: true, at: 1440 },
  { name: 'sun', title: 'Sun', load: () => import('../render/sun'), cls: 'Sun', weight: 2, sun: true },
  { name: 'outside', title: 'Car', load: () => import('../render/outside'), cls: 'Outside', weight: 1 },
  { name: 'bits', title: 'Water and smoke', load: () => import('../render/bits'), cls: 'Bits', weight: 1 },
  { name: 'probes', title: 'Reflections', load: () => import('../render/probes'), cls: 'Probes', weight: 1 },
  { name: 'rain', title: 'Rain', load: () => import('../render/windscreen'), cls: 'Windscreen', weight: 1 },
  { name: 'fx', title: 'Water and smoke', load: () => import('../render/fx'), cls: 'Effects', weight: 1 },
  { name: 'ghost', title: 'Car', load: () => import('../render/ghost'), cls: 'Ghost', weight: 1 },
];
/** The middle of the first stretch in full sun, metres. */
const SUNNY = (() => { const K = STAGE.weather.sun, i = K.findIndex(k => k[1] === 1); return (K[i][0] + K[i + 1][0]) / 2; })();

/** Pixels of all pictures of the car, the plants and the light, for the progress. */
const LIGHT = 370e6;

export class Scene {
  readonly R: Renderer; readonly frame: FrameBuilder; readonly dash = new DashDisplay(); private context: GPUCanvasContext;
  /** pixels of the canvas; shape of the window */
  width = 0; height = 0; aspect = 16 / 9; private wantW = 0; private wantH = 0; private wantAt = 0; private box: ResizeObserver | null = null; private device = [0, 0];
  /** the parts by name; parts that were taken out because they are broken or missing */
  readonly parts = new Map<string, any>();
  readonly missing: string[] = [];
  /** the display has to be drawn again */
  private stale = true; /** what the test pictures show: the film, or the car on a stage that has none */ private probe: FilmMoment | Game | null = null;

  constructor(readonly gpu: Gpu, readonly canvas: HTMLCanvasElement, private track: Track, over: Overrides, private fixed: { w: number | null; h: number | null }) {
    this.context = canvas.getContext('webgpu')!; this.context.configure({ device: gpu.device, format: gpu.canvasFormat, alphaMode: 'opaque' }); this.R = new Renderer(gpu); this.frame = new FrameBuilder(track, over);
    // the exact number of pixels that the canvas covers on the screen, also with a zoomed page
    try { this.box = new ResizeObserver(e => { const b = e[0].devicePixelContentBoxSize?.[0]; if (b) { this.device[0] = b.inlineSize; this.device[1] = b.blockSize; } }); this.box.observe(canvas, { box: 'device-pixel-content-box' }); } catch { this.box = null; }
  }

  // ---------------------------------------------------------------- parts
  async load(loader: Loader, loading: Loading, without: string[]) {
    const R = this.R, d = this.gpu.device, had = (n: string) => R.parts.some(p => p.name === n); this.probe = this.track.runMeta?.shots.hero ? new FilmMoment(this.track) : new Game(this.track);
    inTurn(R.textures, d.queue, n => loading.part('Light', n / LIGHT)); await loading.run('Light', 4, () => R.load(loader)); this.canvas.width = 320; this.canvas.height = 180; R.resize({ width: 320, height: 180, scale: 1 }); this.width = this.height = this.wantW = this.wantH = 0; await this.checkCore(without);
    for (const q of PARTS) {
      if (without.includes(q.name) || had(q.name) || (q.extra && !STAGE.extra.includes(q.name))) continue;
      await loading.run(q.title, q.weight, async () => {
        const undo = remember(R, R.main, R.car, R.scatter); let gone = false, why = await tryOut(d, async () => { const C = (await q.load())?.[q.cls]; if (!C) { gone = true; throw new Error('no file'); } const p = new C(R); await p.load(loader).catch((e: unknown) => { gone = /^Error: 404/.test(String(e)); throw e; }); if (typeof p.draw === 'function' && !had(q.name)) R.parts.unshift(p); this.parts.set(q.name, p); });
        why ||= await this.test(q); if (!why) return; undo(); this.parts.delete(q.name); this.missing.push(q.name); if (gone) console.warn(`${q.name}: not there yet: ${brief(why)}`); else console.error(`${q.name} is broken and stays out: ${brief(why)}`);
      });
    } this.probe = null;
  }
  /** Two small pictures behind the loading screen, from the seat and from outside. Returns what the graphics card complains about. */
  private async test(q: { sun?: boolean; at?: number } = {}): Promise<string> { const P = this.probe; if (!P) return ''; for (const mode of ['cockpit', 'trackside'] as const) { const why = await tryOut(this.gpu.device, () => { if (P instanceof Game) P.demo(q.at ?? (q.sun ? SUNNY : 150)); else P.set(q.sun ? 560 : 150); if (mode === 'trackside') { P.view.mode = mode; P.view.inCar = null; P.view.matrix[14] += .9; } for (let k = 0; k < 2; k++) this.draw(P, P.hud, DEFAULT_SETTINGS, k / 60, 1 / 60, true); }); if (why) return why; } return ''; }
  /** The parts that the renderer loads by itself: film, car, plants. Whichever is broken goes. */
  private async checkCore(without: string[]) {
    const R = this.R, off: Record<string, () => void> = { film: () => { R.useFilm = false; }, plants: () => { const k = R.parts.findIndex(p => p.name === 'plants'); if (k >= 0) R.parts.splice(k, 1); }, car: () => { R.car.car.sets.clear(); R.car.options.hull = false; } }; for (const n of without) off[n]?.();
    let why = await this.test({ sun: true }); if (!why) return; for (const n of ['film', 'plants', 'car']) { const undo = remember(R, R.main, R.car), sets = new Map(R.car.car.sets); off[n](); const now = await this.test({ sun: true }); if (!now) { this.missing.push(n); console.error(`${n} is broken and stays out: ${brief(why)}`); return; } undo(); R.car.options.hull = true; for (const [k, v] of sets) R.car.car.sets.set(k, v); }
    console.error('the picture is broken: ' + brief(why, 800));
  }

  // ---------------------------------------------------------------- picture
  private lod = 1;
  /** How fine everything is that does not belong to the size of the picture. */
  quality(q: Preset) {
    this.lod = q.lod; const p = this.parts.get('probes')?.options, b = this.parts.get('sun')?.beams; if (p) { p.mirrorScale = q.mirror; p.lod = q.mirrorLod; } if (b) b.steps = q.beams; this.R.car.options.shadowLod = q.shadowLod;
  }
  /** The picture follows the size of the window; size and scale: see pace.ts. While somebody pulls at the window the old one is stretched. Returns true when the size has changed. */
  fit(maxPixels: number, size: number, scale: number, now: number): boolean {
    const c = this.canvas, cw = c.clientWidth || 1, ch = c.clientHeight || 1, dpr = devicePixelRatio || 1; this.aspect = this.fixed.w && this.fixed.h ? this.fixed.w / this.fixed.h : cw / ch;
    let w = this.fixed.w ?? (this.device[0] && Math.abs(this.device[0] - cw * dpr) < 2 ? this.device[0] : Math.round(cw * dpr)), h = this.fixed.h ?? (this.device[1] && Math.abs(this.device[1] - ch * dpr) < 2 ? this.device[1] : Math.round(ch * dpr));
    if (!this.fixed.w) { const k = Math.min(1, maxPixels / Math.max(w, h), this.gpu.device.limits.maxTextureDimension2D / Math.max(w, h)); w *= k; h *= k; }
    if (Math.abs(w - this.wantW) > .5 || Math.abs(h - this.wantH) > .5) { this.wantAt = this.wantW ? now + 140 : now; this.wantW = w; this.wantH = h; } if (now < this.wantAt) return false;
    w = Math.max(16, Math.round(w * size)); h = Math.max(16, Math.round(h * size)); const changed = w !== this.width || h !== this.height; if (changed) { this.width = c.width = w; this.height = c.height = h; } if (changed || this.R.opt.scale !== scale) this.R.resize({ width: w, height: h, scale }); return changed;
  }

  /** One picture. */
  draw(g: Moment, hud: HudState, st: Settings, time: number, dt: number, calm = false): FrameInput {
    if (this.dash.draw(g.car, hud) || this.stale) { this.R.car.setScreen(this.dash.canvas); this.stale = false; }
    const i = this.frame.build(g, st, time, dt, this.aspect, this.lod, calm); this.R.render(i, this.context.getCurrentTexture().createView()); return i;
  }
  /** A new run or a jump of the car: the glass is as wet as it has to be there, the air behind the car is clear. */
  restart(g: Moment) { this.parts.get('rain')?.restart?.(g.weather.rain, g.car.speed); this.parts.get('fx')?.reset?.(); }
  get wiperPhase(): number | undefined { return this.parts.get('rain')?.wiperPhase; }
  /** Everything that was sent to the graphics card is done. */
  done() { return this.gpu.queue.onSubmittedWorkDone(); }
}
