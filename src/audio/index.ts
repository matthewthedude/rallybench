/** The sound of the game. Everything is synthesised live in the audio thread (synth.ts); this class loads the data, starts the audio thread and tells it once per picture what the car does.
 *
 *   const audio = new GameAudio(); await audio.load('assets/');            before the first click: the audio thread prepares itself; the recordings of crashes and backfires follow by themselves
 *   button: audio.start();                                                 browsers allow sound only after a click or a key
 *   once: audio.setSolids(track.solids);                                   what the car can run into: wood, stone, metal
 *   every picture: audio.update(car, events, weather, view, dt, damage);   no call for a third of a second = silence
 *
 *   an online race: load(…, true), then every picture after update(): audio.opponent(car, events, view, dt, damage), null = nobody
 *
 * A replay needs nothing more: the clock of the car (car.t) tells when it is held, when it winds (both silent) and when it runs in slow motion (everything gets slower and deeper together). */
import type { CarEvent, CarState, Weather } from '../types.ts';
import type { DamageNow } from '../damage/types.ts';
import { loadPack, parsePack } from '../core/pack.ts';
import { type Clips, unpackClips } from './clips.ts';
import { BEEPS, C as COL, Controls, type AudioView } from './controls.ts';
import { SR } from './dsp.ts';
import type { SoundArrays, SoundData, SoundMeta } from './kit.ts';
import { reach, share } from './pair.ts';
import type { ToWorklet } from './worklet.ts';
import workletUrl from './worklet.ts?worker&url';

export { Ears, type AudioView } from './controls.ts';
export type BeepKind = keyof typeof BEEPS;

/** Reads audio.pack into plain arrays. */
export async function loadSound(url: string, onProgress?: (part: number) => void, bytes?: Uint8Array): Promise<SoundData> {
  const p = bytes ? parsePack<SoundMeta>(bytes, url) : await loadPack<SoundMeta>(url, onProgress ? (n, all) => onProgress(all ? n / all : 0) : undefined), arrays: SoundArrays = {}; await Promise.all(Object.keys(p.entries).map(async k => { arrays[k] = { shape: p.shape(k), data: await p.get(k) as Float32Array }; })); return { meta: p.meta, arrays };
}
/** Reads crash.pack or bang.pack. The browser decodes Opus without a click, too. */
export const loadClips = (bytes: Uint8Array): Promise<Clips> => unpackClips(bytes, async ogg => (await new OfflineAudioContext(1, 1, SR).decodeAudioData(ogg.slice().buffer as ArrayBuffer)).getChannelData(0));
/** Adds the synthesiser to an audio context (also to an OfflineAudioContext). Resolves when it is ready to play. */
export async function addSynth(ctx: BaseAudioContext, data: SoundData, two = false): Promise<{ node: AudioWorkletNode; ready: Promise<void> }> {
  await ctx.audioWorklet.addModule(workletUrl); const node = new AudioWorkletNode(ctx, 'rally-synth', { numberOfInputs: 0, numberOfOutputs: 1, outputChannelCount: [2] }), ready = new Promise<void>((ok, bad) => { node.port.onmessage = e => { if (e.data.ready) ok(); else if (e.data.error) bad(new Error(e.data.error)); }; }); node.port.postMessage({ data, two } satisfies ToWorklet); return { node, ready };
}

/** The rain falls on the own car only. */
const DRY: Weather = { rain: 0, sun: 0, sunAzimuth: 0, sunElevation: 0, fog: 1, sky: 1 };

export class GameAudio {
  /** null until load(); state of the browser's audio */ context: AudioContext | null = null;
  /** the synthesiser in it (to connect a meter) */ get output(): AudioNode | null { return this.node; }
  private data: SoundData | null = null; private later: Promise<ToWorklet | null>[] = []; private node: AudioWorkletNode | null = null; private making: Promise<void> | null = null; private controls = new Controls(); private time = 0; private paused = false; private sleep = 0; private wanted = false; private held = false; private his: Controls | null = null; private hush = true;

