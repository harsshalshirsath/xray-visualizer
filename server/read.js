// Reads one X-ray on the server. readPart: body region, front or side view, and where the elbow,
// wrist, knee, ankle, hip and shoulder are. readBreaks: where a bone may be broken. It misses some,
// so an empty answer never means that the bone is whole. Nothing is stored or logged.
import { readFile } from 'node:fs/promises';
import { InferenceSession, Tensor } from 'onnxruntime-node';
import { nameBones } from './bones.js';
const Z = 320, G = 40, JOINTS = ['elbow', 'wrist', 'knee', 'ankle', 'hip', 'shoulder'];
const REGION = ['arm', 'leg', 'hip', 'shoulder', 'chest', 'other'];
const ALLOW = { arm: ['elbow', 'wrist'], leg: ['knee', 'ankle'], hip: ['hip'], shoulder: ['shoulder'], chest: ['shoulder'], other: [] };
// A finer answer, only a hint: elbow and forearm are easily mixed up.
const PARTS = ['hand', 'elbow', 'shoulder', 'foot', 'leg', 'hip', 'chest', 'neck', 'spine', 'skull'];


// To swap a model, replace its file. The square input size is read from the model itself.
// BREAK_MIN is the lowest confidence that is reported, and can be set on the host.
const LEAST = Number(process.env.BREAK_MIN) || 0.15;
const FILES = { 'scout-v2': new URL('./models/scout-v2.onnx', import.meta.url), 'scout-v3': new URL('./models/scout-v3.onnx', import.meta.url), fracture: new URL('./models/fracture.onnx', import.meta.url), 'bone-namer': new URL('./models/bone-namer.onnx', import.meta.url), shattered: new URL('./models/shattered.onnx', import.meta.url) }, ready = {};
const model = (name) => (ready[name] ??= readFile(FILES[name]).then((b) => InferenceSession.create(b, { intraOpNumThreads: 1 })).catch((e) => { delete ready[name]; throw e; }));

// Shrinks by averaging whole areas, enlarges with straight lines between pixels.
export function resize(a, w, h, W, H) {
  const axis = (n, N) => Array.from({ length: N }, (_, i) => {
    if (N < n) { const s = n / N, p = i * s, q = Math.min(n, p + s), o = []; for (let j = Math.floor(p); j < q - 1e-6; j++) o.push([j, (Math.min(j + 1, q) - Math.max(j, p)) / (q - p)]); return o; }
    const c = Math.max(0, Math.min(n - 1, (i + 0.5) * n / N - 0.5)), j = Math.min(n - 1, Math.floor(c)); return [[j, 1 - (c - j)], [Math.min(n - 1, j + 1), c - j]];
  });
  const X = axis(w, W), Y = axis(h, H), t = new Float32Array(W * h), out = new Float32Array(W * H);
  for (let y = 0; y < h; y++) for (let x = 0; x < W; x++) { let s = 0; for (const [j, k] of X[x]) s += a[y * w + j] * k; t[y * W + x] = s; }
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) { let s = 0; for (const [j, k] of Y[y]) s += t[j * W + x] * k; out[y * W + x] = Math.round(s); }
  return out;
}

function prepare(gray, w, h, Z = 320) {
  const v = []; for (let y = 0; y < h; y += 4) for (let x = 0; x < w; x += 4) v.push(gray[y * w + x]); v.sort((a, b) => a - b);
  const at = (p) => { const i = p / 100 * (v.length - 1), j = Math.floor(i); return v[j] + ((v[j + 1] ?? v[j]) - v[j]) * (i - j); }, lo = at(0.5), hi = at(99.8), k = 255 / Math.max(hi - lo, 1);
  const a = Float32Array.from(gray, (q) => Math.floor(Math.min(255, Math.max(0, (q - lo) * k)))), r = Z / Math.max(w, h), W = Math.max(1, Math.round(w * r)), H = Math.max(1, Math.round(h * r)), s = resize(a, w, h, W, H), ox = (Z - W) >> 1, oy = (Z - H) >> 1;
  const d = new Float32Array(3 * Z * Z); for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) { const i = (y + oy) * Z + x + ox, q = s[y * W + x]; d[i] = d[i + Z * Z] = d[i + 2 * Z * Z] = q; }
  return { d, box: [ox / Z, oy / Z, W / Z, H / Z] };
}

