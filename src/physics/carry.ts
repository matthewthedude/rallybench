/** The inner state of car, engine and driver as a row of numbers, so that another computer can go on with the same car (game/rival.ts). */

/** Numbers, switches and rows of numbers `keys` of an object: written to a from place o on, or (read) taken over from there. Returns the place behind them. */
export function carry(it: object, keys: readonly string[], a: Float32Array, o: number, read: boolean): number {
  const q = it as Record<string, any>;
  for (const k of keys) {
    const x = q[k]; if (typeof x === 'object') { if (read) for (let i = 0; i < x.length; i++) x[i] = a[o + i]; else a.set(x, o); o += x.length; continue; }
    if (read) q[k] = typeof x === 'boolean' ? a[o] > .5 : a[o]; else a[o] = +x; o++;
  }
  return o;
}
