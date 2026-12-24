/** Two cars that touch each other. The computer of each player decides only about the car of its own player and holds a copy of the other one (game/rival.ts), so a contact is worked out for one car against a body that is only looked at. The other computer does the same the
 * other way round, and when both see the same, both find the same push.
 *
 * Seen from above a car is a rectangle with round corners, the one that also meets the trees (collide.ts). Two of them touch at up to twelve points. The pushes at all of them are found together, with the masses of both cars, so a nose that hits a door flat stops flat.
 * As everywhere else a contact takes away speed at once, rubs, and what is left of an overlap is pushed out bit by bit: it never adds energy. */
import { newTouch } from '../damage/types.ts';
import type { Car } from './car.ts';
import { CAR, DT } from './params.ts';
import { hypot } from './num.ts';

/** Instead of an index in track.solids: the other car. The damage gets one number per quarter of the car, OTHER … OTHER + 3, so that two places that touch at the same time keep apart. */
export const OTHER = 2e6;
/** What a contact needs to know of a car: centre of mass and its velocity in the world, turning in car space, axes (right, forward, up). `Car` fits. gentle: nobody has driven it to where it is, so it does not hit (SOFT). */
export interface Body { readonly pos: Float64Array; readonly vel: Float64Array; readonly rot: Float64Array; readonly R: Float64Array; gentle?: boolean }
export const newBody = (): Body => ({ pos: new Float64Array(3), vel: new Float64Array(3), rot: new Float64Array(3), R: new Float64Array(9) });
export function copyBody(a: Body, o: Body) { o.pos.set(a.pos); o.vel.set(a.vel); o.rot.set(a.rot); o.R.set(a.R); }

/** Radius of the corners, as in collide.ts; metal thrown back and rubbing on metal; the crumpled metal passes the push on nearer to the centre of mass, so it turns a car less than the bare numbers say (`arm`).
 * `out` = share of an overlap that is taken back per step and the most of it in metres, for both cars together; `tall` = difference in height from which on one car flies over the other; deeper than `whole` every place pushes the same way, because the single corners would push against each other there. */
const ROUND = .42, HIT = { bounce: .14, rub: .28, arm: .72, out: .16, most: .010, tall: 1.05, whole: .3 };
/** Two cars that stand in each other although neither has hit the other one: the line was late. They are moved out of each other at this speed, m/s for both together, and what speed they still have into each other goes away no faster than with a brake, m/s². No blow, no rubbing, no dent. */
const SOFT = { out: 2, slow: 9 };
const HX = CAR.halfW - ROUND, Y0 = CAR.tail + ROUND - CAR.cgY, Y1 = CAR.nose - ROUND - CAR.cgY, MASS = CAR.bodyMass + 4 * CAR.cornerMass, iM = 1 / MASS, I0 = 1 / CAR.Ipitch, I1 = 1 / CAR.Iroll, I2 = 1 / CAR.Iyaw;
/** corners and the middle of the long sides, from the centre of mass */
const POINTS = [-HX, Y1, HX, Y1, -HX, Y0, HX, Y0, -HX, (Y0 + Y1) / 2, HX, (Y0 + Y1) / 2], MOST = POINTS.length, FAR = 2 * hypot(CAR.halfW, CAR.nose - CAR.cgY);
const clamp = (x: number, a: number, b: number) => x < a ? a : x > b ? b : x, F = () => new Float64Array(MOST);

