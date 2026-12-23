// Reads one X-ray with a trained model: body region, front or side view, and where the elbow,
// wrist, knee, ankle, hip and shoulder are. Runs in the browser; the film is not sent anywhere.
const Z = 320, G = 40, JOINTS = ['elbow', 'wrist', 'knee', 'ankle', 'hip', 'shoulder'];
const REGION = ['arm', 'leg', 'hip', 'shoulder', 'chest', 'other'];
const ALLOW = { arm: ['elbow', 'wrist'], leg: ['knee', 'ankle'], hip: ['hip'], shoulder: ['shoulder'], chest: ['shoulder'], other: [] };
// A finer answer, only a hint: elbow and forearm are easily mixed up.
const PARTS = ['hand', 'elbow', 'shoulder', 'foot', 'leg', 'hip', 'chest', 'neck', 'spine', 'skull'];

let ready;
async function model() {
  ready ??= (async () => {
    const ort = await import('../vendor/ort/ort.wasm.min.mjs'), base = new URL('../vendor/ort/', import.meta.url).href;
    ort.env.wasm.wasmPaths = base; ort.env.wasm.numThreads = 1;
    let r; for (let i = 0; i < 3; i++) { try { r = await fetch(new URL('../models/scout-v2.onnx', import.meta.url)); if (r.ok) break; } catch { r = null; } await new Promise((ok) => setTimeout(ok, 700 * (i + 1))); }
    if (!r?.ok) throw Error('The X-ray reader could not be loaded.');
    return { ort, s: await ort.InferenceSession.create(new Uint8Array(await r.arrayBuffer()), { executionProviders: ['wasm'] }) };
  })().catch((e) => { ready = null; throw e; });
  return ready;
}

// Shrinks by averaging whole areas, enlarges with straight lines between pixels.
function resize(a, w, h, W, H) {
  const axis = (n, N) => Array.from({ length: N }, (_, i) => {
    if (N < n) { const s = n / N, p = i * s, q = Math.min(n, p + s), o = []; for (let j = Math.floor(p); j < q - 1e-6; j++) o.push([j, (Math.min(j + 1, q) - Math.max(j, p)) / (q - p)]); return o; }
    const c = Math.max(0, Math.min(n - 1, (i + 0.5) * n / N - 0.5)), j = Math.min(n - 1, Math.floor(c)); return [[j, 1 - (c - j)], [Math.min(n - 1, j + 1), c - j]];
  });
  const X = axis(w, W), Y = axis(h, H), t = new Float32Array(W * h), out = new Float32Array(W * H);
  for (let y = 0; y < h; y++) for (let x = 0; x < W; x++) { let s = 0; for (const [j, k] of X[x]) s += a[y * w + j] * k; t[y * W + x] = s; }
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) { let s = 0; for (const [j, k] of Y[y]) s += t[j * W + x] * k; out[y * W + x] = Math.round(s); }
  return out;
}

export function prepare(gray, w, h, Z = 320) {
  const v = []; for (let y = 0; y < h; y += 4) for (let x = 0; x < w; x += 4) v.push(gray[y * w + x]); v.sort((a, b) => a - b);
  const at = (p) => { const i = p / 100 * (v.length - 1), j = Math.floor(i); return v[j] + ((v[j + 1] ?? v[j]) - v[j]) * (i - j); }, lo = at(0.5), hi = at(99.8), k = 255 / Math.max(hi - lo, 1);
  const a = Float32Array.from(gray, (q) => Math.floor(Math.min(255, Math.max(0, (q - lo) * k)))), r = Z / Math.max(w, h), W = Math.max(1, Math.round(w * r)), H = Math.max(1, Math.round(h * r)), s = resize(a, w, h, W, H), ox = (Z - W) >> 1, oy = (Z - H) >> 1;
  const d = new Float32Array(3 * Z * Z); for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) { const i = (y + oy) * Z + x + ox, q = s[y * W + x]; d[i] = d[i + Z * Z] = d[i + 2 * Z * Z] = q; }
  return { d, box: [ox / Z, oy / Z, W / Z, H / Z] };
}

// Joints come back in film pixels, strongest first.
export async function scout(gray, w, h, th = 0.3) {
  const { ort, s } = await model(), { d, box: [ox, oy, sw, sh] } = prepare(gray, w, h), out = await s.run({ image: new ort.Tensor('float32', d, [1, 3, Z, Z]) });
  const m = out.joints.data, R = [...out.region.data], V = [...out.view.data], top = (a) => a.indexOf(Math.max(...a)), region = REGION[top(R)], all = [], kept = [];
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