// Joints come back in film pixels, strongest first. Those under 0.3 are weak hints only.
// as: the body part when it is already known, so that its joints are looked for.
export async function readPart(gray, w, h, th = 0.15, as = null) {
  const s = await model('scout-v3'), { d, box: [ox, oy, sw, sh] } = prepare(gray, w, h), image = new Tensor('float32', d, [1, 3, Z, Z]), top = (a) => a.indexOf(Math.max(...a)); let out = await s.run({ image });
  // The newer reader knows close-ups of fingers and toes, but takes some upper arms for elbows. There the older one decides, if it is sure.
  if (!as && ['arm', 'shoulder'].includes(REGION[top([...out.region.data])])) { const old = await (await model('scout-v2')).run({ image }); if (old.region.data[REGION.indexOf('shoulder')] >= 0.9) out = { ...out, region: old.region, part: old.part }; }
  const m = out.joints.data, R = [...out.region.data], V = [...out.view.data], region = REGION.includes(as) ? as : REGION[top(R)], all = [], kept = [];
  JOINTS.forEach((joint, c) => {
    if (!ALLOW[region].includes(joint)) return; const val = (y, x) => m[(c * G + y) * G + x];
    for (let y = 0; y < G; y++) for (let x = 0; x < G; x++) {
      const p = val(y, x); if (!(p > th)) continue; let peak = true, s0 = 0, sx = 0, sy = 0;
      for (let j = Math.max(0, y - 2); j < Math.min(G, y + 3); j++) for (let i = Math.max(0, x - 2); i < Math.min(G, x + 3); i++) { const q = val(j, i); if (q > p) peak = false; s0 += q * q; sx += q * q * (i + 0.5); sy += q * q * (j + 0.5); }
      if (peak) all.push({ joint, x: (sx / s0 / G - ox) / sw * w, y: (sy / s0 / G - oy) / sh * h, sure: p });
    }
  });
  all.sort((a, b) => b.sure - a.sure); const long = Math.max(w, h);
  for (const a of all) if (kept.every((b) => a.joint !== b.joint || Math.hypot(a.x - b.x, a.y - b.y) > 0.1 * long)) kept.push(a);
  return { region, sure: Math.max(...R), all: Object.fromEntries(REGION.map((k, i) => [k, R[i]])), parts: Object.fromEntries(PARTS.map((k, i) => [k, out.part.data[i]])), view: V[0] >= V[1] ? 'front' : 'side', viewSure: Math.max(...V), joints: kept };
}

// Boxes in film pixels, surest first.
function boxes(p, [ox, oy, sw, sh], w, h, SIZE, least = LEAST) {
  const all = [], kept = []; for (let i = 0; i < p.length; i += 6) { const sure = p[i + 4] * p[i + 5]; if (sure >= least) all.push({ a: [p[i] - p[i + 2] / 2, p[i + 1] - p[i + 3] / 2, p[i] + p[i + 2] / 2, p[i + 1] + p[i + 3] / 2], sure }); }
  const area = (a) => (a[2] - a[0]) * (a[3] - a[1]), same = (a, b) => { const n = Math.max(0, Math.min(a[2], b[2]) - Math.max(a[0], b[0])) * Math.max(0, Math.min(a[3], b[3]) - Math.max(a[1], b[1])); return n / (area(a) + area(b) - n + 1e-9); };
  all.sort((a, b) => b.sure - a.sure); for (const q of all) if (kept.every((k) => same(k.a, q.a) <= 0.5)) kept.push(q);
  const c = (v) => Math.min(1, Math.max(0, v)); return kept.map(({ a, sure }) => ({ x0: c((a[0] / SIZE - ox) / sw) * w, y0: c((a[1] / SIZE - oy) / sh) * h, x1: c((a[2] / SIZE - ox) / sw) * w, y1: c((a[3] / SIZE - oy) / sh) * h, sure }));
}

export async function readBreaks(gray, w, h, as = null) {
  const s = await model('fracture'), n = s.inputMetadata[0].shape[2], size = typeof n === 'number' ? n : 768, { d, box } = prepare(gray, w, h, size);
  const out = await s.run({ image: new Tensor('float32', d, [1, 3, size, size]) }); const found = boxes(out.boxes.data, box, w, h, size); if (!found.length) return found;
  // The bone names are extra: without them the boxes still count.
  try { const part = await readPart(gray, w, h, 0.3, as); if (REGION.includes(as)) part.sure = 1; return await nameBones(await model('bone-namer'), Tensor, gray, w, h, found, part, resize, { reread: REGION.includes(as) ? null : (r) => readPart(gray, w, h, 0.3, r), shattered: () => model('shattered') }); } catch (e) { console.error(e?.message); return found; }
}
