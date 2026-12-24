// Looks for breaks on one X-ray, on the server (server/read.js). Misses some, so an empty answer
// never means that the bone is whole. Boxes come back in film pixels, surest first.
import { readOnline } from './online.js';
let queue = Promise.resolve();
globalThis.onmessage = ({ data: { id, gray, w, h, as } }) => { queue = queue.then(async () => {
  try { postMessage({ id, found: await readOnline('breaks', gray, w, h, as) }); } catch (e) { postMessage({ id, error: String(e?.message ?? e) }); }
}); };
