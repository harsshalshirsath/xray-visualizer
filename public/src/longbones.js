// Finds long bones (forearm, shin, thigh) on a film without any help.
//
// 1. A coarse search tries every position, angle, size and mirror image of the bones.
// 2. The best starts are ranked by tracking both edges of each shaft along the film.
//    The tracker may bend and widen the bone a little, and may jump sideways once,
//    at a price. A jump that pays for itself is a step in the shaft: a displaced break.
import { boneAffine, bendAt } from './geometry.js';
import { edgeMap } from './register.js';

const rad = Math.PI / 180, clamp = (v, a, b) => Math.min(b, Math.max(a, v));

export function resize(src, w, h, W, H) {
  const out = new Float32Array(W * H), kx = w / W, ky = h / H;
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const x0 = Math.floor(x * kx), x1 = Math.max(x0 + 1, Math.min(w, Math.ceil((x + 1) * kx))), y0 = Math.floor(y * ky), y1 = Math.max(y0 + 1, Math.min(h, Math.ceil((y + 1) * ky)));
    let s = 0, n = 0; for (let j = y0; j < y1; j++) for (let i = x0; i < x1; i++) { s += src[j * w + i]; n++; } out[y * W + x] = s / n;
  }
  return out;
}

function sample(e, x, y, nx, ny) {
  const ix = Math.floor(x), iy = Math.floor(y); if (!(ix >= 1 && iy >= 1 && ix < e.w - 2 && iy < e.h - 2)) return null;
  const fx = x - ix, fy = y - iy, k = iy * e.w + ix, f = (a) => (a[k] * (1 - fx) + a[k + 1] * fx) * (1 - fy) + (a[k + e.w] * (1 - fx) + a[k + e.w + 1] * fx) * fy;
  return clamp(-(f(e.gx) * nx + f(e.gy) * ny), -0.8, 2.2);
}

// What the tracker needs to know about a bone: shaft half-lines and end caps.
const shapes = new WeakMap();
function shape(bone) {
  if (shapes.has(bone)) return shapes.get(bone);
  const o = bone.outline, lo = bone.bounds[0][1], hi = bone.bounds[1][1], st = [], caps = [];
  for (let y = lo + 14; y <= hi - 10; y += 6) {
    let a = 1e9, b = -1e9; o.forEach((p, i) => { const q = o[(i + 1) % o.length]; if ((p[1] > y) === (q[1] > y)) return; const x = p[0] + (q[0] - p[0]) * (y - p[1]) / (q[1] - p[1]); a = Math.min(a, x); b = Math.max(b, x); });
    st.push([y, a, b]);
  }
  o.forEach((b, i) => { const a = o[(i + o.length - 1) % o.length], ex = b[0] - a[0], ey = b[1] - a[1], l = Math.hypot(ex, ey) || 1, y = (a[1] + b[1]) / 2; if (Math.abs(ex / l) > 0.55 && (y < lo + 16 || y > hi - 16)) caps.push([(a[0] + b[0]) / 2, y, ey / l, -ex / l, l, y < 0 ? 0 : 1]); });
  const r = { st, caps, lo, hi }; shapes.set(bone, r); return r;
}

// Bone-to-film map for a placement, in film pixels.
export function frame(bone, p, mirror, mm) {
  const m = boneAffine(bone, [p.P[0] * mm, -p.P[1] * mm], [p.D[0] * mm, -p.D[1] * mm], 1, mirror);
  return { ax: m.a / mm, bx: m.b / mm, tx: m.tx / mm, ay: -m.d / mm, by: -m.e / mm, ty: -m.ty / mm };
}
const at = (f, x, y) => [f.ax * x + f.bx * y + f.tx, f.ay * x + f.by * y + f.ty];

