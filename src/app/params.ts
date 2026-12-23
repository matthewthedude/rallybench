/**
 * What the address of the page can ask for. Without parameters the game starts with its menu; everything else is for tests and pictures (docs/app.md has the full list).
 *
 *   ?film=150                       frame 150 of the film's main shot: its camera, its car, time stands still
 *   ?film=150&mb=1                  the same with the motion blur of the film: the drive runs up to that frame and stops there
 *   ?shot=hairpin&f=40              another camera of the film
 *   ?s=300&cam=chase                car standing on the road at s = 300 m
 *   ?stage=bealach                  another stage than the first one (docs/stages.md); together with all of these except film, shot and race
 *   ?auto=1&s=200                   the computer drives, starts at once
 *   ?keys=ArrowUp:0-9,KeyC:4        scripted keys: code : from - to, in seconds after the start
 *   …&out=215&dist=6&up=1.6         a camera outside: degrees around the car, distance, height
 *   ?s=300&cam=chase&ghost=12      the car of a best run stands 12 m ahead
 *   ?race=ABC234                    an online race for two in this room; without a code a new room
 *   ?race=any                       looks for an opponent; &random=1: the server has brought the two of this room together, &side=1: this one drives number 17
 *   ?race=ABC234&contact=off        whoever opens a new room says whether the cars can touch each other: on, off, nothing = by the connection. It is taken out of the address at once
 *   ?race=ABC234&way=served         tests of the connection: only over the server; straight = not from page to page inside of one browser
 *   ?s=300&dmg=front:12,left:6:.3   the car that stands there has just been hit (blows: Damage.strike in src/damage/model.ts)
 */
import type { CameraMode, Quality } from '../types';
import { cleanCode } from '../net/code';
import { contactOf, type Contact } from '../net/contact';

export interface Params {
  /** frame of the film, 1 …, or null = game */
  film: number | null; shot: string;
  /** place on the stage where the car is put */
  s: number | null; auto: boolean; keys: string | null; cam: CameraMode | null;
  /** 0 = no interface; 'skip' goes past the menu */
  ui: boolean; stats: boolean; audio: boolean;
  /** size of the picture in pixels (else that of the window), size of the world picture in front of the anti-aliasing / size of the output (else dynamic) */
  w: number | null; h: number | null; scale: number | null;
  quality: Quality | null;
  /** strength of the sun, rain, fog, motion blur, coarseness of the plants instead of the values of the stage */
  sun: number | null; rain: number | null; fog: number | null; mb: number | null; lod: number | null; grain: number | null;
  /** pictures until window.__ready; in the film mode the last picture stays */
  frames: number; live: boolean;
  /** every picture advances the time by 1 / step seconds, however long it takes */
  step: number | null;
  /** refreshes per second of the display, for tests without a display */
  hz: number | null;
  /** which parts to leave out, comma separated names (no=ground,props) */
  no: string[];
  /** a camera outside: degrees around the car (0 = in front of it), metres from it, metres above the road */
  out: number | null; dist: number; up: number;
  /** blows for the car that stands on the road (only with s) */
  dmg: string | null;
  /** a ghost that stands this many metres ahead of the car on the road (only with s) */
  ghost: number | null;
  /** the room of an online race, '' = a new one, null = the solo game (src/world/wide.ts looks for the same word) */
  race: string | null; /** no room yet, the page looks for an opponent */ any: boolean; /** the two in the room do not know each other */ random: boolean; /** the start number that the search has promised, 0 or 1 */ side: number; /** may the cars touch each other in a new room */ contact: Contact; /** ways between the two pages that a test wants to see */ way: string | null;
  /** another folder with the data of the car */
  car: string | null;
  /** true when the page is driven by a test: starts without a click, tells the numbers of every frame */
  test: boolean;
}

const CAMS: CameraMode[] = ['cockpit', 'bonnet', 'chase', 'trackside', 'free'], QUALITIES: Quality[] = ['low', 'medium', 'high', 'ultra'];

export function readParams(search = location.search): Params {
  const q = new URLSearchParams(search), num = (k: string) => { const v = q.get(k); return v === null || v === '' || !Number.isFinite(Number(v)) ? null : Number(v); }, on = (k: string, d: boolean) => q.has(k) ? !['0', 'false', 'off'].includes(q.get(k)!) : d;
  const pick = <T extends string>(k: string, list: readonly T[]) => list.includes(q.get(k) as T) ? q.get(k) as T : null;
  const film = num('film') ?? (q.has('shot') ? num('f') ?? 1 : null), still = film !== null, drives = on('auto', false) || q.has('keys') || q.has('s');
  return {
    film, shot: q.get('shot') ?? 'hero', s: num('s'), auto: on('auto', false), keys: q.get('keys'), cam: pick('cam', CAMS), ui: on('ui', !still), stats: on('stats', false), audio: on('audio', !still), w: num('w'), h: num('h'), scale: num('scale') ?? (still ? 1 : null), quality: pick('quality', QUALITIES),
    sun: num('sun'), rain: num('rain'), fog: num('fog'), mb: num('mb'), lod: num('lod'), grain: num('grain'), frames: num('frames') ?? (still ? 40 : 60), live: on('live', false), step: num('step'), hz: num('hz'), out: num('out'), dist: num('dist') ?? 6, up: num('up') ?? 1.6, dmg: q.get('dmg'), ghost: num('ghost'), race: q.has('race') ? cleanCode(q.get('race')) : null, any: q.get('race') === 'any', random: on('random', false) && cleanCode(q.get('race')) !== '', side: q.get('side') === '1' ? 1 : 0, contact: contactOf(q.get('contact')), way: q.get('way'), car: q.get('car'), no: (q.get('no') ?? '').split(',').filter(Boolean), test: still || drives || q.has('step') || on('test', false),
  };
}
