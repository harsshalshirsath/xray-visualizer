// 2D registration: puts every bone of the atlas hand on top of the same bone on the film.
// Step 1 turns 21 hand landmarks into a first guess. Step 2 slides each bone until its
// outline sits on real bone edges (bright inside, darker outside) in the radiograph.
import { boneAffine } from './geometry.js';

const FINGER_LANDMARKS = {
  1: { mcp: 2, chain: ['pp1', 'dp1'], joints: [2, 3, 4] },
  2: { mcp: 5, chain: ['pp2', 'mp2', 'dp2'], joints: [5, 6, 7, 8] },
  3: { mcp: 9, chain: ['pp3', 'mp3', 'dp3'], joints: [9, 10, 11, 12] },
  4: { mcp: 13, chain: ['pp4', 'mp4', 'dp4'], joints: [13, 14, 15, 16] },
  5: { mcp: 17, chain: ['pp5', 'mp5', 'dp5'], joints: [17, 18, 19, 20] }
};
export const CARPALS = ['scaphoid', 'lunate', 'triquetrum', 'pisiform', 'trapezium', 'trapezoid', 'capitate', 'hamate'];

// Least-squares similarity (rotation, scale, shift) from src to dst, both y-up.
export function fitSimilarity(src, dst, weights) {
  let W = 0, sx = 0, sy = 0, dx = 0, dy = 0;
  src.forEach((p, i) => {
    const w = weights?.[i] ?? 1;
    W += w; sx += w * p[0]; sy += w * p[1]; dx += w * dst[i][0]; dy += w * dst[i][1];
  });
  sx /= W; sy /= W; dx /= W; dy /= W;
  let a = 0, b = 0, n = 0;
  src.forEach((p, i) => {
    const w = weights?.[i] ?? 1;
    const x = p[0] - sx, y = p[1] - sy, u = dst[i][0] - dx, v = dst[i][1] - dy;
    a += w * (x * u + y * v); b += w * (x * v - y * u); n += w * (x * x + y * y);
  });
  a /= n; b /= n;
  return { a, b, tx: dx - a * sx + b * sy, ty: dy - b * sx - a * sy, scale: Math.hypot(a, b) };
}
const applySim = (s, [x, y]) => [s.a * x - s.b * y + s.tx, s.b * x + s.a * y + s.ty];

// template: a hand-checked film (see tools/README). landmarks: 21 [x,y] film pixels.
// Returns { placements, mmPerPx, mirror }; mirror=+1 when the thumb is on the left with
// the fingers pointing up.
export function placeHandFromLandmarks(template, landmarks) {
  const up = landmarks.map(([x, y]) => [x, -y]);
  const ax = up[9][0] - up[0][0], ay = up[9][1] - up[0][1];
  const rx = up[5][0] - up[17][0], ry = up[5][1] - up[17][1];
  const mirror = ax * ry - ay * rx > 0 ? 1 : -1;
  const flat = (p) => [p[0] * mirror, p[1]];
  const T = template.landmarks, B = template.bones;

  const palm = [0, 1, 2, 5, 9, 13, 17];
  const sim = fitSimilarity(palm.map((i) => flat(T[i])), palm.map((i) => up[i]));
  const place = (p, s = sim) => { const q = applySim(s, flat(p)); return [q[0], -q[1]]; };

  const placements = {};
  for (const k of [...CARPALS, 'radius', 'ulna', 'mc2', 'mc3', 'mc4', 'mc5']) placements[k] = { P: place(B[k].P), D: place(B[k].D), w: 1 };
  // Fingers move on their own, so each bone follows the two landmarks around it.
  const follow = (k, i, j) => {
    const s = fitSimilarity([flat(T[i]), flat(T[j])], [up[i], up[j]]);
    placements[k] = { P: place(B[k].P, s), D: place(B[k].D, s), w: 1 };
  };
  follow('mc1', 1, 2);
  for (const f of [1, 2, 3, 4, 5]) {
    const { chain, joints } = FINGER_LANDMARKS[f];
    chain.forEach((k, i) => follow(k, joints[i], joints[i + 1]));
  }
  return { placements, mmPerPx: 1 / sim.scale, mirror };
}

