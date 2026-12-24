// A broken collarbone: its inner and outer piece are each placed on the film, on either side of the marked break.
// The upper arm bone gives the size and the side of the body.
import { edgeMap } from './register.js';
import { frame } from './longbones.js';

const rad = Math.PI / 180, clamp = (v, a, b) => Math.min(b, Math.max(a, v));
const at = (f, x, y) => [f.ax * x + f.bx * y + f.tx, f.ay * x + f.by * y + f.ty];
function stations(b) {
  const o = b.outline, st = []; for (let y = b.bounds[0][1] + 6; y <= b.bounds[1][1] - 6; y += 3) {
    let a = 1e9, z = -1e9; o.forEach((p, i) => { const q = o[(i + 1) % o.length]; if ((p[1] > y) === (q[1] > y)) return; const x = p[0] + (q[0] - p[0]) * (y - p[1]) / (q[1] - p[1]); a = Math.min(a, x); z = Math.max(z, x); }); if (z > a) st.push([y, a, z]);
  } return st;
}
// views: { name: bone }, each drawn running from the breastbone (p) to the shoulder (d). head: centre of the ball on
// the film. lies: { name: { P, D } }, where the unbroken bone would lie. box: the marked break.
function fitAt(views, lies, gray, w, h, { box, mirror, mm }) {
  const e = edgeMap(gray, w, h, 1 / mm, 0.7), X = (box.x0 + box.x1) / 2, Y = (box.y0 + box.y1) / 2, rx = (box.x1 - box.x0) / 2 + 5 / mm, ry = (box.y1 - box.y0) / 2 + 5 / mm;
  const edge = (x, y, nx, ny) => { const i = Math.round(y) * w + Math.round(x); return x < 2 || y < 2 || x > w - 3 || y > h - 3 ? null : clamp(-(e.gx[i] * nx + e.gy[i] * ny), -0.6, 1.2); };
  const all = [];
  for (const [view, b] of Object.entries(views)) {
    const st = stations(b), lie = lies[view], base = Math.atan2(lie.D[1] - lie.P[1], lie.D[0] - lie.P[0]), L = Math.hypot(lie.D[0] - lie.P[0], lie.D[1] - lie.P[1]), lo = b.bounds[0][1], hi = b.bounds[1][1];
    // The bone turned by a, with its axis at height yc lying on the film point c.
    const place = (c, a, yc) => { const D = [Math.cos(base + a) * L, Math.sin(base + a) * L], f = frame(b, { P: [0, 0], D, w: 1 }, mirror, mm), s = st.reduce((m, q) => Math.abs(q[0] - yc) < Math.abs(m[0] - yc) ? q : m), o = at(f, (s[1] + s[2]) / 2, yc), t = [c[0] - o[0], c[1] - o[1]]; return { P: t, D: [D[0] + t[0], D[1] + t[1]], w: 1 }; };
    const rate = (p, from, to, tol = 1) => {
      const f = frame(b, p, mirror, mm), l = Math.hypot(f.ax, f.ay), nx = f.ax / l, ny = f.ay / l; let s = 0, n = 0, all = 0;
      for (const [y, a, z] of st) { if (y < from || y > to) continue; all += 2; for (const [x, g] of [[a, -1], [z, 1]]) { let v = -9; for (let d = -tol; d <= tol; d++) { const q = at(f, x + d, y), r = edge(q[0], q[1], g * nx, g * ny); if (r !== null) v = Math.max(v, r - 0.05 * Math.abs(d)); } if (v > -9) { s += v; n++; } } }
      return n < 8 || n < all * 0.5 ? -9 : s / n;
    };
    const seek = (yc, inner) => {
      const [from, to] = inner ? [Math.max(lo + 12, yc - 60), yc - 2] : [yc + 2, hi - 8]; let top = [];
      const value = (t, tol) => rate(place([t[0], t[1]], t[2], yc), from, to, tol) - 0.12 * Math.max(0, Math.abs(t[2]) / rad - 15) / 25;
      for (let a = -40; a <= 40; a += 5) for (let y = Y - ry; y <= Y + ry; y += 2.5 / mm) for (let x = X - rx; x <= X + rx; x += 4 / mm) { const t = [x, y, a * rad], s = value(t, 2); if (top.length < 8 || s > top.at(-1).s) { top.push({ t, s }); top.sort((p, q) => q.s - p.s); top.length = Math.min(8, top.length); } }
      for (const q of top) { q.s = value(q.t, 1); for (let st = [1.5 / mm, 1.5 / mm, 3 * rad], i = 0; i < 6; i++) { let moved = false; for (let j = 0; j < 3; j++) for (const g of [1, -1]) { const t = q.t.slice(); t[j] += g * st[j]; if (Math.abs(t[0] - X) > rx || Math.abs(t[1] - Y) > ry) continue; const s = value(t, 1); if (s > q.s) { q.t = t; q.s = s; moved = true; } } if (!moved) st = st.map((v) => v / 2); } }
      return top.sort((p, q) => q.s - p.s)[0];
    };
    for (let yc = lo + (hi - lo) * 0.3; yc <= lo + (hi - lo) * 0.72; yc += (hi - lo) * 0.07) {
      const a = seek(yc, true), o = seek(yc, false), pa = place(a.t, a.t[2], yc), po = place(o.t, o.t[2], yc);
      // The outer end stays near the shoulder.
      const off = Math.hypot(po.D[0] - lie.D[0], po.D[1] - lie.D[1]) * mm, far = 0.15 * Math.max(0, off - 28) / 15;
      all.push({ view, yc, mm, a, o, inner: pa, outer: po, off, s: a.s + o.s - far });
    }
  }
  return all;
}

// The arm on a shoulder film is often cut short, so its size is only a guess and the collarbone's own size is searched.
// film: mm per film pixel as the upper arm bone has it. Returns the inner piece's placement and the way the outer
// piece has moved, in the same terms as seekUpper.
export function fitCollar(views, lies, gray, w, h, { box, mirror, mm: film, head, sizes = [1, 1.1, 1.2, 1.3, 1.4] }) {
  const all = sizes.flatMap((z) => { const near = (p) => p.map((v, i) => head[i] + (v - head[i]) / z); return fitAt(views, Object.fromEntries(Object.entries(lies).map(([k, l]) => [k, { P: near(l.P), D: near(l.D), w: 1 }])), gray, w, h, { box, mirror, mm: film * z }); }).sort((p, q) => q.s - p.s);
  const b = all[0]; if (!b || b.s < -1) return null;
  const f = frame(views[b.view], b.inner, mirror, b.mm), l = Math.hypot(f.ax, f.ay), c = b.a.t, across = (v) => [c[0] + f.ax / l * v / b.mm, c[1] + f.ay / l * v / b.mm];
  return { view: b.view, s: b.s, inner: b.a.s, outer: b.o.s, off: b.off, size: b.mm / film, placement: { ...b.inner, w: film / b.mm }, line: [across(-10), c.slice(0, 2), across(10)], turn: +((b.a.t[2] - b.o.t[2]) / rad).toFixed(1), shift: [(b.o.t[0] - c[0]) * film, (c[1] - b.o.t[1]) * film] };
}
