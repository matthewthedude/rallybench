/** Special stage 7, the stage of the film: a wet road through an autumn wood. */
import type { StageInfo } from './index.ts';

export const trollvei: StageInfo = {
  id: 'trollvei', name: 'Trollvei', number: 7, line: 'Special stage 7, wet tarmac', sign: ['Trollvei', '84'], road: 'Wet tarmac', folder: 'stage', own: null, extra: [],
  finish: { x: -777.021627, y: 907.321729, tx: -.9495666026, ty: -.3135654114 },
  /** The film: closed clouds and rain; a first hole in the clouds behind the dark wood (hero shot), a second one, lower and warmer, over the open land at the end, where the rain has stopped. */
  weather: {
    sun: [[395, 0], [471, .75], [540, 1], [600, 1], [670, 0], [1085, 0], [1175, 1], [1604, 1]],
    rain: [[0, .80], [60, .92], [230, .86], [300, .62], [420, .70], [470, .60], [560, .34], [690, .45], [760, .85], [1040, .80], [1130, .42], [1200, .14], [1255, 0], [1604, 0]],
    fog: [[0, 1], [300, 1.1], [360, 1.35], [420, 1.25], [500, 1], [1604, 1]],
    sky: [[0, 1], [1604, 1]], change: 850, hazeFrom: 520, hazeTo: 1172,
    suns: [{ azimuth: -41, elevation: 9, light: [3.4, 3.4 * .72, 3.4 * .44], haze: .8 }, { azimuth: -76.5, elevation: 6.9, light: [3.6, 3.6 * .67, 3.6 * .37], haze: .45 }],                                                                      // cockpit shot, last shot
  },
  /** Most places are those of the film (ext_a.py, ext_b.py). */
  shots: [
    { name: 'start', kind: 'stand', from: -99, to: 46, s: 3.4, d: 3.0, h: .62, fov: 24, fov2: 54, near: 9 },
    { name: 'chase', kind: 'ride', from: 46, to: 122, lead: -7.6, x: -.5, z: .95, fov: 46 },
    { name: 'bend', kind: 'stand', from: 122, to: 214, s: 190, d: -3.4, h: 1.2, fov: 22, fov2: 44, near: 12 },
    { name: 'cabin', kind: 'cockpit', from: 214, to: 300, fov: 66 },
    { name: 'front', kind: 'ride', from: 300, to: 395, lead: 12.6, lead2: 9, x: 1.4, y: -1.6, z: .46, fov: 30, aim: [0, 1.6, .74] },
    { name: 'rear', kind: 'ride', from: 395, to: 452, lead: -8.2, lead2: -7.3, x: .6, y: 2, z: .66, fov: 42, aim: [.1, -1.5, .8] },
    { name: 'left three', kind: 'stand', from: 452, to: 535, s: 497, d: 3.5, h: 1.15, fov: 26, fov2: 50, near: 10 },
    { name: 'side', kind: 'track', from: 535, to: 632, lead: 1.8, lead2: -1.2, d: 4.9, h: .68, fov: 50, aim: [.5, .4, .62] },
    { name: 'wheel', kind: 'clamp', from: 632, to: 690, x: 1.66, y: .02, z: .56, fov: 62, aim: [.86, 1.34, .33] },
    { name: 'right four', kind: 'stand', from: 690, to: 782, s: 741, d: -3.6, h: 1.6, fov: 24, fov2: 46, near: 12 },
    { name: 'hairpin', kind: 'stand', from: 782, to: 868, s: 843, d: 9, h: 1.55, fov: 29, fov2: 40, near: 9 },
    { name: 'drone', kind: 'drone', from: 868, to: 1035, lead: -12.5, lead2: -48, h: 6.5, h2: 24, fov: 58 },
    { name: 'cabin', kind: 'cockpit', from: 1035, to: 1128, fov: 66 },
    { name: 'final', kind: 'stand', from: 1128, to: 1222, s: 1196, d: -3.2, h: .6, fov: 33, fov2: 40, near: 8 },
    { name: 'jump', kind: 'stand', from: 1222, to: 1296, s: 1272, d: 3.3, h: .55, fov: 23, fov2: 40, near: 13 },
    { name: 'side', kind: 'track', from: 1296, to: 1382, lead: 2.6, lead2: -2.6, d: -4.6, h: .8, fov: 46, aim: [-.3, .2, .62] },
    { name: 'left five', kind: 'stand', from: 1382, to: 1470, s: 1443, d: 4.1, h: 1.3, fov: 22, fov2: 46, near: 12 },
    { name: 'finish', kind: 'stand', from: 1470, to: 1538, s: 1549, d: -3.3, h: 1.5, fov: 20, fov2: 42, near: 14 },
  ],
  /** s = 16 m behind the place where the car comes to rest (stopFor) */
  stop: { name: 'stop', kind: 'stand', from: 1538, to: 9999, s: 1592, d: 2.7, h: .85, fov: 20, fov2: 34, near: 12 },
  /** the dark wood: the lamps shine on the wet road and into the mist */
  menu: { s: 388, d: .25, steer: -.45 },
  poster: { name: 'poster', kind: 'poster', from: 0, to: 0, x: -3.6, y: 8.4, z: .62, fov: 40, aim: [0, .4, .66] },
};
