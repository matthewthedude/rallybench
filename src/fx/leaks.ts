/** Where steam gets out of the engine bay (`leaksOf`): the real openings of the bodywork as the dents have left them; and the upper side of the bent car over which it flows (`topOf`). The edges on both sides of every gap were measured on the mesh of the car at rest. Here they are bent by the formula of the picture (`moved`, `tent` and `creases` in render/wgsl/dent.wgsl and noise3.wgsl: change both) and the loose bonnet hangs as in damage/pose.ts, so a slit lies in the gap that is to be seen.
 * Bonnet on: 4 pieces of its front edge, its 2 louvres, the 2 gaps beside it, the one below the windscreen, the grille where the nose is pushed in most, 2 wheel arches. Bonnet off: the open bay instead of everything that belongs to the bonnet.
 * Runs without a graphics card and without the mesh; test/leaks.test.ts holds both against it. */
import { displace, grown, press, reach } from '../damage/field.ts';
import { hang } from '../damage/pose.ts';
import { ID, type DamageState, type Dent } from '../damage/types.ts';

export type V3 = readonly [number, number, number];
/** One opening through which the steam gets out of the engine bay: a slit from a to b, car space (X right, Y forward, Z up, origin on the ground between the axles, metres). */
export interface Leak {
  a: V3; b: V3;
  /** unit vector: which way it blows out, at right angles to a → b */
  out: V3;
  /** how wide the slit is, m, measured at right angles to a → b and to `out` */
  wide: number;
  /** share of all the steam that comes out here: while the car stands, while it drives fast (each sums up to 1 over the list) */
  stand: number; drive: number; what: string;
}

const clamp = (x: number, a: number, b: number) => x < a ? a : x > b ? b : x, sst = (a: number, b: number, x: number) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
/** Has it happened by then? t may be Infinity: at the end of all things. */
const since = (when: number, t: number) => when < Infinity && when <= t;
const minus = (a: V3, b: V3): V3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]], half = (a: V3, b: V3): V3 => [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2, (a[2] + b[2]) / 2], far = (a: V3, b: V3) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]), dot = (a: V3, b: V3) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];

