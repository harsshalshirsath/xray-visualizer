// Names on the 3D model: a short name beside the body, with a line to the part. Which parts get a name depends on what can
// be seen, so zooming in brings up the small bones. A hidden picture, one colour per part, tells what is in sight.
import * as THREE from 'three';
import { shortName, kindOf } from './parts.js';

const NS = 'http://www.w3.org/2000/svg';
const idMat = () => new THREE.ShaderMaterial({ uniforms: { id: { value: new THREE.Vector3() } }, side: THREE.DoubleSide, vertexShader: 'void main() { gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }', fragmentShader: 'uniform vec3 id; void main() { gl_FragColor = vec4(id, 1.); }' });

export class Names {
  constructor(view, { pick, usable }) {
    Object.assign(this, { view, pick, usable, on: true, list: [], mats: [] }); view.names = this;
    this.box = document.createElement('div'); this.box.className = 'names'; this.box.setAttribute('role', 'group'); this.box.setAttribute('aria-label', 'Names on the model'); this.svg = document.createElementNS(NS, 'svg'); this.svg.setAttribute('aria-hidden', 'true'); this.box.append(this.svg); view.r.domElement.after(this.box);
    this.rt = new THREE.WebGLRenderTarget(16, 16, { minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter });
    this.tip = document.createElement('div'); this.tip.className = 'tip3d'; this.tip.hidden = true; view.host.append(this.tip); const gl = view.r.domElement;
    gl.addEventListener('pointermove', (e) => { if (e.pointerType !== 'mouse' || e.buttons) { this.tip.hidden = true; return; } const b = gl.getBoundingClientRect(), p = this.under(e.clientX - b.left, e.clientY - b.top); gl.style.cursor = p ? 'pointer' : ''; this.tip.hidden = !p; if (p) { this.tip.textContent = p.name; this.tip.style.transform = `translate(${e.clientX - b.left + 14}px,${e.clientY - b.top + 14}px)`; } });
    gl.addEventListener('pointerleave', () => { this.tip.hidden = true; });
  }
  show(on) { this.on = on; if (on) this.settle(); else this.clear(); this.view.dirty = true; }
  clear() { for (const n of this.list) { n.el.remove(); n.line.remove(); } this.list = []; }
  /** Called after every drawn picture: lines follow their parts, and the names are chosen again once it is still. */
  moved() {
    const cam = this.view.cam, key = [...cam.position.toArray(), ...cam.quaternion.toArray(), cam.view?.offsetX, cam.view?.fullWidth].map((x) => (x ?? 0).toFixed(2)).join(); if (key !== this.key) { this.key = key; this.map = null; this.tip.hidden = true; this.later(); } this.lines();
  }
  later(ms = 170) { clearTimeout(this.t); this.t = setTimeout(() => this.settle(), ms); }

  /** Looks at the scene through one colour per part. */
  look() {
    const v = this.view, m = v.current(), w = v.host.clientWidth, h = v.host.clientHeight; if (!m || !w) return null; const s = Math.min(1, 460 / Math.max(w, h)), W = Math.round(w * s), H = Math.round(h * s), r = v.r; this.rt.setSize(W, H);
    const kids = m.group.children, was = kids.map((x) => [x.visible, x.material]), floor = v.floor.visible; v.floor.visible = false;
    kids.forEach((x) => { const i = m.parts.indexOf(x.userData.part), o = x.material.opacity; if (!x.visible) return; if (o < .33) { x.visible = false; return; } const mat = this.mats[i] ??= idMat(); mat.uniforms.id.value.set((i + 1 & 255) / 255, (i + 1 >> 8) / 255, 0); x.material = mat; });
    const a = r.getClearAlpha(); r.setClearAlpha(0); r.setRenderTarget(this.rt); r.clear(); r.render(v.scene, v.cam); r.setRenderTarget(null); r.setClearAlpha(a); const px = new Uint8Array(W * H * 4); r.readRenderTargetPixels(this.rt, 0, 0, W, H, px);
    kids.forEach((x, i) => { [x.visible, x.material] = was[i]; }); v.floor.visible = floor; return (this.map = { px, W, H, s, parts: m.parts });
  }
  under(x, y) { const m = this.map ?? this.look(); if (!m) return null; const X = Math.floor(x * m.s), Y = m.H - 1 - Math.floor(y * m.s); if (X < 0 || Y < 0 || X >= m.W || Y >= m.H) return null; const k = (Y * m.W + X) * 4; return m.parts[m.px[k] + m.px[k + 1] * 256 - 1] ?? null; }

