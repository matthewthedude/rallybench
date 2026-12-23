/** The stage has two ends, the world has none: behind the start and behind the finish it goes on as its own mirror image. The mirrors are upright planes across the road, at s = 0 and at s = LENGTH.
 *
 *  A reflection keeps every height, every distance and the side of the road: the place (s, d) with s < 0 is the image of (-s, d), the place with s > LENGTH the image of (2 LENGTH - s, d).
 *  So everything that is known about the stage (ground, water, light, sun, fog) is known behind its ends too: look it up at the folded place. The same functions for shaders: src/render/wgsl/ends.wgsl.
 *  Nothing of the stage reaches over the planes. At both of them the road is level and straight, so there is no edge to be seen. */
import { STAGE } from '../stages/index.ts';

/** The same for all stages. */
export const LENGTH = 1604;
/** metres of world behind each end */
export const REACH = 300;
export type End = 0 | 1 | 2;
interface Plane { x: number; y: number; /** unit vector that points away from the stage */ tx: number; ty: number }
export type Planes = readonly [null, Plane, Plane];
/** The start is the origin of every stage, the finish is somewhere else on each. */
export const planesOf = (finish: Plane): Planes => [null, { x: 0, y: 0, tx: 0, ty: -1 }, finish];
/** [1] behind the start, [2] behind the finish of the stage that this page shows. A server drives on all of them, there every Track has its own. */
export const PLANES = planesOf(STAGE.finish);

/** Distance along the stage of the original of s. */
export const foldS = (s: number) => (s < 0 ? -s : s > LENGTH ? 2 * LENGTH - s : s);
/** On which side of the stage a place of the world lies: 0 = beside the stage itself, 1 = behind the start, 2 = behind the finish. */
export const endAt = (x: number, y: number, at = PLANES): End => (y < 0 ? 1 : (x - at[2].x) * at[2].tx + (y - at[2].y) * at[2].ty > 0 ? 2 : 0);
/** Image of a place, or original of an image (that is the same). */
export function reflect<T extends { x: number; y: number }>(end: End, p: T, at = PLANES): T {
  const q = at[end]; if (q) { const e = 2 * ((p.x - q.x) * q.tx + (p.y - q.y) * q.ty); p.x -= e * q.tx; p.y -= e * q.ty; } return p;
}
/** The same for directions and normals. */
export function reflectDir<T extends { x: number; y: number }>(end: End, n: T, at = PLANES): T { const q = at[end]; if (q) { const e = 2 * (n.x * q.tx + n.y * q.ty); n.x -= e * q.tx; n.y -= e * q.ty; } return n; }
/** The same for a heading (0 = +Y, clockwise): the image of a road that is driven on in the same sense. */
export const reflectHeading = (end: End, h: number, headingAtEnd: number) => (end ? 2 * headingAtEnd - h : h);
