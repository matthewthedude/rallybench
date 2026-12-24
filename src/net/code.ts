/** The code of a room of the online race: six signs that nobody mixes up when they are read out, 700 million of them. The same rule in the browser and on the server. */
const SIGNS = '23456789ABCDEFGHJKMNPQRSTUVWXYZ';
export const CODE = /^[2-9A-HJKMNP-Z]{6}$/;
export const newCode = (): string => [...crypto.getRandomValues(new Uint32Array(6))].map(x => SIGNS[x % SIGNS.length]).join('');
/** What somebody has typed or what stands in the address; '' = no code. */
export const cleanCode = (s: string | null): string => { const c = (s ?? '').toUpperCase().replace(/[^A-Z0-9]/g, ''); return CODE.test(c) ? c : ''; };
