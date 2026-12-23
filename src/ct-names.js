// Names 117 bones and organs in a CT, in the browser. Needs onnxruntime-web and ct_names.onnx.
// volume: { data: Int16Array|Float32Array in HU, dims: [nx,ny,nz], spacing: [sx,sy,sz] mm }
// Index order: data[x + nx*(y + ny*z)], +x to the patient's right, +y to the front, +z to the head.
// DICOM axes run the other way for x and y, so pass DICOM volumes through toRAS() first.
export const PATCH = [128, 112, 112], MM = 3; // x, y, z. The model's own tensor order is z, y, x.

// DICOM axes (+x left, +y back, +z head) to the model's axes (+x right, +y front, +z head).
export function toRAS({ data, dims: [nx, ny, nz], spacing }) {
  const out = new data.constructor(data.length), s = nx * ny;
  for (let z = 0; z < nz; z++) for (let i = 0; i < s; i++) out[z * s + s - 1 - i] = data[z * s + i];
  return { data: out, dims: [nx, ny, nz], spacing };
}

function resample({ data, dims: [nx, ny, nz], spacing }) {
  const n = [nx, ny, nz], d = n.map((v, i) => Math.max(1, Math.round(v * spacing[i] / MM)));
  // Average over the slab each 3 mm voxel covers, or interpolate when the scan is coarser than 3 mm.
  const ax = d.map((m, i) => Array.from({ length: m }, (_, k) => {
    const r = n[i] / m, c = (k + .5) * r - .5, h = Math.max(1, r), w = [];
    let t = 0;
    for (let j = Math.ceil(c - h); j <= Math.floor(c + h); j++) {
      const v = 1 - Math.abs(j - c) / h;
      if (v > 0) { const q = Math.min(n[i] - 1, Math.max(0, j)); w.push([q, v]); t += v; }
    }
    return w.map(([q, v]) => [q, v / t]);
  }));
  const a = new Float32Array(d[0] * ny * nz);
  for (let z = 0, o = 0; z < nz; z++) for (let y = 0; y < ny; y++) for (let x = 0; x < d[0]; x++, o++) {
    let v = 0; for (const [q, w] of ax[0][x]) v += w * data[q + nx * (y + ny * z)]; a[o] = v;
  }
  const b = new Float32Array(d[0] * d[1] * nz);
  for (let z = 0; z < nz; z++) for (let y = 0; y < d[1]; y++) for (const [q, w] of ax[1][y])
    for (let x = 0; x < d[0]; x++) b[x + d[0] * (y + d[1] * z)] += w * a[x + d[0] * (q + ny * z)];
  const s = d[0] * d[1], c = new Float32Array(s * d[2]);
  for (let z = 0; z < d[2]; z++) for (const [q, w] of ax[2][z]) for (let i = 0; i < s; i++) c[z * s + i] += w * b[q * s + i];
  return { data: c, dims: d };
}

const starts = (n, p, step) => {
  if (n <= p) return [Math.floor((n - p) / 2)];
  const k = Math.ceil((n - p) / (p * step)) + 1;
  return Array.from({ length: k }, (_, i) => Math.round(i * (n - p) / (k - 1)));
};

// Returns { labels: Uint8Array, dims, spacing: [3,3,3] } on the model's axes. Label i is ct_labels.json[i].
// step: 0.5 is most careful, 0.75 is about half the blocks. onProgress(done, total).
export async function nameCT(ort, session, volume, { step = .5, onProgress } = {}) {
  const { data, dims: d } = resample(volume), [P, Q, R] = PATCH, S = PATCH.map((p, i) => starts(d[i], p, step));
  const labels = new Uint8Array(data.length), best = new Float32Array(data.length).fill(-1), total = S[0].length * S[1].length * S[2].length;
  let done = 0; onProgress?.(0, total);
  for (const x0 of S[0]) for (const y0 of S[1]) for (const z0 of S[2]) {
    const p = new Float32Array(P * Q * R).fill((-1004 + 50.38697721419439) / 503.39235619144);
    const each = f => {
      for (let i = Math.max(0, -x0); i < P && i + x0 < d[0]; i++) for (let j = Math.max(0, -y0); j < Q && j + y0 < d[1]; j++)
        for (let k = Math.max(0, -z0); k < R && k + z0 < d[2]; k++) f(P * (Q * k + j) + i, i + x0 + d[0] * (j + y0 + d[1] * (k + z0)), i, j, k);
    };
    each((a, b) => { p[a] = (Math.min(1588, Math.max(-1004, data[b])) + 50.38697721419439) / 503.39235619144; });
    const { label } = await session.run({ ct: new ort.Tensor('float32', p, [1, 1, R, Q, P]) }), l = label.data;
    // Where blocks overlap, keep the answer from the block whose centre is nearest.
    each((a, b, i, j, k) => {
      const w = -Math.max(Math.abs((i + .5) / P - .5), Math.abs((j + .5) / Q - .5), Math.abs((k + .5) / R - .5));
      if (w > best[b]) { best[b] = w; labels[b] = l[a]; }
    });
    label.dispose?.(); onProgress?.(++done, total);
  }
  return { labels, dims: d, spacing: [MM, MM, MM] };
}