// the contacts that were found last: place in the world, direction from the other car into this one, depth; does one car stand in the middle of the other?
const X = F(), Y = F(), NX = F(), NY = F(), DEEP = F(); let found = 0, inside = false;
/** The points of a against the outline of b; sign = 1: a is this car. */
function corners(a: Body, b: Body, sign: number) {
  const A = a.R, B = b.R, la = 1 / Math.max(hypot(A[3], A[4]), 1e-3), lb = 1 / Math.max(hypot(B[3], B[4]), 1e-3), ax = A[3] * la, ay = A[4] * la, bx = B[3] * lb, by = B[4] * lb, dx = a.pos[0] - b.pos[0], dy = a.pos[1] - b.pos[1];
  for (let k = 0; k < MOST; k += 2) {
    const u = POINTS[k], v = POINTS[k + 1], wx = dx + ay * u + ax * v, wy = dy - ax * u + ay * v, x = wx * by - wy * bx, y = wx * bx + wy * by, qx = clamp(x, -HX, HX), qy = clamp(y, Y0, Y1); let ex = x - qx, ey = y - qy, deep: number; const e = Math.sqrt(ex * ex + ey * ey);
    if (e > 1e-6) { deep = 2 * ROUND - e; if (deep <= 0) continue; ex /= e; ey /= e; } else { inside = true; const p = HX - Math.abs(x), q = Math.min(y - Y0, Y1 - y); if (p < q) { ex = x < 0 ? -1 : 1; ey = 0; deep = p + 2 * ROUND; } else { ex = 0; ey = y - Y0 < Y1 - y ? -1 : 1; deep = q + 2 * ROUND; } }
    const mx = (x + qx) / 2, my = (y + qy) / 2, i = found++; X[i] = b.pos[0] + by * mx + bx * my; Y[i] = b.pos[1] - bx * mx + by * my; NX[i] = sign * (by * ex + bx * ey); NY[i] = sign * (-bx * ex + by * ey); DEEP[i] = deep;
  }
}
/** Looks where two cars touch; returns the number of places. */
function look(a: Body, b: Body): number {
  found = 0; inside = false; const dx = a.pos[0] - b.pos[0], dy = a.pos[1] - b.pos[1]; if (dx * dx + dy * dy > FAR * FAR || Math.abs(a.pos[2] - b.pos[2]) > HIT.tall) return 0; corners(a, b, 1); corners(b, a, -1); for (let i = 0; i < found && !inside; i++) inside = DEEP[i] > HIT.whole; if (inside) apart(a.R, b.R, dx, dy); return found;
}
/** One car was put into the other: every place pushes the same way, the shortest one out. */
function apart(A: Float64Array, B: Float64Array, dx: number, dy: number) {
  const HY = (Y1 - Y0) / 2; let best = 1e9, nx = 1, ny = 0; for (const R of [A, B]) { const l = 1 / Math.max(hypot(R[3], R[4]), 1e-3), fx = R[3] * l, fy = R[4] * l; for (const [ux, uy] of [[fy, -fx], [fx, fy]]) {
    let far = -Math.abs(dx * ux + dy * uy); for (const Q of [A, B]) { const m = 1 / Math.max(hypot(Q[3], Q[4]), 1e-3), gx = Q[3] * m, gy = Q[4] * m; far += HX * Math.abs(gy * ux - gx * uy) + HY * Math.abs(gx * ux + gy * uy); } if (far < best - 1e-6) { best = far; const g = dx * ux + dy * uy < 0 ? -1 : 1; nx = ux * g; ny = uy * g; }
  } } for (let i = 0; i < found; i++) { NX[i] = nx; NY[i] = ny; DEEP[i] = best + 2 * ROUND; }
}
/** How deep they stand in each other, m; cars that lean on each other are some millimetres deep. */
export function depth(a: Body, b: Body): number { const n = look(a, b); let most = 0; for (let i = 0; i < n; i++) most = Math.max(most, DEEP[i]); return most; }
export const overlap = (a: Body, b: Body): boolean => depth(a, b) > .03;
/** For the picture: how far b has to move so that it stands in a no deeper than `rest`, m. some: two cars that drive through each other on purpose are left alone. */
export function clear(a: Body, b: Body, rest: number, some: boolean, out: number[]): number[] {
  const n = look(a, b); let most = rest, k = -1; for (let i = 0; i < n; i++) if (DEEP[i] > most) { most = DEEP[i]; k = i; } out[0] = out[1] = 0; if (k < 0) return out;
  const t = some ? clamp((most - .5) / .4, 0, 1) : 0, m = (most - rest) * (1 - t * t * (3 - 2 * t)); out[0] = -NX[k] * m; out[1] = -NY[k] * m; return out;
}

