// Cuts a watertight bone along a line traced on the film and moves the loose piece.
//
// The fracture surface is a height field over (t, z): t runs along the traced line, z is
// depth. Its height follows the trace, leans by `slope` through the depth, and carries a
// little roughness. Bones are cut with it and the openings are closed, so both broken
// ends fit each other exactly.
import Delaunator from '../vendor/delaunator/index.js';
import { placedAffine, filmToScene, bendAt } from './geometry.js';

// A mesh here is { pos: number[] (xyz), tri: number[] , tag: number[] per triangle }.
// tag 0 is outer bone surface, tag > 0 is a broken or cut face.

export function bakeBone(bone, geo, placement, film, mirror, facing, zP, zD) {
  const m = placedAffine(bone, placement, film, mirror);
  const thick = Math.sqrt(m.w * Math.abs(m.L));
  const y0 = bone.p[1], span = bone.d[1] - bone.p[1];
  const n = geo.pos.length / 3;
  const pos = new Array(n * 3);
  for (let i = 0; i < n; i++) {
    const y = geo.pos[i * 3 + 1], [c, k] = bendAt(placement.bend, y), x = geo.pos[i * 3] * k + c, z = geo.pos[i * 3 + 2] * k;
    const t = (y - y0) / span;
    pos[i * 3] = m.a * x + m.b * y + m.tx;
    pos[i * 3 + 1] = m.d * x + m.e * y + m.ty;
    pos[i * 3 + 2] = facing * (z * thick + zP + (zD - zP) * t);
  }
  const tri = Array.from(geo.idx);
  if (mirror * facing < 0) for (let i = 0; i < tri.length; i += 3) { const s = tri[i + 1]; tri[i + 1] = tri[i + 2]; tri[i + 2] = s; }
  return { pos, tri, tag: new Array(tri.length / 3).fill(0) };
}

function weld(mesh) {
  const map = new Map(), pos = [], re = [];
  for (let i = 0; i < mesh.pos.length; i += 3) {
    const k = `${Math.round(mesh.pos[i] * 2000)},${Math.round(mesh.pos[i + 1] * 2000)},${Math.round(mesh.pos[i + 2] * 2000)}`;
    let j = map.get(k);
    if (j === undefined) { j = pos.length / 3; map.set(k, j); pos.push(mesh.pos[i], mesh.pos[i + 1], mesh.pos[i + 2]); }
    re.push(j);
  }
  const tri = [], tag = [];
  for (let i = 0; i < mesh.tri.length; i += 3) {
    const a = re[mesh.tri[i]], b = re[mesh.tri[i + 1]], c = re[mesh.tri[i + 2]];
    if (a === b || b === c || a === c) continue;
    tri.push(a, b, c); tag.push(mesh.tag[i / 3]);
  }
  return { pos, tri, tag };
}

// Split long edges close to the cut so the broken edge can follow fine detail.
function refineBand(mesh, field, band, maxEdge) {
  for (let pass = 0; pass < 4; pass++) {
    const { pos, tri, tag } = mesh;
    const near = [];
    for (let i = 0; i < pos.length; i += 3) near.push(Math.abs(field(pos[i], pos[i + 1], pos[i + 2])) < band);
    const mid = new Map();
    const split = (a, b) => {
      if (!near[a] && !near[b]) return -1;
      const dx = pos[a * 3] - pos[b * 3], dy = pos[a * 3 + 1] - pos[b * 3 + 1], dz = pos[a * 3 + 2] - pos[b * 3 + 2];
      if (dx * dx + dy * dy + dz * dz < maxEdge * maxEdge) return -1;
      const k = a < b ? `${a}_${b}` : `${b}_${a}`;
      let m = mid.get(k);
      if (m === undefined) {
        m = pos.length / 3; mid.set(k, m);
        pos.push((pos[a * 3] + pos[b * 3]) / 2, (pos[a * 3 + 1] + pos[b * 3 + 1]) / 2, (pos[a * 3 + 2] + pos[b * 3 + 2]) / 2);
      }
      return m;
    };
    const out = [], outTag = [];
    for (let i = 0; i < tri.length; i += 3) {
      let a = tri[i], b = tri[i + 1], c = tri[i + 2];
      const T = tag[i / 3];
      const add = (...v) => { for (let q = 0; q < v.length; q += 3) { out.push(v[q], v[q + 1], v[q + 2]); outTag.push(T); } };
      let ab = split(a, b), bc = split(b, c), ca = split(c, a);
      const cnt = (ab >= 0) + (bc >= 0) + (ca >= 0);
      if (cnt === 0) { add(a, b, c); continue; }
      if (cnt === 3) { add(a, ab, ca, ab, b, bc, ca, bc, c, ab, bc, ca); continue; }
      // rotate so that ab is split, and for two splits ab and bc are the split ones
      while (!(ab >= 0 && (cnt === 1 || bc >= 0))) { [a, b, c] = [b, c, a]; [ab, bc, ca] = [bc, ca, ab]; }
      if (cnt === 1) add(a, ab, c, ab, b, c);
      else add(ab, b, bc, a, ab, bc, a, bc, c);
    }
    mesh = { pos, tri: out, tag: outTag };
    if (!mid.size) break;
  }
  return mesh;
}

