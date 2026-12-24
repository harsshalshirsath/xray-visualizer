// Places the bones of a bent elbow seen from the side. The joint works as a hinge, so its centre is shared: the upper
// arm bone and the forearm each turn about it, and the angle between them is free. The size is searched too.
import { edgeMap } from './register.js';
import { along } from './joint.js';

const rad = Math.PI / 180, clamp = (v, a, b) => Math.min(b, Math.max(a, v));
const points = (c, reach) => { const o = []; for (let i = 0; i < c.length; i += 4) if (Math.abs(c[i + 1]) < reach) o.push([c[i], c[i + 1], c[i + 2], c[i + 3], Math.abs(c[i + 1]) < 40 ? 2.5 : 1]); return o; };
// Bone frame: x to the front of the arm, y down the bone, 0 at the hinge. a: film angle of the bone, from the elbow for the forearm.
// z: thickness of the bone compared with its length.
export const lay = (x, y, a, k, m, z = 1) => ({ ax: m * k * z * Math.sin(a), ay: -m * k * z * Math.cos(a), bx: k * Math.cos(a), by: k * Math.sin(a), tx: x, ty: y });
// How far the elbow is bent, 0 when straight, for the angles of both bones along their length.
export const bend = (h, f, m) => { let d = m * (h - f); while (d > Math.PI) d -= 2 * Math.PI; while (d < -Math.PI) d += 2 * Math.PI; return d / rad; };

// Share of the points with only air just outside them: those lie on the skin, not on bone.
function skin(e, pts, f, k, air) {
  let n = 0, bad = 0; for (const [x, y, ux, uy, w] of pts) { const nx = f.ax * ux + f.bx * uy, ny = f.ay * ux + f.by * uy, l = Math.hypot(nx, ny), X = Math.round(f.ax * x + f.bx * y + f.tx + nx / l * 3.5 * k), Y = Math.round(f.ay * x + f.by * y + f.ty + ny / l * 3.5 * k); if (X < 0 || Y < 0 || X >= e.w || Y >= e.h) continue; n += w; if (e.g[Y * e.w + X] < air) bad += w; }
  return n ? bad / n : 0;
}
// Grey level that parts air from soft tissue (Otsu on the darker part of the film).
function airLevel(g) {
  const n = new Float64Array(64); for (let i = 0; i < g.length; i += 3) n[clamp(Math.floor(g[i] * 64), 0, 63)]++;
  let N = 0, M = 0; for (let i = 0; i < 40; i++) { N += n[i]; M += n[i] * i; } let a = 0, m = 0, best = 0, at = 8; for (let i = 0; i < 39; i++) { a += n[i]; m += n[i] * i; if (!a || a === N) continue; const v = a * (N - a) * (m / a - (M - m) / (N - a)) ** 2; if (v > best) { best = v; at = i + 1; } } return at / 64;
}

