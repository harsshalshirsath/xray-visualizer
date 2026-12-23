// Places the 26 bones of a foot on a film taken from above, at a slant or from the side.
//
// 1. The whole foot is tried as one stiff piece: every place, direction, size, mirror image and roll.
// 2. The best starts are refined, with a little stretch in length and width.
// 3. Each toe with its long bone, and each bone behind them, then slides and turns a little to its own edges.
import { edgeMap } from './register.js';
import { resize } from './longbones.js';

const rad = Math.PI / 180, clamp = (v, a, b) => Math.min(b, Math.max(a, v));
export const RAYS = [1, 2, 3, 4, 5].map((n) => [`mt${n}`, `fp${n}`, ...(n > 1 ? [`fm${n}`] : []), `fd${n}`]);
export const TARSALS = ['talus', 'calcaneus', 'navicular', 'cuboid', 'mcun', 'icun', 'lcun'];
const WEIGHT = (k, side) => side ? { calcaneus: 1.6, talus: 1.2, navicular: 0.8, mt1: 1, mt5: 1, cuboid: 0.5, mcun: 0.5, fp1: 0.6, fd1: 0.6 }[k] ?? 0.25 : /^mt/.test(k) ? 1.2 : /^f/.test(k) ? 0.8 : { calcaneus: 0.4, talus: 0.4 }[k] ?? 0.5;

// Outline points with outward direction and weight, thinned to every step-th.
function points(outline, step, w) {
  const o = [], n = outline.length; for (let i = 0; i < n; i += step) { const a = outline[(i + n - 1) % n], b = outline[(i + 1) % n], c = outline[i], ex = b[0] - a[0], ey = b[1] - a[1], l = Math.hypot(ex, ey) || 1; o.push([c[0], c[1], ey / l, -ex / l, w]); } return o;
}
// X: place of the foot's origin on the film, direction of the toes, px per mm, stretch across.
// Foot x runs to the little toe, y to the toes. Film y runs down.
export function map(X, mirror) { const c = Math.cos(X[2]), s = Math.sin(X[2]), k = X[3], q = X[4] ?? 1; return { bx: c * k, by: s * k, ax: -s * mirror * k * q, ay: c * mirror * k * q, tx: X[0], ty: X[1] }; }
const put = (f, x, y) => [f.ax * x + f.bx * y + f.tx, f.ay * x + f.by * y + f.ty];

function edgeScore(e, pts, f, lim = 1.4) {
  const la = Math.hypot(f.ax, f.ay), lb = Math.hypot(f.bx, f.by); let s = 0, n = 0, all = 0;
  for (const [x, y, ux, uy, w] of pts) {
    all += w; const px = f.ax * x + f.bx * y + f.tx, py = f.ay * x + f.by * y + f.ty, ix = px | 0, iy = py | 0; if (!(px >= 1 && py >= 1 && ix < e.w - 2 && iy < e.h - 2)) continue; n += w;
    const nx = f.ax / la * ux + f.bx / lb * uy, ny = f.ay / la * ux + f.by / lb * uy, i = iy * e.w + ix, a = px - ix, b = py - iy, v = (g) => (g[i] * (1 - a) + g[i + 1] * a) * (1 - b) + (g[i + e.w] * (1 - a) + g[i + e.w + 1] * a) * b;
    s += w * clamp(-(v(e.gx) * nx + v(e.gy) * ny), -0.6, lim);
  }
  return n < 0.45 * all ? -9 : s / n - 0.35 * (1 - n / all);
}

