// Names the bones and organs in a CT and turns them into 3D parts, on this device.
// Works on axes +x right, +y front, +z head, taken from the scan's own position data.
import { nameCT } from './ct-names.js';
const FINE = 1.5;
const COL = { bone: '#e6dcc2', rib: '#ddd0b0', cart: '#a9c3cf', heart: '#b8433f', artery: '#d2473f', vein: '#4d74b8', organ: '#a8645a', muscle: '#a5524c', airway: '#8fb7c9', brain: '#d8b3a4', nerve: '#e8cf6a', fluid: '#5fa3c4' };
const LUNG = { lung_upper_lobe_left: ['Left lung, upper lobe', '#dba5a0'], lung_lower_lobe_left: ['Left lung, lower lobe', '#c58a80'], lung_upper_lobe_right: ['Right lung, upper lobe', '#dba5a0'], lung_middle_lobe_right: ['Right lung, middle lobe', '#c98f9d'], lung_lower_lobe_right: ['Right lung, lower lobe', '#c58a80'] };
const NAME = { esophagus: 'Oesophagus', trachea: 'Trachea (windpipe)', sternum: 'Sternum (breastbone)', clavicula: 'clavicle (collarbone)', scapula: 'scapula (shoulder blade)', humerus: 'humerus (upper arm bone)', femur: 'femur (thigh bone)', hip: 'hip bone', iliac_vena: 'common iliac vein', iliac_artery: 'common iliac artery', autochthon: 'deep back muscles', atrial_appendage: 'atrial appendage', pulmonary_vein: 'Pulmonary veins', portal_vein_and_splenic_vein: 'Portal and splenic veins', colon: 'Colon (large bowel)' };
const COLOR = { liver: '#8f4a3c', spleen: '#84425a', gallbladder: '#6f9a55', stomach: '#c98a7a', pancreas: '#d8b070', small_bowel: '#d9a088', duodenum: '#c9926a', colon: '#b98a6f', urinary_bladder: COL.fluid, kidney_cyst: COL.fluid, adrenal_gland: '#d9a84f', thyroid_gland: '#b5524d', kidney: '#9c4f43' };
// The model's label name to the app's name, group and colour.
export function part(id) {
  const v = id.match(/^vertebrae_(.+)/), r = id.match(/^rib_(left|right)_(\d+)/), sd = id.match(/^(.*)_(left|right)$/), cap = (s) => s[0].toUpperCase() + s.slice(1);
  if (v) return [`${v[1]} vertebra`, 'Spine', COL.bone]; if (r) return [`${cap(r[1])} rib ${r[2]}`, 'Ribs and breastbone', COL.rib]; if (LUNG[id]) return [LUNG[id][0], 'Lungs and airway', LUNG[id][1]];
  const k = sd ? sd[1] : id, b = NAME[k] ?? k.replace(/_/g, ' '), n = sd ? `${cap(sd[2])} ${b}` : cap(b);
  if (/^(sacrum|spinal_cord)$/.test(k)) return [n, 'Spine', k === 'sacrum' ? COL.bone : COL.nerve];
  if (/^(sternum|costal_cartilages)$/.test(k)) return [n, 'Ribs and breastbone', k === 'sternum' ? COL.rib : COL.cart];
  if (/^(clavicula|scapula|humerus|femur|hip)$/.test(k)) return [n, 'Shoulder and hip', COL.bone]; if (/^(skull|brain)$/.test(k)) return [n, 'Head', k === 'skull' ? COL.bone : COL.brain];
  if (/^gluteus|autochthon|iliopsoas/.test(k)) return [n, 'Muscles', COL.muscle]; if (/^(trachea|esophagus)$/.test(k)) return [n, 'Lungs and airway', k === 'trachea' ? COL.airway : '#b98a6f'];
  if (/heart|atrial/.test(k)) return [n, 'Heart and vessels', COL.heart]; if (/ve(in|na)/.test(k)) return [n, 'Heart and vessels', k === 'pulmonary_vein' ? '#d98379' : COL.vein]; if (/aorta|artery|trunk/.test(k)) return [n, 'Heart and vessels', COL.artery];
  return [n, 'Organs', COLOR[k] ?? COL.organ];
}
const BONE = /^(vertebrae|rib|sacrum|sternum|clavicula|scapula|humerus|femur|hip|skull)/;