  /** base = folder of the assets ("assets/"). `bytes`, `crash`, `bang` = content of audio/audio.pack, audio/crash.pack and audio/bang.pack when somebody else loads them. two = an online race. */
  async load(base: string, onProgress?: (part: number) => void, bytes?: Uint8Array, crash?: Promise<Uint8Array>, bang?: Promise<Uint8Array>, two = false): Promise<void> {
    const later = (name: string, own: Promise<Uint8Array> | undefined, m: (c: Clips) => ToWorklet) => (own ?? fetch(`${base}audio/${name}.pack`).then(async r => new Uint8Array(await r.arrayBuffer()))).then(loadClips).then(m).catch(e => { console.warn(`no recordings from ${name}.pack:`, String(e)); return null; });
    this.later = [later('crash', crash, clips => ({ clips })), later('bang', bang, bangs => ({ bangs }))];
    const d = this.data = await loadSound(base + 'audio/audio.pack', onProgress, bytes), C = this.controls; C.open = d.arrays.open.data as Float32Array; C.openStep = d.meta.openStep; C.patch = d.arrays.patch.data as Uint8Array;
    if (two) { const H = this.his = new Controls(); H.other = true; H.open = C.open; H.openStep = C.openStep; H.patch = C.patch; }
    // an audio context may exist before the first click, it only has to wait; the synthesiser is built meanwhile (half a second in the audio thread)
    try { await this.make(); } catch { this.context = null; this.making = null; /* start() tries again */ }
  }
  private make() {
    return this.making ??= (async () => { const c = this.context = new AudioContext({ sampleRate: SR, latencyHint: 'interactive' }), { node, ready } = await addSynth(c, this.data!, !!this.his); this.node = node; ready.catch(e => console.warn('sound:', e.message)); node.connect(c.destination); if (this.paused) this.send({ pause: true }); for (const p of this.later) p.then(m => { if (m) this.send(m); }); this.later = []; })();
  }
  private send(m: ToWorklet) { this.node?.port.postMessage(m); }

  /** Call it from a click or a key. */
  async start(): Promise<void> { if (!this.data) return; this.wanted = true; const resume = this.context?.resume(); await this.make(); await (resume ?? this.context!.resume()); if (this.paused) this.setPaused(true); }

  /** The things beside the road (Track.solids): a tree sounds different from a stone. */
  setSolids(solids: ArrayLike<{ type: string }> | null) { this.controls.solids = solids; }
  /** Once per picture. dt = seconds since the last picture, on the clock of the game. */
  update(car: CarState, events: readonly CarEvent[], weather: Weather, view: AudioView, dt: number, damage: DamageNow | null = null) {
    const C = this.controls; if (!this.wanted || this.paused || dt <= 0 || this.context?.state !== 'running') { C.reset(); C.events.length = 0; return; }
    C.update(car, events, weather, view, dt, damage); this.time += Math.min(dt, .25) * C.rate;
    // a replay that is held or winds is silent: no engine that hums the same note for ever
    if (C.still !== this.held) { this.held = C.still; this.send({ pause: this.held }); } if (this.held) { C.events.length = 0; return; }
    this.send({ row: C.row.slice(), events: C.events.length ? Float32Array.from(C.events) : null, time: this.time }); C.events.length = 0;
  }

  /** The car of the opponent, after update(). view as for the own car, but with the way to his; null = nobody to be heard. */
  opponent(car: CarState | null, events: readonly CarEvent[], view: AudioView | null, dt: number, damage: DamageNow | null = null) {
    const H = this.his, own = this.controls; if (!H) return; const x = own.row, stands = x[COL.still] > .5, hear = !!car && !!view && view.distance < reach(stands) && this.wanted && !this.paused && !this.held && dt > 0 && this.context?.state === 'running'; if (hear) { H.solids = own.solids; H.volumes = own.volumes; H.update(car, events, DRY, view, dt, damage); } else H.reset();
    const hush = !hear || H.still; if (hush !== this.hush) { this.hush = hush; this.send({ hush }); } if (!hush) this.send({ his: H.row.slice(), events: H.events.length ? Float32Array.from(H.events) : null, time: this.time, closed: x[COL.inside] * Math.max(0, 1 - .4 * (x[COL.holeL] + x[COL.holeR])), gain: share(view.distance, stands) }); H.events.length = 0;
  }

  /** 0 … 1 each. master .8 = loudness of the film; 0 = silent. */
  setVolumes(master: number, engine: number, effects: number) { this.controls.volumes = [master, engine, effects]; }
  /** Fades out in 30 ms and lets the audio thread sleep. */
  setPaused(paused: boolean) {
    this.paused = paused; clearTimeout(this.sleep); this.send({ pause: paused || this.held }); const c = this.context; if (!c || !this.wanted) return; if (paused) this.sleep = setTimeout(() => { if (this.paused) c.suspend().catch(() => {}); }, 250) as unknown as number; else c.resume().catch(() => {});
  }
  /** Signals of the time keeper. */
  beep(kind: BeepKind) { if (this.wanted) this.send({ beep: BEEPS[kind] }); }
  dispose() { clearTimeout(this.sleep); this.wanted = false; this.send({ end: true }); this.node?.disconnect(); this.context?.close().catch(() => {}); this.node = null; this.context = null; this.making = null; }
}
