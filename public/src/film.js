// The X-ray pane: windowing, zoom, bone outlines, and the tools that draw on the film.
import { outlineOnFilm, placedAffine, invertAffine, filmToScene, sceneToFilm } from './geometry.js';
import { surfaceFor, motion } from './fracture.js';
import { boneInfo, readBone, LIKELY } from './info.js';

const inPoly = (poly, x, y) => { let c = false; for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) if ((poly[i][1] > y) !== (poly[j][1] > y) && x < (poly[j][0] - poly[i][0]) * (y - poly[i][1]) / (poly[j][1] - poly[i][1]) + poly[i][0]) c = !c; return c; };
const area = (p) => { let a = 0; for (let i = 0, j = p.length - 1; i < p.length; j = i++) a += p[j][0] * p[i][1] - p[i][0] * p[j][1]; return Math.abs(a / 2); };

// Colour scales for the film, dark to bright. Colour adds no information, but small steps
// in grey can be easier to see.
const ramp = (stops) => { const t = new Uint8ClampedArray(768); for (let i = 0; i < 256; i++) { const f = i / 255 * (stops.length - 1), a = Math.min(stops.length - 2, Math.floor(f)); for (let k = 0; k < 3; k++) t[i * 3 + k] = stops[a][k] + (stops[a + 1][k] - stops[a][k]) * (f - a); } return t; };
const TINTS = { warm: ramp([[0, 0, 0], [110, 8, 12], [214, 48, 20], [250, 150, 30], [255, 228, 90], [255, 255, 235]]) };

// Evens out the brightness so that a faint line shows in both dark and bright bone.
function evenOut(gray, w, h) {
  const r = Math.max(6, Math.round(Math.max(w, h) / 70)), W = w + 1, I = new Float64Array(W * (h + 1)), J = new Float64Array(W * (h + 1)), out = new Uint8ClampedArray(w * h);
  for (let y = 0; y < h; y++) { let a = 0, b = 0; for (let x = 0; x < w; x++) { const v = gray[y * w + x]; a += v; b += v * v; I[(y + 1) * W + x + 1] = I[y * W + x + 1] + a; J[(y + 1) * W + x + 1] = J[y * W + x + 1] + b; } }
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const x0 = Math.max(0, x - r), x1 = Math.min(w, x + r + 1), y0 = Math.max(0, y - r), y1 = Math.min(h, y + r + 1), n = (x1 - x0) * (y1 - y0), s = (M) => M[y1 * W + x1] - M[y0 * W + x1] - M[y1 * W + x0] + M[y0 * W + x0], m = s(I) / n, d = Math.sqrt(Math.max(0, s(J) / n - m * m)); out[y * w + x] = 128 + (gray[y * w + x] - m) / (d + 7) * 46 + (m - 128) * 0.25; }
  return out;
}

export function distalDir(p) { return [p.D[0] - p.P[0], p.P[1] - p.D[1]]; }

// Outline of each piece on the film, for one bone and its (first) fractures.
export function brokenOutlines(bone, placement, fractures, film, mirror) {
  const toScene = (p) => filmToScene(film, p);
  let parts = [{ poly: outlineOnFilm(bone, placement, film, mirror).map(toScene), moves: [], loose: -1 }];
  fractures.forEach((fr, i) => {
    const surf = surfaceFor({ ...fr, far: null, rough: 0, slope: 0 }, film, distalDir(placement), 0, 1), mv = motion({ ...fr, tilt: 0, depth: 0 }, surf, 1);
    const f = (p) => surf.field(p[0], p[1], 0), m = surf.o;
    let at = parts.findIndex((q) => inPoly(q.poly, m[0], m[1])); if (at < 0) at = parts.length - 1;
    const src = parts[at], near = [], far = [];
    src.poly.forEach((p, k) => {
      const q = src.poly[(k + 1) % src.poly.length], a = f(p), b = f(q); (a > 0 ? far : near).push(p);
      if ((a > 0) !== (b > 0)) { const s = a / (a - b), x = [p[0] + (q[0] - p[0]) * s, p[1] + (q[1] - p[1]) * s]; x.cut = true; near.push(x); far.push(x); }
    });
    const edge = fr.line.map(toScene); // follow the traced line between the two crossings
    for (const L of [near, far]) for (let k = L.length - 1; k >= 0; k--) { const a = L[k], b = L[(k + 1) % L.length]; if (!a.cut || !b.cut) continue; const T = (p) => (p[0] - m[0]) * surf.t[0] + (p[1] - m[1]) * surf.t[1], u = T(a), v = T(b), mid = edge.filter((p) => (T(p) - u) * (T(p) - v) < 0).sort((p, q) => (T(p) - T(q)) * Math.sign(v - u)); L.splice(k + 1, 0, ...mid); }
    if (near.length > 2 && far.length > 2) parts.splice(at, 1, { ...src, poly: near }, { poly: far, moves: [mv, ...src.moves], loose: i });
  });
  return parts.map((q) => ({ loose: q.loose, rest: q.poly.map((p) => sceneToFilm(film, p)), poly: q.poly.map((p) => { let r = [p[0], p[1], 0]; for (const g of q.moves) r = g(r); return sceneToFilm(film, r); }) }));
}

