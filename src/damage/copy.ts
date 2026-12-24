/** The damage of a car that is worked out on another computer (online race): `Telling` finds what is new since the last time and makes short rows of numbers of it, `Copied` is a state built from such rows. The times are those of the race, which begins for both at the same moment. */
import { COUNT, PARTS, type Burst, type DamageState, type Dent, type Fate, type Launch, type Made, type Star } from './types.ts';

const DENT = ['t0', 't1', 'x', 'y', 'z', 'depth', 'nx', 'ny', 'nz', 'r', 'ux', 'uy', 'uz', 'top', 'sx', 'sy', 'sz', 'scratch'] as const, STAR = ['t', 'x', 'y', 'z', 'force', 'seed'] as const, BURST = ['part', 't', 'x', 'y', 'z', 'nx', 'ny', 'nz', 'vx', 'vy', 'vz', 'floor', 'force', 'slide', 'side', 'seed'] as const;
const FATE = ['loose', 'gone', 'side', 'force', 'x', 'y', 'z', 'seed'] as const, OFF = ['vx', 'vy', 'vz', 'wx', 'wy', 'wz', 'kx', 'ky', 'kz', 'hit'] as const, BENT = ['t', 'camber', 'toe', 'back'] as const;
const KIND: Burst['kind'][] = ['touch', 'drag', 'part', 'lens', 'glass'], MADE: Made[] = ['wood', 'stone', 'earth', 'metal', 'none', 'car'];
/** Most that a car can have, and most bursts in one message: a long scrape makes 60 a second. */
const DENTS = 200, STARS = 16, BURSTS = 4000, AT_ONCE = 40;

type Row = (number | null)[];
/** null = never */
const short = (x: number) => x === Infinity ? null : Math.round(x * 1e4) / 1e4;
const rowOf = (o: object, keys: readonly string[]): Row => keys.map(k => short((o as Record<string, number>)[k]));
/** What has changed: d dents, s stars, b bursts, f parts, w the radiator, x bent wheels. */
export interface Changes { d?: Row[]; s?: Row[]; b?: Row[]; f?: Row[]; w?: Row; x?: Row[] }

export class Telling {
  private dents: string[] = []; private fates: string[] = []; private stars = 0; private bursts = 0; private water = ''; private bent = ''; private version = -1;
  /** The car is new again. */
  clear() { this.dents.length = this.fates.length = 0; this.stars = this.bursts = 0; this.water = this.bent = ''; this.version = -1; }
  /** What is new, or null. */
  changes(S: DamageState): Changes | null {
    const o: Changes = {}; let any = false; const put = (k: 'd' | 's' | 'b' | 'f', r: Row) => { (o[k] ??= []).push(r); any = true; };
    const n = Math.min(S.bursts.length, this.bursts + AT_ONCE); for (; this.bursts < n; this.bursts++) { const b = S.bursts[this.bursts]; put('b', [KIND.indexOf(b.kind), MADE.indexOf(b.made), ...rowOf(b, BURST)]); }
    if (S.version === this.version) return any ? o : null; this.version = S.version;
    S.dents.forEach((q, i) => { const r = rowOf(q, DENT), t = r.join(); if (this.dents[i] !== t) { this.dents[i] = t; put('d', [i, ...r]); } }); for (; this.stars < S.stars.length; this.stars++) put('s', rowOf(S.stars[this.stars], STAR));
    S.fate.forEach((q, i) => { if (q.loose === Infinity && q.gone === Infinity) return; const r = rowOf(q, FATE), t = r.join(); if (this.fates[i] !== t) { this.fates[i] = t; put('f', [i, ...r, ...(q.off ? [...Array.from(q.off.car, short), ...rowOf(q.off, OFF)] : [])]); } });
    const w = [short(S.steam), short(S.leak)], x = S.bent.map(q => rowOf(q, BENT)); if (S.steam < Infinity && this.water !== w.join()) { this.water = w.join(); o.w = w; any = true; } if (this.bent !== x.join() && S.bent.some(q => q.t < Infinity)) { this.bent = x.join(); o.x = x; any = true; } return any ? o : null;
  }
}

/** Nothing that comes from outside is believed: rows of real numbers of a sensible size, or they are not there. */
const rows = (a: unknown, most: number): unknown[][] => Array.isArray(a) ? a.slice(0, most).filter(Array.isArray) : [];
function read<T>(r: unknown[], at: number, keys: readonly string[], never: readonly string[] = []): T | null {
  const o: Record<string, number> = {}; for (let i = 0; i < keys.length; i++) { const x = r[at + i], k = keys[i]; if (x === null && never.includes(k)) { o[k] = Infinity; continue; } if (typeof x !== 'number' || !(Math.abs(x) < 1e5)) return null; o[k] = x; } return o as T;
}
const index = (x: unknown, end: number): x is number => Number.isInteger(x) && (x as number) >= 0 && (x as number) < end;
const whole = (): Fate => ({ loose: Infinity, gone: Infinity, side: 0, force: 0, x: 0, y: 0, z: 0, seed: 0, off: null });

export class Copied implements DamageState {
  version = 1; readonly dents: Dent[] = []; readonly stars: Star[] = []; readonly bursts: Burst[] = []; readonly fate: Fate[] = PARTS.map(whole); steam = Infinity; leak = 0; readonly bent = [0, 1, 2, 3].map(() => ({ t: Infinity, camber: 0, toe: 0, back: 0 }));
  clear() { this.dents.length = this.stars.length = this.bursts.length = 0; for (const f of this.fate) Object.assign(f, whole()); this.steam = Infinity; this.leak = 0; for (const b of this.bent) { b.t = Infinity; b.camber = b.toe = b.back = 0; } this.version++; }
  take(o: Changes) {
    for (const r of rows(o.d, DENTS)) { const i = r[0]; if (!index(i, DENTS) || i > this.dents.length) continue; const q = read<Dent>(r, 1, DENT); if (q) { if (this.dents[i]) Object.assign(this.dents[i], q); else this.dents.push(q); } }
    for (const r of rows(o.s, STARS)) { const q = read<Star>(r, 0, STAR); if (q && this.stars.length < STARS) this.stars.push(q); }
    for (const r of rows(o.b, AT_ONCE)) { const q = read<Burst>(r, 2, BURST); if (!q || !index(r[0], KIND.length) || !index(r[1], MADE.length) || !index(q.part, COUNT) || this.bursts.length >= BURSTS) continue; q.kind = KIND[r[0]]; q.made = MADE[r[1]]; this.bursts.push(q); }
    for (const r of rows(o.f, COUNT)) { const i = r[0]; if (!index(i, COUNT)) continue; const q = read<Fate>(r, 1, FATE, ['loose', 'gone']); if (!q) continue; q.off = null; const at = 1 + FATE.length; if (r.length > at) { const car = r.slice(at, at + 16) as number[], v = read<Launch>(r, at + 16, OFF); if (v && car.length === 16 && car.every(x => typeof x === 'number' && Math.abs(x) < 1e5)) { v.car = Float64Array.from(car); q.off = v; } } Object.assign(this.fate[i], q); }
    const w = Array.isArray(o.w) ? read<{ steam: number; leak: number }>(o.w, 0, ['steam', 'leak']) : null; if (w) { this.steam = w.steam; this.leak = Math.min(Math.max(w.leak, 0), 1); } rows(o.x, 4).forEach((r, i) => { const q = read<{ t: number }>(r, 0, BENT, ['t']); if (q) Object.assign(this.bent[i], q); }); this.version++;
  }
}
