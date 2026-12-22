// Loads the packed bone models (see tools/build_bones.py for the layout).
export async function loadBones(base = 'bones/') {
  const [meta, buf, template] = await Promise.all([
    fetch(`${base}bones.json`).then((r) => r.json()),
    fetch(`${base}bones.bin`).then((r) => r.arrayBuffer()),
    fetch(`${base}hand-template.json`).then((r) => r.json())
  ]);
  const cache = new Map();
  return { meta, template, geometry(key) { if (!cache.has(key)) cache.set(key, unpack(meta[key], buf)); return cache.get(key); } };
}

export function unpack(b, buf) {
  const pad = (n) => Math.ceil(n / 4) * 4;
  const raw = new Int16Array(buf, b.o, b.v * 3);
  const nOff = b.o + pad(b.v * 6);
  const pos = new Float32Array(b.v * 3);
  for (let i = 0; i < pos.length; i++) pos[i] = raw[i] / 100;
  return { pos, idx: new Uint16Array(buf, nOff + pad(b.v * 6), b.t * 3) };
}
