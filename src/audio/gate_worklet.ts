/** The gate of the microphone (gate.ts) in the audio thread. It works for the voice chat only, in a sound graph of its own (radio.ts). */
import { Gate } from './gate.ts';

// the types of the AudioWorkletGlobalScope are not part of the DOM library
declare class AudioWorkletProcessor { readonly port: MessagePort }
declare function registerProcessor(name: string, processor: unknown): void;
declare const sampleRate: number;

/** What the page sends, and what it hears 30 times a second while something goes on. */
export interface ToGate { mode?: 'voice' | 'key'; held?: boolean; shut?: boolean; end?: boolean }
export interface FromGate { open: boolean; level: number }

class RallyGate extends AudioWorkletProcessor {
  private gate = new Gate(sampleRate); private alive = true; private wait = 0; private open = false; private level = 0;
  constructor() { super(); this.port.onmessage = e => { const m = e.data as ToGate, g = this.gate; if (m.mode) g.mode = m.mode; if (m.held !== undefined) g.held = m.held; if (m.shut !== undefined) g.shut = m.shut; if (m.end) this.alive = false; }; }
  process(inputs: Float32Array[][], outputs: Float32Array[][]) {
    const x = inputs[0]?.[0], y = outputs[0]?.[0], g = this.gate; if (!x || !y) return this.alive; g.process(x, y); this.wait -= x.length; const on = g.open && !g.shut;
    if (on !== this.open || (this.wait <= 0 && Math.abs(g.level - this.level) > .01)) { this.open = on; this.level = g.level; this.wait = sampleRate / 30; this.port.postMessage({ open: on, level: g.level } satisfies FromGate); } return this.alive;
  }
}
registerProcessor('rally-gate', RallyGate);
