// Places the thigh, shin and calf bone together. A knee or ankle seen by the trained reader anchors
// them, and the two halves of the leg must have the same size and lie on the same side.
import { LIKELY } from './info.js';
import { frame } from './longbones.js';

const rot = ({ gray, width: w, height: h }) => { const g = new Uint8ClampedArray(w * h); for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) g[x * h + h - 1 - y] = gray[y * w + x]; return { gray: g, width: h, height: w }; };
const flip = ({ gray, width: w, height: h }) => { const g = new Uint8ClampedArray(w * h); for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) g[y * w + x] = gray[y * w + w - 1 - x]; return { gray: g, width: w, height: h }; };

// Reads the film and its mirror image. The mirror image adds joints. It changes the body part only
// if the first answer is unsure and saw no joint, while the mirror image clearly shows one.
export async function readTwice(scout, v) {
  const [p, q] = await Promise.allSettled([scout(v.gray, v.width, v.height), scout(flip(v).gray, v.width, v.height)]);
  // One look is enough when the other is not answered.
  if (p.status !== 'fulfilled' && q.status !== 'fulfilled') throw p.reason; if (q.status !== 'fulfilled') return p.value; if (p.status !== 'fulfilled') return { ...q.value, joints: q.value.joints.map((j) => ({ ...j, x: v.width - j.x })) };
  const a = p.value, b = q.value, mean = (p, q) => Object.fromEntries(Object.keys(p).map((k) => [k, (p[k] + q[k]) / 2])), all = mean(a.all, b.all), joints = a.joints.map((q) => ({ ...q })), sure = a.sure >= 0.6 || a.joints[0]?.sure >= 0.3 || !(b.joints[0]?.sure >= 0.7), top = (o) => Object.entries(o).sort((x, y) => y[1] - x[1])[0];
  for (const q of b.joints) {
    const x = v.width - q.x, o = joints.find((r) => r.joint === q.joint && Math.hypot(r.x - x, r.y - q.y) < 0.1 * Math.max(v.width, v.height));
    if (!o) { joints.push({ ...q, x }); continue; } const t = o.sure + q.sure; o.x = (o.x * o.sure + x * q.sure) / t; o.y = (o.y * o.sure + q.y * q.sure) / t; o.sure = Math.max(o.sure, q.sure);
  }
  return { ...a, ...(sure ? {} : { region: top(all)[0], sure: top(all)[1], all, parts: mean(a.parts, b.parts) }), joints: joints.sort((p, q) => q.sure - p.sure) };
}
// Joints missed on an upright film are sometimes seen when it lies on its side.
export async function turnedJoints(scout, v) {
  const r = rot(v), l = rot(rot(r)), out = [], both = await Promise.all([r, l].map((q) => scout(q.gray, q.width, q.height))); for (const [i, back] of [(x, y) => [y, v.height - x], (x, y) => [v.width - y, x]].entries()) for (const j of both[i].joints) { const [x, y] = back(j.x, j.y); out.push({ ...j, x, y }); } return out.sort((p, q) => q.sure - p.sure);
}

// Joints seen when the film gets a dark border of two sizes.
async function bordered(scout, v) {
  const k = Math.max(1, Math.ceil(Math.max(v.width, v.height) / 700)), w = Math.floor(v.width / k), h = Math.floor(v.height / k), all = [], small = new Uint8ClampedArray(w * h);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { let s = 0; for (let j = 0; j < k; j++) for (let i = 0; i < k; i++) s += v.gray[(y * k + j) * v.width + x * k + i]; small[y * w + x] = s / (k * k); }
  for (const found of await Promise.all([0.25, 0.5].map(async (part) => {
    const n = Math.round(w * part), m = Math.round(h * part), W = w + 2 * n, H = h + 2 * m, g = new Uint8ClampedArray(W * H); for (let y = 0; y < h; y++) g.set(small.subarray(y * w, (y + 1) * w), (y + m) * W + n);
    return (await readTwice(scout, { gray: g, width: W, height: H })).joints.map((q) => ({ joint: q.joint, x: (q.x - n) * k, y: (q.y - m) * k, sure: q.sure }));
  }))) all.push(...found);
  return all;
}

