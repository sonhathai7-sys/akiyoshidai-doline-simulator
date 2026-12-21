// The story's run: settings, and how plate travel maps to years.
import { DEFAULTS } from './physics.js';
export const T_START_MA = 260, T_END_MA = 250;
export const UNITS_PER_MYR = 52;                 // plate travel (model units) per million years
export const T_END = (T_START_MA - T_END_MA) * UNITS_PER_MYR;
export const travelAt = (age) => (T_START_MA - age) * UNITS_PER_MYR;
export const ageAt = (T) => T_START_MA - T / UNITS_PER_MYR;
// Baked at half the live speed: gentler, closer to slow geology, and baking may take its time.
export const STORY = { seed: 1, params: { speed: 1 } };
export { DEFAULTS };