// Follows both edges of the shaft. Returns score, per-station offset and width, and the step.
export function track(e, bone, f, { fine = false, jump = 0, cutAt = null, reach = 9, ends = 0.5, avoid = null, open = false } = {}) {
  const S = shape(bone), dc = fine ? 0.6 : 1.5, R = cutAt !== null || jump ? Math.max(reach, 15) : reach, nc = Math.floor(R / dc) * 2 + 1, c0 = (nc - 1) / 2, F = fine ? [0.6, 0.68, 0.76, 0.84, 0.92, 1, 1.08, 1.16, 1.25, 1.35, 1.46, 1.58] : [0.7, 0.85, 1, 1.18, 1.38], nf = F.length, N = nc * nf;
  const st = fine ? S.st : S.st.filter((_, i) => i % 2 === 0), gap = fine ? 6 : 12, lx = Math.hypot(f.ax, f.ay) || 1, nx = f.ax / lx, ny = f.ay / lx, maxC = Math.max(1, Math.round((fine ? 1.3 : 1.6) / dc)), two = jump > 0 || cutAt !== null;
  const val = st.map(([y, a, b]) => {
    const v = new Float32Array(N), mid = (a + b) / 2, half = (b - a) / 2, sc = fine ? 1.5 : 3, E = new Map();
    const edge = (x, s) => { const k = Math.round(x * 4) * 2 + (s > 0); let r = E.get(k); if (r === undefined) { const p = at(f, x, y); r = sample(e, p[0], p[1], s * nx, s * ny); r ??= -0.05; E.set(k, r); } return r; };
    const H = new Map(), in1 = (x) => { const k = Math.round(x * 2); let r = H.get(k); if (r === undefined) { r = within(avoid, at(f, x, y)) ? 1 : 0; H.set(k, r); } return r; }, hit = (x, h) => (in1(x - h * 0.7) + in1(x) + in1(x + h * 0.7)) / 3;
    for (let i = 0; i < nc; i++) for (let j = 0; j < nf; j++) { const c = (i - c0) * dc, h = half * F[j]; v[i * nf + j] = Math.min(edge(mid + c - h, -1), 1.4) + Math.min(edge(mid + c + h, 1), 1.4) - 0.5 * Math.min(1, Math.abs(c) / 14) - 0.6 * Math.abs(Math.log(F[j])) - (avoid && y > S.lo * 0.55 && y < S.hi * 0.62 ? 0.9 * hit(mid + c, half * F[j]) : 0); }
    return v;
  });
  const layers = two ? 2 : 1, back = [], score = new Float32Array(N * 2).fill(-1e9); score.set(val[0]);
  let cur = score; if (two) for (let i = N; i < 2 * N; i++) cur[i] = -1e9;
  for (let s = 1; s < st.length; s++) {
    const nxt = new Float32Array(N * 2).fill(-1e9), bk = new Int32Array(N * 2).fill(-1);
    for (let L = 0; L < layers; L++) for (let i = 0; i < nc; i++) for (let j = 0; j < nf; j++) {
      let b = -1e9, from = -1; const o = L * N;
      for (let di = -maxC; di <= maxC; di++) { const I = i + di; if (I < 0 || I >= nc) continue; for (let dj = -1; dj <= 1; dj++) { const J = j + dj; if (J < 0 || J >= nf) continue; const v = cur[o + I * nf + J] - 0.28 * Math.abs(di) * dc - 0.1 * Math.abs(dj); if (v > b) { b = v; from = o + I * nf + J; } } }
      nxt[o + i * nf + j] = b + val[s][i * nf + j]; bk[o + i * nf + j] = from;
    }
    const allowed = two && s > 1 && s < st.length - 2 && (cutAt === null ? st[s][0] > S.lo * 0.5 && st[s][0] < S.hi * 0.6 : st[s][0] > cutAt && st[s - 1][0] <= cutAt);
    if (allowed) { let b = -1e9, from = -1; for (let i = 0; i < N; i++) if (cur[i] > b) { b = cur[i]; from = i; } for (let i = 0; i < N; i++) { const v = b - jump + val[s][i]; if (v > nxt[N + i]) { nxt[N + i] = v; bk[N + i] = from; } } }
    back.push(bk); cur = nxt;
  }
  let b = -1e9, q = 0; for (let i = 0; i < N * layers; i++) if ((cutAt === null || i >= N) && cur[i] > b) { b = cur[i]; q = i; }
  const pathC = [], pathW = []; let step = null;
  for (let s = st.length - 1; s >= 0; s--) { const i = q % N; pathC[s] = (Math.floor(i / nf) - c0) * dc; pathW[s] = F[i % nf]; if (s) { const p = back[s - 1][q]; if (q >= N && p < N) step = s; q = p; } }
  // On a close-up only the part of the bone that is on the film is judged.
  // Running off the end of the film is fine, running off its side is not.
  const on = (y) => [0, -14, 14, -28, 28].some((x) => { const p = at(f, x, y); return p[0] >= 1 && p[1] >= 1 && p[0] < e.w - 2 && p[1] < e.h - 2; }), inside = open ? st.filter(([y]) => on(y)).length : st.length;
  if (open && inside < 3) return { score: -9, shaft: -9, ends: [-1, -1], y: st.map((s) => s[0]), c: pathC, w: pathW, step: null };
  const shaft = (b + 0.1 * (st.length - inside)) / inside / 2, endS = [0, 1].map((end) => {
    let best = -1; const c = end ? pathC.at(-1) : pathC[0], w = end ? pathW.at(-1) : pathW[0];
    for (const dy of fine ? [0] : [-3, 0, 3]) { let t = 0, n = 0; for (const [x, y, ux, uy, l, k] of S.caps) { if (k !== end) continue; const p = at(f, x * w + c, y + dy), r = sample(e, p[0], p[1], (f.ax * ux + f.bx * uy) / lx, (f.ay * ux + f.by * uy) / lx); n += l; if (r > 0 && e.g) { // the edge of the exposed area is not a bone end
        const o = at(f, x * w + c + 7 * ux, y + dy + 7 * uy), ix = Math.round(o[0]), iy = Math.round(o[1]); if (ix < 0 || iy < 0 || ix >= e.w || iy >= e.h || e.g[iy * e.w + ix] < 0.04) continue; }
      t += l * (r ?? 0); } best = Math.max(best, Math.min(1, t / (n || 1))); }
    return best;
  });
  const seen = open ? [S.lo, S.hi].flatMap((y, i) => on(y) ? [endS[i]] : []) : endS;
  return { score: shaft + ends * (seen.length ? seen.reduce((a, v) => a + v, 0) / seen.length : 0), shaft, ends: endS, y: st.map((s) => s[0]), c: pathC, w: pathW, step };
}

const within = (poly, [x, y]) => { let c = false; for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) if ((poly[i][1] > y) !== (poly[j][1] > y) && x < (poly[j][0] - poly[i][0]) * (y - poly[i][1]) / (poly[j][1] - poly[i][1]) + poly[i][0]) c = !c; return c; };
const outline = (bone, p, mirror, mm) => { const f = frame(bone, p, mirror, mm); return bone.outline.map(([x, y]) => { const [c, w] = bendAt(p.bend, y); return at(f, x * w + c, y); }); };

