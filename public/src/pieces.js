// A long bone broken into three or more pieces that have moved apart.
//
// 1. The straight pieces of shaft are found: two parallel edges, bright between them, of the same width.
// 2. Pieces that follow each other, with a likely break at every joint, make a chain.
// 3. The outline of the bone is laid on the first and last piece to find the size, the side and which
//    stretch of the bone is seen. The pieces in between take the length that is left.
import { edgeMap } from './register.js';
import { resize } from './longbones.js';

const TIP = -146; // height of the tip of the lesser trochanter on the thigh bone model, in mm
const clamp = (v, a, b) => Math.min(b, Math.max(a, v)), rad = Math.PI / 180;
function value(e, x, y, nx, ny) { // edge strength for an outward direction, bright inside
  const i = Math.floor(x), j = Math.floor(y); if (!(i >= 1 && j >= 1 && i < e.w - 2 && j < e.h - 2)) return null;
  const fx = x - i, fy = y - j, k = j * e.w + i, f = (a) => (a[k] * (1 - fx) + a[k + 1] * fx) * (1 - fy) + (a[k + e.w] * (1 - fx) + a[k + e.w + 1] * fx) * fy; return clamp(-(f(e.gx) * nx + f(e.gy) * ny), -0.3, 1.2);
}

// Straight stretches of shaft, best first. u runs down the film.
function shafts(e) {
  const { w, h } = e, L = Math.max(w, h), N = Math.ceil(L * 0.62), M = Math.ceil(w * 0.75), Q = 2 * M + 1, all = [];
  for (let d = -50; d <= 50; d += 2) {
    const u = [-Math.sin(d * rad), Math.cos(d * rad)], v = [Math.cos(d * rad), Math.sin(d * rad)], f = new Float32Array((2 * N + 1) * Q).fill(9), at = (t, s) => [w / 2 + u[0] * t + v[0] * s, h / 2 + u[1] * t + v[1] * s];
    for (let t = -N; t <= N; t++) for (let s = -M; s <= M; s++) { const [x, y] = at(t, s), i = Math.floor(x), j = Math.floor(y); if (i >= 1 && j >= 1 && i < w - 2 && j < h - 2) f[(t + N) * Q + s + M] = e.gx[j * w + i] * v[0] + e.gy[j * w + i] * v[1]; }
    for (let r = Math.round(L * 0.02); r <= L * 0.055; r++) for (let s = r - M; s <= M - r; s++) {
      let best = 0, sum = 0, from = 0, A = 0, B = 0; for (let t = -N; t <= N; t++) { const o = (t + N) * Q + s + M, l = f[o - r], q = f[o + r]; if (sum <= 0) { sum = 0; from = t; } sum += l === 9 || q === 9 ? -1 : clamp(Math.min(l, -q), -0.3, 1.2) - 0.35; if (sum > best) { best = sum; A = from; B = t; } }
      if (B - A > L * 0.08) all.push({ u, v, r, score: best, A: at(A, s), B: at(B, s) });
    }
  }
  return all.sort((a, b) => b.score - a.score);
}
const mid = (q) => [(q.A[0] + q.B[0]) / 2, (q.A[1] + q.B[1]) / 2], dist = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1]);
const off = (p, q) => { const d = [q.B[0] - q.A[0], q.B[1] - q.A[1]], m = clamp(((p[0] - q.A[0]) * d[0] + (p[1] - q.A[1]) * d[1]) / (d[0] ** 2 + d[1] ** 2), 0, 1); return dist(p, [q.A[0] + d[0] * m, q.A[1] + d[1] * m]); };

// Where each of the two edges of a piece ends, up and down the film, measured from its middle.
function ends(e, q) {
  const c = mid(q), half = dist(q.A, q.B) / 2, run = (side, dir) => { let sum = 0, best = 0, end = half * 0.5, r = q.r; for (let t = half * 0.5; t < half + q.r * 5; t++) { let g = null, to = r; for (const o of [0, -1, 1]) { const a = r + o; if (Math.abs(a - q.r) > 0.27 * q.r) continue; const v = value(e, c[0] + q.u[0] * t * dir + q.v[0] * a * side, c[1] + q.u[1] * t * dir + q.v[1] * a * side, q.v[0] * side, q.v[1] * side); if (v !== null && (g === null || v - 0.15 * Math.abs(o) > g)) { g = v - 0.15 * Math.abs(o); to = a; } } if (g === null) break; if (g > 0.4) r = to; sum += g - 0.45; if (sum > best) { best = sum; end = t; } if (sum < best - 2) break; } return end * dir; };
  return { ...q, c, up: [run(-1, -1), run(1, -1)], down: [run(-1, 1), run(1, 1)] };
}

