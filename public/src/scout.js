// Body region, front or side view, and where the joints are, read on the server (server/read.js).
// Joints come back in film pixels, strongest first.
import { readOnline } from './online.js';
export const scout = (gray, w, h) => readOnline('part', gray, w, h);
