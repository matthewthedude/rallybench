/** The rows of the settings for the voice chat, and the list of the microphones in them. In a file of its own because settings.ts needs it and everything else needs settings.ts. */
import type { Device } from '../audio/radio';
import { TALK_KEYS } from '../net/voice';
import type { Row } from './settings';

/** The names are known as soon as the player has allowed one of them. */
const microphones: [value: string, label: string][] = [['', 'Default']];
/** What is plugged in now; chosen = the one from the settings, which may lie in a drawer. */
export function setMicrophones(all: readonly Device[], chosen: string) { microphones.splice(1, microphones.length, ...all.map((d): [string, string] => [d.id, d.name])); if (chosen && !all.some(d => d.id === chosen)) microphones.push([chosen, all.length ? 'Not connected' : 'As chosen']); }

export const VOICE_ROWS: Row[] = [
  { kind: 'choice', key: 'talk', label: 'Microphone', group: 'Voice chat', options: [['on', 'Always on'], ['hold', 'Hold a key']], help: 'In an online race, when both have switched voice chat on.', valid: v => v === 'on' || v === 'hold' },
  { kind: 'choice', key: 'talkKey', label: 'Key to talk', options: TALK_KEYS.map(([code, name]): [string, string] => [code, name]), help: 'On a gamepad: press the right stick.', valid: v => TALK_KEYS.some(k => k[0] === v) },
  { kind: 'choice', key: 'microphone', label: 'Device', options: microphones, help: 'All of them stand here once voice chat has been on.', valid: v => typeof v === 'string' && v.length < 200 },
  { kind: 'scale', key: 'voiceVolume', label: 'Other driver', min: 0, max: 2, step: .1, text: v => (v < .005 ? 'Off' : Math.round(v * 100) + ' %'), help: 'How loud you hear the other one. The engine steps back for the voice.', valid: v => typeof v === 'number' && v >= 0 && v <= 2 },
];