// ---------------------------------------------------------------- the metal, as the graphics card bends it
const hash = (a: number, b: number, c: number) => { let x = Math.imul(a, 73856093) ^ Math.imul(b, 19349663) ^ Math.imul(c, 83492791); x = Math.imul(x ^ (x >>> 15), 2246822519); x = Math.imul(x ^ (x >>> 13), 3266489917); return ((x ^ (x >>> 16)) >>> 8) / 16777216; };
/** noise() of noise3.wgsl, −1 … 1. */
function noise(x: number, y: number, z: number): number {
  const i = Math.floor(x), j = Math.floor(y), k = Math.floor(z), f = x - i, g = y - j, h = z - k, u = f * f * (3 - 2 * f), v = g * g * (3 - 2 * g), w = h * h * (3 - 2 * h), row = (b: number, c: number) => { const p = hash(i, b, c); return p + (hash(i + 1, b, c) - p) * u; }, face = (c: number) => { const p = row(j, c); return p + (row(j + 1, c) - p) * v; }, p = face(k); return (p + (face(k + 1) - p) * w) * 2 - 1;
}
/** Metres that squeezed sheet stands out at this place: creases().h of noise3.wgsl. way = direction of the push, s = how much it is squeezed. */
function crease(x: number, y: number, z: number, across: number, way: V3, s: number): number {
  const p = (x * way[0] + y * way[1] + z * way[2]) / .19 + noise(x * 2.3 + 3.7, y * 2.9 + 3.7, z * 2.6 + 3.7) * 1.35, t = 2 * (p - Math.floor(p)) - 1, foot = Math.max(Math.abs(t) - .7, 0) / .3, fold = .044 * Math.sqrt(s) * s * (.55 + .45 * noise(x * 4.1 + 17, y * 4.1 + 17, z * 4.1 + 17)) * (1 - across * across);
  const v = .7 * noise(3.7 * (-.8 * y - .6 * z) + 5.1, 3.7 * (.8 * x + .36 * y - .48 * z) + 5.1, 3.7 * (.6 * x - .48 * y + .64 * z) + 5.1) + .4 * noise(z * 5.3 + 2.3, x * 5.3 + 2.3, y * 5.3 + 2.3); return fold * (1 - 2 * Math.sqrt(t * t + .008) + .3 * foot * foot) + .046 * s * (.8 - 2 * Math.sqrt(v * v + .0016)) + .0028 * s * noise(x * 12.7 + 9.1, y * 12.7 + 9.1, z * 12.7 + 9.1);
}
/** A place of the bodywork at rest and how far it can give way there at most (`room` in hurt.pack). */
type Spot = readonly [x: number, y: number, z: number, give: number];
/** The metal with all its dents at a time. */
export class Metal {
  private dents: { D: Dent; deep: number }[];
  constructor(S: DamageState, t: number) { this.dents = S.dents.filter(D => D.t0 <= t).map(D => ({ D, deep: D.depth * grown(D, t) })).filter(d => d.deep > 0); }
  /** How far everything is pushed here, without an end. */
  private push(x: number, y: number, z: number): [number, number, number] { const o: [number, number, number] = [0, 0, 0]; for (const { D, deep } of this.dents) { const m = press(D, deep, x, y, z) - Math.max(0, o[0] * D.nx + o[1] * D.ny + o[2] * D.nz); if (m > 0) { o[0] += D.nx * m; o[1] += D.ny * m; o[2] += D.nz * m; } } return o; }
  /** The bonnet cannot get shorter: it rises like a tent. */
  private tent(x: number, y: number): number { const d = Math.max(-this.push(x * .92, 1.9, .66)[1], 0), l = y + .05 * noise(x * 5, 1.3, 2.1); return .155 * (1 - Math.exp(-d / .13)) * clamp(Math.min((l - .80) / .5, (1.93 - l) / .62), 0, 1) * (1 - .35 * sst(.45, .66, Math.abs(x))); }
  /** Where the place is now. */
  at([x, y, z, give]: Spot, bonnet = false): V3 {
    if (!this.dents.length) return [x, y, z]; const d = this.push(x, y, z); if (!d[0] && !d[1] && !d[2]) return [x, y, bonnet ? z + this.tent(x, y) : z]; const k = (1 + (Math.hypot(d[0], d[1], d[2]) / give) ** 4) ** -.25, o: [number, number, number] = [x + d[0] * k, y + d[1] * k, z + d[2] * k + (bonnet ? this.tent(x, y) : 0)];
    let most = 0, wx = 0, wy = 0, wz = 0; for (const { D, deep } of this.dents) {
      let a = (x - D.x) * D.nx + (y - D.y) * D.ny + (z - D.z) * D.nz; const ss = D.sx * D.sx + D.sy * D.sy + D.sz * D.sz; if (ss > 1e-6) a -= clamp(((x - D.x) * D.sx + (y - D.y) * D.sy + (z - D.z) * D.sz) / ss, 0, 1) * (D.sx * D.nx + D.sy * D.ny + D.sz * D.nz);
      const T = press(D, deep, x - a * D.nx, y - a * D.ny, z - a * D.nz), R = reach(x, z, D.nx, D.ny, D.nz), s = a <= 0 ? T / .3 : T / R * sst(0, .25, 1 - a / R); most = Math.max(most, s); wx += D.nx * s; wy += D.ny * s; wz += D.nz * s;
    }
    const s = (1 - Math.exp(-3.4 * most)) * clamp(give / .04, 0, 1); if (s <= .01) return o; const l = 1 / Math.max(Math.hypot(wx, wy, wz), 1e-5), ex = x - clamp(x, -.5, .5), ey = y - clamp(y, -1.35, 1.5), ez = z - clamp(z, .42, .60), e = 1 / Math.max(Math.hypot(ex, ey, ez), .05), way: V3 = [wx * l, wy * l, wz * l], h = crease(x, y, z, e * (ex * way[0] + ey * way[1] + ez * way[2]), way, s) * e;
    return [o[0] + ex * h, o[1] + ey * h, o[2] + ez * h];
  }
}

