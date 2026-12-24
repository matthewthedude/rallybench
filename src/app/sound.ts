/** Between the game and src/audio: where the listener is, when to beep, when to be quiet. */
import type { HudState, Phase, Settings } from '../types';
import { Ears, GameAudio } from '../audio/index';
import type { Loader } from '../core/loader';
import type { Moment, Opponent } from './frame';

/** A moment of the game; its track knows what the car has run into. */
type Heard = Moment & { track?: { solids: ArrayLike<{ type: string }> } };

/** The drive behind the menu and behind the time card is heard from farther away. */
const BEHIND: Partial<Record<Phase, number>> = { menu: .4, finish: .6 };
/** So far engine and road go back while somebody speaks: about 5 dB. */
const BACK = .25;

export class Sound {
  private audio: GameAudio | null = null; private started = false; private ears = new Ears(); private far = new Ears(); private stopped = false; private hidden = false; private count = 0; private splits = 0; private phase: Phase | '' = ''; private volumes = [.8, 1, 1]; private back = 0;

  /** race: an online race, the opponent is heard, too */
  async load(loader: Loader, race = false) { const a = new GameAudio(); const [crash, bang] = ['crash', 'bang'].map(n => { const p = loader.bytes(`audio/${n}.pack`); p.catch(() => { }); return p; }); await a.load(loader.base, undefined, await loader.bytes('audio/audio.pack'), crash, bang, race); this.audio = a; this.volume(); }
  /** Browsers allow sound only after a key or a click. */
  unlock() { if (!this.audio || this.started) return; this.started = true; this.audio.start().catch(e => { this.started = false; console.warn('sound:', String(e)); }); }
  settings(s: Settings) { this.volumes = [s.volume, s.engineVolume, s.effectsVolume]; this.volume(); }
  private volume() { const [a, b, c] = this.volumes; const q = 1 - BACK * this.back; this.audio?.setVolumes(a * (this.phase && BEHIND[this.phase] || 1), b * q, c * q); }
  /** The other one speaks (voice chat), 0 … 1: engine and road step back for him. */
  talk(x: number) { if (Math.abs(x - this.back) < .02 && (x || !this.back)) return; this.back = x; this.volume(); }
  /** the page cannot be seen */
  hide(hidden: boolean) { this.hidden = hidden; this.audio?.setPaused(this.stopped || hidden); }

  /** Once per picture, after the game. held = the replay stands still. */
  update(g: Heard, hud: HudState, dt: number, held: boolean, wiperPhase?: number, rival: Opponent | null = null) {
    const A = this.audio, old = this.phase, ph = hud.phase; if (!A) return; if (ph !== old) { this.phase = ph; this.volume(); } const stop = ph === 'pause' || held; if (stop !== this.stopped) { this.stopped = stop; A.setPaused(stop || this.hidden); } if (stop) return;
    const v = g.view, mode = v.mode === 'trackside' && v.shot === 'cabin' ? 'cockpit' : v.mode; if (v.cut) this.ears.look(mode, v.matrix, g.car, 0); A.setSolids(g.track?.solids ?? null); A.update(g.car, g.events, g.weather, this.ears.look(mode, v.matrix, g.car, dt, wiperPhase), dt, g.damage);
    if (rival && !rival.quiet) { if (v.cut) this.far.look('free', v.matrix, rival.car, 0); A.opponent(rival.car, rival.events, this.far.look('free', v.matrix, rival.car, dt, 0), dt, rival.damage); } else A.opponent(null, [], null, dt);
    // ---- the clock: five seconds, go, splits, finish
    if (ph === 'countdown') { const n = Math.max(0, Math.ceil(hud.countdown)); if (old === 'countdown' && n !== this.count) A.beep(n ? 'count' : 'go'); else if (old !== 'countdown' && old !== 'pause') A.beep('count'); this.count = n; }
    else if (ph === 'drive') { if (old === 'countdown' && this.count > 0) A.beep('go'); this.count = 0; if (hud.splits.length > this.splits) A.beep('split'); } else if (ph === 'finish' && old === 'drive') A.beep('finish'); this.splits = hud.splits.length;
  }
  dispose() { this.audio?.dispose(); this.audio = null; }
}
