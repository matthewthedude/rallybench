/** Special stage 12: from a pass in the north-west Highlands down to the sea. Open moor in rain and mist, two hairpins below a crag, a wood of birch and pine in the glen, the rocky shore, and the quay of a small fishing village in the evening sun. Made by pipeline/bealach. */
import type { StageInfo } from './index.ts';

export const bealach: StageInfo = {
  id: 'bealach', name: 'Bealach na Mara', number: 12, line: 'Special stage 12, Bealach na Mara', sign: ['Port Fearna', '1'], road: 'Wet tarmac', folder: 'bealach',
  own: /^(ui\/still\.|stage\/(track|run|road|land|light|scatter|litter|props|village|hills)\.|stage\/(ground_light|village_|hills_)|sun\/|sky\/evening)/, extra: ['hills', 'sea', 'village'],
  finish: { x: -1099.1197192294662, y: 385.45080864786667, tx: -.86017346, ty: .51000158 },
  /** Rain and cloud down to the road on the pass. Where the road turns out of it the first sun comes in from the sea, low under the clouds: it shines on the slope in front of the driver. Closed clouds over the wood; behind it the evening, dry, with the sun over the open water to the left: ahead on the shore road, on the fronts of the houses along the quay. */
  weather: {
    sun: [[110, 0], [185, .8], [235, 1], [560, 1], [625, 0], [1035, 0], [1095, 1], [1604, 1]],
    rain: [[0, .80], [120, .78], [200, .55], [300, .34], [430, .28], [560, .26], [640, .50], [760, .72], [900, .62], [1000, .36], [1080, .12], [1140, 0], [1604, 0]],
    fog: [[0, 1.9], [90, 1.7], [190, 1.05], [240, .8], [580, .8], [680, 1.15], [960, 1.15], [1060, .9], [1604, .9]],
    sky: [[0, 1], [1604, 1]], change: 830, hazeFrom: 560, hazeTo: 1090,
    suns: [{ azimuth: -138, elevation: 13, light: [3.5, 3.5 * .83, 3.5 * .63], haze: .55 }, { azimuth: -110, elevation: 7.2, light: [3.6, 3.6 * .69, 3.6 * .40], haze: .45 }],
  },
  shots: [
    { name: 'start', kind: 'stand', from: -99, to: 46, s: 3.4, d: 3.0, h: .62, fov: 24, fov2: 54, near: 9 },
    { name: 'chase', kind: 'ride', from: 46, to: 126, lead: -7.6, x: -.5, z: .95, fov: 46 },
    { name: 'pass', kind: 'stand', from: 126, to: 226, s: 201, d: -3.4, h: 1.2, fov: 22, fov2: 44, near: 12 },
    { name: 'cabin', kind: 'cockpit', from: 226, to: 296, fov: 66 },
    { name: 'front', kind: 'ride', from: 296, to: 384, lead: 12.6, lead2: 9, x: 1.4, y: -1.6, z: .46, fov: 30, aim: [0, 1.6, .74] },
    { name: 'hairpin left', kind: 'stand', from: 384, to: 462, s: 431, d: 7.5, h: 2.1, fov: 30, fov2: 42, near: 9 },
    { name: 'drone', kind: 'drone', from: 462, to: 588, lead: -12.5, lead2: -48, h: 6.5, h2: 22, fov: 58 },
    { name: 'side', kind: 'track', from: 588, to: 676, lead: 1.8, lead2: -1.2, d: 4.9, h: .68, fov: 50, aim: [.5, .4, .62] },
    { name: 'wheel', kind: 'clamp', from: 676, to: 742, x: 1.66, y: .02, z: .56, fov: 62, aim: [.86, 1.34, .33] },
    { name: 'wood', kind: 'stand', from: 742, to: 834, s: 802, d: 3.5, h: 1.15, fov: 26, fov2: 50, near: 10 },
    { name: 'rear', kind: 'ride', from: 834, to: 912, lead: -8.2, lead2: -7.3, x: .6, y: 2, z: .66, fov: 42, aim: [.1, -1.5, .8] },
    { name: 'jump', kind: 'stand', from: 912, to: 1010, s: 986, d: 3.3, h: .55, fov: 23, fov2: 40, near: 13 },
    { name: 'cabin', kind: 'cockpit', from: 1010, to: 1096, fov: 66 },
    { name: 'shore', kind: 'stand', from: 1096, to: 1184, s: 1158, d: 3.2, h: .7, fov: 30, fov2: 42, near: 8 },
    { name: 'side', kind: 'track', from: 1184, to: 1272, lead: 2.6, lead2: -2.6, d: 4.6, h: .8, fov: 46, aim: [.3, .2, .62] },
    { name: 'village', kind: 'stand', from: 1272, to: 1368, s: 1336, d: 3.6, h: 1.3, fov: 22, fov2: 46, near: 12 },
    { name: 'drone', kind: 'drone', from: 1368, to: 1470, lead: -12.5, lead2: -44, h: 5.5, h2: 17, fov: 58 },
    { name: 'finish', kind: 'stand', from: 1470, to: 1538, s: 1549, d: -3.3, h: 1.5, fov: 20, fov2: 42, near: 14 },
  ],
  stop: { name: 'stop', kind: 'stand', from: 1538, to: 9999, s: 1592, d: 2.7, h: .85, fov: 20, fov2: 34, near: 12 },
  /** on the quay, the harbour and the houses behind the car */
  menu: { s: 1452, d: .25, steer: -.45 },
  poster: { name: 'poster', kind: 'poster', from: 0, to: 0, x: -3.6, y: 8.4, z: .62, fov: 40, aim: [0, .4, .66] },
};
