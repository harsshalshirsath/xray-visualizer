// Places the upper arm bone on a shoulder or upper arm film. The trained reader often misses the shoulder
// joint, so without it the search starts from six places, and an answer needs two of them to agree.
import { frame } from './longbones.js';

const DOWN = Math.PI / 2, VIEW = [160, 620];

// Skin follows an arm much like the edge of a bone, but it has air on its far side. Returns the share
// of the shaft, on the worse side, where the film just outside the outline is as dark as air.
export function airBeside(v, bone, p, mirror, mm) {
  const f = frame(bone, p, mirror, mm), lo = bone.bounds[0][1], hi = bone.bounds[1][1], S = [], at = (x, y) => { const X = Math.round(f.ax * x + f.bx * y + f.tx), Y = Math.round(f.ay * x + f.by * y + f.ty); return X >= 0 && Y >= 0 && X < v.width && Y < v.height ? v.gray[Y * v.width + X] : null; };
  const h = new Float64Array(256); for (const g of v.gray) h[g]++; let n = 0, air = 0; while (air < 255 && (n += h[air]) < v.gray.length * 0.04) air++;
  for (const side of [-1, 1]) {
    let dark = 0, all = 0;
    for (let y = lo + 50; y <= hi - 40; y += 5) {
      let e = 0; bone.outline.forEach((a, i) => { const b = bone.outline[(i + 1) % bone.outline.length]; if ((a[1] > y) !== (b[1] > y)) { const x = a[0] + (b[0] - a[0]) * (y - a[1]) / (b[1] - a[1]); if (x * side > e * side || !e) e = x; } });
      const i = Math.max(0, Math.min((p.bend?.c.length ?? 1) - 1, Math.round((y - (p.bend?.y0 ?? 0)) / (p.bend?.dy ?? 1)))), c = p.bend?.c[i] ?? 0, w = p.bend?.w[i] ?? 1, out = at(e * w + c + side * 7, y), inn = at(e * w + c - side * 4, y); if (out === null || inn === null) continue; all++; if (out <= air + 14 && inn > out + 12) dark++;
    }
    S.push(all ? dark / all : 0);
  }
  return Math.max(...S);
}

// The head of the bone and at least a fifth of its length must be on the film.
function onFilm(v, bone, r) {
  const f = frame(bone, r.placements.humerus, r.mirror, r.mmPerPx), lo = bone.bounds[0][1], hi = bone.bounds[1][1], is = (y, m = 0) => { const X = f.bx * y + f.tx, Y = f.by * y + f.ty; return X > -m && Y > -m && X < v.width + m && Y < v.height + m; };
  let n = 0; for (let i = 0; i <= 40; i++) n += is(lo + (hi - lo) * i / 40); return n >= 8 && is(lo + 22, 5 / r.mmPerPx);
}