  settle() {
    if (this.view.busy) return; const v = this.view, w = v.host.clientWidth, h = v.host.clientHeight, m = this.look(); if (!m || !this.on) { this.clear(); return; }
    const { px, W, H, s } = m, n = m.parts.length, sum = new Float64Array(n * 3), a = v.area, x0 = a.l, x1 = w - a.r, y0 = a.t, y1 = h - a.b; let L = 1e9, R = -1e9;
    const ok = (X, Y) => { const x = X / s, y = h - Y / s; return x > x0 + 6 && x < x1 - 6 && y > y0 && y < y1; };
    for (let Y = 0, k = 0; Y < H; Y++) for (let X = 0; X < W; X++, k += 4) { const i = px[k] + px[k + 1] * 256 - 1; if (i < 0 || !ok(X, Y)) continue; sum[i * 3]++; sum[i * 3 + 1] += X; sum[i * 3 + 2] += Y; if (X < L) L = X; if (X > R) R = X; }
    const at = new Array(n).fill(null), best = new Float64Array(n).fill(1e9); // the visible point nearest to the middle of each part
    for (let Y = 0, k = 0; Y < H; Y++) for (let X = 0; X < W; X++, k += 4) { const i = px[k] + px[k + 1] * 256 - 1; if (i < 0 || !ok(X, Y)) continue; const d = (X - sum[i * 3 + 1] / sum[i * 3]) ** 2 + (Y - sum[i * 3 + 2] / sum[i * 3]) ** 2; if (d < best[i]) { best[i] = d; at[i] = [(X + .5) / s, h - (Y + .5) / s]; } }
    const small = w < 700, gap = small ? 25 : 28, side = Math.max(2, Math.min(small ? 7 : 11, Math.floor((y1 - y0) / gap))), chosen = v.picked?.part, hot = v.show?.bones, mid = (L + R) / 2 / s;
    let all = m.parts.map((p, i) => ({ p, at: at[i], size: sum[i * 3] / s / s })).filter((q) => q.at && (q.size > 26 || q.p === chosen) && this.usable(q.p)); all.sort((p, q) => (q.p === chosen) - (p.p === chosen) || (hot ? hot.test(q.p.name) - hot.test(p.p.name) : 0) || q.size - p.size);
    // First one part of each kind, then the rest. A part and its twin on the other side need only one name.
    const cols = { l: [], r: [] }, kinds = new Set(), names = new Set(), take = (q) => { const { main } = shortName(q.p.name); if (names.has(main)) return; const c = q.at[0] < mid ? 'l' : 'r', o = c === 'l' ? 'r' : 'l', twin = all.find((t) => t !== q && shortName(t.p.name).main === main && (t.at[0] < mid) !== (q.at[0] < mid)); let use = q, col = c; if (twin && q.p !== chosen && cols[c].length > cols[o].length) { use = twin; col = o; } if (cols[col].length >= side) { if (!twin || use === twin || cols[o].length >= side || q.p === chosen) return; use = twin; col = o; } names.add(main); kinds.add(kindOf(q.p.name)); cols[col].push(use); };
    for (const q of all) if (!kinds.has(kindOf(q.p.name)) || q.p === chosen) take(q); for (const q of all) take(q);
    const old = new Map(this.list.map((q) => [q.part, q])), next = []; const wide = small ? 0 : 34, edge = { l: Math.max(x0 + (small ? 6 : 150), Math.min(L / s - wide, mid - 60)), r: Math.min(x1 - (small ? 6 : 150), Math.max(R / s + wide, mid + 60)) };
    for (const c of ['l', 'r']) {
      const list = cols[c].sort((p, q) => p.at[1] - q.at[1]); let y = y0 + gap / 2 - gap; for (const q of list) { q.y = Math.max(q.at[1], y + gap); y = q.y; } y = y1 - gap / 2 + gap; for (const q of [...list].reverse()) { q.y = Math.min(q.y, y - gap); y = q.y; }
      for (const q of list) {
        const { main, also } = shortName(q.p.name); let e = old.get(q.p); if (e) old.delete(q.p); else { const el = document.createElement('button'); el.type = 'button'; el.innerHTML = '<b></b><span></span>'; el.firstChild.textContent = main; if (also) el.lastChild.textContent = also; else el.lastChild.remove(); el.setAttribute('aria-label', q.p.name); el.onclick = () => this.pick(q.p); const line = document.createElementNS(NS, 'path'); this.box.append(el); this.svg.append(line); e = { part: q.p, el, line }; }
        e.el.classList.toggle('chosen', q.p === chosen); e.line.classList.toggle('chosen', q.p === chosen); e.world = this.touch(q.p, q.at) ?? e.world; e.side = c; e.y = q.y; const wd = e.el.offsetWidth; e.x = small ? (c === 'l' ? x0 + 6 : x1 - 6) : c === 'l' ? Math.max(edge.l, x0 + wd) : Math.min(edge.r, x1 - wd); e.el.style.transform = small ? `translate(${e.x}px,${e.y}px) translate(${c === 'l' ? 0 : -100}%,-50%)` : `translate(${e.x}px,${e.y}px) translate(${c === 'l' ? -100 : 0}%,-50%)`; e.end = small ? (c === 'l' ? e.x + e.el.offsetWidth : e.x - e.el.offsetWidth) : e.x; next.push(e);
      }
    }
    for (const e of old.values()) { e.el.remove(); e.line.remove(); } this.list = next; this.svg.setAttribute('viewBox', `0 0 ${w} ${h}`); this.lines();
  }
  /** The point on the part itself, so the line stays on it while the model turns. */
  touch(part, [x, y]) { const v = this.view, w = v.host.clientWidth, h = v.host.clientHeight, ray = this.ray ??= new THREE.Raycaster(); ray.setFromCamera(new THREE.Vector2(x / w * 2 - 1, 1 - y / h * 2), v.cam); const hit = ray.intersectObjects([part.whole, ...part.pieces].filter((m) => m.visible), false)[0]; return hit?.point ?? v.boxOf([part]).getCenter(new THREE.Vector3()); }
  lines() { const v = this.view, w = v.host.clientWidth, h = v.host.clientHeight, q = this.q ??= new THREE.Vector3(); for (const e of this.list) { if (!e.world) continue; q.copy(e.world).project(v.cam); const x = (q.x + 1) / 2 * w, y = (1 - q.y) / 2 * h, d = e.side === 'l' ? 1 : -1; e.line.setAttribute('d', `M${e.end + d * 3} ${e.y}h${d * 8}L${x.toFixed(1)} ${y.toFixed(1)}m-2.5 0a2.5 2.5 0 1 0 5 0a2.5 2.5 0 1 0-5 0`); } }
}
