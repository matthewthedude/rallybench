/** Small drawings as SVG text: signs of the stage, arrows of the pace notes, the two cars of a race. All of them are made of straight lines and arcs, like the letters. */
import { markup } from './dom';

/** Boards beside a rally stage: start = flag, finish = chequered flag, white on red. Size 40 × 40, centre at 0, 0. */
const board = (inner: string) => `<rect class="board" x="-20" y="-20" width="40" height="40" rx="4"/>${inner}`;
const pole = '<path class="ink" d="M-10.5 -12.5V13"/>';
export const START_BOARD = board(`${pole}<path class="white" d="M-9 -12H11V2H-9Z"/>`);
export const FINISH_BOARD = board(`${pole}<path class="white" d="M-9 -12h20v14h-20Z"/><path class="black" d="M-9 -12h5v4.67h-5Z M1 -12h5v4.67h-5Z M-4 -7.33h5v4.67h-5Z M6 -7.33h5v4.67h-5Z M-9 -2.67h5v4.67h-5Z M1 -2.67h5v4.67h-5Z"/>`);

/** Direction arrow of a pace note, drawn for a right-hand corner in a box of 100 × 100: the road comes from below and bends the more, the lower the grade. 0 = the road lifts the car: arrow above a hump. */
export function bend(grade: number): string {
  if (grade <= 0) return '<path class="way" d="M50 57V38"/><path class="tip" d="M50 4L74 38H26Z"/><path class="way" d="M8 92Q50 54 92 92"/>';
  if (grade === 1) return '<path class="way" d="M26 94V46A21 21 0 0 1 68 46V56"/><path class="tip" d="M68 90L92 54H44Z"/>';
  // enters straight, then an arc of `a` degrees, then a straight end with the point
  const a = [0, 0, 104, 78, 56, 37, 21][Math.min(6, grade)] * Math.PI / 180, r = 26, x0 = [0, 0, 28, 28, 32, 38, 42][Math.min(6, grade)], y0 = [0, 0, 48, 54, 58, 62, 64][Math.min(6, grade)], sin = Math.sin(a), cos = Math.cos(a), x1 = x0 + r * (1 - cos), y1 = y0 - r * sin, L = [0, 0, 10, 10, 14, 16, 18][Math.min(6, grade)];
  const px = x1 + sin * L, py = y1 - cos * L, tip = (u: number, v: number) => (px + sin * u + cos * v).toFixed(1) + ' ' + (py - cos * u + sin * v).toFixed(1);
  return `<path class="way" d="M${x0} 94V${y0}A${r} ${r} 0 0 1 ${x1.toFixed(1)} ${y1.toFixed(1)}L${px.toFixed(1)} ${py.toFixed(1)}"/><path class="tip" d="M${tip(33, 0)}L${tip(-1, 24)}L${tip(-1, -24)}Z"/>`;
}

/** A rally car from above, it drives to the right, middle at 0, 0: body with mirrors, and its windows: front, back, both sides. */
const CAR = 'M-27 -9A4 4 0 0 1 -23 -13H4L5 -16.500H9L10 -13H20A7 7 0 0 1 26 -8.500L27.500 0L26 8.500A7 7 0 0 1 20 13H10L9 16.500H5L4 13H-23A4 4 0 0 1 -27 9Z', GLASS = 'M3.500 -9.500L11.500 -7.500A24 24 0 0 1 11.500 7.500L3.500 9.500A40 40 0 0 0 3.500 -9.500Z M-22.500 -9L-17.500 -7V7L-22.500 9Z M-15 -11H1L-1 -8.700H-13Z M-15 11H1L-1 8.700H-13Z';
/** Two cars that hit each other, or two that drive through each other like ghosts. */
export function contactSign(on: boolean): SVGSVGElement {
  const car = (x: number, y: number, a: number) => `<g transform="translate(${x} ${y}) rotate(${a})">${on ? `<path class="hard" d="${CAR}${GLASS}"/>` : `<path class="ghost" d="${CAR}"/><path class="pane" d="${GLASS}"/>`}</g>`;
  return markup(`<svg viewBox="0 0 100 66">${on ? car(31, 48, -9) + car(35, 16, 9) + '<path class="burst" d="M70 33H88M67 23L80 11.500M67 43L80 54.500"/>' : car(35, 23, 0) + car(62, 41, 0)}</svg>`);
}
