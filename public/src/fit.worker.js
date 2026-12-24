import { placeByTaps, fitLong, settle, seekPiece, seekLower, seekUpper, resize } from './longbones.js';
import { fitHand, snapBones } from './register.js';
import { fitFoot } from './foot.js';
import { fitPieces } from './pieces.js';
import { fitJoint } from './joint.js';
import { fitElbow } from './elbow.js';
import { fitApart } from './apart.js';
import { fitCollar } from './collar.js';
// A displaced forearm break: the same sideways step, in the same place, clearly, in at least five of the six
// best placements. On leg films this gave false alarms, so it is used only where the hand anchors the fit.
function vote(seen, mm) {
  let best = null; for (const a of seen) { const c = seen.filter((b) => Math.sign(a.side) === Math.sign(b.side) && Math.abs(a.side - b.side) < 5 && Math.hypot(a.at[0] - b.at[0], a.at[1] - b.at[1]) < 20 / mm), votes = new Set(c.map((q) => q.rank)).size, gain = c.reduce((t, q) => t + q.gain, 0); if (!best || votes + gain > best.votes + best.gain) best = { votes, gain, at: [0, 1].map((i) => c.reduce((t, q) => t + q.at[i], 0) / c.length), bone: [...new Set(c.map((q) => q.bone))].sort((x, y) => c.filter((q) => q.bone === y).reduce((t, q) => t + q.gain, 0) - c.filter((q) => q.bone === x).reduce((t, q) => t + q.gain, 0))[0] }; }
  return best && best.votes >= 5 && best.gain >= 0.3 ? best : null;
}
self.onmessage = ({ data: { id, job, bones, template, landmarks, state, keys, gray, w, h, spacing, ends, bone, placement, mirror, mm, cutAt, taps, near, views, side, ankle, boxes, joint } }) => {
  try {
    const g = Float32Array.from(gray, (v) => v / 255);
    if (job === 'long') {
      const k = Math.min(1, 800 / Math.max(w, h)), W = Math.round(w * k), H = Math.round(h * k), small = k < 1 ? resize(g, w, h, W, H) : g, up = (p) => p.map((v) => v / k);
      const r = fitLong(bones, keys, small, W, H, { spacing: spacing ? spacing / k : null, ends: ends?.map((p) => p.map((v) => v * k)), near: near && { ...near, far: near.far?.map((v) => v * k), body: near.body?.map((v) => v * k), scale: near.scale ? near.scale * k : null, breaks: near.breaks?.map(([x, y, r]) => [x * k, y * k, r]) }, onProgress: (p) => self.postMessage({ id, progress: p }) });
      if (r) { r.possible = near?.hand ? vote(r.seen, r.mmPerPx) : null; if (r.possible) r.possible.at = up(r.possible.at); delete r.seen; delete r.tries; }
      if (r) { r.mmPerPx *= k; for (const p of Object.values(r.placements)) { p.P = up(p.P); p.D = up(p.D); } }
      self.postMessage({ id, result: r }); return;
    }
    if (job === 'apart') {
      const k = Math.min(1, 800 / Math.max(w, h)), W = Math.round(w * k), H = Math.round(h * k), up = (p) => p.map((v) => v / k), r = fitApart(bones, keys, k < 1 ? resize(g, w, h, W, H) : g, W, H, { spacing: spacing ? spacing / k : null, wrist: joint.map((v) => v * k), boxes: boxes.map((b) => ({ x0: b.x0 * k, y0: b.y0 * k, x1: b.x1 * k, y1: b.y1 * k })) });
      if (r) { r.mmPerPx *= k; for (const p of Object.values(r.placements)) { p.P = up(p.P); p.D = up(p.D); } for (const c of Object.values(r.cuts)) c.line = c.line.map(up); }
      self.postMessage({ id, result: r }); return;
    }
    if (job === 'slid') { const low = seekLower(bone, placement, boxes[0], g, w, h, mirror, mm), up = low && seekUpper(bone, low.placement, boxes[0], g, w, h, mirror, mm, true); self.postMessage({ id, result: up && { low, up } }); return; }
    if (job === 'collar') { self.postMessage({ id, result: fitCollar(views, placement, g, w, h, { box: boxes[0], mirror, mm, ...joint }) }); return; }
    if (job === 'elbow') { self.postMessage({ id, result: fitElbow(views, g, w, h, joint) }); return; }
    if (job === 'joint') { self.postMessage({ id, result: fitJoint(views, g, w, h, joint) }); return; }
    if (job === 'pieces') { self.postMessage({ id, result: fitPieces(bone, g, w, h, { spacing, boxes }) }); return; }
    if (job === 'foot') { self.postMessage({ id, result: fitFoot(views, g, w, h, { spacing, side, ankle, onProgress: (p) => self.postMessage({ id, progress: p }) }) }); return; }
    if (job === 'taps') { self.postMessage({ id, result: placeByTaps(bones, keys, taps, g, w, h) }); return; }
    if (job === 'settle') { const r = settle(bone, placement, g, w, h, mirror, mm, { cutAt, find: cutAt !== null }); if (cutAt !== null && cutAt !== undefined && r) r.far = seekPiece(bone, placement, r, g, w, h, mirror, mm, cutAt); self.postMessage({ id, result: r }); return; }
    const r = job === 'fit' ? fitHand(bones, template, landmarks, g, w, h, (p) => self.postMessage({ id, progress: p })) : snapBones(bones, template, state, g, w, h, keys, 2);
    self.postMessage({ id, result: r });
  } catch (e) { self.postMessage({ id, error: String(e) }); }
};