// views: { humerus: { turn: points }, fore: { turn: points } }. at: film point of the elbow. mm: mm per film px, if known.
export function fitElbow(views, gray, w, h, { at, wrist = null, mm = null, span = [180, 700] }) {
  // A wrist on the film tells which limb is the forearm, and its distance from the elbow gives the size.
  const FORE = 240, to = wrist && Math.atan2(wrist[1] - at[1], wrist[0] - at[0]), far = wrist && Math.hypot(wrist[0] - at[0], wrist[1] - at[1]), off = (a) => Math.abs(Math.atan2(Math.sin(a - to), Math.cos(a - to)));
  const L = Math.max(w, h), sizes = []; if (mm) sizes.push(1 / mm); else if (wrist) for (let s = 0.84; s <= 1.2; s += 0.045) sizes.push(far / FORE * s); else for (let s = span[0]; s <= span[1]; s *= 1.07) sizes.push(L / s);
  const H = Object.fromEntries(Object.entries(views.humerus).map(([v, c]) => [v, points(c, 230)])), F = Object.fromEntries(Object.entries(views.fore).map(([v, c]) => [v, points(c, 230)]));
  const found = [], air = airLevel(gray);
  for (const k of sizes) {
    const px = 1.5, f = Math.min(1, 1 / (k * px)), W = Math.round(w * f), Q = Math.round(h * f), small = shrink(gray, w, h, W, Q), K = k * f, e = edgeMap(small, W, Q, K, 1.8), c = [at[0] * f, at[1] * f];
    for (const m of [1, -1]) for (let dx = -12; dx <= 12; dx += 4) for (let dy = -12; dy <= 12; dy += 4) {
      const x = c[0] + dx * K, y = c[1] + dy * K, best = (set, v) => { const o = []; for (let a = 0; a < 72; a++) { const t = lay(x, y, a * 5 * rad, K, m, 0.9), r = along(e, set[v], t); o.push(r.on < 0.2 ? -9 : r.s < 0.25 ? r.s : r.s + 0.1 * Math.min(r.on, 0.7) - 0.8 * skin(e, set[v], t, K, air)); } return o; };
      const A = best(H, '0'), B = best(F, '-45,0'); let top = null;
      for (let i = 0; i < 72; i++) if (A[i] > 0) for (let j = 0; j < 72; j++) { if (B[j] <= 0 || wrist && off(j * 5 * rad) > 13 * rad) continue; const b = bend(i * 5 * rad, j * 5 * rad, m); if (b < 15 || b > 150) continue; const s = Math.min(A[i], B[j]) * 0.6 + (A[i] + B[j]) * 0.2 - 0.02 * Math.hypot(dx, dy) / 10; if (!top || s > top.s) top = { s, h: i * 5 * rad, f: j * 5 * rad }; }
      if (top) found.push({ ...top, k, m, x: x / f, y: y / f });
    }
  }
  found.sort((a, b) => b.s - a.s); const top = []; for (const q of found) { if (top.length >= 60) break; if (!top.some((p) => p.m === q.m && Math.abs(Math.log(p.k / q.k)) < 0.06 && Math.hypot(p.x - q.x, p.y - q.y) * 1 < 6 * q.k && Math.abs(p.h - q.h) < 0.2 && Math.abs(p.f - q.f) < 0.2)) top.push(q); }
  const maps = new Map(), fine = (k) => { const n = Math.round(Math.log(k) / 0.05); if (!maps.has(n)) { const f = Math.min(1, 1 / (k * 0.9)), W = Math.round(w * f), Q = Math.round(h * f); maps.set(n, { f, e: edgeMap(shrink(gray, w, h, W, Q), W, Q, k * f, 1.1) }); } return maps.get(n); };
  const value = (q) => { const { f, e } = fine(q.k), z = q.z ?? 0.9, A = lay(q.x * f, q.y * f, q.h, q.k * f, q.m, z), B = lay(q.x * f, q.y * f, q.f, q.k * f, q.m, z), a = along(e, H[q.vh], A), b = along(e, F[q.vf], B); a.s -= 0.8 * (a.skin = skin(e, H[q.vh], A, q.k * f, air)); b.s -= 0.8 * (b.skin = skin(e, F[q.vf], B, q.k * f, air)); const g = bend(q.h, q.f, q.m); return { s: a.on < 0.15 || b.on < 0.15 || g < 10 || g > 155 ? -9 : Math.min(a.s, b.s) * 0.5 + (a.s + b.s) * 0.25 - 0.15 * Math.abs(z - 0.92) - (wrist ? 0.5 * Math.max(0, off(q.f) - 8 * rad) + 0.4 * Math.max(0, Math.abs(Math.log(q.k * FORE / far)) - 0.08) : 0), a, b, g }; };
  for (const q of top) {
    let b = null; for (const vh of Object.keys(H)) for (const vf of Object.keys(F)) { const t = { ...q, vh, vf }, r = value(t); if (!b || r.s > b.r.s) b = { t, r }; }
    let st = [4, 4, 4 * rad, 4 * rad, 0.07, 0.06];
    for (let i = 0; i < 12; i++) {
      for (let j = 0; j < 6; j++) for (const g of [1, -1]) { const t = { z: 0.9, ...b.t }; if (j === 0) t.x += g * st[0] * t.k; if (j === 1) t.y += g * st[1] * t.k; if (j === 2) t.h += g * st[2]; if (j === 3) t.f += g * st[3]; if (j === 4) { if (mm) continue; t.k *= 1 + g * st[4]; } if (j === 5) t.z = clamp(t.z + g * st[5], 0.72, 1.12); const r = value(t); if (r.s > b.r.s) b = { t, r }; }
      if (i === 4 || i === 8) { for (const vh of Object.keys(H)) { const t = { ...b.t, vh }, r = value(t); if (r.s > b.r.s) b = { t, r }; } for (const vf of Object.keys(F)) { const t = { ...b.t, vf }, r = value(t); if (r.s > b.r.s) b = { t, r }; } }
      st = st.map((x) => x * 0.75);
    }
    Object.assign(q, b.t, { s: b.r.s, fit: { humerus: b.r.a, fore: b.r.b }, bent: b.r.g });
  }
  top.sort((a, b) => b.s - a.s); const b = top[0]; if (!b) return null; const other = top.find((q) => q.m !== b.m || Math.abs(Math.log(q.k / b.k)) > 0.15 || Math.abs(q.h - b.h) > 0.35 || Math.abs(q.f - b.f) > 0.35);
  return { ...b, lead: b.s - (other?.s ?? 0), other: other && { m: other.m, k: other.k, s: other.s, bent: other.bent } };
}
function shrink(g, w, h, W, H) { const o = new Float32Array(W * H), F = Math.max(1, Math.round(w / W)); for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) { let s = 0; const X = Math.floor(x * w / W), Y = Math.floor(y * h / H); for (let j = 0; j < F; j++) for (let i = 0; i < F; i++) s += g[Math.min(h - 1, Y + j) * w + Math.min(w - 1, X + i)]; o[y * W + x] = s / (F * F); } return o; }
// Without a wrist the film is most often a close-up. Its long side is then 110 to 240 mm; smaller bones are nearly always a mix-up.
export const CLOSE = [110, 240];
export const closeOk = (r) => !!r && r.s >= 0.5 && r.bent >= 45 && r.fit.humerus.on >= 0.8 && r.fit.fore.on >= 0.5 && r.fit.humerus.skin <= 0.36;
// Whether a fit is close enough to show. Without a wrist on the film the two limbs are easily mixed up, so more is asked.
export const elbowOk = (r, wrist) => !!r && r.bent >= 45 && r.fit.humerus.on >= 0.85 && r.fit.humerus.s >= 0.5 && r.fit.humerus.skin <= 0.25 && r.fit.fore.skin <= 0.45 && (wrist ? r.s >= 0.47 : r.s >= 0.6 && r.lead >= 0.08);
// Placements of the three bones from the fit. meta: the bones as seen in that view.
export function layElbow(r, meta) {
  return Object.fromEntries(Object.entries(meta).map(([k, b]) => { const f = lay(r.x, r.y, k === 'humerus' ? r.h : r.f, r.k, r.m, r.z), put = ([x, y]) => [f.ax * x + f.bx * y + f.tx, f.ay * x + f.by * y + f.ty]; return [k, { P: put(b.p), D: put(b.d), w: r.z }]; }));
}