function simplify(pts, tol) {
  if (pts.length < 3) return pts;
  const [a, b] = [pts[0], pts.at(-1)], L = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1; let w = 0, k = 0;
  pts.forEach((p, i) => { const d = Math.abs((b[0] - a[0]) * (a[1] - p[1]) - (a[0] - p[0]) * (b[1] - a[1])) / L; if (d > w) { w = d; k = i; } });
  return w < tol ? [a, b] : [...simplify(pts.slice(0, k + 1), tol).slice(0, -1), ...simplify(pts.slice(k), tol)];
}

export class FilmView {
  constructor(host, events) {
    this.host = host; this.on = events; this.cv = document.createElement('canvas'); host.append(this.cv); this.ctx = this.cv.getContext('2d');
    this.shown = document.createElement('canvas'); this.level = 0; this.width = 1; this.invert = false; this.outlines = true; this.mode = 'view'; this.stroke = null; this.measure = [];
    const c = this.cv; c.style.touchAction = 'none'; this.tint = null; this.even = false; this.shaft = false; this.taps = []; this.ptr = new Map();
    c.addEventListener('pointerdown', (e) => this.down(e)); c.addEventListener('pointermove', (e) => this.move(e));
    c.addEventListener('pointerup', (e) => this.up(e)); c.addEventListener('pointercancel', (e) => this.up(e)); c.addEventListener('pointerleave', () => { if (this.hover) { this.hover = null; this.draw(); } });
    c.addEventListener('wheel', (e) => { e.preventDefault(); this.zoomAt(this.local(e), Math.exp(-e.deltaY * (e.ctrlKey ? 0.01 : 0.0016))); }, { passive: false });
    new ResizeObserver(() => { const w = host.clientWidth, h = host.clientHeight; if (!w || !h) return; const keep = this.fitted; c.width = w * devicePixelRatio; c.height = h * devicePixelRatio; c.style.width = `${w}px`; c.style.height = `${h}px`; if (keep !== false) this.fit(this.box); else this.draw(); }).observe(host);
  }

  // model: { film, gray, bones(meta), mirror, placements, fractures, selected } supplied by the app
  setImage(gray, w, h) { this.gray = gray; this.sharp = null; this.w = w; this.h = h; this.window(); this.fit(); }

  window() {
    if (!this.gray) return; const c = this.shown; c.width = this.w; c.height = this.h; const x = c.getContext('2d'), d = x.createImageData(this.w, this.h), lut = new Uint8ClampedArray(256), tint = TINTS[this.tint], src = this.even ? (this.sharp ??= evenOut(this.gray, this.w, this.h)) : this.gray;
    for (let i = 0; i < 256; i++) { const v = ((i / 255 - 0.5) * this.width + 0.5 + this.level) * 255; lut[i] = this.invert ? 255 - v : v; }
    for (let i = 0; i < src.length; i++) { const v = lut[src[i]]; const p = v * 3; d.data[i * 4] = tint ? tint[p] : v; d.data[i * 4 + 1] = tint ? tint[p + 1] : v; d.data[i * 4 + 2] = tint ? tint[p + 2] : v; d.data[i * 4 + 3] = 255; }
    x.putImageData(d, 0, 0); this.draw(); this.on.window?.();
  }

