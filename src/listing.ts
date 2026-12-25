// The CPU inspector's source view: main.c and its line table, loaded on demand.
// Import nothing the main bundle has, or this chunk can't stand alone.
import firmware from '../firmware/main.c?raw'
export { lines } from './lines.ts'
export const source = firmware.split('\n')
