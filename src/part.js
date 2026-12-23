// Which part of the body a film shows, and which way up it is. A small network reads the
// directions of the edges in an 8 x 8 grid. It was trained on FracAtlas and two chest sets.
import { resize } from './longbones.js';
export const N = 64, CELLS = 8, DIRS = 8, SIZE = CELLS * CELLS * DIRS + 256 + 1;

export function features(gray, w, h) {
  const s = resize(gray, w, h, N, N), v = Float32Array.from(s).sort(), lo = v[Math.floor(v.length * 0.02)], hi = v[Math.floor(v.length * 0.98)], k = 1 / Math.max(1e-6, hi - lo), out = new Float32Array(SIZE);
  for (let i = 0; i < s.length; i++) s[i] = Math.min(1, Math.max(0, (s[i] - lo) * k));
  const c = N / CELLS, at = (x, y) => s[Math.min(N - 1, Math.max(0, y)) * N + Math.min(N - 1, Math.max(0, x))];
  for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
    const gx = at(x + 1, y) - at(x - 1, y), gy = at(x, y + 1) - at(x, y - 1), m = Math.hypot(gx, gy); if (m < 0.01) continue;
    const a = (Math.atan2(gy, gx) / Math.PI + 1) * DIRS / 2, i = Math.floor(a) % DIRS, f = a - Math.floor(a), o = (Math.floor(y / c) * CELLS + Math.floor(x / c)) * DIRS; out[o + i] += Math.sqrt(m) * (1 - f); out[o + (i + 1) % DIRS] += Math.sqrt(m) * f;
  }
  const H = CELLS * CELLS * DIRS; for (let o = 0; o < H; o += DIRS) { let n = 4; for (let i = 0; i < DIRS; i++) n += out[o + i] ** 2; n = Math.sqrt(n); for (let i = 0; i < DIRS; i++) out[o + i] /= n; }
  const q = resize(s, N, N, 16, 16); for (let i = 0; i < 256; i++) out[H + i] = q[i] - 0.5; out[SIZE - 1] = Math.log(w / h); return out;
}

let net;
async function load() {
  net ??= (async () => { const u = new URL('../models/part.', import.meta.url).href, [m, b] = await Promise.all([get(`${u}json`).then((r) => r.json()), get(`${u}bin`).then((r) => r.arrayBuffer())]); return { ...m, w: new Int8Array(b) }; })().catch((e) => { net = null; throw e; });
  return net;
}
const soft = (z) => { const m = Math.max(...z), e = z.map((v) => Math.exp(v - m)), t = e.reduce((a, b) => a + b, 0); return e.map((v) => v / t); };
export function run(m, x) {
  let v = Array.from(x, (a, i) => (a - m.mean[i]) / m.sd[i]), o = 0;
  m.layers.forEach(([n, scale, bias], l) => { const r = new Array(n); for (let j = 0; j < n; j++) { let t = 0; for (let i = 0; i < v.length; i++) t += v[i] * m.w[o++]; r[j] = t * scale + bias[j]; if (l < m.layers.length - 1) r[j] = Math.max(0, r[j]); } v = r; });
  const P = m.parts.length; return { part: soft(v.slice(0, P)), turn: soft(v.slice(P)) };
}
// turn: quarter turns clockwise from the usual way up, with the body end of the limb at the top.
// A server hiccup must not be read as the network's weights, so it is tried again.
async function get(url) {
  for (let i = 0; ; i++) { try { const r = await fetch(url, i ? { cache: 'reload' } : {}); if (r.ok) return r; } catch {} if (i === 3) throw Error('The body part reader could not be loaded.'); await new Promise((ok) => setTimeout(ok, 700 * (i + 1))); }
}
export async function findPart(gray, w, h) {
  const m = await load(), r = run(m, features(Float32Array.from(gray, (v) => v / 255), w, h)), i = r.part.indexOf(Math.max(...r.part)), t = r.turn.indexOf(Math.max(...r.turn));
  return { part: m.parts[i], sure: r.part[i], turn: t, turnSure: r.turn[t], all: Object.fromEntries(m.parts.map((p, k) => [p, +r.part[k].toFixed(3)])) };
}