// the two cars while the pushes are worked out: speed (x, y), turning in car space; per contact and car the lever about the three axes for the push and for the rubbing, the pushes
const v = new Float64Array(4), w = new Float64Array(6), LN = new Float64Array(6 * MOST), LT = new Float64Array(6 * MOST), KN = F(), KT = F(), GOAL = F(), JN = F(), JT = F();
/** r × (nx, ny, 0) in the axes of the car. */
function lever(o: Float64Array, at: number, R: Float64Array, rx: number, ry: number, rz: number, nx: number, ny: number) { const a = -rz * ny, b = rz * nx, c = rx * ny - ry * nx; o[at] = R[0] * a + R[1] * b + R[2] * c; o[at + 1] = R[3] * a + R[4] * b + R[5] * c; o[at + 2] = R[6] * a + R[7] * b + R[8] * c; }
const speedOf = (L: Float64Array, i: number, nx: number, ny: number) => (v[0] - v[2]) * nx + (v[1] - v[3]) * ny + w[0] * L[i] + w[1] * L[i + 1] + w[2] * L[i + 2] - w[3] * L[i + 3] - w[4] * L[i + 4] - w[5] * L[i + 5];
const softness = (L: Float64Array, i: number) => 1 / (2 * iM + L[i] * L[i] * I0 + L[i + 1] * L[i + 1] * I1 + L[i + 2] * L[i + 2] * I2 + L[i + 3] * L[i + 3] * I0 + L[i + 4] * L[i + 4] * I1 + L[i + 5] * L[i + 5] * I2);
function push(L: Float64Array, i: number, nx: number, ny: number, j: number) { const m = j * iM; v[0] += nx * m; v[1] += ny * m; v[2] -= nx * m; v[3] -= ny * m; w[0] += L[i] * I0 * j; w[1] += L[i + 1] * I1 * j; w[2] += L[i + 2] * I2 * j; w[3] -= L[i + 3] * I0 * j; w[4] -= L[i + 4] * I1 * j; w[5] -= L[i + 5] * I2 * j; }