export function relations(bones, keys) {
  const rest = (k) => { const [p, d] = bones[k].rest; return { c: [(p[0] + d[0]) / 2, (p[1] + d[1]) / 2], a: Math.atan2(d[0] - p[0], d[1] - p[1]) }; }, R0 = rest(keys.at(-1));
  return Object.fromEntries(keys.map((k) => { const r = rest(k); return [k, { x: r.c[0] - R0.c[0], y: r.c[1] - R0.c[1], a: r.a, main: k === keys.at(-1) }]; }));
}
// X: centre of the main bone on the film, direction of the limb (radians, y down), px per mm.
// X[4], X[5]: how far the smaller bone sits from its usual place beside the main one, in mm and
// radians. A rolled limb needs this.
function pose(bone, r0, X, mirror) {
  const r = r0.main ? r0 : { x: r0.x + (X[4] ?? 0), y: r0.y, a: r0.a + (X[5] ?? 0) }, ux = Math.cos(X[2]), uy = Math.sin(X[2]), vx = -uy * mirror, vy = ux * mirror, a = X[2] + r.a * mirror, cx = X[0] + (ux * r.y + vx * r.x) * X[3], cy = X[1] + (uy * r.y + vy * r.x) * X[3], k = X[3], c = Math.cos(a), s = Math.sin(a);
  return { ax: -s * mirror * k, ay: c * mirror * k, bx: c * k, by: s * k, tx: cx, ty: cy };
}