// ---- edge maps -------------------------------------------------------------
function boxBlur(src, w, h, r) {
  const tmp = new Float32Array(src.length), out = new Float32Array(src.length);
  for (let y = 0; y < h; y++) {
    let s = 0; const o = y * w;
    for (let i = -r; i <= r; i++) s += src[o + Math.min(w - 1, Math.max(0, i))];
    for (let x = 0; x < w; x++) {
      tmp[o + x] = s / (2 * r + 1);
      s += src[o + Math.min(w - 1, x + r + 1)] - src[o + Math.max(0, x - r)];
    }
  }
  for (let x = 0; x < w; x++) {
    let s = 0;
    for (let i = -r; i <= r; i++) s += tmp[Math.min(h - 1, Math.max(0, i)) * w + x];
    for (let y = 0; y < h; y++) {
      out[y * w + x] = s / (2 * r + 1);
      s += tmp[Math.min(h - 1, y + r + 1) * w + x] - tmp[Math.max(0, y - r) * w + x];
    }
  }
  return out;
}

// gray: Float32Array 0..1. Gradients are divided by local contrast so that a faint
// fingertip counts as much as a bright wrist.
export function edgeMap(gray, w, h, pxPerMm, sigmaMm) {
  const r = Math.max(1, Math.round(sigmaMm * pxPerMm));
  const g = boxBlur(boxBlur(gray, w, h, r), w, h, r);
  const gx = new Float32Array(w * h), gy = new Float32Array(w * h), mag = new Float32Array(w * h);
  for (let y = 1; y < h - 1; y++) for (let x = 1; x < w - 1; x++) {
    const i = y * w + x;
    gx[i] = g[i + 1] - g[i - 1]; gy[i] = g[i + w] - g[i - w];
    mag[i] = Math.hypot(gx[i], gy[i]);
  }
  const local = boxBlur(mag, w, h, Math.max(3, Math.round(6 * pxPerMm)));
  let mean = 0; for (const v of local) mean += v; mean /= local.length;
  for (let i = 0; i < gx.length; i++) { const k = 1 / (local[i] + mean * 0.35 + 1e-6); gx[i] *= k; gy[i] *= k; }
  return { gx, gy, g, w, h };
}

// How well one outline sits on "bright inside, dark outside" edges.
export function outlineScore(edges, bone, P, D, width, mirror, mmPerPx, keep) {
  const s = 1 / mmPerPx;
  const m = boneAffine(bone, [P[0] * mmPerPx, -P[1] * mmPerPx], [D[0] * mmPerPx, -D[1] * mmPerPx], width, mirror);
  const o = bone.outline, n = o.length;
  let sum = 0, cnt = 0;
  let [ax, ay] = o[n - 1];
  let px = (m.a * ax + m.b * ay + m.tx) * s, py = -(m.d * ax + m.e * ay + m.ty) * s;
  for (let i = 0; i < n; i++) {
    const [lx, ly] = o[i];
    const x = (m.a * lx + m.b * ly + m.tx) * s, y = -(m.d * lx + m.e * ly + m.ty) * s;
    if (!keep || keep(ly)) {
      const mx = (x + px) / 2, my = (y + py) / 2;
      const ix = mx | 0, iy = my | 0;
      if (ix > 0 && iy > 0 && ix < edges.w - 2 && iy < edges.h - 2) {
        // outline is counter-clockwise in local y-up space; outward normal in film pixels
        const ex = x - px, ey = y - py, l = Math.hypot(ex, ey) || 1;
        const nx = (-ey / l) * mirror, ny = (ex / l) * mirror;
        const fx = mx - ix, fy = my - iy, k = iy * edges.w + ix;
        const f = (a) => (a[k] * (1 - fx) + a[k + 1] * fx) * (1 - fy) + (a[k + edges.w] * (1 - fx) + a[k + edges.w + 1] * fx) * fy;
        const v = -(f(edges.gx) * nx + f(edges.gy) * ny);
        // Joint surfaces have few outline points but fix the bone's length, so weigh them up.
        const dy = ly - ay, dx = lx - ax, end = Math.abs(dx) / (Math.hypot(dx, dy) || 1);
        const wt = 1 + 1.6 * end * end;
        sum += wt * Math.max(-0.8, Math.min(2.2, v)); cnt += wt;
      }
    }
    px = x; py = y; ax = lx; ay = ly;
  }
  return cnt > 6 ? sum / cnt : -1;
}