  fit(focus) {
    if (!this.w) return; const W = this.host.clientWidth, H = this.host.clientHeight; const b = this.box = focus ?? this.focus ?? [0, 0, this.w, this.h];
    this.s = Math.min(W / (b[2] - b[0]), H / (b[3] - b[1])) * 0.98; this.ox = W / 2 - (b[0] + b[2]) / 2 * this.s; this.oy = H / 2 - (b[1] + b[3]) / 2 * this.s; this.fitted = true; this.draw();
  }

  // The film never gets smaller than the pane, so a stray scroll cannot shrink it into a corner.
  zoomAt([x, y], k) { const all = Math.min(this.host.clientWidth / this.w, this.host.clientHeight / this.h) * 0.98; if (k < 1 && this.s * k <= all) { this.fit([0, 0, this.w, this.h]); return; } k = Math.min(12, Math.max(0.05, this.s * k)) / this.s; this.ox = x - (x - this.ox) * k; this.oy = y - (y - this.oy) * k; this.s *= k; this.fitted = false; this.draw(); }
  local(e) { const b = this.cv.getBoundingClientRect(); return [e.clientX - b.left, e.clientY - b.top]; }
  toFilm([x, y]) { return [(x - this.ox) / this.s, (y - this.oy) / this.s]; }

  setMode(m) { this.mode = m; this.stroke = null; this.taps = []; this.cv.style.cursor = m === 'view' ? 'grab' : 'crosshair'; this.draw(); }

  polys() {
    const m = this.model; if (!m?.placements || this.side) return [];
    return Object.entries(m.placements).map(([key, p]) => ({ key, parts: brokenOutlines(m.bones[key], p, m.fractures.filter((f) => f.bone === key), m.film, m.mirror) }));
  }

  boneAt(p) { let best = null, ba = 1e12; for (const { key, parts } of this.polys()) for (const q of parts) if (inPoly(q.poly, ...p)) { const a = area(q.poly); if (a < ba) { ba = a; best = key; } } return best; }

  down(e) {
    this.cv.setPointerCapture(e.pointerId); const q = this.local(e), p = this.toFilm(q); this.ptr.set(e.pointerId, q); this.start = q; this.last = q; this.moved = false; this.drag = null;
    if (this.ptr.size === 2) { this.drag = null; this.stroke = null; return; }
    const m = this.model, near = (a) => Math.hypot(a[0] - p[0], a[1] - p[1]) * this.s < 14;
    if (this.mode === 'ends') { this.taps.push(p); this.drag = { kind: 'none' }; this.draw(); this.on.ends?.(this.taps); return; }
    if (this.mode === 'trace') { this.stroke = this.stroke ?? []; this.stroke.push(p); this.drag = { kind: 'trace', from: this.stroke.length - 1 }; }
    else if (this.mode === 'measure') { const i = this.measure.findIndex(near); if (i >= 0) this.drag = { kind: 'measure', i }; else if (this.measure.length < 4) { this.measure.push(p); this.drag = { kind: 'measure', i: this.measure.length - 1 }; } }
    else if (!this.side && m?.placements) {
      if (this.mode === 'adjust' && m.selected) { const h = this.handles().find((x) => near(x.at)); if (h) this.drag = { kind: 'handle', h: h.id }; else if (this.boneAt(p) === m.selected) this.drag = { kind: 'bone', p }; }
      if (this.mode === 'move') { const g = this.looseHandle(); if (g && near(g)) this.drag = { kind: 'turn' }; else { const f = m.fractures[m.active]; const parts = f && this.polys().find((x) => x.key === f.bone)?.parts.find((x) => x.loose === m.active); if (parts && inPoly(parts.poly, ...p)) this.drag = { kind: 'loose', p }; } }
    }
    this.drag ??= { kind: 'pan' }; this.draw();
  }