export function fitLong(bones, keys, gray, w, h, { spacing = null, onProgress, ends = null, near = null } = {}) {
  // near: what is already known. angle and spread: direction from the body end to the far end.
  // view: how much of the body the film can show corner to corner, smallest and largest, in mm.
  // breaks: [x, y, reach in mm] of breaks seen in these bones. Each must lie on one of the shafts.
  // far: where the far end lies, within reach bone mm. body and bodyReach: the same for the body end. mirror: which way round.
  const half = (bones[keys.at(-1)].bounds[1][1] - bones[keys.at(-1)].bounds[0][1]) / 2, turnOff = (a, b) => Math.abs(Math.atan2(Math.sin(a - b), Math.cos(a - b)));
  const rel = relations(bones, keys);
  // The far end is judged by the middle between the two bones.
  const beside1 = keys.length < 2 ? 0 : (() => { const [a, b] = keys.map((k) => rel[k]), h = (bones[keys[0]].bounds[1][1] - bones[keys[0]].bounds[0][1]) / 2; return (a.x - Math.sin(a.a) * h - b.x + Math.sin(b.a) * h) / 2; })();
  // The body end: the shin bone alone carries the knee, both forearm bones share the elbow.
  const head = (() => { const e = (keys.includes('tibia') ? ['tibia'] : keys).map((k) => { const r = rel[k], h = (bones[k].bounds[1][1] - bones[k].bounds[0][1]) / 2; return [r.y - h, r.x + Math.sin(r.a) * h]; }); return [0, 1].map((i) => e.reduce((t, q) => t + q[i], 0) / e.length); })();
  const tip = (X, mirror) => { const u = [Math.cos(X[2]), Math.sin(X[2])], l = half + (near.inset ?? 0), q = beside1 * mirror; return [X[0] + (u[0] * l - u[1] * q) * X[3], X[1] + (u[1] * l + u[0] * q) * X[3]]; };
  const fits = (X, mirror) => { if (!near) return true; if (near.mirror && near.mirror !== mirror || turnOff(X[2], near.angle) > near.spread) return false; if (near.body) { const c = Math.cos(X[2]), z = Math.sin(X[2]), [l, v] = head, q = [X[0] + (c * l - z * v * mirror) * X[3], X[1] + (z * l + c * v * mirror) * X[3]]; if (Math.hypot(q[0] - near.body[0], q[1] - near.body[1]) >= near.bodyReach * X[3]) return false; }
    if (near.breaks && !near.breaks.every((q) => keys.some((k) => { const f = pose(bones[k], rel[k], X, mirror), m = X[3] ** 2, dx = q[0] - f.tx, dy = q[1] - f.ty, x = (dx * f.ax + dy * f.ay) / m, y = (dx * f.bx + dy * f.by) / m, [lo, hi] = [0, 1].map((i) => bones[k].bounds[i][1]); return Math.abs(x) < q[2] && y > lo && y < hi; }))) return false;
    if (!near.far) return true; const t = tip(X, mirror); return Math.hypot(t[0] - near.far[0], t[1] - near.far[1]) < near.reach * X[3]; };
  const total = Math.max(...keys.map((k) => bones[k].bounds[1][1] - bones[k].bounds[0][1])), diag = Math.hypot(w, h);
  const segs = Object.fromEntries(keys.map((k) => { const o = bones[k].outline, out = []; for (let i = 1; i < o.length; i += 2) { const a = o[i - 1], b = o[i], ex = b[0] - a[0], ey = b[1] - a[1], l = Math.hypot(ex, ey) || 1; out.push([(a[0] + b[0]) / 2, (a[1] + b[1]) / 2, ey / l, -ex / l]); } return [k, out]; }));
  const cache = new Map(), edges = (k, mm) => { const id = `${mm}_${Math.round(Math.log(k) / 0.15)}`; if (!cache.has(id)) cache.set(id, edgeMap(gray, w, h, k, mm)); return cache.get(id); };
  const rough = (e, X, mirror) => { let s = 0, n = 0, all = 0; for (const b of keys) { const f = pose(bones[b], rel[b], X, mirror), k = X[3]; for (const [x, y, nx, ny] of segs[b]) { const p = at(f, x, y), r = sample(e, p[0], p[1], (f.ax * nx + f.bx * ny) / k, (f.ay * nx + f.by * ny) / k); all++; if (r !== null || !near?.close) n++; if (r !== null) s += r; } } return n < all * 0.15 ? -1 : s / n; };
  // Two bones may cross on the film, but not at the far end, where they lie side by side.
  const apart = (X) => { if (keys.length < 2 || !X[4] && !X[5]) return 0; const [a, b] = keys.map((k) => rel[k]), h = (bones[keys[0]].bounds[1][1] - bones[keys[0]].bounds[0][1]) / 2, g = (x, t) => x - Math.sin(t) * h, was = g(a.x, a.a) - g(b.x, b.a), is = g(a.x + X[4], a.a + X[5]) - g(b.x, b.a); return 0.004 * Math.abs(X[4]) + 0.3 * Math.abs(X[5]) + 0.05 * Math.max(0, Math.abs(was) * 0.75 - is * Math.sign(was)); };
  const judge = (e, X, mirror, opt) => keys.reduce((s, b) => s + track(e, bones[b], pose(bones[b], rel[b], X, mirror), opt).score, 0) / keys.length - apart(X);
  // The same, but the main bone may not use the edges of the bone already placed next to it.
  const strict = (e, X, mirror, opt) => { let s = 0, avoid = null; for (const b of keys) { const f = pose(bones[b], rel[b], X, mirror); s += track(e, bones[b], f, { ...opt, avoid }).score; avoid = bones[b].outline.map(([x, y]) => at(f, x, y)); } return s / keys.length - apart(X); }, fine = near && keys.length === 2 ? strict : judge;
  // Where the middle of the bone may lie. On a close-up that can be off the film, so it is counted from the joint.
  const area = (t, k, W, H, f) => {
    if (!near?.close) return [W * 0.05, H * (near ? 0 : 0.2), W * 0.95, H * (near ? 1 : 0.8)];
    const g = near.far ? -1 : 1, a = near.far ?? near.body, r = ((near.far ? near.reach : near.bodyReach) + 14) * k * f, c = [0, 1].map((i) => (a[i] + g * [Math.cos(t), Math.sin(t)][i] * half * k) * f); return turnOff(t, near.angle) > near.spread ? [1, 1, 0, 0] : [c[0] - r, c[1] - r, c[0] + r, c[1] + r];
  };
  let pool = [];
  if (ends) { // the person tapped the two ends of the limb
    const [a, b] = ends, L = Math.hypot(b[0] - a[0], b[1] - a[1]), ang = Math.atan2(b[1] - a[1], b[0] - a[0]);
    for (const mirror of [1, -1]) for (const f of [0.95, 1, 1.05]) pool.push({ s: 1, mirror, X: [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2, ang, L / total * f] });
  } else {
    const scales = spacing ? [1 / spacing] : near?.view ? Array.from({ length: 12 }, (_, i) => diag / near.view[1] * (near.view[1] / near.view[0]) ** (i / 11)) : near?.close ? Array.from({ length: 15 }, (_, i) => 0.6 * diag / total * 1.13 ** i) : near?.scale ? [0.62, 0.7, 0.78, 0.87, 0.96, 1.06, 1.17, 1.3, 1.45].map((v) => near.scale * v) : Array.from({ length: 11 }, (_, i) => 0.5 * diag / total * 1.09 ** i);
    scales.forEach((k, si) => {
      const px = total / 125, W = Math.max(24, Math.round(w / k / px)), H = Math.max(24, Math.round(h / k / px)), g = resize(gray, w, h, W, H), e = edgeMap(g, W, H, 1 / px, 1.5 * px), f = W / w, found = [];
      for (let t = 0; t < 60; t++) for (const mirror of [1, -1]) for (let [x0, y0, x1, y1] = area(t * 6 * rad, k, W, H, f), cy = y0; cy <= y1; cy += 3) for (let cx = x0; cx <= x1; cx += 3) { if (!fits([cx / f, cy / f, t * 6 * rad, k], mirror)) continue; const s = rough(e, [cx, cy, t * 6 * rad, k * f], mirror); if (s > 0.15) found.push({ s, X: [cx / f, cy / f, t * 6 * rad, k], mirror }); }
      found.sort((a, b) => b.s - a.s); pool.push(...thin(found, 9)); onProgress?.((si + 1) / scales.length * 0.4);
    });
  }
  if (!pool.length) return null;
  const opt = { jump: 1.8, open: !!near?.close };
  // Shafts look alike all the way along, so slide and stretch each start before ranking.
  pool.forEach((p, i) => {
    const e = edges(p.X[3], 1.6), k = p.X[3]; let b = { s: judge(e, p.X, p.mirror, opt), X: p.X };
    for (const d of ends ? [-10, 0, 10] : [-60, -45, -30, -15, 0, 15, 30, 45, 60]) for (const f of spacing || ends ? [1] : [0.92, 1, 1.08]) { const X = [p.X[0] + Math.cos(p.X[2]) * d * k, p.X[1] + Math.sin(p.X[2]) * d * k, p.X[2], k * f, 0, 0]; if (!fits(X, p.mirror)) continue; const s = judge(e, X, p.mirror, opt); if (s > b.s) b = { s, X }; }
    p.s = b.s; p.X = b.X; if (i % 8 === 0) onProgress?.(0.4 + 0.3 * i / pool.length);
  });
  pool = thin(pool.sort((a, b) => b.s - a.s), 8);
  pool.forEach((p, i) => {
    const e = edges(p.X[3], 1.2), k = p.X[3]; const roll = near && keys.length === 2; let st = [5 * k, 5 * k, 3 * rad, spacing ? 0 : 0.04 * k, roll ? 4 : 0, roll ? 3 * rad : 0]; p.X[4] ??= 0; p.X[5] ??= 0; p.s = fine(e, p.X, p.mirror, opt);
    for (let it = 0; it < (roll ? 8 : 5); it++) { for (let j = 0; j < 6; j++) for (const g of [1, -1]) { if (!st[j]) continue; const X = p.X.slice(); if (j < 2) { const a = X[2] + (j ? Math.PI / 2 : 0); X[0] += Math.cos(a) * g * st[0]; X[1] += Math.sin(a) * g * st[0]; } else X[j] += g * st[j]; if (Math.abs(X[4]) > 14 || Math.abs(X[5]) > 7 * rad) continue; if (!fits(X, p.mirror)) continue; const s = fine(e, X, p.mirror, opt); if (s > p.s) { p.s = s; p.X = X; break; } } st = st.map((v) => v * (roll ? 0.8 : 0.7)); }
    onProgress?.(0.7 + 0.25 * (i + 1) / pool.length);
  });
  pool.sort((a, b) => b.s - a.s); const r = pool[0], mm = 1 / r.X[3], placements = {}, steps = [], fit = {}; let beside = null;
  for (const k of keys) {
    const b = bones[k], f = pose(b, rel[k], r.X, r.mirror); placements[k] = { P: at(f, ...b.p), D: at(f, ...b.d), w: 1 };
    const q = settle(b, placements[k], gray, w, h, r.mirror, mm, { map: edges(r.X[3], 0.8), find: false, avoid: near ? beside : null }); placements[k] = q.placement; beside = outline(b, q.placement, r.mirror, mm); fit[k] = { shaft: +q.shaft.toFixed(2), ends: q.ends.map((v) => +v.toFixed(2)) }; if (q.step) steps.push({ bone: k, ...q.step });
  }
  // A displaced break shows as the same sideways step in most of the good placements.
  const seen = []; if (near) for (const p of pool.slice(0, 6)) { let avoid = null; for (const k of keys) { const b = bones[k], f = pose(b, rel[k], p.X, p.mirror), pl = { P: at(f, ...b.p), D: at(f, ...b.d) }, q = settle(b, pl, gray, w, h, p.mirror, 1 / p.X[3], { find: true, avoid }), s = q.step; avoid = outline(b, pl, p.mirror, 1 / p.X[3]); if (s && Math.abs(s.side) > 3.5) seen.push({ p, bone: k, at: at(f, 0, s.y), side: s.side, turn: s.turn, gain: s.gain }); } }
  const other = pool.find((p) => Math.abs(Math.sin((p.X[2] - r.X[2]) / 2)) > 0.3 || Math.hypot(p.X[0] - r.X[0], p.X[1] - r.X[1]) > 25 * r.X[3]);
  return { placements, mirror: r.mirror, mmPerPx: mm, score: r.s, lead: other ? r.s - other.s : 1, steps, fit, seen: seen.map(({ p, ...q }) => ({ ...q, rank: pool.indexOf(p) })), tries: pool.map((p) => ({ s: +p.s.toFixed(3), m: p.mirror, X: p.X.map((v) => +v.toFixed(2)) })) };
}
function thin(list, n) { const out = []; for (const p of list) { if (out.length >= n) break; if (!out.some((q) => q.mirror === p.mirror && Math.hypot(q.X[0] - p.X[0], q.X[1] - p.X[1]) < 12 * p.X[3] && Math.abs(Math.sin((q.X[2] - p.X[2]) / 2)) < 0.07 && Math.abs(Math.log(q.X[3] / p.X[3])) < 0.06)) out.push(p); } return out; }