// Turns the stored voxels to the axes above using the scan's 4 x 4 position matrix, and averages very fine ones.
export function upright({ data, dims, affine: A, slope, inter }) {
  const col = (j) => [0, 1, 2].map((i) => A[i][j]), len = [0, 1, 2].map((j) => Math.hypot(...col(j)));
  let best = -1, src; for (const p of [[0, 1, 2], [0, 2, 1], [1, 0, 2], [1, 2, 0], [2, 0, 1], [2, 1, 0]]) { const s = p.reduce((t, j, i) => t + Math.abs(A[i][j]) / len[j], 0); if (s > best) { best = s; src = p; } }
  const n = src.map((j) => dims[j]), sp = src.map((j) => len[j]), flip = src.map((j, i) => A[i][j] < 0), f = sp.map((s, i) => Math.min(n[i], Math.max(1, Math.floor(FINE / s + 0.01)))), d = n.map((v, i) => Math.floor(v / f[i]));
  const stride = [1, dims[0], dims[0] * dims[1]], st = src.map((j) => stride[j]), out = new Int16Array(d[0] * d[1] * d[2]), at = [0, 1, 2].map((i) => Array.from({ length: d[i] * f[i] }, (_, k) => (flip[i] ? n[i] - 1 - k : k) * st[i])), F = f[0] * f[1] * f[2];
  for (let z = 0, o = 0; z < d[2]; z++) for (let y = 0; y < d[1]; y++) for (let x = 0; x < d[0]; x++, o++) {
    let t = 0; for (let c = 0; c < f[2]; c++) for (let b = 0; b < f[1]; b++) for (let a = 0; a < f[0]; a++) t += Math.max(-1024, Math.min(3071, data[at[0][x * f[0] + a] + at[1][y * f[1] + b] + at[2][z * f[2] + c]] * slope + inter));
    out[o] = Math.round(t / F);
  }
  // Position in this grid to millimetres.
  const M = [0, 1, 2].map((i) => { const r = [0, 0, 0, A[i][3]]; for (let k = 0; k < 3; k++) { const a = A[i][src[k]], s = flip[k] ? -1 : 1; r[k] = a * s * f[k]; r[3] += a * ((flip[k] ? n[k] - 1 : 0) + s * (f[k] - 1) / 2); } return r; });
  return { data: out, dims: d, spacing: sp.map((s, i) => s * f[i]), M };
}

// Cuts away the air and the scanner table around the body, so there is less to look through.
export function crop(vol) {
  const { data, dims: [nx, ny, nz], spacing, M } = vol, k = spacing.map((s) => Math.max(1, Math.round(6 / s))), d = [nx, ny, nz].map((n, i) => Math.floor(n / k[i])), [a, b, c] = d, s = a * b, m = new Uint8Array(s * c), e = new Uint8Array(s * c);
  if (Math.min(...d) < 5) return vol;
  for (let z = 0, o = 0; z < c; z++) for (let y = 0; y < b; y++) for (let x = 0; x < a; x++, o++) m[o] = data[x * k[0] + nx * (y * k[1] + ny * z * k[2])] > -300 ? 1 : 0;
  for (let z = 0, o = 0; z < c; z++) for (let y = 0; y < b; y++) for (let x = 0; x < a; x++, o++) e[o] = m[o] && (!x || m[o - 1]) && (x === a - 1 || m[o + 1]) && (!y || m[o - a]) && (y === b - 1 || m[o + a]) ? 1 : 0;
  // Bounds of every connected piece that holds at least a twentieth of the largest one, so separate limbs stay.
  const seen = new Uint8Array(e.length), q = new Int32Array(e.length), all = [];
  for (let i = 0; i < e.length; i++) if (e[i] && !seen[i]) {
    let h = 0, t = 1; q[0] = i; seen[i] = 1; const B = [a, b, c, 0, 0, 0];
    while (h < t) { const o = q[h++], x = o % a, y = Math.floor(o / a) % b, z = Math.floor(o / s); B[0] = Math.min(B[0], x); B[1] = Math.min(B[1], y); B[2] = Math.min(B[2], z); B[3] = Math.max(B[3], x); B[4] = Math.max(B[4], y); B[5] = Math.max(B[5], z); for (const [ok, j] of [[x > 0, o - 1], [x < a - 1, o + 1], [y > 0, o - a], [y < b - 1, o + a], [z > 0, o - s], [z < c - 1, o + s]]) if (ok && e[j] && !seen[j]) { seen[j] = 1; q[t++] = j; } }
    all.push([t, B]);
  }
  const top = Math.max(0, ...all.map((p) => p[0])); if (!top) return vol; const keep = all.filter((p) => p[0] >= top / 20).map((p) => p[1]);
  const lo = [0, 1, 2].map((i) => Math.max(0, (Math.min(...keep.map((B) => B[i])) - 3) * k[i])), hi = [0, 1, 2].map((i) => { const v = (Math.max(...keep.map((B) => B[i + 3])) + 4) * k[i]; return v + k[i] >= vol.dims[i] ? vol.dims[i] : v; }), n = hi.map((v, i) => v - lo[i]);
  if (n.every((v, i) => v === vol.dims[i])) return vol; const out = new Int16Array(n[0] * n[1] * n[2]);
  for (let z = 0; z < n[2]; z++) for (let y = 0; y < n[1]; y++) { const p = lo[0] + nx * (y + lo[1] + ny * (z + lo[2])); out.set(data.subarray(p, p + n[0]), n[0] * (y + n[1] * z)); }
  return { data: out, dims: n, spacing, M: M.map((r) => [r[0], r[1], r[2], r[3] + r[0] * lo[0] + r[1] * lo[1] + r[2] * lo[2]]) };
}