  move(e) {
    const q = this.local(e), p = this.toFilm(q);
    if (this.ptr.has(e.pointerId)) {
      if (this.ptr.size === 2) { const o = [...this.ptr.entries()].find(([k]) => k !== e.pointerId)[1], was = this.ptr.get(e.pointerId); this.ptr.set(e.pointerId, q); const k = Math.hypot(q[0] - o[0], q[1] - o[1]) / (Math.hypot(was[0] - o[0], was[1] - o[1]) || 1); this.ox += (q[0] - was[0]) / 2; this.oy += (q[1] - was[1]) / 2; this.zoomAt([(q[0] + o[0]) / 2, (q[1] + o[1]) / 2], k); return; }
      this.ptr.set(e.pointerId, q); if (Math.hypot(q[0] - this.start[0], q[1] - this.start[1]) > 5) this.moved = true;
      const d = [q[0] - this.last[0], q[1] - this.last[1]]; this.last = q; if (!this.moved) return; const D = this.drag;
      if (!D) return;
      if (D.kind === 'pan') { this.ox += d[0]; this.oy += d[1]; this.fitted = false; }
      else if (D.kind === 'trace') this.stroke.push(p);
      else if (D.kind === 'measure') { this.measure[D.i] = p; this.on.measure?.(this.measure, false); }
      else this.on.edit?.(D, [d[0] / this.s, d[1] / this.s], p);
      this.draw(); return;
    }
    const k = this.mode === 'view' ? this.boneAt(p) : null; if (k !== this.hover) { this.hover = k; this.cv.style.cursor = this.mode !== 'view' ? 'crosshair' : k ? 'pointer' : 'grab'; this.on.hover?.(k); this.draw(); }
  }

  up(e) {
    if (!this.ptr.delete(e.pointerId)) return; const p = this.toFilm(this.local(e)), D = this.drag; this.drag = null; if (!D) return;
    if (D.kind === 'trace') {
      if (this.moved) { const s = simplify(this.stroke.slice(D.from), 0.35 / (this.model?.film.mmPerPx ?? 0.25)); this.stroke = null; this.on.trace?.(s.map((q) => q.map((v) => +v.toFixed(1)))); }
      else if (this.stroke.length >= 2) { const s = this.stroke; this.stroke = null; if (Math.hypot(s[0][0] - s[1][0], s[0][1] - s[1][1]) > 4) this.on.trace?.(s); }
    } else if (D.kind === 'measure') this.on.measure?.(this.measure, true);
    else if (D.kind === 'pan') { if (!this.moved && !this.side) this.on.pick?.(this.boneAt(p)); }
    else if (D.kind !== 'none') this.on.editEnd?.(D);
    this.draw();
  }

  handles() {
    const m = this.model, p = m?.placements?.[m.selected]; if (!p) return [];
    const b = m.bones[m.selected], a = placedAffine(b, p, m.film, m.mirror), mid = b.outline.reduce((q, [x, y]) => (Math.abs(y) < Math.abs(q[1]) && x > 0 ? [x, y] : q), [0, 1e9]);
    return [{ id: 'P', at: p.P }, { id: 'D', at: p.D }, { id: 'w', at: sceneToFilm(m.film, [a.a * mid[0] + a.b * mid[1] + a.tx, a.d * mid[0] + a.e * mid[1] + a.ty]) }];
  }

  looseHandle() {
    const m = this.model, f = m?.fractures[m.active]; if (!f) return null; const q = this.polys().find((x) => x.key === f.bone)?.parts.find((x) => x.loose === m.active)?.poly; if (!q) return null;
    const o = f.line.reduce((a, p) => [a[0] + p[0] / f.line.length, a[1] + p[1] / f.line.length], [0, 0]); return q.reduce((a, p) => Math.hypot(p[0] - o[0], p[1] - o[1]) > Math.hypot(a[0] - o[0], a[1] - o[1]) ? p : a, q[0]);
  }

  draw() { if (!this.pending) { this.pending = true; requestAnimationFrame(() => { this.pending = false; this.paint(); }); } }

