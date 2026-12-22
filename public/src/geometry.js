// Placement maths shared by the film overlay, the registration and the 3D view.
//
// A placement says where one bone sits on the film: { P:[x,y], D:[x,y], w } in film
// pixels (P is the bone's proximal handle, D its distal handle, w a width factor).
// "Scene" units are millimetres with the film centred on the origin, y up.

export function filmToScene(film, [x, y]) {
  return [(x - film.width / 2) * film.mmPerPx, (film.height / 2 - y) * film.mmPerPx];
}

export function sceneToFilm(film, [x, y]) {
  return [x / film.mmPerPx + film.width / 2, film.height / 2 - y / film.mmPerPx];
}

// Affine map (bone-local x,y in mm -> scene x,y in mm). mirror is +1 or -1.
export function boneAffine(bone, P, D, w, mirror) {
  const du = (bone.d[0] - bone.p[0]) * mirror * w;
  const dv = bone.d[1] - bone.p[1];
  const vx = D[0] - P[0];
  const vy = D[1] - P[1];
  const len = Math.hypot(vx, vy);
  const L = Math.sqrt(Math.max(len * len - du * du, 1e-6)) / dv;
  const rot = Math.atan2(vy, vx) - Math.atan2(dv * L, du);
  const c = Math.cos(rot);
  const s = Math.sin(rot);
  const a = c * mirror * w;
  const b = -s * L;
  const d = s * mirror * w;
  const e = c * L;
  return {
    a, b, d, e, L, w, rot,
    tx: P[0] - a * bone.p[0] - b * bone.p[1],
    ty: P[1] - d * bone.p[0] - e * bone.p[1]
  };
}

export function applyAffine(m, x, y) {
  return [m.a * x + m.b * y + m.tx, m.d * x + m.e * y + m.ty];
}

export function invertAffine(m, x, y) {
  const det = m.a * m.e - m.b * m.d;
  const X = x - m.tx;
  const Y = y - m.ty;
  return [(m.e * X - m.b * Y) / det, (-m.d * X + m.a * Y) / det];
}

export function placedAffine(bone, placement, film, mirror) {
  return boneAffine(bone, filmToScene(film, placement.P), filmToScene(film, placement.D), placement.w ?? 1, mirror);
}

export function outlineOnFilm(bone, placement, film, mirror) {
  const m = placedAffine(bone, placement, film, mirror);
  return bone.outline.map(([x, y]) => sceneToFilm(film, applyAffine(m, x, y)));
}