// ---------- fracture surface ----------

function hash(x, y, s) { const h = Math.sin(x * 127.1 + y * 311.7 + s * 74.7) * 43758.5453; return h - Math.floor(h); }
function noise(x, y, s) {
  const xi = Math.floor(x), yi = Math.floor(y), fx = x - xi, fy = y - yi;
  const u = fx * fx * (3 - 2 * fx), v = fy * fy * (3 - 2 * fy);
  return (hash(xi, yi, s) * (1 - u) + hash(xi + 1, yi, s) * u) * (1 - v) + (hash(xi, yi + 1, s) * (1 - u) + hash(xi + 1, yi + 1, s) * u) * v - 0.5;
}

export function makeSurface({ line, distalDir, zMid, slope = 0, rough = 1, seed = 1, far = null, half = 1 }) {
  const a = line[0], b = line[line.length - 1];
  const len = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
  let t = [(b[0] - a[0]) / len, (b[1] - a[1]) / len];
  let n = [-t[1], t[0]];
  if (n[0] * distalDir[0] + n[1] * distalDir[1] < 0) n = [-n[0], -n[1]];
  const o = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];
  const toKnots = (l) => l.map(([x, y]) => [(x - o[0]) * t[0] + (y - o[1]) * t[1], (x - o[0]) * n[0] + (y - o[1]) * n[1]]).sort((p, q) => p[0] - q[0]);
  const near = toKnots(line), back = far ? toKnots(far) : null;
  const along = (knots, s) => {
    if (s <= knots[0][0]) return knots[0][1];
    for (let i = 1; i < knots.length; i++) if (s <= knots[i][0]) {
      const [s0, h0] = knots[i - 1], [s1, h1] = knots[i];
      return s1 - s0 < 1e-6 ? h1 : h0 + (h1 - h0) * (s - s0) / (s1 - s0);
    }
    return knots[knots.length - 1][1];
  };
  // A spiral break shows as two lines: one on the near face of the bone, one on the far face.
  const g = back ? (s, z) => { const u = Math.min(1, Math.max(0, 0.5 - z / (2 * half))); return along(near, s) * (1 - u) + along(back, s) * u; } : (s) => along(near, s);
  const height = (s, z) => g(s, z) + slope * z + rough * (1.3 * noise(s / 2.6, z / 2.6, seed) + 0.6 * noise(s / 1.05, z / 1.05, seed + 9));
  return {
    t, n, o, zMid, height,
    field(x, y, z) {
      const dx = x - o[0], dy = y - o[1];
      return dx * n[0] + dy * n[1] - height(dx * t[0] + dy * t[1], z - zMid);
    },
    to2(x, y, z) { return [(x - o[0]) * t[0] + (y - o[1]) * t[1], z - zMid]; },
    lift(s, z) { const h = height(s, z); return [o[0] + t[0] * s + n[0] * h, o[1] + t[1] * s + n[1] * h, z + zMid]; }
  };
}

function flatSurface(point, normal, zMid) {
  const t = [normal[1], -normal[0]];
  return {
    t, n: normal, o: point, zMid,
    field: (x, y) => (x - point[0]) * normal[0] + (y - point[1]) * normal[1],
    to2: (x, y, z) => [(x - point[0]) * t[0] + (y - point[1]) * t[1], z - zMid],
    lift: (s, z) => [point[0] + t[0] * s, point[1] + t[1] * s, z + zMid]
  };
}

// ---------- cut and close ----------

