// Places the bones on the other side of a ball joint: the shoulder blade and collarbone beside a placed upper
// arm bone, or the pelvis beside a placed thigh bone. The round head sits in its socket, so its centre fixes the
// place, and the size is known. Only the way the body was turned and small shifts are searched.
import { edgeMap } from './register.js';
import { map } from './foot.js';

const rad = Math.PI / 180, clamp = (v, a, b) => Math.min(b, Math.max(a, v)), DOWN = Math.PI / 2;
export const put = (f, x, y) => [f.ax * x + f.bx * y + f.tx, f.ay * x + f.by * y + f.ty];
// c: flat list of x, y and outward direction, in mm.
const points = (c, w = 1) => { const o = []; for (let i = 0; i < c.length; i += 4) o.push([c[i], c[i + 1], c[i + 2], c[i + 3], w]); return o; };

// How well the edges of the film run along the points, about 0 for chance. on: share of the points on the film.
export function along(e, pts, f, lim = 1.2) {
  const l = Math.hypot(f.ax, f.ay); let s = 0, n = 0, all = 0;
  for (const [x, y, ux, uy, w] of pts) {
    all += w; const px = f.ax * x + f.bx * y + f.tx, py = f.ay * x + f.by * y + f.ty; if (!(px >= 2 && py >= 2 && px < e.w - 3 && py < e.h - 3)) continue; n += w;
    const nx = (f.ax * ux + f.bx * uy) / l, ny = (f.ay * ux + f.by * uy) / l, i = Math.round(py) * e.w + Math.round(px); s += w * clamp(-(e.gx[i] * nx + e.gy[i] * ny), -0.5, lim);
  }
  return { s: n ? s / n : 0, on: n / all };
}

// views: { name: { bone: { c, at } } }. head: film point of the centre of the ball. k: film px per mm.
export function fitJoint(views, gray, w, h, { head, k, mirror, weight = {}, tilt = 30, slide = 14, sizes = [1], size = 0.08, wide = 0, up = DOWN }) {
  const px = 1.6, f = Math.min(1, 1 / (k * px)), W = Math.round(w * f), H = Math.round(h * f), small = new Float32Array(W * H);
  const F = Math.max(1, Math.round(1 / f)); for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) { let s = 0, n = 0; for (let j = 0; j < F; j++) for (let i = 0; i < F; i++) { const X = Math.min(w - 1, Math.floor(x / f) + i), Y = Math.min(h - 1, Math.floor(y / f) + j); s += gray[Y * w + X]; n++; } small[y * W + x] = s / n; }
  const K = k * f, C = head.map((v) => v * f), rough = edgeMap(small, W, H, K, 2.2), fine = edgeMap(small, W, H, K, 1.1), all = [];
  const P = Object.fromEntries(Object.entries(views).map(([v, b]) => [v, Object.entries(b).flatMap(([q, o]) => points(o.c, weight[q] ?? 1))]));
  // t: slide x, slide y (mm), turn, size
  const at = (v, t) => { const X = [0, 0, up + t[2], K * t[3]], m = map([...X, t[4] ?? 1], mirror), a = Object.values(views[v])[0].at, p = put(m, a[0], a[1]); return { ...m, tx: C[0] - p[0] + t[0] * K, ty: C[1] - p[1] + t[1] * K }; };
  const cost = (t) => 0.06 * (Math.hypot(t[0], t[1]) / 10) ** 2 + 0.05 * Math.abs(t[2]) / (25 * rad) + 0.05 * (sizes.length > 1 ? Math.max(0, sizes[0] - t[3], t[3] - sizes.at(-1)) : Math.abs(t[3] - 1)) / 0.08 + 0.4 * Math.abs((t[4] ?? 1) - 1);
  const value = (e, v, t) => { const r = along(e, P[v], at(v, t)); return r.on < 0.12 ? -9 : r.s - cost(t); };
  for (const z of sizes) for (const v of Object.keys(views)) for (let a = -tilt; a <= tilt; a += 5) for (let y = -slide; y <= slide; y += 3.5) for (let x = -slide; x <= slide; x += 3.5) { const t = [x, y, a * rad, z, 1], s = value(rough, v, t); all.push({ v, t, s }); }
  all.sort((a, b) => b.s - a.s); const top = []; for (const q of all) { if (top.length >= 14 + 6 * (sizes.length - 1)) break; if (!top.some((p) => p.v === q.v && Math.hypot(p.t[0] - q.t[0], p.t[1] - q.t[1]) < 6 && Math.abs(p.t[2] - q.t[2]) < 9 * rad && Math.abs(p.t[3] - q.t[3]) < 0.05)) top.push(q); }
  for (const q of top) { q.s = value(fine, q.v, q.t); let st = [3, 3, 4 * rad, 0.03, wide / 3]; for (let i = 0; i < 10; i++) { for (let j = 0; j < 5; j++) for (const g of [1, -1]) { if (!st[j]) continue; const t = q.t.slice(); t[j] += g * st[j]; if (t[3] < sizes[0] - size || t[3] > sizes.at(-1) + size || Math.abs(t[4] - 1) > wide || Math.hypot(t[0], t[1]) > slide * 1.5 || Math.abs(t[2]) > (tilt + 5) * rad) continue; const s = value(fine, q.v, t); if (s > q.s) { q.s = s; q.t = t; } } st = st.map((x) => x * 0.72); } }
  top.sort((a, b) => b.s - a.s); const b = top[0]; if (!b || b.s < -1) return null;
  const m = at(b.v, b.t), back = (m) => Object.fromEntries(Object.entries(m).map(([q, x]) => [q, x / f])), fit = {}, maps = {};
  for (const [q, o] of Object.entries(views[b.v])) { fit[q] = along(fine, points(o.c), m); maps[q] = back(m); }
  return { view: b.v, s: b.s, t: b.t, maps, fit, top: top.slice(0, 5).map((q) => [q.v, +q.s.toFixed(2), q.t.map((x) => +x.toFixed(2))]) };
}
