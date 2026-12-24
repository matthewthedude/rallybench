/** The audio thread: holds the synthesiser, gets one message per picture, delivers 128 samples at a time. In an online race it holds a second one for the opponent (pair.ts). */
import type { Clips } from './clips.ts';
import { Pair } from './pair.ts';
import { Synth } from './synth.ts';
import type { SoundData } from './kit.ts';

// the types of the AudioWorkletGlobalScope are not part of the DOM library
declare class AudioWorkletProcessor { readonly port: MessagePort }
declare function registerProcessor(name: string, processor: unknown): void;
declare const currentTime: number;

/** What the page sends. */
export type ToWorklet =
  | { data: SoundData; /** an online race: the opponent is heard, too */ two?: boolean } | { /** the recordings of crashes: they come later */ clips: Clips } | { /** those of backfires */ bangs: Clips }
  /** state of the car for one picture */ | { row: Float32Array; events: Float32Array | null; time: number }
  /** states of a whole drive, played by the clock of the audio thread (tests) */ | { script: { row: Float32Array; events: Float32Array | null; time: number }[] }
  /** state of the opponent; how much of the own car is between him and the ears, 0 … 1 */ | { his: Float32Array; events: Float32Array | null; time: number; closed: number; /** how loud he is against the own car */ gain: number } | { /** he is far away, or gone */ hush: boolean }
  | { beep: number } | { pause: boolean } | { end: true };

class RallySynth extends AudioWorkletProcessor {
  private synth: Synth | null = null; private pair: Pair | null = null; private hush = false; private alive = true; private script: { row: Float32Array; events: Float32Array | null; time: number }[] = []; private next = 0; private paused = false; private one = new Float32Array(128);
  constructor() { super(); this.port.onmessage = e => this.hear(e.data as ToWorklet); }

  private hear(m: ToWorklet) {
    if ('row' in m) this.synth?.post(m.row, m.events ?? [], m.time);
    else if ('his' in m) this.pair?.post(m.his, m.events ?? [], m.time, m.closed, m.gain);
    else if ('hush' in m) { this.hush = m.hush; this.pair?.his.pause(this.paused || this.hush); }
    else if ('data' in m) { try { const s = new Synth(m.data), q = m.two ? new Pair(m.data) : null; s.pause(this.paused); q?.his.pause(this.paused); this.synth = s; this.pair = q; this.port.postMessage({ ready: true }); } catch (e) { this.port.postMessage({ error: String(e) }); } }
    else if ('clips' in m) { this.synth?.crash.give(m.clips); this.pair?.his.crash.give(m.clips); }
    else if ('bangs' in m) { this.synth?.bangs.give(m.bangs); this.pair?.his.bangs.give(m.bangs); }
    else if ('beep' in m) this.synth?.beep(m.beep);
    else if ('pause' in m) { this.paused = m.pause; this.synth?.pause(m.pause); this.pair?.his.pause(m.pause || this.hush); }
    else if ('script' in m) { this.script = m.script; this.next = 0; }
    else if ('end' in m) this.alive = false;
  }

  process(_: Float32Array[][], outputs: Float32Array[][]) {
    const s = this.synth, [l, r] = outputs[0]; if (!s || !l) return this.alive; while (this.next < this.script.length && this.script[this.next].time <= currentTime) { const q = this.script[this.next++]; s.post(q.row, q.events ?? [], q.time); }
    s.render(l, r ?? this.one); this.pair?.add(l, r ?? this.one); return this.alive;
  }
}
registerProcessor('rally-synth', RallySynth);