export function cutMesh(input, surf, tagId) {
  let mesh = refineBand(weld(input), surf.field, 2.2, 1.0);
  mesh = weld(mesh);
  const { pos, tri, tag } = mesh;
  const f = [];
  for (let i = 0; i < pos.length; i += 3) { let v = surf.field(pos[i], pos[i + 1], pos[i + 2]); if (Math.abs(v) < 1e-4) v = v < 0 ? -1e-4 : 1e-4; f.push(v); }
  const cut = new Map();
  const at = (a, b) => {
    const k = a < b ? `${a}_${b}` : `${b}_${a}`;
    let m = cut.get(k);
    if (m === undefined) {
      const s = f[a] / (f[a] - f[b]);
      m = pos.length / 3; cut.set(k, m);
      for (let q = 0; q < 3; q++) pos.push(pos[a * 3 + q] + (pos[b * 3 + q] - pos[a * 3 + q]) * s);
    }
    return m;
  };
  const side = [{ tri: [], tag: [] }, { tri: [], tag: [] }]; // 0: field < 0 (proximal), 1: distal
  const next = new Map();
  for (let i = 0; i < tri.length; i += 3) {
    let a = tri[i], b = tri[i + 1], c = tri[i + 2];
    const T = tag[i / 3], sa = f[a] > 0, sb = f[b] > 0, sc = f[c] > 0;
    if (sa === sb && sb === sc) { const s = side[+sa]; s.tri.push(a, b, c); s.tag.push(T); continue; }
    while ((f[a] > 0) === (f[b] > 0) || (f[a] > 0) === (f[c] > 0)) [a, b, c] = [b, c, a]; // a is alone
    const p = at(a, b), q = at(a, c), A = side[+(f[a] > 0)], B = side[+!(f[a] > 0)];
    A.tri.push(a, p, q); A.tag.push(T);
    B.tri.push(p, b, c, p, c, q); B.tag.push(T, T);
    if (f[a] > 0) next.set(q, p); else next.set(p, q);
  }
  const loops = [];
  while (next.size) {
    const start = next.keys().next().value, loop = [];
    let v = start;
    while (next.has(v)) { loop.push(v); const w = next.get(v); next.delete(v); v = w; }
    if (loop.length > 5) loops.push(loop);
  }
  const cap = buildCap(loops, pos, surf);
  const half = (s, sign) => {
    const re = new Map(), p = [], tr = [], tg = [];
    const use = (v) => { let j = re.get(v); if (j === undefined) { j = p.length / 3; re.set(v, j); p.push(pos[v * 3], pos[v * 3 + 1], pos[v * 3 + 2]); } return j; };
    s.tri.forEach((v) => tr.push(use(v))); s.tag.forEach((v) => tg.push(v));
    const base = p.length / 3;
    for (const v of cap.pos) p.push(v);
    for (let i = 0; i < cap.tri.length; i += 3) {
      const [a, b, c] = [cap.tri[i], cap.tri[i + 1], cap.tri[i + 2]];
      // The proximal side's broken face looks distally (+n), the distal side's looks back.
      const e = (u, v, q) => cap.pos[v * 3 + q] - cap.pos[u * 3 + q];
      const nx = e(a, b, 1) * e(a, c, 2) - e(a, b, 2) * e(a, c, 1), ny = e(a, b, 2) * e(a, c, 0) - e(a, b, 0) * e(a, c, 2);
      if ((nx * surf.n[0] + ny * surf.n[1] > 0) === (sign < 0)) tr.push(base + a, base + b, base + c); else tr.push(base + a, base + c, base + b);
      tg.push(tagId);
    }
    return { pos: p, tri: tr, tag: tg };
  };
  return { proximal: half(side[0], -1), distal: half(side[1], 1), loops: loops.map((l) => l.map((v) => [pos[v * 3], pos[v * 3 + 1], pos[v * 3 + 2]])) };
}