// ---------------------------------------------------------------- the edges at rest, measured on the mesh (2 mm)
/** Line of the nose, seen from above. */
const nose = (x: number) => 1.938 - .066 * x * x - .094 * x ** 4, giveNose = (x: number) => Math.min(.51, .51 - .47 * (Math.abs(x) - .32));
/** Lower edge of the lip of the bonnet, and the upper edge of the frame round grille and head lamps on which it rests. */
const lip = (x: number): Spot => [x, nose(x), .674, giveNose(x)], frame = (x: number): Spot => [x, nose(x) - .011, .678, giveNose(x)], grille = (x: number): Spot => [x, nose(x) + .004, .606, giveNose(x)];
/** Beside the bonnet: its lower edge and the upper edge of the wing, side = −1 left, 1 right. What stands behind them (wheel, strut) lets them give way by so much, from y = .82 on every 10 cm. */
const SIDE0 = .82, GIVE_BONNET = [.24, .167, .104, .057, .030, .027, .050, .094, .156, .230, .311], GIVE_WING = [.027, .040, .072, .064, .040, .038, .059, .103, .163, .237, .315];
const beside = (side: number, i: number): [Spot, Spot] => { const d = i / 10, x = .654 - .008 * d - .010 * d * d, z = .8345 - .118 * d - .0245 * d * d; return [[side * x, SIDE0 + d, z, GIVE_BONNET[i]], [side * (x + .006), SIDE0 + d, z + .0145, GIVE_WING[i]]]; };
/** Below the windscreen: rear edge of the bonnet and front edge of the sheet with the slots behind it. */
const rear = (x: number): [Spot, Spot] => [[x, .865 - .165 * x * x, .855, .28], [x, .863 - .165 * x * x, .853, .022]];
/** The louvres in the bonnet: x from .118 to .345 on both sides, y from 1.235 to 1.371. */
const louvre = (x: number, y: number): Spot => [x, y, .985 - .1415 * y, .47 - .97 * (Math.abs(x) - .13)];
/** Between tyre and wing, behind and above the wheel (hub at y 1.23, z .325; tyre .325, edge of the wing .42 m from it). */
const arch = (side: number, angle: number): Spot => [side * .85, 1.23 - .385 * Math.cos(angle), .325 + .385 * Math.sin(angle), .04];

/** How far a gap gapes: the upper sheet stands so much higher than the lower one. Shut it still is a crack of some millimetres. */
const gape = (upper: V3, lower: V3) => Math.max(.004, upper[2] - lower[2]);

/** Share of each kind of opening when it is as wide as after a blow of 12 m/s: car stands, car drives fast. A standing car steams where the metal is pushed in and out of what lies on top; a fast one gets air pressed in through the nose, so everything leaves farther back. */
const SHARE: Record<string, readonly [number, number]> = { front: [.50, .15], grille: [.07, .02], louvre: [.17, .22], side: [.14, .24], rear: [.02, .15], arch: [.012, .07], bay: [.46, .60] };