// Where to start from: one or more sets of joints to try. Films where none is clear are looked at again
// lying on their side, then with a dark border of two sizes, which shows joints near the edge or beside
// a bad break. Those weak signs can be off, so the best few are all tried.
// foot: the film clearly shows an ankle or foot. A broken ankle can look like a knee, so an unsure knee is then left out.
export async function starts(scout, v, joints = [], foot = false) {
  const keep = (J) => foot ? J.filter((q) => q.joint !== 'knee' || q.sure >= 0.6) : J; joints = keep(joints);
  const clear = (J) => J.some((q) => (q.joint === 'knee' && q.sure > 0.35) || (q.joint === 'ankle' && q.sure > 0.5)); if (clear(joints)) return [joints]; const t = keep(await turnedJoints(scout, v)); if (clear(t)) return [t];
  const all = [...(foot ? joints : []), ...await bordered(scout, v)];
  const out = [], sure = keep(all), near = 0.1 * Math.max(v.width, v.height); for (const q of sure.filter((j) => j.sure > 0.2 && /knee|ankle/.test(j.joint) && j.x > 0 && j.y > 0 && j.x < v.width && j.y < v.height).sort((a, b) => b.sure - a.sure)) if (out.length < 4 && out.every(([p]) => p.joint !== q.joint || Math.hypot(p.x - q.x, p.y - q.y) > near)) out.push([{ ...q, sure: 0.6, weak: q.sure }]); return out;
}

// run(kind, near, mm, lane) does one search. Returns null when no joint anchors the leg.
export async function wholeLeg({ view: v, joints: J, bones, run }) {
  const size = Math.max(v.width, v.height), far = (a, b) => Math.hypot(a.x - b.x, a.y - b.y) > 0.3 * size, xy = (q) => [q.x, q.y], find = (n, th, o) => J.find((q) => q.joint === n && q.sure > th && (!o || far(q, o)));
  let knee = find('knee', 0.35), ankle = find('ankle', 0.5); if (!knee && !ankle) return null;
  if (knee && ankle && (!far(knee, ankle) || ankle.sure < 0.6)) { if (knee.sure >= ankle.sure) ankle = find('ankle', 0.6, knee); else knee = find('knee', 0.6, ankle); }
  const wide = v.width > 1.15 * v.height, base = { close: true, angle: Math.PI / 2, spread: wide ? Math.PI : 1 }, shin = { ...base, ...(knee ? { body: xy(knee), bodyReach: 28 } : {}), ...(ankle ? { far: xy(ankle), reach: 24 } : {}) };
  if (knee && ankle) Object.assign(shin, { angle: Math.atan2(ankle.y - knee.y, ankle.x - knee.x), spread: 0.3 });
  const dir = (r, k) => Math.atan2(r.placements[k].D[1] - r.placements[k].P[1], r.placements[k].D[0] - r.placements[k].P[0]);
  const seen = (r, k) => { const f = frame(bones[k], r.placements[k], r.mirror, r.mmPerPx), lo = bones[k].bounds[0][1], hi = bones[k].bounds[1][1]; let n = 0; for (let i = 0; i <= 40; i++) { const y = lo + (hi - lo) * i / 40, X = f.bx * y + f.tx, Y = f.by * y + f.ty; if (X > 0 && Y > 0 && X < v.width && Y < v.height) n++; } return n / 41; };
  // score: how well the edges fit, counted by how much of each bone is on the film. low: the worse half.
  const join = (l, t) => {
    if (!l && !t) return null; const r = { placements: {}, mirror: (l ?? t).mirror, mmPerPx: (l ?? t).mmPerPx, parts: {}, fit: {} }; let s = 0, n = 0, low = 9;
    for (const [q, k] of [[l, 'tibia'], [t, 'femur']]) if (q) { Object.assign(r.placements, q.placements); Object.assign(r.fit, q.fit); const o = seen(q, k); r.parts[k] = [+q.score.toFixed(2), +o.toFixed(2)]; s += q.score * o; n += o; if (o > 0.2) low = Math.min(low, q.score); }
    r.score = s / (n || 1); r.low = low; r.on = n; if (l && t) { const d = dir(l, 'tibia') - dir(t, 'femur'); if (Math.abs(Math.atan2(Math.sin(d), Math.cos(d))) > 2.5) r.score -= 0.5; } r.rank = r.score + 0.5 * Math.min(0, low - 1.1) + 2 * Math.min(0, n - 0.25); return r;
  };
  const best = (a, b) => (!b || a && a.rank >= b.rank ? a : b), mm = v.spacing ?? null;
  if (!knee) return join(await run('leg', shin, mm, 0), null);
  const thigh = (angle, spread) => ({ close: true, angle, spread, far: xy(knee), reach: 28 });
  // Either half first, then the other one from the knee, at the same size and on the same side.
  const both = async (spread, bend) => {
    const [l, t] = await Promise.all([run('leg', ankle ? shin : { ...shin, spread }, mm, 0), ankle ? null : run('thigh', thigh(base.angle, spread), mm, 1)]);
    const [t2, l2] = await Promise.all([l && run('thigh', { ...thigh(dir(l, 'tibia'), bend), far: l.placements.tibia.P, reach: 20, mirror: l.mirror }, l.mmPerPx, 1), t && run('leg', { ...shin, angle: dir(t, 'femur'), spread: bend, body: t.placements.femur.D, bodyReach: 20, mirror: t.mirror }, t.mmPerPx, 0)]); return best(l && join(l, t2), t && join(l2, t));
  };
  const a = await both(base.spread, wide ? 2.4 : 0.9); return ankle || a && a.low >= 1.1 ? a : best(a, await both(Math.PI, 2.4));
}