function buildCap(loops, pos, surf) {
  const flat = [], out = [], tri = [];
  const polys = loops.map((l) => l.map((v) => { const q = surf.to2(pos[v * 3], pos[v * 3 + 1], pos[v * 3 + 2]); flat.push(q); out.push(pos[v * 3], pos[v * 3 + 1], pos[v * 3 + 2]); return q; }));
  if (!flat.length) return { pos: out, tri, flat };
  const inside = (x, y) => {
    let c = false;
    for (const p of polys) for (let i = 0, j = p.length - 1; i < p.length; j = i++)
      if ((p[i][1] > y) !== (p[j][1] > y) && x < (p[j][0] - p[i][0]) * (y - p[i][1]) / (p[j][1] - p[i][1]) + p[i][0]) c = !c;
    return c;
  };
  let x0 = 1e9, x1 = -1e9, y0 = 1e9, y1 = -1e9;
  for (const [x, y] of flat) { x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y); }
  const step = Math.max(0.7, Math.sqrt((x1 - x0) * (y1 - y0) / 2200)), rim = flat.slice();
  for (let y = y0, r = 0; y <= y1; y += step * 0.87, r++) for (let x = x0 + (r % 2) * step / 2; x <= x1; x += step) {
    if (!inside(x, y)) continue;
    let ok = true;
    for (const [u, v] of rim) if ((u - x) ** 2 + (v - y) ** 2 < (step * 0.45) ** 2) { ok = false; break; }
    if (!ok) continue;
    flat.push([x, y]); out.push(...surf.lift(x, y));
  }
  const d = Delaunator.from(flat).triangles;
  for (let i = 0; i < d.length; i += 3) {
    const [a, b, c] = [flat[d[i]], flat[d[i + 1]], flat[d[i + 2]]];
    if (inside((a[0] + b[0] + c[0]) / 3, (a[1] + b[1] + c[1]) / 3)) tri.push(d[i], d[i + 1], d[i + 2]);
  }
  return { pos: out, tri, flat };
}

// ---------- one bone, all its fractures ----------

const centreZ = (pos) => { let a = 1e9, b = -1e9; for (let i = 2; i < pos.length; i += 3) { if (pos[i] < a) a = pos[i]; if (pos[i] > b) b = pos[i]; } return (a + b) / 2; };

function zNear(mesh, o, reach) {
  let a = 1e9, b = -1e9; const p = mesh.pos;
  for (let i = 0; i < p.length; i += 3) if (Math.hypot(p[i] - o[0], p[i + 1] - o[1]) < reach) { a = Math.min(a, p[i + 2]); b = Math.max(b, p[i + 2]); }
  return a > b ? [centreZ(p), 8] : [(a + b) / 2, (b - a) / 2];
}

// Rigid motion of the loose piece: rotation about the fracture centre, then a shift.
// across: along the trace (mm); apart: away from the other piece; depth: towards dorsal.
// turn: rotation in the film plane; tilt: distal end towards dorsal (degrees).
export function motion(fr, surf, facing) {
  const r = Math.PI / 180, { t, n } = surf;
  const c = Math.cos((fr.turn ?? 0) * r), s = Math.sin((fr.turn ?? 0) * r);
  const k = Math.cos((fr.tilt ?? 0) * r), q = Math.sin((fr.tilt ?? 0) * r) * facing;
  const o = [surf.o[0], surf.o[1], surf.zMid];
  const sh = [t[0] * (fr.across ?? 0) + n[0] * (fr.apart ?? 0), t[1] * (fr.across ?? 0) + n[1] * (fr.apart ?? 0), facing * (fr.depth ?? 0)];
  return ([x, y, z]) => {
    const dx = x - o[0], dy = y - o[1], dz = z - o[2];
    const along = dx * t[0] + dy * t[1], up = dx * n[0] + dy * n[1];
    const up2 = up * k - dz * q, z2 = dz * k + up * q; // tilt about the trace direction
    const X = t[0] * along + n[0] * up2, Y = t[1] * along + n[1] * up2;
    return [o[0] + X * c - Y * s + sh[0], o[1] + X * s + Y * c + sh[1], o[2] + z2 + sh[2]];
  };
}

export function surfaceFor(fr, film, distalDir, zMid, facing, half = 1) {
  const a = fr.line.map((p) => filmToScene(film, p)), b = fr.far?.map((p) => filmToScene(film, p)) ?? null, swap = b && fr.farInFront;
  return makeSurface({
    line: swap ? b : a, far: swap ? a : b, half, distalDir, zMid,
    slope: Math.tan((fr.slope ?? 0) * Math.PI / 180) * facing, rough: fr.rough ?? 1, seed: fr.seed ?? 3
  });
}

