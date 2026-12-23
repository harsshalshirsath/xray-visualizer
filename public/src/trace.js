// Reads the line of a break from the film, inside a box where the trained reader saw a break.
// It looks for the straight line across the bone with the strongest step or dark gap in brightness,
// then lets it bend a little to follow the film. Returns null when no line stands out.
// at(x, y): film pixel of a point of the bone, x across and y along it, in mm.
export function traceBreak({ gray, width: W, height: H }, at, [xa, xb], [ya, yb], { min = 1.25 } = {}) {
  const st = 0.5, pad = 14, x0 = xa, nx = Math.max(8, Math.round((xb - xa) / st) + 1), y0 = ya - pad, ny = Math.round((yb - ya + 2 * pad) / st) + 1, g = new Float32Array(nx * ny).fill(NaN);
  const px = (x, y) => { const i = Math.floor(x), j = Math.floor(y); if (i < 0 || j < 0 || i >= W - 1 || j >= H - 1) return NaN; const f = x - i, q = y - j, o = j * W + i; return (gray[o] * (1 - f) + gray[o + 1] * f) * (1 - q) + (gray[o + W] * (1 - f) + gray[o + W + 1] * f) * q; };
  for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) { let s = 0; for (const [a, b] of [[0, 0], [0.2, 0.2], [-0.2, 0.2], [0.2, -0.2], [-0.2, -0.2]]) s += px(...at(x0 + i * st + a, y0 + j * st + b)); g[j * nx + i] = s / 5; }
  // Edges that run along the bone are its own walls, so what stays the same along the bone is taken out.
  { const R = 10, q = Float32Array.from(g); for (let i = 0; i < nx; i++) for (let j = 0; j < ny; j++) { let s = 0, n = 0; for (let k = Math.max(0, j - R); k <= Math.min(ny - 1, j + R); k++) { const v = q[k * nx + i]; if (!Number.isNaN(v)) { s += v; n++; } } g[j * nx + i] = n ? q[j * nx + i] - s / n : NaN; } }
  const G = (x, y) => { const u = (x - x0) / st, v = (y - y0) / st, i = Math.floor(u), j = Math.floor(v); if (i < 0 || j < 0 || i >= nx - 1 || j >= ny - 1) return NaN; const f = u - i, q = v - j, o = j * nx + i; return (g[o] * (1 - f) + g[o + 1] * f) * (1 - q) + (g[o + nx] * (1 - f) + g[o + nx + 1] * f) * q; };
  // How much the brightness changes across a line of this direction at one point: a step, or a dark gap.
  const sign = (x, y, n) => { const c = G(x, y), a = G(x - n[0] * 1.2, y - n[1] * 1.2), b = G(x + n[0] * 1.2, y + n[1] * 1.2); return Number.isNaN(a + b + c) ? null : Math.max(Math.abs(a - b), 1.3 * (Math.min(a, b) - c), 0); };
  const mid = (xa + xb) / 2, half = (xb - xa) / 2, line = (y, deg) => { const t = Math.tan(deg * Math.PI / 180), n = [-Math.sin(deg * Math.PI / 180), Math.cos(deg * Math.PI / 180)]; let s = 0, k = 0, m = 0; for (let x = -half; x <= half; x += 0.7) { m++; const v = sign(mid + x, y + t * x, n); if (v === null) continue; s += Math.sqrt(v); k++; } return k < m * 0.7 ? null : s / k; };
  // A line must stay inside the box, and is compared with all other lines on this part of the bone.
  const inn = [], all = []; for (let d = -66; d <= 66; d += 4) { const rise = Math.abs(Math.tan(d * Math.PI / 180)) * half; for (let y = ya - pad + 2; y <= yb + pad - 2; y += 0.8) { const s = line(y, d); if (s === null) continue; all.push(s); if (y - rise >= ya - 2 && y + rise <= yb + 2) inn.push([s, y, d]); } }
  if (!inn.length) return null; all.sort((a, b) => a - b); const base = all[all.length >> 1] || 1; let [s, y, d] = inn.reduce((a, q) => q[0] > a[0] ? q : a);
  for (const a of [-2, 0, 2]) for (const b of [-0.4, 0, 0.4]) { const v = line(y + b, d + a); if (v > s) [s, y, d] = [v, y + b, d + a]; }
  const clear = s / base; if (clear < min) return { clear, angle: d, line: null };
  // Follow the film: the best path within 3 mm of that line, without sharp jumps.
  const t = Math.tan(d * Math.PI / 180), n = [-Math.sin(d * Math.PI / 180), Math.cos(d * Math.PI / 180)], N = 13, xs = []; for (let x = -half; x <= half + 1e-6; x += half / 12) xs.push(x); const cost = xs.map((x) => Array.from({ length: N }, (_, i) => Math.sqrt(sign(mid + x, y + t * x + (i - 6) * 0.5, n) ?? 0) - 0.02 * Math.abs(i - 6) * base)), from = []; let v = cost[0];
  for (let k = 1; k < xs.length; k++) { const w = [], f = []; for (let i = 0; i < N; i++) { let b = -1e9, z = i; for (let j = 0; j < N; j++) { const q = v[j] - 0.3 * base * Math.abs(i - j); if (q > b) { b = q; z = j; } } w.push(b + cost[k][i]); f.push(z); } from.push(f); v = w; }
  let i = v.indexOf(Math.max(...v)); const path = [i]; for (let k = from.length - 1; k >= 0; k--) path.unshift(i = from[k][i]);
  const p = path.map((q, k) => [mid + xs[k], y + t * xs[k] + ([path[k - 1] ?? q, q, path[k + 1] ?? q].reduce((a, b) => a + b) / 3 - 6) * 0.5]);
  return { clear, angle: Math.round(d), line: p.filter((_, k) => k % 3 === 0) };
}