  paint() {
    const x = this.ctx, r = devicePixelRatio; if (!x) return; x.setTransform(1, 0, 0, 1, 0, 0); x.clearRect(0, 0, this.cv.width, this.cv.height); if (!this.gray) return;
    x.setTransform(r * this.s, 0, 0, r * this.s, r * this.ox, r * this.oy); x.imageSmoothingQuality = 'high'; x.drawImage(this.shown, 0, 0);
    const m = this.model, u = 1 / this.s, path = (p, close = true) => { x.beginPath(); p.forEach((q, i) => x[i ? 'lineTo' : 'moveTo'](q[0], q[1])); if (close) x.closePath(); };
    const text = (s, p, col) => { x.font = `500 ${12 * u}px system-ui, sans-serif`; x.textBaseline = 'middle'; const w = x.measureText(s).width; x.fillStyle = 'rgba(12,14,17,.82)'; x.beginPath(); x.roundRect(p[0] - 5 * u, p[1] - 10 * u, w + 10 * u, 20 * u, 4 * u); x.fill(); x.fillStyle = col; x.fillText(s, p[0], p[1]); };
    if (m?.placements && !this.side) {
      const quiet = this.mode === 'trace';
      for (const { key, parts } of this.polys()) {
        const sel = key === m.selected, hov = key === this.hover, broken = parts.length > 1; if (!this.outlines && !sel && !hov) continue;
        for (const q of parts) {
          const loose = q.loose >= 0; path(q.poly); x.lineJoin = 'round';
          if (sel && !quiet) { x.fillStyle = 'rgba(110,184,255,.13)'; x.fill(); }
          x.strokeStyle = loose ? '#ff8a5c' : sel || hov ? '#7cc0ff' : 'rgba(214,226,238,.62)'; x.globalAlpha = quiet && !sel ? 0.35 : 1; x.lineWidth = (sel || broken ? 1.8 : 1.1) * u; x.stroke();
        }
        x.globalAlpha = 1;
      }
      m.fractures.flatMap((f, i) => (f.far ? [[f.line, i], [f.far, i]] : [[f.line, i]])).forEach(([l, i]) => { path(l, false); x.lineCap = 'round'; x.strokeStyle = 'rgba(0,0,0,.6)'; x.lineWidth = 4.5 * u; x.stroke(); x.strokeStyle = i === m.active ? '#ff5a3c' : '#ff9d80'; x.lineWidth = 2.4 * u; x.stroke(); });
      const dot = (p, c) => { x.beginPath(); x.arc(p[0], p[1], 6 * u, 0, 7); x.fillStyle = c; x.fill(); x.lineWidth = 2 * u; x.strokeStyle = '#0c0e11'; x.stroke(); };
      if (this.mode === 'adjust') { const p = m.placements[m.selected]; if (p) { path([p.P, p.D], false); x.setLineDash([4 * u, 4 * u]); x.strokeStyle = '#7cc0ff'; x.lineWidth = u; x.stroke(); x.setLineDash([]); this.handles().forEach((h) => dot(h.at, h.id === 'w' ? '#ffd27a' : '#7cc0ff')); } }
      if (this.mode === 'move') { const g = this.looseHandle(); if (g) dot(g, '#ff8a5c'); }
      if (this.hover) { const pl = m.placements[this.hover]; text(boneInfo(this.hover).name, [Math.max(pl.P[0], pl.D[0]) + 16 * u, (pl.P[1] + pl.D[1]) / 2], '#fff'); }
    }
    for (const [i, p] of (this.side ? [] : m?.panels ?? []).entries()) { const [a, b, c, d] = p.at; x.strokeStyle = 'rgba(124,192,255,.8)'; x.lineWidth = 1.5 * u; x.strokeRect(a, b, c - a, d - b); text(`${i + 1}`, [a + 5 * u, b + 12 * u], '#7cc0ff'); }
    // Where the trained reader sees a break. A dashed box is a weaker sign than a solid one.
    const tags = [], free = (r) => tags.every((t) => r[0] >= t[2] || r[2] <= t[0] || r[1] >= t[3] || r[3] <= t[1]), [vx0, vy0, vx1, vy1] = [-this.ox * u, -this.oy * u, (this.host.clientWidth - this.ox) * u, (this.host.clientHeight - this.oy) * u];
    for (const q of (this.outlines && this.mode === 'view' && (this.side ? m?.sideFinds : m?.finds)) || []) {
      const likely = q.sure >= LIKELY, col = likely ? '#ffb347' : '#ffe08a'; x.strokeStyle = 'rgba(0,0,0,.55)'; x.lineWidth = 4 * u; x.strokeRect(q.x0, q.y0, q.x1 - q.x0, q.y1 - q.y0); if (!likely) x.setLineDash([6 * u, 4 * u]); x.strokeStyle = col; x.lineWidth = 2 * u; x.strokeRect(q.x0, q.y0, q.x1 - q.x0, q.y1 - q.y0); x.setLineDash([]);
      if (m.panels) continue; const name = readBone(q, m.limb), s = `${likely ? 'Likely' : 'Possible'} break${name ? `: ${name}` : ''}`; x.font = `500 ${12 * u}px system-ui, sans-serif`; const w = x.measureText(s).width + 10 * u, h = 20 * u, X = Math.max(vx0, Math.min(vx1 - w, q.x0));
      // Above the box, else below it, else further up or down, wherever no other label is.
      const at = [q.y0 - h - 2 * u, q.y1 + 2 * u, ...[1, 2, 3].flatMap((i) => [q.y0 - (h + 2 * u) * (i + 1), q.y1 + 2 * u + (h + 2 * u) * i])].map((y) => [X, y, X + w, y + h]).find((r) => r[1] >= vy0 && r[3] <= vy1 && free(r)); if (at) { tags.push(at); text(s, [at[0] + 5 * u, at[1] + 10 * u], col); }
    }
    for (const p of this.taps) { x.beginPath(); x.arc(p[0], p[1], 6 * u, 0, 7); x.fillStyle = '#7cc0ff'; x.fill(); }
    if (this.stroke?.length) { path(this.stroke, false); x.strokeStyle = '#ff5a3c'; x.lineWidth = 2.4 * u; x.lineCap = 'round'; x.stroke(); this.stroke.length === 1 && (x.beginPath(), x.arc(...this.stroke[0], 5 * u, 0, 7), x.fillStyle = '#ff5a3c', x.fill()); }
    if (this.side && this.measure.length) {
      const M = this.measure, names = this.shaft ? ['1 body side', '2 body side', '3 far piece', '4 far piece'] : ['1 shaft', '2 shaft', '3 palm rim', '4 back rim']; const ln = (a, b, c) => { if (!a || !b) return; path([a, b], false); x.strokeStyle = c; x.lineWidth = 2 * u; x.stroke(); };
      if (M[1]) { const d = [M[1][0] - M[0][0], M[1][1] - M[0][1]], L = Math.hypot(...d) || 1; ln(M[0], [M[1][0] + d[0] / L * 200, M[1][1] + d[1] / L * 200], '#7cc0ff'); }
      ln(M[2], M[3], '#ff8a5c');
      M.forEach((p, i) => { x.beginPath(); x.arc(p[0], p[1], 5 * u, 0, 7); x.fillStyle = i < 2 ? '#7cc0ff' : '#ff8a5c'; x.fill(); text(names[i], [p[0] + 12 * u, p[1]], '#fff'); });
    }
  }
}