// run(kind, near, mm, lane) does one search. good: sure enough to show. weak: show it as a rough fit.
export async function upperArm({ view: v, joints = [], bones, run }) {
  const J = joints.filter((q) => q.joint === 'shoulder' && q.sure >= 0.3).slice(0, 2), R = [], mm = v.spacing ?? null, base = { close: true, view: VIEW, angle: DOWN };
  if (J.length) for (const q of J) R.push(run('upper', { ...base, spread: 2, body: [q.x, q.y], bodyReach: 45 }, mm, R.length % 2));
  else for (const y of v.height > 1.1 * v.width ? [0.15, 0.4] : [0.25, 0.5]) for (const x of [0.2, 0.5, 0.8]) R.push(run('upper', { ...base, spread: 1.3, body: [x * v.width, y * v.height], bodyReach: 60 }, mm, R.length % 2));
  // Faint signs of the joint are not trusted alone. They add a start, and an answer far from all of them needs more support.
  const hints = J.length ? [] : joints.filter((q) => q.joint === 'shoulder' && q.sure >= 0.12).slice(0, 2); for (const q of hints) R.push(run('upper', { ...base, spread: 1.3, body: [q.x, q.y], bodyReach: 45 }, mm, R.length % 2));
  const all = (await Promise.all(R)).filter((r) => r && onFilm(v, bones.humerus, r)).map((r) => { const p = r.placements.humerus, f = r.fit.humerus; return { ...r, air: airBeside(v, bones.humerus, p, r.mirror, r.mmPerPx), rank: r.score + 0.5 * f.shaft + 0.3 * f.ends[0] }; });
  for (const r of all) r.agree = all.filter((q) => q !== r && Math.hypot(...[0, 1].map((i) => q.placements.humerus.P[i] - r.placements.humerus.P[i])) * r.mmPerPx < 25).length;
  const r = all.filter((q) => q.air < 0.35).sort((a, b) => b.rank - a.rank)[0] ?? all.sort((a, b) => b.rank - a.rank)[0]; if (!r) return null;
  const h = r.placements.humerus.P, off = hints.length && hints.every((q) => Math.hypot(q.x - h[0], q.y - h[1]) * r.mmPerPx > 60);
  const f = r.fit.humerus, close = f.shaft >= 0.4 || (f.ends[0] >= 0.85 && f.shaft >= 0.14 && r.agree >= 2), good = r.air < 0.35 && r.score >= 1.3 && close && (J.length ? r.rank >= 1.8 : r.agree >= (off ? 3 : 1) && r.rank >= 1.84);
  return { ...r, joint: !!J.length, good, weak: r.rank < 2.1 || r.score < 1.5 };
}

// A straight elbow seen from the front: the upper arm bone first, then the forearm bones from its lower end,
// at the same size and in the same direction. A bent elbow is seen from the side, where these outlines do
// not hold, so it is not placed. Returns null unless all three bones fit.
export async function straightElbow({ view: v, joints = [], bones, run }) {
  const J = joints.filter((q) => q.joint === 'elbow' && q.sure >= 0.12).slice(0, 2), sure = J[0]?.sure >= 0.5, mm = v.spacing ?? null, R = [];
  const from = sure ? [[J[0].x, J[0].y]] : [...J.map((q) => [q.x, q.y]), [v.width / 2, v.height * 0.35], [v.width / 2, v.height * 0.5], [v.width * 0.35, v.height * 0.42], [v.width * 0.65, v.height * 0.42]];
  for (const far of from) R.push(run('upper', { close: true, view: [140, 700], angle: DOWN, spread: 0.6, far, reach: 40 }, mm, R.length % 2));
  const all = (await Promise.all(R)).filter(Boolean).map((r) => { const p = r.placements.humerus, f = r.fit.humerus; return { ...r, air: airBeside(v, bones.humerus, p, r.mirror, r.mmPerPx), rank: r.score + 0.5 * f.shaft + 0.3 * f.ends[1] }; }).filter((r) => r.air < 0.35 && r.fit.humerus.shaft >= 0.2 && r.fit.humerus.ends[1] >= -0.3).sort((a, b) => b.rank - a.rank);
  // The forearm bones are drawn from the back and the upper arm bone from the front, so one is the mirror image of the other.
  let best = null; for (const r of all.slice(0, 3)) {
    const p = r.placements.humerus, q = await run('forearm', { close: true, angle: Math.atan2(p.D[1] - p.P[1], p.D[0] - p.P[0]), spread: 0.45, body: p.D, bodyReach: 32, mirror: -r.mirror }, r.mmPerPx, 0); if (!q) continue;
    const air = Math.max(...['radius', 'ulna'].map((k) => airBeside(v, bones[k], q.placements[k], q.mirror, r.mmPerPx))), sum = r.rank + q.score; if (!best || sum > best.sum) best = { ...r, fore: q, sum, air: Math.max(r.air, air) };
  }
  if (!best) return null; const { humerus: h } = best.fit, { radius: a, ulna: b } = best.fore.fit;
  return { ...best, low: Math.min(h.shaft, a.shaft, b.shaft), good: best.air < 0.35 && best.score >= 1.45 && best.fore.score >= 1.15 && Math.min(a.shaft, b.shaft) >= 0.25 };
}