// Drops loose specks: keeps the pieces of each label that are at least a fifth of its largest piece.
function tidy(L, [nx, ny, nz]) {
  const id = new Int32Array(L.length), size = [0], lab = [0], q = new Int32Array(L.length), s = nx * ny;
  for (let i = 0; i < L.length; i++) if (L[i] && !id[i]) {
    const k = size.length, l = L[i]; let a = 0, b = 1; q[0] = i; id[i] = k;
    while (a < b) { const c = q[a++], x = c % nx, y = Math.floor(c / nx) % ny, z = Math.floor(c / s); for (const [ok, j] of [[x > 0, c - 1], [x < nx - 1, c + 1], [y > 0, c - nx], [y < ny - 1, c + nx], [z > 0, c - s], [z < nz - 1, c + s]]) if (ok && L[j] === l && !id[j]) { id[j] = k; q[b++] = j; } }
    size.push(b); lab.push(l);
  }
  const top = new Int32Array(256); size.forEach((n, k) => { top[lab[k]] = Math.max(top[lab[k]], n); });
  for (let i = 0; i < L.length; i++) if (L[i]) { const n = size[id[i]], t = top[L[i]]; if (t < 12 || n < t / 5) L[i] = 0; }
}

// Surface nets: one point in each cell the surface passes through, joined into triangles.
function net(F, [nx, ny, nz]) {
  const at = new Int32Array(F.length).fill(-1), v = [], f = [], s = nx * ny, E = [[0, 1], [2, 3], [4, 5], [6, 7], [0, 2], [1, 3], [4, 6], [5, 7], [0, 4], [1, 5], [2, 6], [3, 7]], C = [0, 1, nx, nx + 1, s, s + 1, s + nx, s + nx + 1];
  for (let z = 0; z < nz - 1; z++) for (let y = 0; y < ny - 1; y++) for (let x = 0; x < nx - 1; x++) {
    const o = x + nx * y + s * z; let m = 0; for (let c = 0; c < 8; c++) if (F[o + C[c]] > 0) m |= 1 << c; if (!m || m === 255) continue;
    let n = 0, X = 0, Y = 0, Z = 0; for (const [a, b] of E) if ((m >> a & 1) !== (m >> b & 1)) { const p = F[o + C[a]], t = p / (p - F[o + C[b]]); X += (a & 1) + t * ((b & 1) - (a & 1)); Y += (a >> 1 & 1) + t * ((b >> 1 & 1) - (a >> 1 & 1)); Z += (a >> 2) + t * ((b >> 2) - (a >> 2)); n++; }
    at[o] = v.length / 3; v.push(x + X / n, y + Y / n, z + Z / n);
  }
  const quad = (a, b, c, d, w) => (w ? f.push(a, b, c, a, c, d) : f.push(a, c, b, a, d, c));
  for (let z = 1; z < nz - 1; z++) for (let y = 1; y < ny - 1; y++) for (let x = 1; x < nx - 1; x++) {
    const o = x + nx * y + s * z, i = F[o] > 0;
    if (i !== F[o + 1] > 0) quad(at[o - nx - s], at[o - s], at[o], at[o - nx], i); if (i !== F[o + nx] > 0) quad(at[o - 1 - s], at[o - 1], at[o], at[o - s], i); if (i !== F[o + s] > 0) quad(at[o - 1 - nx], at[o - nx], at[o], at[o - 1], i);
  }
  return { v, f };
}

