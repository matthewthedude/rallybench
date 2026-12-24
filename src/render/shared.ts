/** WGSL text that every shader of the world starts with: uniforms, soft light, sky and fog, materials, sun. */
import frame from './wgsl/frame.wgsl?raw';
import ends from './wgsl/ends.wgsl?raw';
import ambient from './wgsl/ambient.wgsl?raw';
import brdf from './wgsl/brdf.wgsl?raw';
import surface from './wgsl/surface.wgsl?raw';
import sun from './wgsl/sun.wgsl?raw';
import light from './wgsl/light.wgsl?raw';
import around from './wgsl/around.wgsl?raw';
import beside from './wgsl/outside_light.wgsl?raw';
import { STAGE, STAGES } from '../stages';
import { WIDE } from '../world/wide';
import { besideTwo, sunTwo } from './two';

/** The numbers in ends.wgsl are those of the first stage. STAGE = place in the list of the stages, for what a shader does only in one of them. */
const { x, y, tx, ty } = STAGE.finish, here = ends.replace(/FINISH_AT = vec2f\(.*?\)/, `FINISH_AT = vec2f(${x}, ${y})`).replace(/FINISH_DIR = vec2f\(.*?\)/, `FINISH_DIR = vec2f(${tx}, ${ty})`) + `\nconst STAGE = ${STAGES.indexOf(STAGE)};\n`;

/** On the page of an online race the shaders know two cars (two.ts). */
export const SHARED = [frame, here, ambient, brdf, surface, WIDE ? sunTwo(sun) : sun, light, WIDE ? besideTwo(beside) : beside].join('\n');
/** For road, ditch water, props: uses group 1. */
export const SHARED_GROUND = SHARED + '\n' + around;
