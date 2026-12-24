/** The intercom of an online race: the own microphone on its way to the other browser, and his voice on its way to the ears. Which of the two may work, and when, is decided in src/net/voice.ts.
 *
 *   microphone → echo, steady noise, loudness (the browser) → gate (gate.ts) → a track for the straight way
 *   his track → the narrow band of a headset, compressor → loudness → limiter → loudspeaker
 *
 * It has a sound graph of its own: that of the game sleeps when nobody looks at the page, and a talk must not end because of it. Nothing in here keeps any sound. */
import type { FromGate, ToGate } from './gate_worklet.ts';
import gateUrl from './gate_worklet.ts?worker&url';

/** The own microphone while it is open. */
export interface Mic { /** goes to the other one */ readonly track: MediaStreamTrack; /** something is sent now, and how loud it is, 0 … 1 */ readonly open: boolean; readonly level: number; set(o: ToGate): void; /** the light of the browser goes out */ close(): void; /** the device is gone, or the browser has taken it back */ onend: (() => void) | null }
/** His voice. */
export interface Ear { /** how loud he is now, 0 … 1 */ level(): number; volume(v: number): void; close(): void }
export interface Device { id: string; name: string }

/** dB: his voice counts from here to there. */
const SOFT = -52, FULL = -18;

export class Radio {
  private ctx: AudioContext | null = null; private gate: Promise<void> | null = null; private users = 0; private sleep: ReturnType<typeof setTimeout> | undefined;

  /** Can this browser do it at all? Without https there is no microphone. */
  get able() { return typeof navigator !== 'undefined' && !!navigator.mediaDevices?.getUserMedia && typeof AudioWorkletNode !== 'undefined'; }
  /** The player has allowed the microphone some time before: the browser will not ask. */
  async allowed(): Promise<boolean> { try { return (await navigator.permissions.query({ name: 'microphone' as PermissionName })).state === 'granted'; } catch { return false; } }
  /** The microphones of this computer. Their names are known only after the player has allowed one. */
  async devices(): Promise<Device[]> { try { return (await navigator.mediaDevices.enumerateDevices()).filter(d => d.kind === 'audioinput' && d.deviceId && d.label && d.deviceId !== 'default' && d.deviceId !== 'communications').map(d => ({ id: d.deviceId, name: d.label.replace(/ \([0-9a-f]{4}:[0-9a-f]{4}\)$/, '') })); } catch { return []; } }
  /** To be called with every click and key: before the first one the browser lets nothing sound. */
  wake() { if (this.users && this.ctx?.state === 'suspended') this.ctx.resume().catch(() => {}); }

  private take(): AudioContext { clearTimeout(this.sleep); this.users++; const c = this.ctx ??= new AudioContext({ latencyHint: 'interactive' }); if (c.state === 'suspended') c.resume().catch(() => {}); return c; }
  private give() { if (--this.users <= 0) { this.users = 0; clearTimeout(this.sleep); this.sleep = setTimeout(() => { if (!this.users) this.ctx?.suspend().catch(() => {}); }, 500); } }

  /** Opens the microphone, '' = the usual one. When the player has not allowed it yet the browser asks now: only to be called when he has just asked for it himself.
   * Echo: `true`, not 'all'. The browser takes out what it plays itself, his voice and the game; 'all' wants to listen to the whole computer for that, needs a permission of the system, and Chrome 159 ends the track after a tenth of a second without it. */
  async open(id = ''): Promise<Mic> {
    const stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true, channelCount: 1, ...(id ? { deviceId: id } : {}) } }), [raw] = stream.getAudioTracks(), stop = () => { for (const t of stream.getTracks()) t.stop(); };
    const ctx = this.take(); try { await (this.gate ??= ctx.audioWorklet.addModule(gateUrl)); } catch (e) { this.gate = null; stop(); this.give(); throw e; }
    const from = ctx.createMediaStreamSource(stream), node = new AudioWorkletNode(ctx, 'rally-gate', { numberOfInputs: 1, numberOfOutputs: 1, outputChannelCount: [1], channelCount: 1, channelCountMode: 'explicit' }), to = new MediaStreamAudioDestinationNode(ctx, { channelCount: 1 }), [track] = to.stream.getAudioTracks(); track.contentHint = 'speech'; from.connect(node).connect(to);
    let over = false; const mic = { track, open: false, level: 0, onend: null as (() => void) | null, set(o: ToGate) { node.port.postMessage(o); if (o.shut !== undefined) raw.enabled = !o.shut; }, close: () => { if (over) return; over = true; raw.onended = null; stop(); track.stop(); node.port.postMessage({ end: true } satisfies ToGate); node.port.onmessage = null; from.disconnect(); node.disconnect(); mic.open = false; mic.level = 0; this.give(); } };
    node.port.onmessage = e => { const m = e.data as FromGate; mic.open = m.open; mic.level = m.level; }; raw.onended = () => { const f = mic.onend; mic.close(); f?.(); }; return mic;
  }

  /** Lets him be heard, through the headset of a rally car. */
  hear(track: MediaStreamTrack): Ear {
    const c = this.take(), stream = new MediaStream([track]), filter = (type: BiquadFilterType, frequency: number, Q: number, gain = 0) => new BiquadFilterNode(c, { type, frequency, Q, gain });
    // Chrome gives the sound of a connection to the graph only while a media element plays it, too: a silent one
    const el = new Audio(); el.muted = true; el.srcObject = stream; el.play().catch(() => {});
    const from = c.createMediaStreamSource(stream), meter = new AnalyserNode(c, { fftSize: 1024 }), loud = new GainNode(c, { gain: 1 });
    from.connect(meter); from.connect(filter('highpass', 260, .75)).connect(filter('peaking', 1900, .8, 4)).connect(filter('lowpass', 5200, .7)).connect(new DynamicsCompressorNode(c, { threshold: -30, knee: 14, ratio: 3.5, attack: .004, release: .16 })).connect(loud).connect(new DynamicsCompressorNode(c, { threshold: -4, knee: 0, ratio: 20, attack: .001, release: .08 })).connect(c.destination);
    const buf = new Float32Array(meter.fftSize); let over = false; return {
      level() { meter.getFloatTimeDomainData(buf); let s = 0; for (const x of buf) s += x * x; return Math.min(1, Math.max(0, (10 * Math.log10(s / buf.length + 1e-12) - SOFT) / (FULL - SOFT))); },
      volume(v) { loud.gain.setTargetAtTime(v * v, c.currentTime, .03); }, close: () => { if (over) return; over = true; from.disconnect(); loud.disconnect(); el.srcObject = null; this.give(); },
    };
  }
  dispose() { clearTimeout(this.sleep); this.users = 0; this.ctx?.close().catch(() => {}); this.ctx = null; this.gate = null; }
}