/** The openings as they are at the time t (seconds on the tape), 8 to 12. While a dent still grows (the first .15 s after a blow) they move with it. */
export function leaksOf(S: DamageState, t: number): Leak[] {
  const M = new Metal(S, t), f = S.fate[ID.bonnet], off = since(f.gone, t), list: Leak[] = [], N = 24, X = Array.from({ length: N + 1 }, (_, i) => -.60 + 1.2 * i / N);
  /** part: which share, and how much of it. out: turned until it stands at right angles to the slit */
  const add = (what: string, a: V3, b: V3, out: V3, wide: number, part: string, stand: number, drive = stand) => { const d = minus(b, a), k = dot(out, d) / Math.max(dot(d, d), 1e-9), o: V3 = [out[0] - k * d[0], out[1] - k * d[1], out[2] - k * d[2]], l = 1 / Math.hypot(o[0], o[1], o[2]); list.push({ a, b, out: [o[0] * l, o[1] * l, o[2] * l], wide, stand: SHARE[part][0] * stand, drive: SHARE[part][1] * drive, what }); };
  /** a straight slit from a to b lies as far in front of the bent edge as behind it: it is moved by half of what the edge bows out between them */
  const shift = (a: V3, b: V3, bow: V3): [V3, V3] => [a, b].map((q): V3 => [q[0] + bow[0] / 2, q[1] + bow[1] / 2, q[2] + bow[2] / 2]) as [V3, V3];
  /** forwards, at right angles to a → b (seen from above), and so much upwards */
  const ahead = (a: V3, b: V3, up: number): V3 => { const x = a[1] - b[1], y = b[0] - a[0], l = 1 / Math.max(Math.hypot(x, y), 1e-9); return [x * l, y * l, up]; };

  // the frame over the grille shows how far the nose is pushed in, and where most
  const low = X.map(x => M.at(frame(x))), deep = X.map((x, i) => Math.max(0, frame(x)[1] - low[i][1])), most = Math.max(...deep); let n = 0, mid = 0; X.forEach((x, i) => { const w = (deep[i] / Math.max(most, .01)) ** 8; n += w; mid += x * w; }); const m = n > 0 ? clamp(mid / n, -.24, .24) : 0;

  if (!off) {
    // how the bonnet hangs when it has come loose, on a standing car after it has stopped swinging: at speed it only opens wider
    const pose = new Float64Array(16), loose = since(f.loose, t) && hang(ID.bonnet, f, f.loose + 99, { v: 0, up: 1, road: () => 0, bent: q => displace(S.dents, t, q), points: [] }, pose), sheet = (s: Spot): V3 => { const [x, y, z] = M.at(s, true); return loose ? [pose[0] * x + pose[4] * y + pose[8] * z + pose[12], pose[1] * x + pose[5] * y + pose[9] * z + pose[13], pose[2] * x + pose[6] * y + pose[10] * z + pose[14]] : [x, y, z]; };

    // front edge: four straight pieces, right under the lip and halfway down to the frame. They are cut so that each lies within 1.2 cm of the bent edge and as much steam comes out of one as of the other: short ones over the dent, long ones beside it
    const high = X.map(x => sheet(lip(x))), slit = high.map((q, i): V3 => [q[0], q[1], (q[2] + low[i][2]) / 2]), open = high.map((q, i) => gape(q, low[i])), flow = open.map((g, i) => g * (.015 + deep[i] ** 1.5)), sum = [0]; for (let i = 0; i < N; i++) sum.push(sum[i] + (flow[i] + flow[i + 1]) / 2); const all = sum[N], mean = open.reduce((s, x) => s + x, 0) / (N + 1);
    const bows = X.map((_, i) => X.map((_, j): [number, V3] => { let worst = 0, by: V3 = [0, 0, 0]; if (j > i + 1) { const a = slit[i], d = minus(slit[j], a), l = dot(d, d); for (let k = i + 1; k < j; k++) { const w = minus(slit[k], a), u = dot(w, d) / l, e: V3 = [w[0] - u * d[0], w[1] - u * d[1], w[2] - u * d[2]], h = Math.hypot(e[0], e[1], e[2]); if (h > worst) { worst = h; by = e; } } } return [worst, by]; }));
    let best = 9, cut = [0, 6, 12, 18, N]; for (let i = 2; i < N - 5; i++) for (let j = i + 2; j < N - 3; j++) for (let k = j + 2; k < N - 1; k++) { const e = Math.max(.024, bows[0][i][0], bows[i][j][0], bows[j][k][0], bows[k][N][0]) + .02 * Math.max(sum[i], sum[j] - sum[i], sum[k] - sum[j], all - sum[k]) / all; if (e < best) { best = e; cut = [0, i, j, k, N]; } }
    for (let p = 0; p < 4; p++) { const i = cut[p], j = cut[p + 1], [a, b] = shift(slit[i], slit[j], bows[i][j][1]); let g = 0; for (let k = i; k <= j; k++) g += open[k] / (j - i + 1); add('front edge of the bonnet', a, b, ahead(a, b, .7), g, 'front', clamp(mean / .045, .1, 1.4) * (sum[j] - sum[i]) / all); }

    for (const s of [-1, 1]) {
      // louvre: a hole of 22 by 13 cm with slats, open upwards and to the front
      const A = sheet(louvre(s * .135, 1.303)), B = sheet(louvre(s * .33, 1.303)), F = sheet(louvre(s * .23, 1.36)), R = sheet(louvre(s * .23, 1.245)), u = minus(B, A), v = minus(F, R), n: V3 = [s * (u[1] * v[2] - u[2] * v[1]), s * (u[2] * v[0] - u[0] * v[2]), s * (u[0] * v[1] - u[1] * v[0])], l = 1 / Math.hypot(n[0], n[1], n[2]); add('louvre in the bonnet', A, B, [n[0] * l, n[1] * l + .3, n[2] * l], .11, 'louvre', .5);
      // beside the bonnet: as far as the gap gapes; where it is all but shut the steam can only go straight up
      const P = GIVE_WING.map((_, i) => { const [x, y] = beside(s, i), e = sheet(x), w = M.at(y); return { at: half(e, w), open: gape(e, w) }; }), wide = Math.max(...P.map(x => x.open)); let i = 0, j = P.length - 1; while (i < j - 3 && P[i].open < .4 * wide) i++; while (j > i + 3 && P[j].open < .4 * wide) j--; let g = 0; for (let k = i; k <= j; k++) g += P[k].open / (j - i + 1); const c = P[(i + j) >> 1].at, e = half(P[i].at, P[j].at), k = clamp(g / .015, 0, 1), [a, b] = shift(P[i].at, P[j].at, minus(c, e)); add('gap beside the bonnet', a, b, [s * .8 * k, 0, 1 - .4 * k], g, 'side', .5 * clamp(g * (j - i) / 10 / .022, .1, 1.6));
    }
    const [l, c, r] = [-.30, 0, .30].map(x => { const [b, c] = rear(x), e = sheet(b), w = M.at(c); return { at: half(e, w), open: gape(e, [w[0], w[1], w[2] + .008]) }; }), g = (l.open + c.open + r.open) / 3; add('gap below the windscreen', l.at, r.at, [0, -.6, .8], g, 'rear', clamp(g / .012, .15, 1.5));
  } else {
    // nothing covers the bay any more: over the radiator, bent as the nose is, over the front of the engine, over its middle and in front of the bulkhead
    const row = (x0: number, x1: number, y: number, z: number, wide: number, stand: number, drive: number, what: string) => add(what, M.at([x0, y, z, .4]), M.at([x1, y, z, .4]), [0, .12, 1], wide, 'bay', stand, drive); row(-.40, m, 1.75, .66, .12, .29, .14, 'open bay, radiator'); row(m, .40, 1.75, .66, .12, .29, .14, 'open bay, radiator'); row(-.38, .38, 1.56, .715, .16, .24, .28, 'open bay, front of the engine'); row(-.40, .40, 1.32, .72, .20, .12, .26, 'open bay, engine'); row(-.45, .45, 1.00, .73, .14, .06, .18, 'open bay, bulkhead');
  }

  // the grille where it is pushed in most: there the radiator behind it is broken
  { const l = M.at(grille(m - .13)), r = M.at(grille(m + .13)), [a, b] = shift(l, r, minus(M.at(grille(m)), half(l, r))); add('grille', a, b, ahead(a, b, .12), .10, 'grille', 1); }
  for (const s of [-1, 1]) add('front wheel arch', M.at(arch(s, .50)), M.at(arch(s, 1.28)), [s * .95, -.20, .25], .07, 'arch', .5);

  let stand = 0, drive = 0; for (const l of list) { stand += l.stand; drive += l.drive; } for (const l of list) { l.stand /= stand; l.drive /= drive; } return list;
}

