// Names the broken bone in each box that the break finder drew. It looks at three square windows around
// the box: close, middle and wide. It names a bone for any box, also a wrong one, so it says nothing about
// whether there is a break. Radius and ulna are easily mixed up, and so are tibia and fibula.
const BONES = ['radius', 'humerus', 'ulna', 'femur', 'fibula', 'tibia', 'patella', 'carpal', 'metacarpal', 'finger', 'metatarsal', 'toe', 'clavicle', 'pelvis', 'scapula', 'calcaneus', 'tarsal'];
const HAND = ['carpal', 'metacarpal', 'finger'], FOOT = ['metatarsal', 'toe', 'calcaneus', 'tarsal'], TOP = ['humerus', 'clavicle', 'scapula'], N = 192, UNLIKELY = 0.05;
const LONG = ['radius', 'ulna', 'humerus', 'femur', 'tibia', 'fibula'];
const REGION = { arm: ['radius', 'ulna', 'humerus', ...HAND], leg: ['femur', 'tibia', 'fibula', 'patella', ...FOOT], hip: ['femur', 'pelvis'], shoulder: TOP, chest: TOP };
const NEAR = { wrist: ['radius', 'ulna', ...HAND], elbow: ['radius', 'ulna', 'humerus'], knee: ['femur', 'tibia', 'fibula', 'patella'], ankle: ['tibia', 'fibula', ...FOOT], hip: ['femur', 'pelvis'], shoulder: TOP };

// The bones that fit the body part and the joint nearest to the box.
export function possible(part, x, y) {
  const all = REGION[part.region]; if (!(part.sure >= 0.6) || !all) return BONES;
  const j = [...part.joints].sort((a, b) => Math.hypot(a.x - x, a.y - y) - Math.hypot(b.x - x, b.y - y))[0], near = j ? all.filter((b) => NEAR[j.joint].includes(b)) : all; return near.length ? near : all;
}

// Three windows for each box, 192 pixels wide, each with the same contrast. Outside the film is black.
export function crops(gray, w, h, boxes, resize) {
  const k = Math.min(1, 640 / Math.max(w, h)), W = Math.round(w * k), H = Math.round(h * k), g = k < 1 ? resize(gray, w, h, W, H) : gray, L = Math.max(W, H), out = new Float32Array(boxes.length * 3 * N * N);
  boxes.forEach((b, i) => {
    const cx = (b.x0 + b.x1) / 2 / w * W, cy = (b.y0 + b.y1) / 2 / h * H, m = Math.max((b.x1 - b.x0) / w * W, (b.y1 - b.y0) / h * H, 0.04 * L);
    [m * 0.9, Math.min(Math.max(m * 2.2, 0.22 * L), 0.5 * L), 0.75 * L].forEach((r, c) => {
      const x0 = Math.round(cx - r), y0 = Math.round(cy - r), n = Math.max(2, Math.round(2 * r)), a = new Float32Array(n * n);
      for (let y = Math.max(0, -y0); y < Math.min(n, H - y0); y++) for (let x = Math.max(0, -x0); x < Math.min(n, W - x0); x++) a[y * n + x] = g[(y + y0) * W + x + x0];
      const s = resize(a, n, n, N, N).map((v) => v / 255); let v = s.filter((q) => q > 0.03); if (v.length <= 200) v = s.slice(); v.sort();
      const at = (p) => { const q = p * (v.length - 1), j = Math.floor(q); return v[j] + ((v[j + 1] ?? v[j]) - v[j]) * (q - j); }, lo = at(0.02), d = Math.max(at(0.98) - lo, 0.08);
      out.set(s.map((q) => Math.min(1.3, Math.max(-0.3, (q - lo) / d)) * 0.75 + 0.1), (i * 3 + c) * N * N);
    });
  });
  return out;
}

// The bones seen at the breaks correct the body part: a badly broken shin is easily taken for an arm.
const SIDES = ['arm', 'leg', 'hip', 'shoulder'], WEIGHT = 0.75;
export function regionOf(all, rows) {
  const score = SIDES.map((k) => Math.log(all[k] + 0.01) + WEIGHT * rows.reduce((s, r) => s + Math.log(BONES.reduce((t, b, j) => t + (REGION[k].includes(b) ? r[j] : 0), 0) + 0.02), 0) / rows.length); return SIDES[score.indexOf(Math.max(...score))];
}

// Adds to each box: bone, how sure and the second best bone. region: only when the bones say another body part than
// the reader did. reread(region) then finds the joints of that part. For long bones also shattered, 0 to 1, a weak hint.
export async function nameBones(session, Tensor, gray, w, h, boxes, part, resize, { reread, shattered } = {}) {
  const input = new Tensor('float32', crops(gray, w, h, boxes, resize), [boxes.length, 3, N, N]), { out } = await session.run({ crops: input }), K = out.dims[1]; let region;
  if (reread && SIDES.includes(part.region)) { const r = regionOf(part.all, boxes.map((_, i) => out.data.slice(i * K, i * K + BONES.length))); if (r !== part.region) { region = r; part = { ...await reread(r), sure: 1 }; } }
  const named = boxes.map((b, i) => {
    const fit = possible(part, (b.x0 + b.x1) / 2, (b.y0 + b.y1) / 2), p = BONES.map((n, j) => out.data[i * K + j] * (fit.includes(n) ? 1 : UNLIKELY)), sum = p.reduce((s, q) => s + q, 0) || 1, o = p.map((q, j) => [q / sum, BONES[j]]).sort((a, c) => c[0] - a[0]);
    return { ...b, bone: o[0][1], boneSure: o[0][0], second: o[1][1], ...(region && { region }) };
  });
  // The names count without this hint, so a failure here is not passed on.
  if (shattered && named.some((b) => LONG.includes(b.bone))) try { const r = Object.values(await (await shattered()).run({ crops: input }))[0].data; named.forEach((b, i) => { if (LONG.includes(b.bone)) b.shattered = r[i]; }); } catch (e) { console.error(e?.message); }
  return named;
}
