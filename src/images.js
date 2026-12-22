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

export async function openUrl(url) { const i = new Image(); i.src = url; await i.decode(); return toGray(i, i.naturalWidth, i.naturalHeight); }
