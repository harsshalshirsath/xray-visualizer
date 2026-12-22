import { fitHand, snapBones } from './register.js';
self.onmessage = ({ data: { id, job, bones, template, landmarks, state, keys, gray, w, h } }) => {
  try {
    const g = Float32Array.from(gray, (v) => v / 255);
    const r = job === 'fit' ? fitHand(bones, template, landmarks, g, w, h, (p) => self.postMessage({ id, progress: p })) : snapBones(bones, template, state, g, w, h, keys, 2);
    self.postMessage({ id, result: r });
  } catch (e) { self.postMessage({ id, error: String(e) }); }
};
