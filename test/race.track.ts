/** The stage of the online race for tests in Node. */
// @ts-nocheck – runs in Node, and the project does without the types of Node
import { parsePack } from '../src/core/pack.ts';
import { WideTrack } from '../src/world/track.ts';
import fs from 'node:fs';
import path from 'node:path';

const dir = path.join(import.meta.dirname, '../public/assets/stage/'), pack = (n: string) => parsePack(new Uint8Array(fs.readFileSync(dir + n)));
export const wideTrack = () => WideTrack.from(pack('track.pack'), pack('run.pack'));
