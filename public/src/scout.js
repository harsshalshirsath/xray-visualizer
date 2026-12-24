// Body region, front or side view, and where the joints are, read on the server (server/read.js).
// Joints come back in film pixels, strongest first.
import { readOnline } from './online.js';
export const lost = { n: 0 }; // reads the server never answered, so the app does not blame the film for them
export const known = { region: null }; // the body part, once the bones at the breaks have corrected it
export const scout = (gray, w, h) => readOnline('part', gray, w, h, known.region).catch((e) => { lost.n++; throw e; });