// 3D parts from the labels. Bones follow the scan's own bone edge near where the label ends.
export function surfaces(vol, L, d, names) {
  const [nx, ny, nz] = d, s = nx * ny, r = vol.dims.map((n, i) => n / d[i]), M = vol.M, [vx, vy, vz] = vol.dims, V = vol.data;
  const box = new Map(), cnt = new Int32Array(256); for (let z = 0, o = 0; z < nz; z++) for (let y = 0; y < ny; y++) for (let x = 0; x < nx; x++, o++) { const l = L[o]; if (!l) continue; cnt[l]++; const b = box.get(l) ?? box.set(l, [x, y, z, x, y, z]).get(l); if (x < b[0]) b[0] = x; if (y < b[1]) b[1] = y; if (z < b[2]) b[2] = z; if (x > b[3]) b[3] = x; if (y > b[4]) b[4] = y; if (z > b[5]) b[5] = z; }
  const cl = (v, n) => (v < 0 ? 0 : v > n - 1 ? n - 1 : v);
  const hu = (x, y, z) => { x = cl(x, vx); y = cl(y, vy); z = cl(z, vz); const i = Math.min(vx - 2, x | 0), j = Math.min(vy - 2, y | 0), k = Math.min(vz - 2, z | 0), a = x - i, b = y - j, c = z - k, o = i + vx * (j + vy * k), t = vx * vy, m = (p) => (V[p] * (1 - a) + V[p + 1] * a) * (1 - b) + (V[p + vx] * (1 - a) + V[p + vx + 1] * a) * b; return m(o) * (1 - c) + m(o + t) * c; };
  const ml = Math.abs(det(M)) * r[0] * r[1] * r[2] / 1000, parts = [], vs = [], fs = []; let nv = 0, nf = 0;
  for (const [l, b] of [...box].sort((p, q) => p[0] - q[0])) {
    const bone = BONE.test(names[l]), k = bone ? 2 : 1, P = 2, lo = b.slice(0, 3).map((v) => v - P), w = [0, 1, 2].map((i) => b[i + 3] - b[i] + 1 + 2 * P), n = w.map((v) => (v - 1) * k + 1), m = new Float32Array(w[0] * w[1] * w[2]);
    for (let z = 0, o = 0; z < w[2]; z++) for (let y = 0; y < w[1]; y++) for (let x = 0; x < w[0]; x++, o++) { const X = x + lo[0], Y = y + lo[1], Z = z + lo[2]; if (X >= 0 && Y >= 0 && Z >= 0 && X < nx && Y < ny && Z < nz && L[X + nx * Y + s * Z] === l) m[o] = 1; }
    if (!bone) blur(m, w);
    const F = new Float32Array(n[0] * n[1] * n[2]), wx = w[0], wt = w[0] * w[1];
    for (let z = 0, o = 0; z < n[2]; z++) for (let y = 0; y < n[1]; y++) for (let x = 0; x < n[0]; x++, o++) {
      const i = Math.floor(x / k), j = Math.floor(y / k), q = Math.floor(z / k), i1 = Math.min(w[0] - 1, i + 1), j1 = Math.min(w[1] - 1, j + 1), q1 = Math.min(w[2] - 1, q + 1), a = x / k - i, e = y / k - j, c = z / k - q;
      const g = (j2, q2) => m[i + wx * j2 + wt * q2] * (1 - a) + m[i1 + wx * j2 + wt * q2] * a, p = (g(j, q) * (1 - e) + g(j1, q) * e) * (1 - c) + (g(j, q1) * (1 - e) + g(j1, q1) * e) * c;
      F[o] = p - 0.5; if (bone && p > 0.05 && p < 0.95) { const h = hu((i + a + lo[0] + 0.5) * r[0] - 0.5, (j + e + lo[1] + 0.5) * r[1] - 0.5, (q + c + lo[2] + 0.5) * r[2] - 0.5); F[o] += 0.4 * Math.max(-1, Math.min(1, (h - 170) / 120)); }
    }
    const g = net(F, n); if (g.f.length < 60) continue;
    const mm = new Float32Array(g.v.length), mn = [1e9, 1e9, 1e9], mx = [-1e9, -1e9, -1e9];
    for (let i = 0; i < g.v.length; i += 3) { const u = [0, 1, 2].map((t) => (g.v[i + t] / k + lo[t] + 0.5) * r[t] - 0.5); for (let t = 0; t < 3; t++) { const c = M[t][0] * u[0] + M[t][1] * u[1] + M[t][2] * u[2] + M[t][3]; mm[i + t] = c; if (c < mn[t]) mn[t] = c; if (c > mx[t]) mx[t] = c; } }
    const cut = b[0] < 1 || b[1] < 1 || b[2] < 1 || b[3] > nx - 2 || b[4] > ny - 2 || b[5] > nz - 2, [name, group, color] = part(names[l]), vol1 = cnt[l] * ml;
    parts.push({ name, group, color, label: l, ml: Math.round(vol1 * 10) / 10, cut, v: [nv, mm.length / 3], f: [nf, g.f.length / 3], c: mn.map((v, i) => Math.round((v + mx[i]) * 5) / 10), size: mn.map((v, i) => Math.round(mx[i] - v)) }); vs.push(mm); fs.push(g.f); nv += mm.length / 3; nf += g.f.length / 3;
  }
  if (!parts.length) return null;
  const lo = [1e9, 1e9, 1e9], hi = [-1e9, -1e9, -1e9]; for (const a of vs) for (let i = 0; i < a.length; i++) { if (a[i] < lo[i % 3]) lo[i % 3] = a[i]; if (a[i] > hi[i % 3]) hi[i % 3] = a[i]; }
  const pad = nv + (nv % 2), buf = new ArrayBuffer(pad * 6 + nf * 12), Q = new Uint16Array(buf, 0, pad * 3), I = new Uint32Array(buf, pad * 6); let o = 0; for (const a of vs) for (let i = 0; i < a.length; i++) Q[o++] = Math.round((a[i] - lo[i % 3]) / (hi[i % 3] - lo[i % 3]) * 65535); o = 0; for (const a of fs) { I.set(a, o); o += a.length; }
  return { meta: { box: [lo, hi], nv: pad, nf, parts }, buf };
}
const det = (M) => M[0][0] * (M[1][1] * M[2][2] - M[1][2] * M[2][1]) - M[0][1] * (M[1][0] * M[2][2] - M[1][2] * M[2][0]) + M[0][2] * (M[1][0] * M[2][1] - M[1][1] * M[2][0]);
function blur(m, [nx, ny, nz]) { for (const [st, n, a, b, sa, sb] of [[1, nx, ny, nz, nx, nx * ny], [nx, ny, nx, nz, 1, nx * ny], [nx * ny, nz, nx, ny, 1, nx]]) for (let j = 0; j < b; j++) for (let i = 0; i < a; i++) { let p = 0, o = i * sa + j * sb; for (let k = 0; k < n; k++, o += st) { const c = m[o], q = k < n - 1 ? m[o + st] : 0; m[o] = (p + 2 * c + q) / 4; p = c; } } }