// Returns { pieces: [{ mesh, moves: [fn], id }], seams: [...] , end(point) }.
export function breakBone(whole, fractures, film, distalDir, facing) {
  let pieces = [{ mesh: whole, moves: [] }];
  const seams = [], far = (fr) => { const [a, b] = [fr.line[0], fr.line.at(-1)].map((p) => filmToScene(film, p)); return (a[0] + b[0]) * distalDir[0] + (a[1] + b[1]) * distalDir[1]; };
  // From the body end down, so that every piece also carries the breaks above it.
  fractures.map((fr, i) => [fr, i]).sort((a, b) => far(a[0]) - far(b[0])).forEach(([fr, i]) => {
    const pts = fr.line.map((p) => filmToScene(film, p));
    const o = [(pts[0][0] + pts[pts.length - 1][0]) / 2, (pts[0][1] + pts[pts.length - 1][1]) / 2];
    // Work on the piece that holds most of the surface around this line.
    let best = 0, bestN = -1;
    pieces.forEach((p, k) => {
      let c = 0; const P = p.mesh.pos;
      for (let v = 0; v < P.length; v += 3) for (const [x, y] of pts) if ((P[v] - x) ** 2 + (P[v + 1] - y) ** 2 < 9) { c++; break; }
      if (c > bestN) { bestN = c; best = k; }
    });
    const host = pieces[best];
    const [zMid, half] = zNear(host.mesh, o, 6);
    const surf = surfaceFor(fr, film, distalDir, zMid, facing, half);
    if (fr.shatter && shatter(pieces, seams, best, fr, i, surf, film, distalDir, facing, half)) return;
    const r = cutMesh(host.mesh, surf, i + 1);
    if (!r.proximal.tri.length || !r.distal.tri.length || !r.loops.length) return;
    const mv = motion(fr, surf, facing);
    pieces.splice(best, 1, { mesh: r.proximal, moves: host.moves, away: host.away }, { mesh: r.distal, moves: [mv, ...host.moves], loose: true, away: [(host.away?.[0] ?? 0) + surf.n[0], (host.away?.[1] ?? 0) + surf.n[1]] });
    seams.push({ index: i, loops: r.loops, fixed: host.moves, loose: [mv, ...host.moves], away: [(host.away?.[0] ?? 0) + surf.n[0], (host.away?.[1] ?? 0) + surf.n[1]] });
  });
  return { pieces, seams };
}

