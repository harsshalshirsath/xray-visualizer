// Finds the 21 hand joints on an X-ray. The model was trained on photographs, so the film
// is blurred first (bones melt into a hand shape) and many crops vote on the answer.
let ready;
async function model() {
  ready ??= (async () => {
    const { FilesetResolver, HandLandmarker } = await import('../vendor/mediapipe/vision_bundle.mjs');
    const base = new URL('../vendor/mediapipe', import.meta.url).href;
    return HandLandmarker.createFromOptions(await FilesetResolver.forVisionTasks(base), {
      baseOptions: { modelAssetPath: `${base}/hand_landmarker.task`, delegate: 'CPU' },
      runningMode: 'IMAGE', numHands: 1, minHandDetectionConfidence: 0.15, minHandPresenceConfidence: 0.1
    });
  })();
  return ready;
}

function blur(src, w, h, sigma) {
  const r = Math.max(1, Math.round(sigma * 0.97)); let a = Float32Array.from(src), b = new Float32Array(a.length);
  for (let pass = 0; pass < 3; pass++) {
    for (let y = 0; y < h; y++) { let s = 0; const o = y * w; for (let i = -r; i <= r; i++) s += a[o + Math.min(w - 1, Math.max(0, i))]; for (let x = 0; x < w; x++) { b[o + x] = s / (2 * r + 1); s += a[o + Math.min(w - 1, x + r + 1)] - a[o + Math.max(0, x - r)]; } }
    for (let x = 0; x < w; x++) { let s = 0; for (let i = -r; i <= r; i++) s += b[Math.min(h - 1, Math.max(0, i)) * w + x]; for (let y = 0; y < h; y++) { a[y * w + x] = s / (2 * r + 1); s += b[Math.min(h - 1, y + r + 1) * w + x] - b[Math.max(0, y - r) * w + x]; } }
  }
  return a;
}

function grayCanvas(g, w, h) {
  const c = document.createElement('canvas'); c.width = w; c.height = h; const x = c.getContext('2d'), d = x.createImageData(w, h);
  for (let i = 0; i < g.length; i++) { d.data[i * 4] = d.data[i * 4 + 1] = d.data[i * 4 + 2] = g[i]; d.data[i * 4 + 3] = 255; }
  x.putImageData(d, 0, 0); return c;
}

export async function findHand(gray, width, height, onProgress) {
  const lm = await model();
  const k = Math.min(1, 1000 / Math.max(width, height)), W = Math.round(width * k), H = Math.round(height * k);
  // autocontrast with a 1% cutoff at each end
  const hist = new Uint32Array(256); for (const v of gray) hist[v]++;
  let lo = 0, hi = 255, s = 0; const cut = gray.length * 0.01; while ((s += hist[lo]) < cut) lo++; s = 0; while ((s += hist[hi]) < cut) hi--;
  const f = 255 / Math.max(1, hi - lo), full = grayCanvas(Uint8ClampedArray.from(gray, (v) => (v - lo) * f), width, height);
  const small = document.createElement('canvas'); small.width = W; small.height = H; const sx = small.getContext('2d', { willReadFrequently: true });
  sx.imageSmoothingQuality = 'high'; sx.drawImage(full, 0, 0, W, H);
  const px = sx.getImageData(0, 0, W, H).data, base = new Float32Array(W * H); for (let i = 0; i < base.length; i++) base[i] = px[i * 4];
  const hits = [], crop = document.createElement('canvas'); let step = 0;
  for (const sigma of [3, 6, 9]) {
    const b = grayCanvas(blur(base, W, H, sigma), W, H);
    for (const frac of [0.8, 0.65, 0.5]) {
      const w = Math.floor(Math.min(W, H) * frac); crop.width = crop.height = w; const cx = crop.getContext('2d');
      for (const u of [0, 0.5, 1]) for (const v of [0, 0.5, 1]) for (const rot of [true, false]) {
        const x = Math.floor((W - w) * u), y = Math.floor((H - w) * v);
        cx.setTransform(...(rot ? [-1, 0, 0, -1, w, w] : [1, 0, 0, 1, 0, 0])); cx.drawImage(b, x, y, w, w, 0, 0, w, w);
        const r = lm.detect(crop).landmarks?.[0];
        if (r) {
          const p = r.map((q) => rot ? [w - q.x * w + x, w - q.y * w + y] : [q.x * w + x, q.y * w + y]);
          if (p.every(([a, c]) => a > -20 && c > -20 && a < W + 20 && c < H + 20)) hits.push(p);
        }
        if (++step % 6 === 0) { onProgress?.(step / 162); await new Promise((z) => setTimeout(z)); }
      }
    }
    if (hits.length >= 12) break;
  }
  if (!hits.length) return null;
  const extent = hits.map((p) => Math.max(...[0, 1].map((q) => Math.max(...p.map((a) => a[q])) - Math.min(...p.map((a) => a[q])))));
  const dist = (a, b) => a.reduce((t, p, i) => t + Math.hypot(p[0] - b[i][0], p[1] - b[i][1]), 0) / 21;
  let best = 0, bv = -1; hits.forEach((p, i) => { const n = hits.filter((q) => dist(p, q) < 0.12 * extent[i]).length * extent[i]; if (n > bv) { bv = n; best = i; } });
  const near = hits.filter((q) => dist(hits[best], q) < 0.12 * extent[best]);
  const med = (a) => { a.sort((p, q) => p - q); const m = a.length >> 1; return a.length % 2 ? a[m] : (a[m - 1] + a[m]) / 2; };
  return { votes: near.length, landmarks: hits[0].map((_, i) => [0, 1].map((q) => med(near.map((p) => p[i][q])) / k)) };
}