async function get(url) { let r; for (let i = 0; i < 3; i++) { try { r = await fetch(new URL(url, import.meta.url)); if (r.ok) return r; } catch { /* try again */ } await new Promise((ok) => setTimeout(ok, 800 * (i + 1))); } throw Error('The part finder could not be loaded. Check your connection.'); }
globalThis.onmessage = async ({ data: { volume } }) => {
  try {
    const vol = crop(upright(volume)); volume.data = null; const [ort, names, file] = await Promise.all([import('../vendor/ort/ort.wasm.min.mjs'), get('../models/ct_labels.json').then((r) => r.json()), get('../models/ct_names.onnx').then((r) => r.arrayBuffer())]);
    ort.env.wasm.wasmPaths = new URL('../vendor/ort/', import.meta.url).href; ort.env.wasm.numThreads = globalThis.crossOriginIsolated ? Math.max(1, Math.min(6, (navigator.hardwareConcurrency || 2) - 2)) : 1;
    const session = await ort.InferenceSession.create(new Uint8Array(file), { executionProviders: ['wasm'] });
    const { labels, dims } = await nameCT(ort, session, vol, { step: vol.dims[2] * vol.spacing[2] > 500 ? 0.75 : 0.5, onProgress: (done, total) => postMessage({ done, total }) }); await session.release?.(); postMessage({ build: 1 });
    tidy(labels, dims); const out = surfaces(vol, labels, dims, names), r = vol.dims.map((n, i) => n / dims[i]);
    // Label grid to millimetres, for drawing the labels over the slices.
    const affine = [...vol.M.map((m) => [m[0] * r[0], m[1] * r[1], m[2] * r[2], m[3] + m[0] * (r[0] - 1) / 2 + m[1] * (r[1] - 1) / 2 + m[2] * (r[2] - 1) / 2]), [0, 0, 0, 1]];
    postMessage({ out, labels, dims, affine }, [labels.buffer, ...(out ? [out.buf] : [])]);
  } catch (e) { postMessage({ error: String(e?.message ?? e) }); }
};