// Volume and middle of a closed mesh.
function body({ pos, tri }) {
  let v = 0; const c = [0, 0, 0]; for (let i = 0; i < tri.length; i += 3) { const [a, b, d] = [tri[i] * 3, tri[i + 1] * 3, tri[i + 2] * 3], k = pos[a] * (pos[b + 1] * pos[d + 2] - pos[b + 2] * pos[d + 1]) - pos[a + 1] * (pos[b] * pos[d + 2] - pos[b + 2] * pos[d]) + pos[a + 2] * (pos[b] * pos[d + 1] - pos[b + 1] * pos[d]); v += k; for (let q = 0; q < 3; q++) c[q] += k * (pos[a + q] + pos[b + q] + pos[d + q]) / 4; }
  return { v: Math.abs(v / 6), c: v ? c.map((q) => q / v) : c };
}
// A shattered break: a zone of the bone, fr.shatter mm long, in several loose pieces. The length comes from the film.
// The number and shape of the pieces do not: they are an illustration, always the same for the same break.
function shatter(pieces, seams, at, fr, index, surf, film, distalDir, facing, half) {
  const host = pieces[at], d = Math.hypot(...distalDir), u = distalDir.map((v) => v / d), L = fr.shatter, scene = fr.line.map((p) => filmToScene(film, p)), tag = index + 1;
  const edge = (k, seed, lean) => makeSurface({ line: scene.map(([x, y], i) => { const o = L * (k + lean * (i / (scene.length - 1) - 0.5)); return [x + u[0] * o, y + u[1] * o]; }), distalDir, zMid: surf.zMid, slope: lean * 0.8, rough: 1.4, seed });
  const top = cutMesh(host.mesh, edge(-0.5, fr.seed ?? 3, 0.35), tag); if (!top.proximal.tri.length || !top.distal.tri.length || !top.loops.length) return false;
  const low = cutMesh(top.distal, edge(0.5, (fr.seed ?? 3) + 5, -0.35), tag); if (!low.proximal.tri.length || !low.distal.tri.length || !low.loops.length) return false;
  let chips = [low.proximal]; const want = Math.min(6, Math.max(3, Math.round(2 + L / half / 1.5))), rnd = (k) => hash(index * 7 + k, 3, fr.seed ?? 3);
  for (let k = 0; k < 14 && chips.length < want; k++) {
    chips.sort((a, b) => body(b).v - body(a).v); const { c } = body(chips[0]), turn = (rnd(k) - 0.5) * 1.3 + (k % 3 === 2 ? 1.1 : 0), t = [u[0] * Math.cos(turn) - u[1] * Math.sin(turn), u[0] * Math.sin(turn) + u[1] * Math.cos(turn)], n = [-t[1], t[0]], R = L + 4 * half;
    const r = cutMesh(chips[0], makeSurface({ line: [[c[0] - t[0] * R, c[1] - t[1] * R], [c[0] + t[0] * R, c[1] + t[1] * R]], distalDir: n, zMid: c[2], slope: (rnd(k + 20) - 0.5) * 3.2, rough: 1.2, seed: k + 11 }), tag);
    if (!r.loops.length || Math.min(body(r.proximal).v, body(r.distal).v) < 0.05 * body(low.proximal).v) continue; chips.splice(0, 1, r.proximal, r.distal);
  }
  const mv = motion(fr, surf, facing), part = motion({ ...fr, across: fr.across / 2, apart: fr.apart / 2, depth: (fr.depth ?? 0) / 2, turn: fr.turn / 2, tilt: (fr.tilt ?? 0) / 2 }, surf, facing), away = (n) => [(host.away?.[0] ?? 0) + n[0], (host.away?.[1] ?? 0) + n[1]], mid = body(low.proximal).c;
  const loose = chips.map((mesh, k) => {
    const { c } = body(mesh), out = [c[0] - mid[0], c[1] - mid[1], c[2] - mid[2]], s = out[0] * u[0] + out[1] * u[1], w = [out[0] - s * u[0], out[1] - s * u[1], out[2]], l = Math.hypot(...w) || 1, go = half * (0.12 + 0.22 * rnd(k + 40)), a = (rnd(k + 60) - 0.5) * 0.3, b = (rnd(k + 80) - 0.5) * 0.3, [ca, sa, cb, sb] = [Math.cos(a), Math.sin(a), Math.cos(b), Math.sin(b)];
    const jig = ([x, y, z]) => { const X = x - c[0], Y = y - c[1], Z = z - c[2], x1 = X * ca - Y * sa, y1 = X * sa + Y * ca; return [c[0] + x1 * cb + Z * sb + w[0] / l * go, c[1] + y1 + w[1] / l * go, c[2] - x1 * sb + Z * cb + w[2] / l * go]; };
    return { mesh, moves: [jig, part, ...host.moves], loose: true, away: away([surf.n[0] / 2 + w[0] / l / 2, surf.n[1] / 2 + w[1] / l / 2]) };
  });
  pieces.splice(at, 1, { mesh: top.proximal, moves: host.moves, away: host.away }, ...loose, { mesh: low.distal, moves: [mv, ...host.moves], loose: true, away: away(surf.n) });
  seams.push({ index, loops: top.loops, fixed: host.moves, loose: host.moves, away: host.away ?? [0, 0] }, { index, loops: low.loops, fixed: [mv, ...host.moves], loose: [mv, ...host.moves], away: away(surf.n) }); return true;
}

export const applyMoves = (moves, p) => moves.reduce((q, f) => f(q), p);

// below: how far, in film pixels, the bone may reach past the lower edge, because its pieces overlap on the film.
export function trimAtFilm(mesh, film, below = 0) {
  const H = film.height / 2 * film.mmPerPx, W = film.width / 2 * film.mmPerPx;
  let m = mesh;
  for (const [p, n] of [[[0, H], [0, 1]], [[0, -H - below * film.mmPerPx], [0, -1]], [[W, 0], [1, 0]], [[-W, 0], [-1, 0]]]) {
    let out = false; const P = m.pos;
    for (let i = 0; i < P.length && !out; i += 3) out = (P[i] - p[0]) * n[0] + (P[i + 1] - p[1]) * n[1] > 0;
    if (!out) continue;
    const r = cutMesh(m, flatSurface(p, n, centreZ(P)), 99);
    if (!r.proximal.tri.length) return null;
    m = r.proximal;
  }
  return m;
}