// view: { gray, width, height, spacing }. views: { roll: { bone: outline } }.
export function fitFoot(views, gray, w, h, opt = {}) {
  const r = fitView(views, gray, w, h, opt); if (r?.good || opt.side !== false) return r;
  // A side view is now and then taken for one from above.
  const q = fitView(views, gray, w, h, { ...opt, side: true }); return q?.good && q.long >= 0.6 ? q : r;
}
function fitView(views, gray, w, h, { spacing = null, side = null, ankle = null, onProgress } = {}) {
  const rolls = Object.keys(views).map(Number).filter((r) => side === null || (r === 90) === side), diag = Math.hypot(w, h), pool = [];
  const scales = spacing ? [1 / spacing] : Array.from({ length: 9 }, (_, i) => diag / 760 * (760 / 230) ** (i / 8));
  const P = Object.fromEntries(rolls.map((r) => [r, { coarse: Object.entries(views[r]).flatMap(([k, o]) => points(o, 5, WEIGHT(k, r === 90))).sort((a, b) => ((a[0] * 7919 + a[1] * 104729) % 1 + 1) % 1 - ((b[0] * 7919 + b[1] * 104729) % 1 + 1) % 1), fine: Object.entries(views[r]).flatMap(([k, o]) => points(o, 2, WEIGHT(k, r === 90))) }]));
  scales.forEach((k, si) => {
    const px = 2.6, W = Math.max(24, Math.round(w / k / px)), H = Math.max(24, Math.round(h / k / px)), e = edgeMap(resize(gray, w, h, W, H), W, H, 1 / px, 1.4 * px), f = W / w, found = [];
    const N = W * H, E = new Float32Array(N * 16); // edge strength in 16 directions, so that the search only has to add numbers up
    for (let d = 0; d < 16; d++) { const nx = Math.cos(d * Math.PI / 8), ny = Math.sin(d * Math.PI / 8); for (let i = 0; i < N; i++) E[d * N + i] = clamp(-(e.gx[i] * nx + e.gy[i] * ny), -0.6, 1.4); }
    for (const r of rolls) for (let t = 0; t < 48; t++) for (const mirror of [1, -1]) {
      const m = map([0, 0, t * 7.5 * rad, 1 / px], mirror), q = P[r].coarse, n = q.length, X = new Int16Array(n), Y = new Int16Array(n), D = new Int32Array(n), G = new Float32Array(n); let all = 0;
      q.forEach(([x, y, ux, uy, g], i) => { const p = put(m, x, y); X[i] = Math.round(p[0]); Y[i] = Math.round(p[1]); D[i] = ((Math.round(Math.atan2(m.ay * ux + m.by * uy, m.ax * ux + m.bx * uy) / (Math.PI / 8)) + 16) % 16) * N; G[i] = g; all += g; });
      for (let cy = 2; cy < H; cy += 2) for (let cx = 2; cx < W; cx += 2) {
        let s = 0, on = 0; for (let i = 0; i < n; i++) { const x = cx + X[i], y = cy + Y[i]; if (x < 1 || y < 1 || x >= W - 1 || y >= H - 1) continue; on += G[i]; s += G[i] * E[D[i] + y * W + x]; if (i === 60 && s < 0) break; }
        if (on < 0.45 * all) continue; s = s / on - 0.35 * (1 - on / all); if (s > 0.12) found.push({ s, r, mirror, X: [cx / f, cy / f, t * 7.5 * rad, k, 1] });
      }
    }
    found.sort((a, b) => b.s - a.s); pool.push(...thin(found, 8)); onProgress?.((si + 1) / scales.length * 0.6);
  });
  if (!pool.length) return null;
  // Past the toes there is only air, and the ankle bone lies at the ankle. A foot laid along the shin fails both.
  const G = edgeMap(gray, w, h, 1 / 1.5, 1.5).g, mid = Object.fromEntries(rolls.map((r) => [r, Object.fromEntries(Object.entries(views[r]).map(([k, o]) => [k, [0, 1].map((i) => o.reduce((t, p) => t + p[i], 0) / o.length)]))]));
  const look = (p) => { const [x, y] = p.map(Math.round); return x < 0 || y < 0 || x >= w || y >= h ? null : G[y * w + x]; };
  const sense = (p) => {
    const f = map(p.X, p.mirror), M = mid[p.r]; let t = 0, n = 0;
    for (const j of p.r === 90 ? [1, 2, 3] : [1, 2, 3, 4, 5]) { const [x, y] = M[`fd${j}`], a = look(put(f, x, y)), b = [28, 40].map((d) => look(put(f, x, y + d))).filter((v) => v !== null); if (a === null || !b.length) continue; n++; t += clamp((a - Math.max(...b)) / 0.12, -1, 1); }
    let v = n ? 0.14 * t / n : 0; if (ankle) { const q = put(f, ...M.talus), d = Math.hypot(q[0] - ankle[0], q[1] - ankle[1]) / p.X[3]; v -= 0.2 * clamp((d - 35) / 40, 0, 1); } return v;
  };
  for (const p of pool) p.s += p.also = sense(p);
  pool.sort((a, b) => b.s - a.s);
  const cache = new Map(), edges = (k, mm) => { const id = `${mm}_${Math.round(Math.log(k) / 0.15)}`; if (!cache.has(id)) cache.set(id, edgeMap(gray, w, h, k, mm)); return cache.get(id); };
  const climb = (p, mm, st, n) => { const e = edges(p.X[3], mm), pts = P[p.r].fine; p.s = edgeScore(e, pts, map(p.X, p.mirror)) - 0.4 * Math.abs(p.X[4] - 1); st = st.slice(); for (let it = 0; it < n; it++) { for (let j = 0; j < 5; j++) for (const g of [1, -1]) { if (!st[j]) continue; const X = p.X.slice(); if (j < 2) X[j] += g * st[j] * X[3]; else if (j === 3) X[3] *= 1 + g * st[3]; else X[j] += g * st[j]; if (X[4] < 0.82 || X[4] > 1.2) continue; const s = edgeScore(e, pts, map(X, p.mirror)) - 0.4 * Math.abs(X[4] - 1); if (s > p.s) { p.s = s; p.X = X; } } st = st.map((v) => v * 0.72); } p.edge = p.s; p.s += p.also = sense(p); return p; };
  let top = thin(pool, 40).map((p) => climb(p, 2, [6, 6, 5 * rad, spacing ? 0 : 0.06, 0.05], 8)).sort((a, b) => b.s - a.s); onProgress?.(0.85);
  top = thin(top, 8).map((p) => climb(p, 1.1, [3, 3, 3 * rad, spacing ? 0 : 0.03, 0.04], 10)).sort((a, b) => b.s - a.s);
  const b = top[0], other = top.find((p) => p.mirror !== b.mirror || Math.abs(Math.sin((p.X[2] - b.X[2]) / 2)) > 0.15 || Math.hypot(p.X[0] - b.X[0], p.X[1] - b.X[1]) > 20 * b.X[3]);
  onProgress?.(0.95); const own = settleFoot(views[b.r], b, edges(b.X[3], 0.9));
  const lead = other ? b.s - other.s : 1;
  // Below this the outlines were off the bones on the test films.
  const good = b.r === 90 ? b.s >= 0.49 && (own.long >= 0.6 && own.ahead >= 0.45 || own.long >= 0.53 && lead >= 0.1) : own.long >= 0.65 && own.toes >= 0.6 && own.low >= 0.55 && (b.s >= 0.5 || own.low >= 0.7) && own.gaps[0] >= 0.55 && own.gaps[1] <= 1.75;
  return { ...b, ...own, good, lead, top: top.map(({ s, r, mirror, X }) => ({ s, r, mirror, X })) };
}
const thin = (l, n) => { const o = []; for (const p of l) { if (o.length >= n) break; if (!o.some((q) => q.mirror === p.mirror && q.r === p.r && Math.hypot(q.X[0] - p.X[0], q.X[1] - p.X[1]) < 10 * p.X[3] && Math.abs(Math.sin((q.X[2] - p.X[2]) / 2)) < 0.09 && Math.abs(Math.log(q.X[3] / p.X[3])) < 0.08)) o.push(p); } return o; };