// A hip film: the thigh bone is placed from the hip joint. With both hips on the film, the one beside a
// likely break is taken, else the better fit. The pelvis is not placed.
export async function hipThigh({ scout, view: v, joints, finds = [], run }) {
  const inside = (q) => q.x > 0 && q.y > 0 && q.x < v.width && q.y < v.height; let H = joints.filter((q) => q.joint === 'hip' && q.sure >= 0.3), weak = false;
  if (!H.length) { weak = true; for (const q of [...joints, ...await bordered(scout, v)].filter((j) => j.joint === 'hip' && j.sure > 0.2 && inside(j)).sort((a, b) => b.sure - a.sure)) if (H.every((p) => Math.hypot(p.x - q.x, p.y - q.y) > 0.1 * Math.max(v.width, v.height))) H.push(q); }
  const b = [...finds].filter((q) => q.sure >= LIKELY).sort((p, q) => q.sure - p.sure)[0], far = (q) => Math.hypot(q.x - (b.x0 + b.x1) / 2, q.y - (b.y0 + b.y1) / 2); H = H.slice(0, 2); if (b && H.length > 1 && !weak) H = [H.sort((p, q) => far(p) - far(q))[0]];
  const R = await Promise.all(H.map((q, i) => run('thigh', { close: true, angle: Math.PI / 2, spread: 0.7, body: [q.x, q.y], bodyReach: 60 }, v.spacing ?? null, i))), r = R.filter(Boolean).sort((p, q) => q.score - p.score)[0];
  if (r && r.score >= (weak ? 1.5 : 1.4)) return { ...r, weak, good: true }; if (H.length && !weak) return r ? { ...r, weak, good: false } : null;
  // No joint in sight: try places along the top, and trust only a fit that follows the shaft closely.
  const T = []; for (const x of [0.1, 0.25, 0.4, 0.6, 0.75, 0.9]) T.push(run('thigh', { close: true, angle: Math.PI / 2, spread: 0.6, body: [x * v.width, 0.12 * v.height], bodyReach: 70 }, v.spacing ?? null, T.length % 2));
  const t = (await Promise.all(T)).filter((q) => q && q.score >= 1.38 && q.fit.femur.shaft >= 0.7).sort((p, q) => q.score + q.fit.femur.shaft - p.score - p.fit.femur.shaft)[0]; return t ? { ...t, weak: true, good: true } : null;
}
// Front or side view of a leg. One look can be wrong, so the film is read in all four directions and the middle
// of the four answers counts. In between, or without an answer, it is 'unsure'. eye: the upright reading, if there is one.
export async function legView(scout, v, eye) {
  const a = rot(v), b = rot(a), c = rot(b), look = (q) => scout(q.gray, q.width, q.height), side = (e) => e.view === 'side' ? e.viewSure : 1 - e.viewSure;
  try { const L = [eye ?? await look(v), ...await Promise.all([a, b, c].map(look))].map(side).sort((p, q) => p - q), m = (L[1] + L[2]) / 2; return m > 0.5 ? 'side' : m < 0.1 ? 'front' : 'unsure'; } catch (e) { console.error(e); return 'unsure'; }
}
