// Forearm bones whose pieces have moved apart. No single placement fits them, so the part between the wrist and the
// break is placed first, on that stretch of the film alone. Each upper piece is then looked for from there.
import { fitLong, seekUpper, edgesAlong } from './longbones.js';

// Marks that overlap are one break.
export function merge(B) {
  const out = []; for (const b of B) { const o = out.find((q) => b.x0 < q.x1 && b.x1 > q.x0 && b.y0 < q.y1 && b.y1 > q.y0); if (o) Object.assign(o, { x0: Math.min(o.x0, b.x0), y0: Math.min(o.y0, b.y0), x1: Math.max(o.x1, b.x1), y1: Math.max(o.y1, b.y1) }); else out.push({ x0: b.x0, y0: b.y0, x1: b.x1, y1: b.y1 }); } return out;
}
// Joints seen in all four directions the film can be turned, the clearest first. sum: how sure all looks are together.
const rot = ({ gray, width: w, height: h }) => { const g = new Uint8ClampedArray(w * h); for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) g[x * h + h - 1 - y] = gray[y * w + x]; return { gray: g, width: h, height: w }; };
export async function jointsAround(scout, v) {
  const looks = [[v, (x, y) => [x, y]]]; for (let i = 0; i < 3; i++) { const [q, back] = looks.at(-1); looks.push([rot(q), (x, y) => back(y, q.height - 1 - x)]); }
  const all = (await Promise.all(looks.map(async ([q, back]) => (await scout(q.gray, q.width, q.height)).joints.map((j) => { const [x, y] = back(j.x, j.y); return { joint: j.joint, sure: j.sure, x, y }; })))).flat().sort((a, b) => b.sure - a.sure), out = [];
  for (const j of all) { const o = out.find((q) => q.joint === j.joint && Math.hypot(q.x - j.x, q.y - j.y) < 0.12 * Math.max(v.width, v.height)); if (o) o.sum += j.sure; else out.push({ ...j, sum: j.sure }); }
  return out.sort((a, b) => b.sum - a.sum);
}
// wrist: where it was seen. boxes: the likely breaks. Coordinates in film pixels.
export function fitApart(bones, keys, gray, w, h, { spacing = null, wrist, boxes }) {
  const L = merge(boxes); if (!L.length || !wrist) return null;
  const c = [0, 1].map((i) => L.reduce((t, q) => t + (i ? q.y0 + q.y1 : q.x0 + q.x1) / 2, 0) / L.length - wrist[i]), ax = Math.abs(c[0]) > Math.abs(c[1]) ? 0 : 1, on = c[ax] > 0, lim = Math.round(on ? Math.min(...L.map((q) => ax ? q.y0 : q.x0)) : Math.max(...L.map((q) => ax ? q.y1 : q.x1)));
  const x0 = !ax && !on ? lim : 0, x1 = !ax && on ? lim : w, y0 = ax && !on ? lim : 0, y1 = ax && on ? lim : h, W = x1 - x0, H = y1 - y0; if (W < 40 || H < 40) return null;
  const g = new Float32Array(W * H); for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) g[y * W + x] = gray[(y + y0) * w + x + x0];
  const r = fitLong(bones, keys, g, W, H, { spacing, near: { spread: 0.6, angle: Math.atan2(-c[1], -c[0]), far: [wrist[0] - x0, wrist[1] - y0], reach: 24, close: true } }); if (!r) return null;
  for (const p of Object.values(r.placements)) { p.P = [p.P[0] + x0, p.P[1] + y0]; p.D = [p.D[0] + x0, p.D[1] + y0]; delete p.bend; }
  const off = (k, q) => { const { P, D } = r.placements[k], v = [D[0] - P[0], D[1] - P[1]]; return Math.abs(((q.x0 + q.x1) / 2 - P[0]) * v[1] - ((q.y0 + q.y1) / 2 - P[1]) * v[0]) / Math.hypot(...v); }, cuts = {};
  // Each bone takes the mark nearest to its line. A bone without a mark stays as it is.
  for (const q of [...L].sort((a, b) => Math.min(...keys.map((k) => off(k, a))) - Math.min(...keys.map((k) => off(k, b))))) { const k = keys.filter((n) => !cuts[n]).sort((a, b) => off(a, q) - off(b, q))[0]; if (!k || off(k, q) * r.mmPerPx > 22) continue; const u = seekUpper(bones[k], r.placements[k], q, gray, w, h, r.mirror, r.mmPerPx); if (u) cuts[k] = u; }
  // On the wrist side of the break both bones must lie on the film. A bone without a mark is followed as far up as the marks go.
  const low = Object.values(cuts).map((u) => u.cut), edges = {}; for (const k of keys) edges[k] = edgesAlong(bones[k], r.placements[k], gray, w, h, r.mirror, r.mmPerPx, cuts[k]?.cut ?? Math.min(...low, 60), bones[k].bounds[1][1] - 25);
  for (const [k, u] of Object.entries(cuts)) r.placements[k] = u.placement;
  // Set on films with displaced breaks: the wrist side fits, every mark is explained, every moved piece is clear, and both
  // bones follow the film, unless both bones are broken and both moved pieces fit very well.
  const S = Object.values(cuts).map((u) => u.s), good = r.score >= 1.45 && S.length > 0 && S.length === L.length && Math.min(...S) >= 1.2 && (Math.min(...keys.map((k) => edges[k] ?? 0)) >= 0.7 || (S.length > 1 && Math.min(...S) >= 1.5));
  return { good, placements: r.placements, mirror: r.mirror, mmPerPx: r.mmPerPx, score: r.score, edges, all: Object.keys(cuts).length === L.length, cuts: Object.fromEntries(Object.entries(cuts).map(([k, { placement, ...q }]) => [k, q])) };
}
