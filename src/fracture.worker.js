// Looks for breaks on one X-ray with a trained model, on this device. Misses some, so an empty
// answer never means that the bone is whole.
import { prepare } from './scout.js';
const SIZE = 768; let ready;
async function get(url) { let r; for (let i = 0; i < 3; i++) { try { r = await fetch(new URL(url, import.meta.url)); if (r.ok) return r.arrayBuffer(); } catch { /* try again */ } await new Promise((ok) => setTimeout(ok, 700 * (i + 1))); } throw Error('The break finder could not be loaded.'); }
const model = () => (ready ??= (async () => {
  const [ort, file] = await Promise.all([import('../vendor/ort/ort.wasm.min.mjs'), get('../models/fracture.onnx')]);
  ort.env.wasm.wasmPaths = new URL('../vendor/ort/', import.meta.url).href; ort.env.wasm.numThreads = globalThis.crossOriginIsolated ? Math.max(1, Math.min(4, (navigator.hardwareConcurrency || 2) - 2)) : 1;
  return { ort, s: await ort.InferenceSession.create(new Uint8Array(file), { executionProviders: ['wasm'] }) };
})().catch((e) => { ready = null; throw e; }));

// Boxes in film pixels, surest first.
export function boxes(p, [ox, oy, sw, sh], w, h, least = 0.1) {
  const all = [], kept = []; for (let i = 0; i < p.length; i += 6) { const sure = p[i + 4] * p[i + 5]; if (sure >= least) all.push({ a: [p[i] - p[i + 2] / 2, p[i + 1] - p[i + 3] / 2, p[i] + p[i + 2] / 2, p[i + 1] + p[i + 3] / 2], sure }); }
  const area = (a) => (a[2] - a[0]) * (a[3] - a[1]), same = (a, b) => { const n = Math.max(0, Math.min(a[2], b[2]) - Math.max(a[0], b[0])) * Math.max(0, Math.min(a[3], b[3]) - Math.max(a[1], b[1])); return n / (area(a) + area(b) - n + 1e-9); };
  all.sort((a, b) => b.sure - a.sure); for (const q of all) if (kept.every((k) => same(k.a, q.a) <= 0.5)) kept.push(q);
  const c = (v) => Math.min(1, Math.max(0, v)); return kept.map(({ a, sure }) => ({ x0: c((a[0] / SIZE - ox) / sw) * w, y0: c((a[1] / SIZE - oy) / sh) * h, x1: c((a[2] / SIZE - ox) / sw) * w, y1: c((a[3] / SIZE - oy) / sh) * h, sure }));
}
let queue = Promise.resolve();
globalThis.onmessage = ({ data: { id, gray, w, h } }) => { queue = queue.then(async () => {
  try { const { ort, s } = await model(), { d, box } = prepare(gray, w, h, SIZE), out = await s.run({ image: new ort.Tensor('float32', d, [1, 3, SIZE, SIZE]) }); postMessage({ id, found: boxes(out.boxes.data, box, w, h) }); } catch (e) { postMessage({ id, error: String(e?.message ?? e) }); }
}); };