function chains(e, boxes) {
  const all = shafts(e), first = all[0]; if (!first) return []; const kept = [];
  // Bone is brighter than what lies on both sides of it.
  const light = (q) => { let s = [0, 0, 0], n = 0; for (let i = 1; i < 12; i++) { const p = [0, 1].map((j) => q.A[j] + (q.B[j] - q.A[j]) * i / 12), v = [-1.35, 0, 1.35].map((o) => e.g[Math.round(p[1] + q.v[1] * q.r * o) * e.w + Math.round(p[0] + q.v[0] * q.r * o)] ?? 0); v.forEach((x, j) => { s[j] += x; }); n++; } return (s[1] - Math.max(s[0], s[2])) / n; }, bright = light(first);
  for (const q of all) { if (q.r / first.r > 1.2 || q.r / first.r < 0.72 || q.score < 0.12 * first.score || light(q) < 0.45 * bright) continue; if (kept.length < 8 && kept.every((o) => off(mid(q), o) > o.r * 1.2 && off(mid(o), q) > q.r * 1.2)) kept.push(q); }
  const P = kept.map((q) => ends(e, q)).sort((a, b) => a.c[1] - b.c[1]);
  // The joint of two pieces: the end of one, the start of the next, and a likely break between them.
  const joint = (a, b) => { const t = (a.down[0] + a.down[1]) / 2, s = (b.up[0] + b.up[1]) / 2, x = [a.c[0] + a.u[0] * t, a.c[1] + a.u[1] * t], y = [b.c[0] + b.u[0] * s, b.c[1] + b.u[1] * s], m = [(x[0] + y[0]) / 2, (x[1] + y[1]) / 2], gap = dist(x, y), box = boxes.find((q) => m[0] > q.x0 - 2 * a.r && m[0] < q.x1 + 2 * a.r && m[1] > q.y0 - 2 * a.r && m[1] < q.y1 + 2 * a.r); // Pieces slide past each other, but two that lie side by side for half their length are not one after the other.
    const lap = (x[1] - y[1]) / Math.min(a.u[1] * (t - (a.up[0] + a.up[1]) / 2), b.u[1] * ((b.down[0] + b.down[1]) / 2 - s)); return box && gap < 6 * a.r && lap < 0.45 ? { box, gap } : null; };
  const out = [], grow = (C, J) => { if (C.length >= 3) out.push(C); const a = C.at(-1); for (const b of P) { if (b.c[1] <= a.c[1] || C.includes(b)) continue; const j = joint(a, b); if (j && !J.some((q) => q.box === j.box)) grow([...C, b], [...J, j]); } };
  for (const p of P) grow([p], []); const sum = (C) => C.reduce((t, q) => t + q.score, 0); return out.sort((a, b) => sum(b) - sum(a)).slice(0, 8);
}

// The two sides of the bone's outline at a height.
function sides(bone, y) { const X = []; bone.outline.forEach((q, i) => { const n = bone.outline[(i + 1) % bone.outline.length]; if ((q[1] > y) !== (n[1] > y)) X.push(q[0] + (n[0] - q[0]) * (y - q[1]) / (n[1] - q[1])); }); return X.length > 1 ? [Math.min(...X), Math.max(...X)] : null; }
// Bone to film for one piece: the middle line of the bone from ya to yb lies on the middle line of the piece,
// and height y0 of the bone lies t pixels from the middle of the piece.
function lay(bone, q, mm, mirror, ya, yb, y0, t, long = 1) {
  ya = clamp(ya, -130, 100); yb = clamp(yb, ya + 20, 130); // the ends of the bone flare to one side
  const m = (y) => { const s = sides(bone, y); return (s[0] + s[1]) / 2; }, tilt = Math.atan2(mirror * (m(yb) - m(ya)), yb - ya), x0 = mirror * (m(ya) + (m(yb) - m(ya)) * (y0 - ya) / (yb - ya));
  // Seen on the film, the bone's x axis points to the left when its shaft points down.
  const X = [-q.u[1], q.u[0]], c = Math.cos(tilt), s = Math.sin(tilt), at = [q.c[0] + q.u[0] * t, q.c[1] + q.u[1] * t], ax = [(X[0] * c + q.u[0] * s) / mm, (X[1] * c + q.u[1] * s) / mm], ay = [(q.u[0] * c - X[0] * s) / mm * long, (q.u[1] * c - X[1] * s) / mm * long];
  return { ax, ay, map: (x, y) => { const dx = mirror * x - x0, dy = y - y0; return [at[0] + ax[0] * dx + ay[0] * dy, at[1] + ax[1] * dx + ay[1] * dy]; } };
}
// How well the outline follows the film. Real bones differ from the model, so an edge a little way off still counts.
function match(e, bone, T, mirror, lo, hi) {
  let s = 0, n = 0; const o = bone.outline; for (let i = 0; i < o.length; i++) {
    const a = o[i], b = o[(i + 1) % o.length], y = (a[1] + b[1]) / 2; if (y < lo || y > hi) continue; const p = T.map(...a), q = T.map(...b), l = dist(p, q); if (l < 1e-6) continue; const m = T.map((a[0] + b[0]) / 2, y);
    let nx = (q[1] - p[1]) / l, ny = -(q[0] - p[0]) / l; const c = (sides(bone, y) ?? [0, 0]), k = T.map((c[0] + c[1]) / 2, y); if (nx * (m[0] - k[0]) + ny * (m[1] - k[1]) < 0) { nx = -nx; ny = -ny; }
    let g = value(e, m[0], m[1], nx, ny); if (g === null) continue; for (const o of [-6, -4.5, -3, -1.5, 1.5, 3, 4.5, 6]) g = Math.max(g, (value(e, m[0] + nx * o, m[1] + ny * o, nx, ny) ?? -1) - 0.1 * Math.abs(o)); s += g * l; n += l;
  }
  return { s, n };
}