const lineFit = (y, c) => { const n = y.length, my = y.reduce((a, b) => a + b, 0) / n, mc = c.reduce((a, b) => a + b, 0) / n; let u = 0, v = 0; y.forEach((t, i) => { u += (t - my) * (c[i] - mc); v += (t - my) ** 2; }); const s = n > 2 ? u / v : 0; return { s, at: (t) => mc + s * (t - my) }; };

// Bends a placed bone onto its edges. cutAt (bone mm) says where a break is known to be.
// step: how the far piece has moved, in bone millimetres and degrees.
export function settle(bone, p, gray, w, h, mirror, mm, { map = null, cutAt = null, find = true, reach = 9, avoid = null } = {}) {
  const e = map ?? edgeMap(gray, w, h, 1 / mm, 0.8), f = frame(bone, p, mirror, mm), plain = track(e, bone, f, { fine: true, reach, avoid });
  const broken = cutAt !== null || find ? track(e, bone, f, { fine: true, cutAt, jump: cutAt === null ? 2.6 : 0 }) : null; let r = plain, step = null;
  if (broken?.step) {
    const i = broken.step, A = lineFit(broken.y.slice(Math.max(0, i - 9), i), broken.c.slice(Math.max(0, i - 9), i)), B = lineFit(broken.y.slice(i, i + 9), broken.c.slice(i, i + 9)), y0 = cutAt ?? (broken.y[i] + broken.y[i - 1]) / 2, side = B.at(y0) - A.at(y0), turn = Math.atan(B.s - A.s) / rad;
    if (cutAt !== null || Math.abs(side) > 2.5 || Math.abs(turn) > 6) { step = { y: y0, side, turn, gain: broken.shaft - plain.shaft }; r = { ...broken, c: broken.c.map((c, j) => j < i ? c : c - side - (B.s - A.s) * (broken.y[j] - y0)) }; }
  }
  const smooth = (v) => v.map((_, i) => { let s = 0, n = 0; for (let j = Math.max(0, i - 2); j <= Math.min(v.length - 1, i + 2); j++) { const g = 3 - Math.abs(i - j); s += v[j] * g; n += g; } return s / n; });
  return { placement: { P: p.P, D: p.D, w: 1, bend: { y0: r.y[0], dy: r.y[1] - r.y[0], c: smooth(r.c).map((v) => +v.toFixed(2)), w: smooth(r.w).map((v) => +v.toFixed(3)) } }, step, shaft: plain.shaft, ends: r.ends };
}