// ---------------------------------------------------------------- the upper side of the car
/** Grid of heights over the car: x = X0 + STEP * i (i < NX), y = Y0 + STEP * j (j < NY). */
export const TOP = { nx: 25, ny: 56, x0: -.96, y0: -2.16, step: .08 } as const;
/** Heights measured on the mesh from above, three digits each: millimetres over half a metre. Right half, the left one is the same.
 * Tail, roof, windows: a row every 8 cm from y = −1.84 to the sheet below the windscreen, in it a place every 8 cm from the middle to the side. Wing: a row every 8 cm from y = .80, from the edge of the bonnet to the side. */
const CABIN = '046046046046046045045044044046046046046433433434436438442444436432046046046046412412412413413414415416418410159044044507506502496487476462447438418330276243' +
  '639637634628619607594590566542328299293764762758752743732718710692623327298292882881877870862850837828810626325296291945945945943939936927917897626324294289' +
  '951951950948945942936928901605322293287956955955953950946941932906606320291286961960959959955951945937911605319290284965964963961959955949941914605317288282' +
  '968968967965962959953945917605316284273972971970969966962957948921605304102054974974973971969965959951923605094010010976976975974971967962953925605343343343' +
  '978978977975973969963955930605344344344980979978976974970964956914626345345345980979979976974970965956914626346346346979979978976974970964956914605347347347' +
  '973973977975973969963955930605348348348973973975973971967961953925605347347347973973972970968964958950922605346346346970969968967964960954946919605345345345' +
  '965965964962959955950941914605344344344959959958956953950944936910605343343343949948946946937933908894873605342342342869868865860852843831817803605339339339' +
  '791790787781774764752738728635335335335710709706700692682670655646602331331331627625622616608597584569551529327327327540539535529520509496480461440321321321' +
  '450448445438429418404387368359099016016363355351349347344343341349351307089049347354346345355348343342340351291072042';