// The lesser trochanter: a bump on the inner side of the upper thigh bone, where the edge comes out and goes
// back again. Gives the side of the piece it is on (-1 or 1) and how far
// above the middle of the piece its tip is, or null if none is clear. It tells left from right, and the height.
function bump(e, q, mm) {
  const size = [-1, 1].map((side) => {
    const E = []; let r = q.r; for (let t = 0; t < 70 / mm; t++) {
      let best = 0.35, to = null; for (let o = -3; o <= 3; o += 0.5) { const a = r + o, g = value(e, q.c[0] - q.u[0] * t + q.v[0] * a * side, q.c[1] - q.u[1] * t + q.v[1] * a * side, q.v[0] * side, q.v[1] * side); if (g !== null && g - 0.03 * Math.abs(o) > best) { best = g - 0.03 * Math.abs(o); to = a; } }
      const y = q.c[1] - q.u[1] * t; if (y < 2) break; if (to !== null) r = to; E.push(r);
    }
    let top = 0, at = 0; for (let i = 5; i < E.length - 5; i++) { const p = Math.min(E[i] - Math.min(...E.slice(0, i)), E[i] - Math.min(...E.slice(i + 1))); if (p > top) { top = p; at = i; } } return { side, top: top * mm, at };
  }).sort((a, b) => b.top - a.top);
  return size[0].top > 3 && size[0].top > 2 * size[1].top ? size[0] : null;
}