export function localLine(bone, placement, line, film, mirror) { const a = placedAffine(bone, placement, film, mirror); return line.map((p) => invertAffine(a, ...filmToScene(film, p))); }

// A shaft break on a side view. Two points along the middle of the piece on the body side,
// two along the far piece. Returns the bend (degrees) and the sideways step at the break
// (film pixels). right: whether the positive direction points to the right on the film.
export function shaftStep([a, b, c, d]) {
  const L = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1, u = [(b[0] - a[0]) / L, (b[1] - a[1]) / L], v = [-u[1], u[0]], M = Math.hypot(d[0] - c[0], d[1] - c[1]) || 1, w = [(d[0] - c[0]) / M, (d[1] - c[1]) / M];
  const along = w[0] * u[0] + w[1] * u[1], side = w[0] * v[0] + w[1] * v[1], mid = [(b[0] + c[0]) / 2, (b[1] + c[1]) / 2], t = ((mid[0] - c[0]) * u[0] + (mid[1] - c[1]) * u[1]) / (along || 1e-6);
  const q = [c[0] + w[0] * t, c[1] + w[1] * t]; return { turn: Math.atan2(side, along) * 180 / Math.PI, step: (q[0] - a[0]) * v[0] + (q[1] - a[1]) * v[1], right: v[0] >= 0 };
}

// Tilt of the wrist joint surface on a side view. Points: shaft, shaft (nearer the joint),
// palm-side rim, back-of-hand rim. Positive means tipped towards the back of the hand.
export function dorsalTilt([a, b, v, d]) {
  const L = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1, u = [(b[0] - a[0]) / L, (b[1] - a[1]) / L], q = [v[0] - d[0], v[1] - d[1]];
  return Math.atan2(q[0] * u[0] + q[1] * u[1], Math.abs(q[0] * u[1] - q[1] * u[0])) * 180 / Math.PI;
}