const WING = '351351305089048342342326313302332332315310309322322305299298312311294289287301300283278277290289272267266277277261256255265264250245244253251240235233240239229222215228226217082215216214064082215202200080082215192162080082215';
/** How far the bonnet can give way, steps of 1.5 cm: 14 rows from the windscreen to its lip, 9 places from the middle to the side. */
const GIVE_TOP = 'jjjjjjiihllllljgfepooolgdbasssokfb87wwupkfa64yyuokfa63yxsnje953yxsnid964yxtokfb85yyuqlheb8yywsolhfcyyyvsoligyyyyvsqnlyyyyywtrp';
/** Height of the bonnet at rest. */
const bonnetZ = (x: number, y: number) => 0.9160 - 0.0279 * y - 0.0501 * y * y + 0.0036 * y ** 3 - x * x * (0.0154 + 0.0714 * y - 0.0260 * y * y) + 0.0613 * x ** 4;

/** A piece of the skin as a net of places at rest, row by row. */
interface Net { cols: number; rows: number; spots: Spot[] }
const net = (cols: number, rows: number, at: (c: number, r: number) => Spot): Net => ({ cols, rows, spots: Array.from({ length: cols * rows }, (_, k) => at(k % cols, Math.floor(k / cols))) });
const mm = (s: string, k: number) => .5 + Number(s.slice(3 * k, 3 * k + 3)) / 1000, giveWing = (y: number) => { const k = clamp((y - SIDE0) * 10, 0, 10), i = Math.min(Math.floor(k), 9); return GIVE_WING[i] + (GIVE_WING[i + 1] - GIVE_WING[i]) * (k - i); };
/** Front end of the upper side of the bumper, every 8 cm from the middle to the side. */
const BUMPER = [2.012, 2.012, 2.011, 2.006, 2.002, 1.996, 1.991, 1.981, 1.966, 1.946, 1.916, 1.785];
const NETS = {
  cabin: net(25, 35, (c, r) => { const i = Math.abs(c - 12), y0 = -1.84 + .08 * r, side = y0 < -1.8 ? .80 : y0 < -1.72 ? .83 : y0 < -1.64 ? .89 : y0 < -.76 ? .905 : y0 < -.68 ? .845 : y0 < .68 ? .795 : y0 < .76 ? .84 : .905, x = Math.min(.08 * i, side), y = r === 34 ? Math.max(.80, .863 - .165 * x * x) : Math.max(y0, -1.83 + .135 * (x / .9) ** 6); return [Math.sign(c - 12) * x, y, mm(CABIN, r * 13 + i), i < 9 ? .3 + .07 * sst(1.45, 1.7, -y) : y > .68 ? giveWing(y) : .05 + .21 * sst(.1, .5, Math.abs(y + 1.23))]; }),
  // their first column reaches under the bonnet, so that no crack without a height stays open between them when both are bent
  wings: [-1, 1].map(s => net(6, 15, (c, r) => { const i = Math.max(c - 1, 0), y0 = .80 + .08 * r, d = Math.min(y0, 1.86) - SIDE0, y = Math.min(y0, [1.89, 1.885, 1.765, 1.68, 1.61][i]); return [s * [.660 - .008 * d - .010 * d * d - (c ? 0 : .05), .72, .80, .88, .905][i], y, mm(WING, r * 5 + i) - (c ? 0 : .03), giveWing(y)]; })),
  bonnet: net(17, 14, (c, r) => { const i = Math.abs(c - 8); let x = .65 * i / 8, y = 1; for (let k = 0; k < 3; k++) { y = .865 - .165 * x * x; y += (nose(x) - y) * r / 13; const d = y - SIDE0; x = (.654 - .008 * d - .010 * d * d) * i / 8; } return [Math.sign(c - 8) * x, y, bonnetZ(x, y) - (r === 13 ? .01 : 0), .015 * parseInt(GIVE_TOP[r * 9 + i], 36)]; }),
  // without the bonnet: the engine, the wheel houses on both sides of it, in front the panel over the radiator, the frame of the grille and the grille
  bay: net(17, 13, (c, r) => { const x = (c - 8) * .0805, y = r < 10 ? .87 + .099 * r : nose(x) - [.045, .011, -.004][r - 10], engine = y < 1.6 ? .70 : .70 - .05 * sst(1.6, 1.72, y); return [x, y, r < 10 ? Math.abs(x) > .44 ? Math.max(.64, .79 - 1.05 * (y - 1.22) ** 2) : engine : [.658, .678, .60][r - 10], Math.abs(x) > .44 ? Math.max(.05, giveWing(y)) : .4]; }),
  // in front of the grille: the upper side of the bumper, without it the beam behind it. Both reach back under the bonnet
  bumper: net(23, 3, (c, r) => { const i = Math.abs(c - 11), x = (c - 11) * .08; return [x, r < 2 ? nose(x) - (r ? .06 : .2) : BUMPER[i], .538, giveNose(x)]; }),
  beam: net(15, 3, (c, r) => { const x = (c - 7) * .08; return [x, r < 2 ? nose(x) - (r ? .06 : .2) : 1.953 - .09 * x * x, .526, giveNose(x)]; }),
};
/** Bends a net and lays it into the grid: where several sheets lie over each other the highest one counts. */
function lay(o: Float32Array, M: Metal, { cols, rows, spots }: Net, bonnet = false) {
  const { nx, ny, x0, y0, step } = TOP, P = spots.map(s => { const [x, y, z] = M.at(s, bonnet); return [(x - x0) / step, (y - y0) / step, z] as const; }), near = 1e-3;
  const fill = (a: V3, b: V3, c: V3) => {
    const ux = b[0] - a[0], uy = b[1] - a[1], vx = c[0] - a[0], vy = c[1] - a[1], area = ux * vy - uy * vx; if (Math.abs(area) < 1e-6) return; const i0 = Math.max(0, Math.ceil(Math.min(a[0], b[0], c[0]) - near)), i1 = Math.min(nx - 1, Math.floor(Math.max(a[0], b[0], c[0]) + near)), j0 = Math.max(0, Math.ceil(Math.min(a[1], b[1], c[1]) - near)), j1 = Math.min(ny - 1, Math.floor(Math.max(a[1], b[1], c[1]) + near));
    for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) { const px = i - a[0], py = j - a[1], u = (px * vy - py * vx) / area, v = (ux * py - uy * px) / area; if (u < -near || v < -near || u + v > 1 + near) continue; const z = a[2] + u * (b[2] - a[2]) + v * (c[2] - a[2]), k = j * nx + i; if (z > o[k]) o[k] = z; }
  };
  for (let r = 0; r + 1 < rows; r++) for (let c = 0; c + 1 < cols; c++) { const k = r * cols + c; fill(P[k], P[k + 1], P[k + cols + 1]); fill(P[k], P[k + cols + 1], P[k + cols]); }
}
/** Height above the ground (car space z, m) of the highest sheet, glass or grille at every place of the grid, with the dents, the hump of the bonnet, its bent-back front edge: o[j * nx + i]. 0 where there is nothing (beside, in front of and behind the car). Mirrors, roof scoop, rear wing, aerials and the lamps in front of the grille are left out: they would be walls. A loose bonnet counts as closed; where it is gone there is the top of the engine, a little below the slits of `leaksOf`. */
export function topOf(S: DamageState, t: number, o: Float32Array = new Float32Array(TOP.nx * TOP.ny)): Float32Array {
  const M = new Metal(S, t), gone = (k: number) => since(S.fate[k].gone, t); o.fill(0); lay(o, M, NETS.cabin); for (const w of NETS.wings) lay(o, M, w); if (gone(ID.bonnet)) lay(o, M, NETS.bay); else lay(o, M, NETS.bonnet, true); lay(o, M, gone(ID.bumperF) ? NETS.beam : NETS.bumper); return o;
}