export function fitPieces(bone, gray, w, h, { spacing = null, boxes = [] } = {}) {
  const k = 420 / Math.max(w, h), W = Math.round(w * k), H = Math.round(h * k), e = edgeMap(resize(gray, w, h, W, H), W, H, 1.2, 0.8), all = chains(e, boxes.map((b) => ({ x0: b.x0 * k, y0: b.y0 * k, x1: b.x1 * k, y1: b.y1 * k })));
  return all.map((C) => fitChain(bone, e, C, k, spacing)).filter(Boolean).sort((a, b) => b.score - a.score)[0] ?? null;
}
function fitChain(bone, e, C, k, spacing) {
  const { w: W, h: H } = e;
  const lo = bone.bounds[0][1] + 4, hi = bone.bounds[1][1] - 4, A = C[0], Z = C.at(-1), avg = (q) => (q[0] + q[1]) / 2, len = C.slice(1, -1).map((q) => avg(q.down) - avg(q.up)), r = C.reduce((t, q) => t + q.r, 0) / C.length;
  let best = null; const test = (mm, y1, mirror, long) => {
    const ml = mm / long, y2 = y1 + len.reduce((t, v) => t + v, 0) * ml, a0 = Math.max(lo + 45, y1 - (avg(A.down) - avg(A.up)) * ml), z1 = Math.min(hi - 45, y2 + (avg(Z.down) - avg(Z.up)) * ml); if (y1 - a0 < 20 || z1 - y2 < 20) return;
    const a = match(e, bone, lay(bone, A, mm, mirror, a0, y1, y1, avg(A.down), long), mirror, lo, y1 - 8), z = match(e, bone, lay(bone, Z, mm, mirror, y2, z1, y2, avg(Z.up), long), mirror, y2 + 8, hi), wide = sides(bone, (y1 + y2) / 2), off = (wide[1] - wide[0]) / 2 / mm / r - 1; if (a.n < 40 || z.n < 40) return;
    const score = (a.s / a.n + 3 * z.s / z.n) / 4 - 1.5 * Math.max(0, Math.abs(off) - 0.05) - 0.5 * Math.abs(long - 1); if (!best || score > best.score) best = { score, mm, long, y1, y2, a0, z1, mirror, end: [a.s / a.n, z.s / z.n] };
  };
  const base = 13.5 / r, inner = bump(e, A, base), both = inner ? [inner.side] : [1, -1]; for (const f of spacing ? [spacing / k / base] : [0.82, 0.88, 0.94, 1, 1.06, 1.12, 1.18, 1.25]) for (const g of [1, 1.06, 1.12, 1.18]) for (let y = lo + 45; y < hi - 80; y += 5) for (const m of both) if (!inner || Math.abs(y - (avg(A.down) + inner.at) * base * f / g - TIP) < 10) test(base * f, y, m, g);
  if (!best) return null; const b0 = best; for (const f of spacing ? [1] : [0.96, 0.98, 1, 1.02, 1.04]) for (let d = -5; d <= 5; d++) test(b0.mm * f, b0.y1 + d, b0.mirror, b0.long);
  // Every piece in place, with the slant of each break taken from where the edges of its two sides end.
  const { mm, mirror, long } = best, ml = mm / long, T = [lay(bone, A, mm, mirror, best.a0, best.y1, best.y1, avg(A.down), long)], cuts = []; let y = best.y1;
  for (let i = 1; i < C.length; i++) {
    const q = C[i], p = C[i - 1], y3 = i < C.length - 1 ? y + len[i - 1] * ml : best.z1; T.push(lay(bone, q, mm, mirror, y, y3, y, avg(q.up), long));
    const slant = clamp(((p.down[1] - p.down[0]) + (q.up[1] - q.up[0])) / 2, -3.5 * r, 3.5 * r) * ml, x = sides(bone, y), left = mirror > 0 ? 1 : 0; cuts.push([[x[0] - 3, y + (left ? slant : -slant) / 2], [x[1] + 3, y + (left ? -slant : slant) / 2]]); y = y3;
  }
  // The motion of each piece against the one before it. Points in film pixels, y down.
  const back = (t, [x, y]) => { const o = t.map(0, 0), a = [t.ax[0] * mirror, t.ax[1] * mirror], b = t.ay, d = a[0] * b[1] - a[1] * b[0], X = x - o[0], Y = y - o[1]; return [(X * b[1] - Y * b[0]) / d, (a[0] * Y - a[1] * X) / d]; }, up = (q) => q.map((v) => v / k), dir = (t) => Math.atan2(t.ay[1], t.ay[0]);
  const out = cuts.map((c, i) => { const line = c.map((q) => T[0].map(...q)), o = [avg([line[0][0], line[1][0]]), avg([line[0][1], line[1][1]])], to = T[0].map(...back(T[i], T[i + 1].map(...back(T[0], o)))); let turn = -(dir(T[i + 1]) - dir(T[i])) / rad; turn = ((turn + 540) % 360) - 180; return { line: [0, 0.25, 0.5, 0.75, 1].map((v) => up(line[0].map((q, j) => q + (line[1][j] - q) * v))), turn, shift: [(to[0] - o[0]) * mm, -(to[1] - o[1]) * mm] }; });
  // The straightened bone can be longer than the film: how far the last piece reaches past the lower edge.
  let below = 0; for (let v = y; v <= hi + 4; v += 2) { const s = sides(bone, v); if (!s) continue; const q = Z && T.at(-1).map((s[0] + s[1]) / 2, v); if (q[1] < H && q[0] > 0 && q[0] < W) below = Math.max(below, T[0].map((s[0] + s[1]) / 2, v)[1] - H); }
  return { placement: { P: up(T[0].map(...bone.p)), D: up(T[0].map(...bone.d)), w: 1, below: below / k }, mirror, mmPerPx: mm * k, long, sided: !!inner, cuts: out, score: best.score, end: best.end, pieces: C.map((q) => ({ up: q.up, down: q.down, r: q.r })), outlines: T.map((t, i) => ({ y: [i ? [best.y1, ...len.map((_, j) => best.y1 + len.slice(0, j + 1).reduce((s, v) => s + v, 0) * ml)][i - 1] : lo, i < cuts.length ? [best.y1, ...len.map((_, j) => best.y1 + len.slice(0, j + 1).reduce((s, v) => s + v, 0) * ml)][i] : hi], o: bone.outline.map((q) => up(t.map(...q))) })) };
}