function patternSearch(x0, steps, cost, minFrac = 0.06) {
  const x = x0.slice(), st = steps.slice(); let best = cost(x);
  for (let it = 0; it < 90; it++) {
    let moved = false;
    for (let i = 0; i < x.length; i++) for (const sgn of [1, -1]) {
      const old = x[i]; x[i] = old + sgn * st[i];
      const c = cost(x);
      if (c < best - 1e-7) { best = c; moved = true; break; }
      x[i] = old;
    }
    if (!moved) { for (let i = 0; i < st.length; i++) st[i] *= 0.6; if (st[0] < steps[0] * minFrac) break; }
  }
  return { x, best };
}

const rotScale = (pts, c, dx, dy, r, s) => pts.map(([x, y]) => {
  const X = x - c[0], Y = y - c[1], cs = Math.cos(r) * s, sn = Math.sin(r) * s;
  return [c[0] + cs * X - sn * Y + dx, c[1] + sn * X + cs * Y + dy];
});

export function refineHand(bones, template, start, gray, w, h, opts = {}) {
  const { mirror, mmPerPx } = start;
  const px = 1 / mmPerPx;
  const pl = structuredClone(start.placements);
  const coarse = edgeMap(gray, w, h, px, 1.1), fine = edgeMap(gray, w, h, px, 0.45);
  const score = (e, k, q) => outlineScore(e, bones[k], q.P, q.D, q.w, mirror, mmPerPx);
  const locked = new Set(opts.locked ?? []);

  // Fingers: joints from the landmark model are shared by neighbouring bones.
  const fingerStage = (e, reach, stiff) => {
    for (const f of [1, 2, 3, 4, 5]) {
      const keys = [`mc${f}`, ...FINGER_LANDMARKS[f].chain];
      for (const k of keys) {
        if (locked.has(k) || !pl[k]) continue;
        const q = pl[k], s = reach * px;
        const dir = [q.D[0] - q.P[0], q.D[1] - q.P[1]], len = Math.hypot(...dir);
        const u = [dir[0] / len, dir[1] / len], v = [-u[1], u[0]];
        const make = (x) => ({
          P: [q.P[0] + u[0] * x[0] + v[0] * x[1], q.P[1] + u[1] * x[0] + v[1] * x[1]],
          D: [q.D[0] + u[0] * x[2] + v[0] * x[3], q.D[1] + u[1] * x[2] + v[1] * x[3]], w: x[4]
        });
        const isMc = k.startsWith('mc');
        const cost = (x) => {
          const reg = stiff * ((x[0] ** 2 * (isMc ? 0.5 : 1) + x[1] ** 2 + x[2] ** 2 + x[3] ** 2) / (s * s)) + 1.2 * (x[4] - 1) ** 2;
          return -score(e, k, make(x)) + reg;
        };
        let best = null;
        for (const a of [-0.8, 0, 0.8]) for (const b of [-0.7, 0, 0.7]) {
          const r = patternSearch([a * s, b * s, a * s, b * s, q.w], [0.35 * s, 0.35 * s, 0.35 * s, 0.35 * s, 0.05], cost);
          if (!best || r.best < best.best) best = r;
        }
        best.x[4] = Math.max(0.75, Math.min(1.3, best.x[4]));
        pl[k] = make(best.x);
      }
    }
  };

  // Slide each finger's joints together before the bones are fitted one by one.
  const slideStage = (e) => {
    for (const f of [1, 2, 3, 4, 5]) {
      const chain = FINGER_LANDMARKS[f].chain, keys = [`mc${f}`, ...chain];
      if (keys.some((k) => locked.has(k))) continue;
      const pts = [pl[keys[0]].P, ...keys.map((k) => pl[k].D)];
      const dirs = pts.map((p, i) => { const a = pts[Math.max(0, i - 1)], b = pts[Math.min(pts.length - 1, i + 1)]; const l = Math.hypot(b[0] - a[0], b[1] - a[1]); return [(b[0] - a[0]) / l, (b[1] - a[1]) / l]; });
      // Expected bone lengths from the template, all scaled by one factor per finger.
      const len = keys.map((k) => { const t = template.bones[k]; return Math.hypot(t.D[0] - t.P[0], t.D[1] - t.P[1]) * px; });
      const move = (x) => pts.map((p, i) => [p[0] + dirs[i][0] * x[i] - dirs[i][1] * x[pts.length + i], p[1] + dirs[i][1] * x[i] + dirs[i][0] * x[pts.length + i]]);
      const gap = 0.8 * px;
      const bone = (q, i) => { const [a, b] = [q[i], q[i + 1]], l = Math.hypot(b[0] - a[0], b[1] - a[1]), u = [(b[0] - a[0]) / l, (b[1] - a[1]) / l]; const g = i ? gap : 0; return { P: [a[0] + u[0] * g, a[1] + u[1] * g], D: b, w: pl[keys[i]].w }; };
      const cost = (x) => {
        const q = move(x); let c = 0, ks = [];
        keys.forEach((k, i) => { const b = bone(q, i); c -= score(e, k, b); ks.push(Math.hypot(b.D[0] - b.P[0], b.D[1] - b.P[1]) / len[i]); });
        const mean = ks.reduce((a, b) => a + b) / ks.length;
        for (const v of ks) c += 14 * (v / mean - 1) ** 2;
        for (let i = 0; i < pts.length; i++) c += 0.006 * (x[i] ** 2 + 4 * x[pts.length + i] ** 2) / (px * px);
        return c;
      };
      let best = null;
      for (const a of [-6, -3, 0, 3, 6, 9]) for (const b of [-3, 0, 3]) {
        const x0 = [...pts.map((_, i) => (i ? a : 0) * px), ...pts.map(() => b * px)];
        const r = patternSearch(x0, x0.map(() => 1.6 * px), cost);
        if (!best || r.best < best.best) best = r;
      }
      const q = move(best.x);
      keys.forEach((k, i) => { pl[k] = bone(q, i); });
    }
  };

  const groupStage = (keys, e, reach, stiff, seeds) => {
    keys = keys.filter((k) => !locked.has(k));
    if (!keys.length) return;
    const all = keys.flatMap((k) => [pl[k].P, pl[k].D]);
    const c = [all.reduce((s, p) => s + p[0], 0) / all.length, all.reduce((s, p) => s + p[1], 0) / all.length];
    const s = reach * px;
    const make = (k, x) => { const [P, D] = rotScale([pl[k].P, pl[k].D], c, x[0], x[1], x[2], x[3]); return { P, D, w: pl[k].w * x[3] }; };
    const cost = (x) => -keys.reduce((t, k) => t + score(e, k, make(k, x)), 0) / keys.length
      + stiff * ((x[0] ** 2 + x[1] ** 2) / (s * s) + (x[2] / 0.2) ** 2 + ((x[3] - 1) / 0.12) ** 2);
    let best = null;
    for (const a of seeds) for (const b of seeds) {
      const r = patternSearch([a * s, b * s, 0, 1], [0.4 * s, 0.4 * s, 0.05, 0.03], cost);
      if (!best || r.best < best.best) best = r;
    }
    const next = Object.fromEntries(keys.map((k) => [k, make(k, best.x)]));
    Object.assign(pl, next);
  };

  const single = (k, e, reach, stiff, turn, wide = 0.15) => {
    if (locked.has(k)) return;
    const q = pl[k], s = reach * px, c = [(q.P[0] + q.D[0]) / 2, (q.P[1] + q.D[1]) / 2], w0 = q.w;
    const make = (x) => { const [P, D] = rotScale([q.P, q.D], c, x[0], x[1], x[2], x[3]); return { P, D, w: x[4] }; };
    const cost = (x) => -score(e, k, make(x)) + stiff * ((x[0] ** 2 + x[1] ** 2) / (s * s) + (x[2] / turn) ** 2 + ((x[3] - 1) / 0.1) ** 2 + ((x[4] - w0) / wide) ** 2);
    let best = null;
    for (const a of [-0.6, 0, 0.6]) for (const b of [-0.6, 0, 0.6]) {
      const r = patternSearch([a * s, b * s, 0, 1, w0], [0.4 * s, 0.4 * s, 0.05, 0.03, 0.04], cost);
      if (!best || r.best < best.best) best = r;
    }
    pl[k] = make(best.x);
  };

  const finish = () => {
    const fit = {};
    for (const k of Object.keys(pl)) fit[k] = +score(fine, k, pl[k]).toFixed(3);
    return { placements: pl, fit, mirror, mmPerPx };
  };
  const PART_FINGERS = [2, 3, 4, 5];
  // Put wrist bones between two things that are already right: knuckles and forearm.
  const placeFrom = (list, keys) => {
    const src = [], dst = [], wts = [];
    for (const [k, end, wt] of list) {
      const r = template.bones[k][end], q = pl[k][end];
      src.push([r[0] * mirror, r[1]]); dst.push([q[0], -q[1]]); wts.push(wt);
    }
    const sim = fitSimilarity(src, dst, wts);
    const place = (p) => { const q = applySim(sim, [p[0] * mirror, p[1]]); return [q[0], -q[1]]; };
    for (const k of keys) {
      if (locked.has(k)) continue;
      const t = template.bones[k];
      pl[k] = { P: place(t.P), D: k.startsWith('mc') ? pl[k].D : place(t.D), w: k.startsWith('mc') ? pl[k].w : t.w };
    }
  };

  slideStage(coarse);
  placeFrom(PART_FINGERS.flatMap((f) => [[`mc${f}`, 'P', 0.5], [`mc${f}`, 'D', 1]]), ['radius', 'ulna']);
  groupStage(['radius', 'ulna'], coarse, 14, 0.12, [-1, -0.7, -0.35, 0, 0.35, 0.7, 1]);
  single('radius', coarse, 5, 0.12, 0.25, 0.3);
  single('ulna', coarse, 5, 0.12, 0.25, 0.3);
  placeFrom([...PART_FINGERS.map((f) => [`mc${f}`, 'D', 1]), ['radius', 'D', 1.6], ['ulna', 'D', 1.6]], [...CARPALS, 'mc2', 'mc3', 'mc4', 'mc5']);
  fingerStage(coarse, 2.5, 0.3);
  groupStage(CARPALS, coarse, 4, 0.2, [-1, -0.5, 0, 0.5, 1]);
  for (const k of CARPALS) single(k, coarse, 2, 0.5, 0.25);
  fingerStage(fine, 1.5, 0.3);
  single('radius', fine, 1.5, 0.15, 0.1, 0.2);
  single('ulna', fine, 1.5, 0.15, 0.1, 0.2);
  for (const k of CARPALS) single(k, fine, 1.2, 0.4, 0.2);

  return finish();
}