// Places bones from taps on their two ends: { key: [body end, far end] } in film pixels.
export function placeByTaps(bones, keys, taps, gray, w, h) {
  const end = (b, far) => { const y = b.bounds[far ? 1 : 0][1], q = b.outline.filter((p) => Math.abs(p[1] - y) < 12); return [q.reduce((a, p) => a + p[0], 0) / q.length, y + (far ? -4 : 4)]; };
  const run = (mirror) => {
    const placements = {}, scale = [], fit = {}, raw = {};
    for (const k of keys) {
      const b = bones[k], a = end(b, false), c = end(b, true), [s, t] = taps[k].map(([x, y]) => [x, -y]), e = [(c[0] - a[0]) * mirror, c[1] - a[1]], f = [t[0] - s[0], t[1] - s[1]], n = e[0] ** 2 + e[1] ** 2, r = [(f[0] * e[0] + f[1] * e[1]) / n, (f[1] * e[0] - f[0] * e[1]) / n];
      const map = ([x, y]) => { const q = [(x - a[0]) * mirror, y - a[1]]; return [s[0] + r[0] * q[0] - r[1] * q[1], -(s[1] + r[1] * q[0] + r[0] * q[1])]; };
      raw[k] = { P: map(b.p), D: map(b.d), w: 1 }; scale.push(Math.hypot(...r));
    }
    const mm = scale.length / scale.reduce((a, b) => a + b, 0), map = edgeMap(gray, w, h, 1 / mm, 0.8); let score = 0, avoid = null;
    for (const k of keys) { const q = settle(bones[k], raw[k], gray, w, h, mirror, mm, { map, find: false, reach: 12, avoid }); avoid = outline(bones[k], q.placement, mirror, mm); placements[k] = q.placement; fit[k] = +q.shaft.toFixed(2); score += q.shaft / keys.length; }
    return { placements, mirror, mmPerPx: mm, score, fit };
  };
  if (keys.length === 1) { const [a, b] = [run(1), run(-1)]; return a.score >= b.score ? a : b; }
  return run(sideOf(bones, keys, taps));
}

// Which way round two neighbouring bones lie: 1 as in the model, -1 mirrored. It compares the
// side the second bone lies on at the far ends. at: { key: [body end, far end] } in film pixels.
export function sideOf(bones, keys, at) {
  const [k1, k2] = keys, [a, b] = at[k1], c = at[k2][1], onFilm = (b[0] - a[0]) * -(c[1] - b[1]) + (b[1] - a[1]) * (c[0] - b[0]), far = (k) => bones[k].rest[1], near = bones[k1].rest[0], atRest = (far(k1)[0] - near[0]) * (far(k2)[1] - far(k1)[1]) - (far(k1)[1] - near[1]) * (far(k2)[0] - far(k1)[0]);
  return onFilm * atRest >= 0 ? 1 : -1;
}

// Looks for a loose piece that has moved further than settle can follow: a straight piece of shaft, as wide
// as the bone above the cut, with a clear edge on both sides. Returns null unless it is clearly better
// than the place settle found. r: what settle returned.
export function seekPiece(bone, p, r, gray, w, h, mirror, mm, cutAt) {
  const e = edgeMap(gray, w, h, 1 / mm, 0.8), f = frame(bone, p, mirror, mm), S = shape(bone), b = r.placement.bend, i0 = S.st.findIndex(([y]) => y > cutAt); if (i0 < 4 || S.st.length - i0 < 5) return null;
  const up = S.st.slice(Math.max(0, i0 - 9), i0).map(([y], i) => [y, b.c[Math.max(0, i0 - 9) + i], b.w[Math.max(0, i0 - 9) + i]]), A = lineFit(up.map((q) => q[0]), up.map((q) => q[1])), wide = clamp(up.reduce((t, q) => t + q[2], 0) / up.length, 0.8, 1.25), c0 = A.at(cutAt);
  const st = S.st.filter(([y]) => y > cutAt + 6 && y < Math.min(cutAt + 85, S.hi - 30)); if (st.length < 5) return null;
  const lx = Math.hypot(f.ax, f.ay), nx = f.ax / lx, ny = f.ay / lx;
  const rate = (side, turn, k) => {
    const g = Math.tan(turn * rad), c = Math.cos(turn * rad), s = Math.sin(turn * rad), ly = Math.hypot(f.bx, f.by), vx = f.bx / ly, vy = f.by / ly; let t = 0, n = 0;
    for (const [y, a, z] of st) { const mid = (a + z) / 2 + c0 + side + (y - cutAt) * g, half = (z - a) / 2 * wide * k / c, L = at(f, mid - half, y), R = at(f, mid + half, y), ux = nx * c - vx * s, uy = ny * c - vy * s, l = sample(e, L[0], L[1], -ux, -uy), q = sample(e, R[0], R[1], ux, uy); if (l === null || q === null) continue; n++; t += Math.min(l, q, 1.2) + 0.25 * Math.min(l + q, 2.4); }
    return n < 4 ? -9 : t / n - 0.006 * Math.abs(side) - 0.004 * Math.abs(turn);
  };
  let best = { s: -9 }; for (let side = -32; side <= 32; side += 1.5) for (let turn = -45; turn <= 45; turn += 3) for (const k of [0.88, 1, 1.12]) { const s = rate(side, turn, k); if (s > best.s) best = { s, side, turn, k }; }
  for (const d of [0.7, 0.35]) for (const a of [-1, 0, 1]) for (const t of [-1, 0, 1]) { const side = best.side + a * d, turn = best.turn + t * d * 2, s = rate(side, turn, best.k); if (s > best.s) best = { ...best, s, side, turn }; }
  const old = r.step ?? { side: 0, turn: 0 }, was = Math.max(...[0.88, 1, 1.12].flatMap((k) => [-2, -1, 0, 1, 2].flatMap((a) => [-4, -2, 0, 2, 4].map((t) => rate(old.side + a, old.turn + t, k)))));
  const bend = { ...b, c: b.c.map((v, i) => i < i0 ? v : +c0.toFixed(2)), w: b.w.map((v, i) => i < i0 ? v : +(wide * best.k).toFixed(3)) };
  return { s: +best.s.toFixed(2), was: +was.toFixed(2), step: { y: cutAt, side: best.side, turn: best.turn }, placement: { ...r.placement, bend } };
}

