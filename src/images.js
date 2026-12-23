import { readDicom } from './dicom.js';
const MAX = 1600;

export function toGray(source, w, h) {
  const k = Math.min(1, MAX / Math.max(w, h)), W = Math.round(w * k), H = Math.round(h * k), c = document.createElement('canvas'); c.width = W; c.height = H;
  const x = c.getContext('2d', { willReadFrequently: true }); x.imageSmoothingQuality = 'high'; x.drawImage(source, 0, 0, W, H);
  const p = x.getImageData(0, 0, W, H).data, gray = new Uint8ClampedArray(W * H); for (let i = 0; i < gray.length; i++) gray[i] = p[i * 4] * 0.299 + p[i * 4 + 1] * 0.587 + p[i * 4 + 2] * 0.114;
  return { gray, width: W, height: H, scale: k };
}

export async function openFile(file) {
  const head = new Uint8Array(await file.slice(128, 132).arrayBuffer());
  if (String.fromCharCode(...head) === 'DICM' || /\.dcm$/i.test(file.name)) {
    const d = readDicom(await file.arrayBuffer()), c = document.createElement('canvas'); c.width = d.width; c.height = d.height; const x = c.getContext('2d'), im = x.createImageData(d.width, d.height);
    for (let i = 0; i < d.gray.length; i++) { im.data[i * 4] = im.data[i * 4 + 1] = im.data[i * 4 + 2] = d.gray[i]; im.data[i * 4 + 3] = 255; } x.putImageData(im, 0, 0);
    const g = toGray(c, d.width, d.height); return { ...g, spacing: d.spacing ? d.spacing / g.scale : null };
  }
  let b; try { b = await createImageBitmap(file); } catch { throw new Error('This file could not be read as an image. Use JPEG, PNG or DICOM. CT and MRI scans open in the “CT and MRI” tab.'); }
  return toGray(b, b.width, b.height);
}

// Two films on one picture: looks for a plain dark or white strip near the middle.
export function findSplit(gray, w, h) {
  const flat = [], step = Math.max(1, Math.floor(h / 300)); let peak = 0; const hist = new Uint32Array(256); for (let i = 0; i < gray.length; i += 7) hist[gray[i]]++;
  for (let v = 255, n = 0; v > 0; v--) { n += hist[v]; if (n > gray.length / 7 * 0.02) { peak = v; break; } } const lo = Math.max(18, peak * 0.2), hi = Math.max(232, peak * 0.97);
  for (let x = 0; x < w; x++) { let n = 0, t = 0; for (let y = 0; y < h; y += step) { const v = gray[y * w + x]; t++; if (v < lo || v > hi) n++; } flat[x] = n / t; }
  const busy = (a, b) => { let n = 0; for (let x = Math.floor(a); x < b; x++) if (flat[x] < 0.86) n++; return n / w; }; let best = null;
  for (let x = Math.floor(w * 0.34); x < w * 0.66; x++) { if (flat[x] < 0.9) continue; const a = x; while (x < w * 0.66 && flat[x] >= 0.9) x++; const n = x - a, v = n * (1.1 - 5 * Math.abs((a + n / 2) / w - 0.5)); if (n >= Math.max(4, w * 0.012) && (!best || v > best.v)) best = { a, n, v }; }
  if (!best) return null; const cut = Math.round(best.a + best.n / 2); return busy(0, best.a) > 0.09 && busy(best.a + best.n, w) > 0.09 ? cut : null;
}
export function crop(img, x0, x1) { const W = x1 - x0, g = new Uint8ClampedArray(W * img.height); for (let y = 0; y < img.height; y++) g.set(img.gray.subarray(y * img.width + x0, y * img.width + x1), y * W); return { gray: g, width: W, height: img.height, spacing: img.spacing ?? null }; }

export async function openUrl(url) { const i = new Image(); i.src = url; await i.decode(); return toGray(i, i.naturalWidth, i.naturalHeight); }
