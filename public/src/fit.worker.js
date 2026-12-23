import { placeByTaps, fitLong, settle, resize } from './longbones.js';
import { fitHand, snapBones } from './register.js';
self.onmessage = ({ data: { id, job, bones, template, landmarks, state, keys, gray, w, h, spacing, ends, bone, placement, mirror, mm, cutAt, taps } }) => {
  try {
    const g = Float32Array.from(gray, (v) => v / 255);
    if (job === 'long') {
      const k = Math.min(1, 800 / Math.max(w, h)), W = Math.round(w * k), H = Math.round(h * k), small = k < 1 ? resize(g, w, h, W, H) : g, up = (p) => p.map((v) => v / k);
      const r = fitLong(bones, keys, small, W, H, { spacing: spacing ? spacing / k : null, ends: ends?.map((p) => p.map((v) => v * k)), onProgress: (p) => self.postMessage({ id, progress: p }) });
      if (r) { r.mmPerPx *= k; for (const p of Object.values(r.placements)) { p.P = up(p.P); p.D = up(p.D); } }
      self.postMessage({ id, result: r }); return;
    }
    if (job === 'taps') { self.postMessage({ id, result: placeByTaps(bones, keys, taps, g, w, h) }); return; }
    if (job === 'settle') { self.postMessage({ id, result: settle(bone, placement, g, w, h, mirror, mm, { cutAt, find: cutAt !== null }) }); return; }
    const r = job === 'fit' ? fitHand(bones, template, landmarks, g, w, h, (p) => self.postMessage({ id, progress: p })) : snapBones(bones, template, state, g, w, h, keys, 2);
    self.postMessage({ id, result: r });
  } catch (e) { self.postMessage({ id, error: String(e) }); }
};
