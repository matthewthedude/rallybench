/** The stages of the game, and the one that this page shows. A page shows one stage from its beginning to its end; whoever chooses another one loads the page again (chooseStage). How to build a stage: docs/stages.md.
 *
 *  Everything by which the stages differ is in their file here (names, weather, suns, cameras, the plane at the finish) and in their folder in public/assets. The length is the same for all: the car, the clock, the splits and the baked data count on it. */
import type { Shot } from '../game/cameras.ts';
import { trollvei } from './trollvei.ts';
import { bealach } from './bealach.ts';

export type Keys = readonly (readonly [number, number])[];
/** One hole in the clouds. */
export interface StageSun { /** degrees: 0 = +Y, to the right positive; above the horizon */ azimuth: number; elevation: number; /** irradiance at normal incidence, linear */ light: readonly [number, number, number]; /** strength of the haze in front of it */ haze: number }
export interface StageInfo {
  /** word for the address (?stage=) and the store of the browser */
  id: string;
  /** what the interface calls it: name, number of the special stage, one line below the title, place and distance on the road sign, what the road is like */
  name: string; number: number; line: string; sign: readonly [string, string]; road: string;
  /** folder in public/assets, and which of the files 'stage/…', 'sun/…', 'sky/…' the stage has for itself. Everything else is that of the first stage. */
  folder: string; own: RegExp | null;
  /** parts of the picture that only this stage has (PARTS in src/app/scene.ts) */
  extra: readonly string[];
  /** upright plane across the road at the finish end, where the mirror image of the world begins: a point and the unit vector away from the stage */
  finish: { x: number; y: number; tx: number; ty: number };
  /** strength of the sun, rain, fog and light of the sky along the road; the second sun takes over at `change` (while the sun is 0); the haze passes from that of the first sun to that of the second between two places */
  weather: { sun: Keys; rain: Keys; fog: Keys; sky: Keys; change: number; suns: readonly [StageSun, StageSun]; hazeFrom: number; hazeTo: number };
  /** the cuts of the replay along the stage, without gaps; the camera in front of which the car comes to rest */
  shots: Shot[]; stop: Shot;
  /** behind the menu: place of the car, how far its front wheels are turned (-1 … 1), and the camera: x, y, z = middle of its slow way, aim, in car space */
  menu: { s: number; d: number; steer: number }; poster: Shot;
}

export const STAGES: readonly StageInfo[] = [trollvei, bealach];
const KEY = 'trollvei84.stage', find = (id: string | null | undefined) => STAGES.find(q => q.id === id);

/** The address wins, then the choice in the menu. Pictures of the film and the wide road of the online races exist only for the first stage, and tests must not depend on what somebody has chosen: neither the pages in test/ nor an address that asks for something. In Node: the variable STAGE. */
function chosen(): StageInfo {
  if (typeof location === 'undefined') return find((globalThis as any).process?.env?.STAGE) ?? STAGES[0];
  const q = new URLSearchParams(location.search); if (q.has('film') || q.has('shot') || q.has('race')) return STAGES[0]; const asked = find(q.get('stage')); if (asked) return asked; if (/\/test\/(?!index)\w+\.html$/.test(location.pathname) || ['s', 'auto', 'keys', 'step', 'test'].some(k => q.has(k))) return STAGES[0];
  try { return find(localStorage.getItem(KEY)) ?? STAGES[0]; } catch { return STAGES[0]; }
}
export const STAGE = chosen();
/** Online races are driven on the first stage, the only one with a wide road (src/world/wide.ts). On the others the menu does not offer them, and whoever drives there is no light on the map of the search. */
export const RACES = STAGE === STAGES[0];
/** What follows the names in the store of the browser, so that every stage has its own best times. */
export const OWN_KEY = STAGE === STAGES[0] ? '' : '.' + STAGE.id;

/** Remember the choice and load the page with it. */
export function chooseStage(id: string) {
  try { localStorage.setItem(KEY, id); } catch { /* private window: the address has to do */ } const u = new URL(location.href); if (u.searchParams.has('stage') || localStorageOff()) u.searchParams.set('stage', id); if (u.href === location.href) location.reload(); else location.href = u.href;
}
function localStorageOff() { try { return localStorage.getItem(KEY) === null; } catch { return true; } }

/** Where a data file of this stage is. */
export const fileOf = (path: string): string => STAGE.own?.test(path) ? STAGE.folder + '/' + path.replace(/^stage\//, '') : path;
/** The other way round: under which name the game knows a file of this stage. */
export const nameOf = (path: string): string => { const f = STAGE.folder + '/', q = path.slice(f.length); return !path.startsWith(f) ? path : /^(sun|sky|ui)\//.test(q) ? q : 'stage/' + q; };
/** Files of the list that this stage does not need: those of the others, and those which it replaces. */
export const foreign = (path: string): boolean => STAGES.some(q => q !== STAGE && q !== STAGES[0] && path.startsWith(q.folder + '/')) || !!STAGE.own?.test(path);