// A bone placed by its far piece alone, up to a break that has moved. Looks for the piece above the break: a straight
// piece of shaft of the right width, first its side and direction, then where its broken end lies.
// box: the marked break on the film. Returns the placement of the upper piece, the cut, and how the far piece has moved.
// over: the pieces lie over each other, so that each hides one edge of the other. Its clearer edge then shows where a piece ends.
export function seekUpper(bone, p, box, gray, w, h, mirror, mm, over = false) {
  const e = edgeMap(gray, w, h, 1 / mm, 0.8), f = frame(bone, p, mirror, mm), S = shape(bone), m = f.ax * f.ax + f.ay * f.ay, own = (x, y) => [((x - f.tx) * f.ax + (y - f.ty) * f.ay) / m, ((x - f.tx) * f.bx + (y - f.ty) * f.by) / (f.bx ** 2 + f.by ** 2)];
  const C = [[box.x0, box.y0], [box.x1, box.y0], [box.x1, box.y1], [box.x0, box.y1]].map((q) => own(...q)), mid = own((box.x0 + box.x1) / 2, (box.y0 + box.y1) / 2), half = (Math.max(...C.map((q) => q[1])) - Math.min(...C.map((q) => q[1]))) / 2, lx = Math.hypot(f.ax, f.ay), ly = Math.hypot(f.bx, f.by); let nx = f.ax / lx, ny = f.ay / lx, vx = f.bx / ly, vy = f.by / ly;
  const wide = (y) => { const q = S.st.reduce((a, b) => Math.abs(b[0] - y) < Math.abs(a[0] - y) ? b : a); return [(q[1] + q[2]) / 2, (q[2] - q[1]) / 2]; }, [c0, r0] = wide(mid[1]);
  // The thigh bone is bowed, so its own direction at the break counts, not the line between its ends.
  if (over) { const a = at(f, wide(mid[1] - 45)[0], mid[1] - 45), b = at(f, wide(mid[1] + 15)[0], mid[1] + 15), l = Math.hypot(b[0] - a[0], b[1] - a[1]), g = Math.sign(vx * ny - vy * nx) || 1; [vx, vy] = [(b[0] - a[0]) / l, (b[1] - a[1]) / l]; [nx, ny] = [-vy * g, vx * g]; }
  // Both edges at a point t mm along a line through o at an angle; the weaker of the two counts.
  const pair = (o, turn, t, r, one = false) => { const c = Math.cos(turn), s = Math.sin(turn), dx = vx * c + nx * s, dy = vy * c + ny * s, ux = nx * c - vx * s, uy = ny * c - vy * s, k = 1 / mm, x = o[0] + dx * t * k, y = o[1] + dy * t * k, a = sample(e, x - ux * r * k, y - uy * r * k, -ux, -uy), b = sample(e, x + ux * r * k, y + uy * r * k, ux, uy); return a === null || b === null ? null : one ? Math.min(1.2, Math.max(a, b)) : Math.min(a, b, 1.2) + 0.25 * Math.min(a + b, 2.4); };
  // The far piece: from below the box up to where its edges stop. off: a piece that is slightly bowed is followed sideways.
  const stop = (o, turn, r, from, to, step) => { let sum = 0, best = 0, end = from, off = 0; for (let t = from; step > 0 ? t <= to : t >= to; t += step) { let v = pair(o, turn, t, r, over); if (v === null) break; if (over) { let to = off; v = -9; for (const d of [0, -1, 1]) { const x = off + d, q = pair([o[0] + nx * x / mm, o[1] + ny * x / mm], turn, t, r, true); if (q !== null && q - 0.05 * Math.abs(d) > v) { v = q - 0.05 * Math.abs(d); to = x; } } off = to; } sum += v - 0.55; if (sum > best) { best = sum; end = t; } if (sum < best - 3) break; } return end; };
  const base = at(f, c0, mid[1]), lowEnd = Math.min(half, stop(base, 0, r0, over ? half * 0.4 : half + 14, over ? -half - 10 : -half, -1)), cut = mid[1] + lowEnd;
  let best = { s: -9 }; const rate = (side, turn, k) => { const o = [base[0] + nx * side / mm, base[1] + ny * side / mm]; let t = 0, n = 0; for (let y = 8 + half * 0.6; y <= 80 + half; y += 4) { const v = pair(o, turn, -y, r0 * k); if (v === null) continue; n++; t += v; } return n < 5 ? -9 : t / n - 0.004 * Math.abs(side) - 0.12 * Math.abs(turn); };
  // The marked box holds both broken ends, so the upper piece passes through it too.
  const X = C.map((q) => q[0] - c0), x0 = Math.min(...X) + 0.3 * r0, x1 = Math.max(...X) - 0.3 * r0;
  for (let side = -34; side <= 34; side += 1.5) if (side >= Math.min(x0, -3) && side <= Math.max(x1, 3)) for (let a = -45; a <= 45; a += 3) for (const k of [0.88, 1, 1.12]) { const s = rate(side, a * rad, k); if (s > best.s) best = { s, side, turn: a * rad, k }; }
  for (const d of [0.8, 0.4]) for (const a of [-1, 0, 1]) for (const b of [-1, 0, 1]) { const side = best.side + a * d, turn = best.turn + b * d * 2 * rad, s = rate(side, turn, best.k); if (s > best.s) best = { ...best, s, side, turn }; }
  if (best.s < 0) return null;
  const o = [base[0] + nx * best.side / mm, base[1] + ny * best.side / mm], upEnd = Math.max(-half, stop(o, best.turn, r0 * best.k, over ? -half * 0.4 : -half - 14, over ? half + 10 : half, 1));
  // The rigid motion that takes the bone, as the far piece has it, to where the upper piece is: the two broken ends meet.
  const c = Math.cos(best.turn), s = Math.sin(best.turn), A = at(f, wide(cut)[0], cut), dx = vx * c + nx * s, dy = vy * c + ny * s, B = [o[0] + dx * upEnd / mm, o[1] + dy * upEnd / mm], sg = Math.sign(vx * ny - vy * nx) || 1, go = ([x, y]) => { const X = x - A[0], Y = y - A[1]; return [B[0] + X * c - Y * s * sg, B[1] + X * s * sg + Y * c]; };
  const [, r] = wide(cut), line = [-r - 3, 0, r + 3].map((x) => go(at(f, wide(cut)[0] + x, cut)));
  return { s: +best.s.toFixed(2), placement: { P: go(p.P), D: go(p.D), w: 1 }, line, turn: best.turn * sg / rad, shift: [(A[0] - B[0]) * mm, -(A[1] - B[1]) * mm], cut };
}

