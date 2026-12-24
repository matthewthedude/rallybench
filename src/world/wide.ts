/** The stage of the online races: the same stage with a road that is wide enough for two cars. Nothing is downloaded for it. When the page of a race loads, everything that stands or lies beside the centre line moves away from it (src/render/wide.ts, WideTrack in track.ts):
 *  the tarmac gets MORE metres wider on each side and is stretched for it, verge and ditch move outwards as they are, the wood behind them makes room, and from END metres on nothing has moved.
 *  What was baked for the stage (light, water, height) is looked up at the old place: narrow(). The stage of the solo runs and of the world table knows nothing of this file. */

/** Metres that each side of the road wins; up to EDGE metres the tarmac is stretched, from there to VERGE everything keeps its shape, between VERGE and END the wood is pressed together. */
export const MORE = 1.1, EDGE = 2.3, VERGE = 3.7, END = 14;

/** Is this the page of an online race (?race=…)? Decided once by the address: track, meshes and shaders are made for it while the page loads. */
export const WIDE = typeof location === 'object' && /[?&]race(=|&|$)/.test(location.search ?? '');

/** Where the place d metres to the right of the centre line has gone. */
export function widen(d: number): number {
  const a = d < 0 ? -d : d; if (a >= END) return d; const w = a < EDGE ? a * ((EDGE + MORE) / EDGE) : a < VERGE ? a + MORE : END - (END - a) * ((END - VERGE - MORE) / (END - VERGE)); return d < 0 ? -w : w;
}
/** Where a place of the wide stage came from. */
export function narrow(d: number): number {
  const a = d < 0 ? -d : d; if (a >= END) return d; const w = a < EDGE + MORE ? a * (EDGE / (EDGE + MORE)) : a < VERGE + MORE ? a - MORE : END - (END - a) * ((END - VERGE) / (END - VERGE - MORE)); return d < 0 ? -w : w;
}
/** The place for everything that was baked: light on the ground, light around a thing. */
export const baked: (d: number) => number = WIDE ? narrow : d => d;
/** The same for shaders: baked_d(d). */
export const WIDE_CODE = WIDE ? `fn baked_d(d: f32) -> f32 {
  let a = abs(d); var w = a; if (a < ${EDGE + MORE}) { w = a * ${EDGE / (EDGE + MORE)}; } else if (a < ${VERGE + MORE}) { w = a - ${MORE}; } else if (a < ${END}.0) { w = ${END} - (${END} - a) * ${(END - VERGE) / (END - VERGE - MORE)}; } return select(w, -w, d < 0);
}` : 'fn baked_d(d: f32) -> f32 { return d; }';