// Nudge a few bones onto the nearest edges. Used by the "Snap to edges" control.
export function snapBones(bones, template, state, gray, w, h, keys, reachMm = 2) {
  const all = new Set(Object.keys(state.placements));
  keys.forEach((k) => all.delete(k));
  return refineHand(bones, template, state, gray, w, h, { locked: [...all], local: reachMm });
}

// Landmarks can sit a centimetre off along the hand. Start from several shifts and keep
// the one whose outlines agree best with the film.
export function fitHand(bones, template, landmarks, gray, w, h, onProgress) {
  const base = placeHandFromLandmarks(template, landmarks);
  const px = 1 / base.mmPerPx;
  const v = [landmarks[9][0] - landmarks[0][0], landmarks[9][1] - landmarks[0][1]];
  const l = Math.hypot(...v), u = [v[0] / l, v[1] / l];
  let best = null;
  const tries = [[0, 0], [0, 5], [-8, 5], [0, 10], [8, 10], [0, 15]]; // [wrist, fingers] in mm
  tries.forEach(([wristMm, mm], i) => {
    const moved = landmarks.map(([x, y], j) => { const t = (j === 0 ? wristMm : mm) * px; return [x + u[0] * t, y + u[1] * t]; });
    const start = placeHandFromLandmarks(template, moved);
    const r = refineHand(bones, template, start, gray, w, h);
    const vals = Object.values(r.fit);
    r.score = vals.reduce((a, b) => a + Math.min(b, 1.2), 0) / vals.length;
    r.shift = [wristMm, mm];
    if (!best || r.score > best.score) best = r;
    onProgress?.((i + 1) / tries.length);
  });
  return best;
}