// How well both edges of a placed bone follow the film between two heights of the bone: the weaker edge counts, and it
// may be a little way off. Bones laid beside the real ones score low here, however well their ends fit.
export function edgesAlong(bone, p, gray, w, h, mirror, mm, from, to, map = null) {
  const e = map ?? edgeMap(gray, w, h, 1 / mm, 0.8), f = frame(bone, p, mirror, mm), lx = Math.hypot(f.ax, f.ay), nx = f.ax / lx, ny = f.ay / lx; let t = 0, n = 0;
  for (const [y, a, z] of shape(bone).st) { if (y < from || y > to) continue; let best = null; for (let d = -3; d <= 3; d += 1) { const L = at(f, a + d, y), R = at(f, z + d, y), l = sample(e, L[0], L[1], -nx, -ny), r = sample(e, R[0], R[1], nx, ny); if (l !== null && r !== null) best = Math.max(best ?? -9, Math.min(l, r, 1.2) - 0.03 * Math.abs(d)); } if (best !== null) { t += best; n++; } }
  return n > 3 ? t / n : null;
}

// The joint end of a bone has turned away from its shaft: turns the placed bone about that end until its edges
// below the marked box follow the film. Returns the placement and how much better it fits than before.
export function seekLower(bone, p, box, gray, w, h, mirror, mm) {
  const e = edgeMap(gray, w, h, 1 / mm, 0.8), hi = bone.bounds[1][1], L = Math.hypot(p.D[0] - p.P[0], p.D[1] - p.P[1]), per = (bone.d[1] - bone.p[1]) / L, u = [(p.D[0] - p.P[0]) / L, (p.D[1] - p.P[1]) / L];
  // The part of the bone between the box and the joint.
  const T = [[box.x0, box.y0], [box.x1, box.y0], [box.x1, box.y1], [box.x0, box.y1]].map(([x, y]) => ((p.D[0] - x) * u[0] + (p.D[1] - y) * u[1]) * per), past = Math.min(...T), from = bone.d[1] - past, top = bone.d[1] - Math.max(...T) * 0.85 - past * 0.15; if (past < 30) return null;
  const turn = (a, dx, dy, k) => { const c = Math.cos(a * rad), s = Math.sin(a * rad), D = [p.D[0] + dx / mm, p.D[1] + dy / mm], X = (p.P[0] - p.D[0]) * k, Y = (p.P[1] - p.D[1]) * k; return { P: [D[0] + X * c - Y * s, D[1] + X * s + Y * c], D, w: 1 }; };
  const rate = (q) => {
    // Each edge counts on its own here, because the other piece often hides one of them.
    const f = frame(bone, q, mirror, mm), lx = Math.hypot(f.ax, f.ay), nx = f.ax / lx, ny = f.ay / lx; let t = 0, n = 0;
    for (const [y, a, z] of shape(bone).st) { if (y < top || y > hi - 6) continue; const both = []; for (const [x, g] of [[a, -1], [z, 1]]) { let b = -9; for (let d = -2; d <= 2; d++) { const P = at(f, x + d, y), v = sample(e, P[0], P[1], g * nx, g * ny); if (v !== null) b = Math.max(b, Math.min(v, 1.2) - 0.05 * Math.abs(d)); } if (b > -9) both.push(b); }
      // Beside the other piece only the clearer edge counts.
      if (y < from && both.length) { t += Math.max(...both); n++; } else for (const b of both) { t += b; n++; } }
    return n > 8 ? t / n : -9;
  }, was = rate(p); let best = { s: was, x: [0, 0, 0, 1] };
  const go = (x) => { const s = rate(turn(...x)) - 0.004 * Math.abs(x[0]) - 0.006 * Math.hypot(x[1], x[2]); if (s > best.s) best = { s, x }; };
  for (let a = -36; a <= 36; a += 4) for (let dx = -20; dx <= 20; dx += 4) for (let dy = -12; dy <= 12; dy += 6) for (const k of [0.92, 1, 1.08]) go([a, dx, dy, k]);
  for (const d of [2, 1, 0.5]) for (let n = 0; n < 2; n++) { const b = best.x; for (const a of [-d, 0, d]) for (const x of [-d, 0, d]) for (const y of [-d, 0, d]) for (const k of [-0.01 * d, 0, 0.01 * d]) go([b[0] + a, b[1] + x, b[2] + y, b[3] + k]); }
  return { s: best.s, was, x: best.x, placement: turn(...best.x) };
}