const told = newTouch(), quarter = new Float64Array(4 * 7);
/** One step of the contact between the car c and the other body, for c alone. */
export function meet(c: Car, o: Body) {
  const n = look(c, o); if (!n) return; const pos = c.pos, R = c.R, q = o.pos, Q = o.R, h = clamp((q[2] - pos[2]) / 2, -.25, .25); v[0] = c.vel[0]; v[1] = c.vel[1]; v[2] = o.vel[0]; v[3] = o.vel[1]; w.set(c.rot, 0); w.set(o.rot, 3);
  for (let i = 0; i < n; i++) {
    const nx = NX[i], ny = NY[i], rx = (X[i] - pos[0]) * HIT.arm, ry = (Y[i] - pos[1]) * HIT.arm, sx = (X[i] - q[0]) * HIT.arm, sy = (Y[i] - q[1]) * HIT.arm, a = 6 * i; lever(LN, a, R, rx, ry, h, nx, ny); lever(LN, a + 3, Q, sx, sy, -h, nx, ny); lever(LT, a, R, rx, ry, h, -ny, nx); lever(LT, a + 3, Q, sx, sy, -h, -ny, nx);
    KN[i] = softness(LN, a); KT[i] = softness(LT, a); JN[i] = JT[i] = 0; const vn = speedOf(LN, a, nx, ny); GOAL[i] = vn < -1 && !o.gentle ? -vn * HIT.bounce : 0;
  }
  for (let k = 0; k < 10; k++) for (let i = 0; i < n; i++) {
    const nx = NX[i], ny = NY[i], a = 6 * i; let old = JN[i], j = Math.max(0, old + (GOAL[i] - speedOf(LN, a, nx, ny)) * KN[i]); JN[i] = j; push(LN, a, nx, ny, j - old);
    if (o.gentle) continue; const most = HIT.rub * j; old = JT[i]; j = clamp(old - speedOf(LT, a, -ny, nx) * KT[i], -most, most); JT[i] = j; push(LT, a, -ny, nx, j - old);
  }
  // ---- where it touches, one place per quarter of the car: push, place, direction, depth
  let deep = 0, ox = 0, oy = 0, all = 0; quarter.fill(0);
  for (let i = 0; i < n; i++) {
    const g = DEEP[i], j = JN[i]; deep = Math.max(deep, g); ox += NX[i] * g; oy += NY[i] * g; if (j <= 0) continue; const rx = X[i] - pos[0], ry = Y[i] - pos[1], k = 7 * ((rx * R[0] + ry * R[1] > 0 ? 1 : 0) + (rx * R[3] + ry * R[4] > 0 ? 2 : 0));
    all += j; quarter[k] += j; quarter[k + 1] += rx * j; quarter[k + 2] += ry * j; quarter[k + 3] += NX[i] * j; quarter[k + 4] += NY[i] * j; quarter[k + 5] += g * j;
  }
  if (o.gentle) { const x = v[0] - c.vel[0], y = v[1] - c.vel[1], k = Math.min(1, SOFT.slow * DT / Math.max(hypot(x, y), 1e-9)); c.vel[0] += x * k; c.vel[1] += y * k; for (let i = 0; i < 3; i++) c.rot[i] += (w[i] - c.rot[i]) * k; }
  else if (all > 0) {
    const dx = v[0] - c.vel[0], dy = v[1] - c.vel[1], took = hypot(dx, dy), f = c.body.onTouch, t = told, turn = R[2] * c.rot[0] + R[5] * c.rot[1] + R[8] * c.rot[2], other = Q[2] * o.rot[0] + Q[5] * o.rot[1] + Q[8] * o.rot[2]; let slide = 0, side = 0;
    for (let k = 0; k < 28; k += 7) {
      const j = quarter[k]; if (j <= 0) continue; const l = 1 / Math.max(hypot(quarter[k + 3], quarter[k + 4]), 1e-9), nx = quarter[k + 3] * l, ny = quarter[k + 4] * l, half = quarter[k + 5] / j / 2, rx = quarter[k + 1] / j, ry = quarter[k + 2] / j, sx = rx + pos[0] - q[0], sy = ry + pos[1] - q[1];
      // how fast this car slides along the other one there
      let ux = c.vel[0] - turn * ry - o.vel[0] + other * sy, uy = c.vel[1] + turn * rx - o.vel[1] - other * sx; const un = ux * nx + uy * ny; ux -= un * nx; uy -= un * ny; slide = Math.max(slide, hypot(ux, uy)); const px = rx - nx * half, py = ry - ny * half, x = px * R[0] + py * R[1]; side += x * j / all;
      if (!f) continue; t.solid = OTHER + k / 7; t.r = .5; t.x = x; t.y = px * R[3] + py * R[4] + c.p.cgY; t.z = .5 + h; t.top = clamp(1 + 2 * h, .5, 1.7); t.nx = nx * R[0] + ny * R[1]; t.ny = nx * R[3] + ny * R[4]; t.nz = nx * R[6] + ny * R[7]; t.ux = R[2]; t.uy = R[5]; t.uz = R[8]; t.dv = j * iM; t.sx = ux * R[0] + uy * R[1]; t.sy = ux * R[3] + uy * R[4]; t.sz = ux * R[6] + uy * R[7]; f(t);
    }
    side = clamp(side / .8, -1, 1); if (took > c.hit) { c.hit = took; c.hitSolid = OTHER; c.hitSide = side; } if (slide > c.scrape) { c.scrape = slide; c.scrapeSolid = OTHER; if (took <= .6) c.hitSide = side; }
    c.vel[0] = v[0]; c.vel[1] = v[1]; for (let k = 0; k < 3; k++) { c.rot[k] = w[k]; c.jolt[k] += dx * R[3 * k] + dy * R[3 * k + 1]; }
  }
  // ---- out of each other, each car by its half
  const l = hypot(ox, oy); if (l > 1e-9) { const m = Math.min(deep * HIT.out, o.gentle ? SOFT.out * DT : HIT.most) / 2 / l; pos[0] += ox * m; pos[1] += oy * m; }
}