// Moves the parts of the foot to their own edges. Every bone gets its own map from bone mm to film pixels.
function settleFoot(view, b, e) {
  const side = b.r === 90, k = b.X[3], f0 = map(b.X, b.mirror), maps = Object.fromEntries(Object.keys(view).map((q) => [q, f0])), P = Object.fromEntries(Object.entries(view).map(([q, o]) => [q, points(o, 1, 1)]));
  const low = (q) => { const o = view[q], y = Math.min(...o.map((p) => p[1])), n = o.filter((p) => p[1] < y + 5); return [n.reduce((a, p) => a + p[0], 0) / n.length, y]; };
  const turned = (f, c, t) => { // t: slide x, slide y (px), turn, size, all about film point c
    const s = Math.sin(t[2]) * t[3], q = Math.cos(t[2]) * t[3], X = (x, y) => [q * x - s * y, s * x + q * y], a = X(f.ax, f.ay), d = X(f.bx, f.by), o = X(f.tx - c[0], f.ty - c[1]); return { ax: a[0], ay: a[1], bx: d[0], by: d[1], tx: o[0] + c[0] + t[0], ty: o[1] + c[1] + t[1] }; };
  // Neighbouring toes keep their distance: a toe may not land on the bone of the one beside it.
  const placed = new Set(), un = [f0.ax, f0.ay], ul = un[0] ** 2 + un[1] ** 2, tip = Object.fromEntries(Object.entries(view).map(([q, o]) => { const y = Math.max(...o.map((p) => p[1])) - 5; return [q, [o.reduce((t, p) => t + p[0], 0) / o.length, y]]; })), lane = (q, m) => { const p = put(m, ...tip[q]); return (p[0] * un[0] + p[1] * un[1]) / ul; };
  const crowd = (q, m) => { if (side || !/^(mt|fp|fd)/.test(q)) return 0; let c = 0; for (const d of [-1, 1]) { const o = q.slice(0, 2) + (+q[2] + d); if (!placed.has(o)) continue; const g = (lane(q, m) - lane(o, maps[o])) / (lane(q, f0) - lane(o, f0)); c += clamp((0.6 - g) * 4, 0, 1) + clamp((g - 1.7) * 2, 0, 1); } return c; };
  const step = (move, judge, pivot, [slide, turn, size], cost = 1) => {
    const c = put(maps[pivot[0]], ...pivot[1]), value = (t) => { let s = 0, n = 0; for (const q of judge) { const m = turned(maps[q], c, t), v = edgeScore(e, P[q], m) - 0.8 * crowd(q, m); const g = P[q].length; s += v * g; n += g; } return s / n - cost * (0.05 * Math.hypot(t[0], t[1]) / k / slide + 0.05 * Math.abs(t[2]) / turn + (size ? 0.05 * Math.abs(t[3] - 1) / size : 0)); };
    let best = [0, 0, 0, 1], s = value(best); for (const a of [-1, -0.5, 0, 0.5, 1]) for (const x of [-1, -0.5, 0, 0.5, 1]) { const u = b.X[2] + Math.PI / 2, t = [Math.cos(u) * x * slide * k, Math.sin(u) * x * slide * k, a * turn, 1], v = value(t); if (v > s) { s = v; best = t; } }
    let st = [slide / 3 * k, slide / 3 * k, turn / 3, size / 2]; for (let i = 0; i < 9; i++) { for (let j = 0; j < 4; j++) for (const g of [1, -1]) { if (!st[j]) continue; const t = best.slice(); t[j] += g * st[j]; if (Math.hypot(t[0], t[1]) > slide * 1.3 * k || Math.abs(t[2]) > turn * 1.1 || Math.abs(t[3] - 1) > size) continue; const v = value(t); if (v > s) { s = v; best = t; } } st = st.map((v) => v * 0.7); }
    for (const q of move) { maps[q] = turned(maps[q], c, best); if (judge.includes(q)) placed.add(q); } return s;
  };
  const toes = RAYS.map((r) => r.slice(1)), front = ['cuboid', 'mcun', 'icun', 'lcun'];
  if (side) {
    step(['calcaneus'], ['calcaneus'], ['calcaneus', low('calcaneus')], [4, 6 * rad, 0.06]); step(['talus'], ['talus'], ['talus', low('talus')], [4, 8 * rad, 0.05]);
    const fore = [...front, 'navicular', ...RAYS.flat()]; step(fore, ['mt1', 'mt5', 'mcun', 'cuboid', 'navicular'], ['navicular', low('navicular')], [4, 10 * rad, 0.06]);
    step(toes.flat(), ['fp1', 'fd1', 'fp2'], ['fp1', low('fp1')], [3, 30 * rad, 0.08]);
  } else {
    step([...front, 'navicular'], [...front, 'navicular'], ['navicular', low('navicular')], [4, 6 * rad, 0.05]);
    for (const n of [2, 3, 4, 1, 5]) step(RAYS[n - 1], [`mt${n}`], [`mt${n}`, low(`mt${n}`)], [n === 1 || n === 5 ? 7 : 5, 9 * rad, 0.1]);
    toes.forEach((t, i) => { step(t, t, [t[0], low(t[0])], [4, (i ? 14 : 24) * rad, 0.14]); step(t.slice(1), t.slice(1), [t[1], low(t[1])], [3, 16 * rad, 0.12]); });
  }
  const fit = Object.fromEntries(Object.keys(view).map((q) => [q, edgeScore(e, P[q], maps[q])])), mean = (l) => l.reduce((t, q) => t + fit[q], 0) / l.length;
  // Five separate toes, in order: where two landed on the same bone, or one is missing between two, the match is wrong.
  let gaps = [1, 1]; if (!side) { const c = (q, m) => { const o = view[q], x = o.reduce((t, p) => t + p[0], 0) / o.length, y = Math.max(...o.map((p) => p[1])) - 6; return put(m, x, y); }, u = [f0.ax, f0.ay], l = u[0] ** 2 + u[1] ** 2, across = (m) => [1, 2, 3, 4, 5].map((n) => { const p = c(`mt${n}`, m(`mt${n}`)); return (p[0] * u[0] + p[1] * u[1]) / l; }), was = across(() => f0), is = across((q) => maps[q]), g = [1, 2, 3, 4].map((i) => (is[i] - is[i - 1]) / (was[i] - was[i - 1])); gaps = [Math.min(...g), Math.max(...g)]; }
  return { maps, fit, gaps, low: Math.min(...RAYS.map((r) => fit[r[0]])), ahead: mean(['mt1', 'mcun', 'navicular']), long: side ? mean(['calcaneus', 'mt1', 'mt5', 'talus']) : mean(RAYS.map((r) => r[0])), toes: mean(toes.flat()) };
}
export const spread = (map, outline) => outline.map(([x, y]) => put(map, x, y));
