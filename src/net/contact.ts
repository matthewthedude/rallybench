/** Can the two cars of an online race touch each other? It is agreed before the start and stays as it is until the finish (src/game/race.ts). The same words in the browser and on the server. */
/** auto = the game decides by the connection of the two */
export type Contact = 'auto' | 'on' | 'off';
/** What came from outside. */
export const contactOf = (x: unknown): Contact => (x === 'on' || x === 'off' ? x : 'auto');
/** Two who do not know each other have both chosen something: nobody is hit who does not want it. */
export const both = (a: Contact, b: Contact): Contact => (a === 'off' || b === 'off' ? 'off' : a === 'on' || b === 'on' ? 'on' : 'auto');
