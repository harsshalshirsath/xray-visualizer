// Whole body: one labelled skeleton that marks every injury of one accident and opens the
// X-ray or scan behind each. Scans of different body parts carry no shared position, so an
// injury is placed on the right bone of a standard adult, never at a measured body position.
import * as THREE from 'three';
import { PartsView, SCANS } from './scans.js';
import { boneInfo, describeBreak, healing, rangeText, SOURCES } from './info.js';
import { localLine } from './film.js';
import { openUrl } from './images.js';
import { bendAt } from './geometry.js';

const esc = (s) => String(s ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);
const el = (html) => { const t = document.createElement('template'); t.innerHTML = html.trim(); return t.content.firstChild; };
const cap = (s) => s[0].toUpperCase() + s.slice(1);
const TYPES = ['Fracture', 'Dislocation', 'Ligament or tendon injury', 'Bruise or swelling', 'Bleeding', 'Organ injury', 'Other'];
// Which part of the skeleton a sample scan belongs to, by group or by part name.
const SCAN_AT = { chest: ['Ribs and breastbone', 'Body of the sternum'], 'heart-ct': ['Heart', 'Heart'], spine: ['Spine', 'T8 vertebra'], head: ['Skull and jaw', 'Frontal bone'], 'brain-mri': ['Brain', 'Brain'] };

// ---------- the break, drawn on the skeleton ----------

// Points of a bone-local line mapped through the 3 x 4 matrix of that bone.
const put = (M, [x, y, z = 0]) => M.map((r) => r[0] * x + r[1] * y + r[2] * z + r[3]);
const back = (M, p) => { const q = M.map((r, i) => p[i] - r[3]); return [0, 1, 2].map((c) => M[0][c] * q[0] + M[1][c] * q[1] + M[2][c] * q[2]); };

// Where the traced line, pushed straight through the bone, meets the bone's surface. A spiral
// break has a second line, far, for the face away from the film's viewer. face: which way along
// the bone's own z axis that viewer is.
export function breakSegments(pos, idx, M, { line, far, face = 1 }) {
  const a = line[0], b = line.at(-1), L = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1, t = [(b[0] - a[0]) / L, (b[1] - a[1]) / L], n = [-t[1], t[0]];
  const knots = (l) => l.map((p) => [(p[0] - a[0]) * t[0] + (p[1] - a[1]) * t[1], (p[0] - a[0]) * n[0] + (p[1] - a[1]) * n[1]]).sort((p, q) => p[0] - q[0]), near = knots(line), rear = far && knots(far);
  const off = (pts, s) => { if (s <= pts[0][0]) return pts[0][1]; for (let i = 1; i < pts.length; i++) if (s <= pts[i][0]) { const [s0, o0] = pts[i - 1], [s1, o1] = pts[i]; return o0 + (o1 - o0) * (s - s0) / (s1 - s0 || 1); } return pts.at(-1)[1]; };
  // The skeleton's triangles are centimetres long on a shaft, which would flatten a curved break,
  // so those near the break are halved along their longest side until they are small.
  const ys = [...line, ...(far ?? [])].map((p) => p[1]), top = Math.max(...ys) + 12, low = Math.min(...ys) - 12, tris = [], todo = [];
  const at = (i) => { const w = [pos[i * 3], pos[i * 3 + 1], pos[i * 3 + 2]], q = back(M, w); return { w, q }; }, mix = (p, q) => ({ w: p.w.map((v, c) => (v + q.w[c]) / 2), q: p.q.map((v, c) => (v + q.q[c]) / 2) }), gap = (p, q) => Math.hypot(p.w[0] - q.w[0], p.w[1] - q.w[1], p.w[2] - q.w[2]);
  for (let i = 0; i < idx.length; i += 3) todo.push([at(idx[i]), at(idx[i + 1]), at(idx[i + 2])]);
  while (todo.length) {
    const T = todo.pop(), y = T.map((p) => p.q[1]); if (Math.max(...y) < low || Math.min(...y) > top) continue;
    const e = [0, 1, 2].map((k) => gap(T[k], T[(k + 1) % 3])), k = e.indexOf(Math.max(...e)); if (e[k] <= 3) { tris.push(T); continue; }
    const p = T[k], q = T[(k + 1) % 3], r = T[(k + 2) % 3], m = mix(p, q); todo.push([p, m, r], [m, q, r]);
  }
  let lo = Infinity, hi = -Infinity; if (rear) { const y = (a[1] + b[1]) / 2; for (const T of tris) for (const { q } of T) if (Math.abs(q[1] - y) < 6) { lo = Math.min(lo, q[2]); hi = Math.max(hi, q[2]); } }
  const cutAt = (s, z) => { if (!(hi > lo)) return off(near, s); const u = Math.min(1, Math.max(0, 0.5 - face * (z - (lo + hi) / 2) / (hi - lo))); return off(near, s) * (1 - u) + off(rear, s) * u; };
  const out = [];
  for (const T of tris) {
    for (const p of T) { p.s = (p.q[0] - a[0]) * t[0] + (p.q[1] - a[1]) * t[1]; p.f = (p.q[0] - a[0]) * n[0] + (p.q[1] - a[1]) * n[1] - cutAt(p.s, p.q[2]); }
    const cut = [];
    for (let e = 0; e < 3; e++) { const u = T[e], v = T[(e + 1) % 3]; if ((u.f > 0) === (v.f > 0)) continue; const k = u.f / (u.f - v.f), s = u.s + (v.s - u.s) * k; if (s < -0.15 * L || s > 1.15 * L) continue; cut.push(u.w.map((c, x) => c + (v.w[x] - c) * k)); }
    if (cut.length === 2) out.push(cut);
  }
  return out;
}

function tube(segs, r, color) {
  const g = new THREE.CylinderGeometry(r, r, 1, 6, 1), m = new THREE.InstancedMesh(g, new THREE.MeshBasicMaterial({ color, toneMapped: false }), segs.length), a = new THREE.Vector3(), b = new THREE.Vector3(), d = new THREE.Vector3(), q = new THREE.Quaternion(), Y = new THREE.Vector3(0, 1, 0), M = new THREE.Matrix4();
  segs.forEach((s, i) => { a.fromArray(s[0]); b.fromArray(s[1]); d.subVectors(b, a); const len = d.length() || 1e-3; q.setFromUnitVectors(Y, d.divideScalar(len)); m.setMatrixAt(i, M.compose(a.add(b).multiplyScalar(0.5), q, new THREE.Vector3(1, len + r, 1))); });
  return m;
}

class BodyView extends PartsView {
  constructor(host, onPick, onPin) { super(host, onPick); this.onPin = onPin; this.pins = el('<div class="wb-pins"></div>'); host.append(this.pins); this.marks = new THREE.Group(); this.scene.add(this.marks); this.list = []; }
  mark(list, sel) {
    for (const m of this.marks.children) { m.geometry.dispose(); m.material.dispose(); m.dispose?.(); } this.marks.clear(); this.pins.replaceChildren(); this.list = list; this.cur = sel;
    list.forEach((j, i) => {
      if (j.segs?.length) { const s = this.parts[j.part].size; this.marks.add(tube(j.segs, Math.max(0.35, Math.min(2, Math.min(...s) * 0.03)), 0xff3b1f)); }
      const b = el(`<button type="button" class="wb-pin ${j.scanOnly ? 'scan' : ''} ${i === sel ? 'sel' : ''}" aria-label="Injury ${i + 1}: ${esc(j.title)}" title="${esc(j.title)}">${i + 1}</button>`); b.onclick = () => this.onPin(i); this.pins.append(b);
    });
    this.apply();
  }
  apply() {
    super.apply(); if (!this.list) return;
    for (const j of this.list) for (const i of [...(j.also ?? []), j.part]) { const m = this.parts[i].mesh; if (i === this.sel && !j.segs) continue; m.material.color.set(j.scanOnly ? '#8fc4f2' : '#ff9d7a'); if (!this.isolate) { m.visible = true; m.material.opacity = 1; m.material.transparent = false; m.material.depthWrite = true; m.renderOrder = 1; } }
    this.marks.visible = !this.isolate;
  }
  // How far to the side the chosen pin sits, so that it covers neither the break nor the next bone.
  beside(j) { const d = this.cam.position.distanceTo(new THREE.Vector3(...j.at)), perMm = this.host.clientHeight / 2 / Math.tan(this.cam.fov * Math.PI / 360) / d; return Math.max(18, Math.min(44, 14 + perMm * Math.min(...this.parts[j.part].size) * 0.6)); }
  // Pins first, then as many part names as fit around them.
  label() {
    const w = this.host.clientWidth, h = this.host.clientHeight, v = new THREE.Vector3(), used = [];
    (this.list ?? []).forEach((j, i) => {
      const e = this.pins.children[i]; v.fromArray(j.at).project(this.cam); const x = (v.x + 1) / 2 * w + (i === this.cur && j.segs ? this.beside(j) : 0); let y = (1 - v.y) / 2 * h; const ok = v.z < 1 && x > -12 && x < w + 12 && y > -12 && y < h + 12;
      while (ok && used.some((u) => Math.abs(u[4] - x) < 23 && Math.abs(u[5] - y) < 23)) y += 24; e.style.display = ok ? '' : 'none';
      if (ok) { e.style.transform = `translate(${Math.round(x - 12)}px,${Math.round(y - 12)}px)`; used.push([x - 14, y - 14, x + 14, y + 14, x, y]); }
    });
    const only = this.sel >= 0 && this.fadeRest, rank = this.parts.map((p, i) => [i, i === this.sel ? 1e9 : p.mesh.geometry.boundingSphere.radius]).sort((a, b) => b[1] - a[1]);
    for (const [i] of rank) {
      const p = this.parts[i], e = p.tagEl; let ok = p.mesh.visible && !!p.at && (i === this.sel || (this.names && !only));
      if (ok) { v.copy(p.at).project(this.cam); let tw = e._w; if (!tw) { e.style.display = ''; tw = e._w = e.offsetWidth; } const aside = i === this.sel && this.list?.[this.cur]?.segs, x = (v.x + 1) / 2 * w - (aside ? tw / 2 + 34 : 0), y = (1 - v.y) / 2 * h, dy = i === this.sel && !aside ? 26 : 0, a = [x - tw / 2 - 3, y - 11 + dy, x + tw / 2 + 3, y + 11 + dy]; ok = v.z < 1 && a[0] > 0 && a[2] < w && a[1] > 0 && a[3] < h && !used.some((u) => a[0] < u[2] && a[2] > u[0] && a[1] < u[3] && a[3] > u[1]); if (ok) { used.push(a); e.style.transform = `translate(${Math.round(x - tw / 2)}px,${Math.round(y - 9 + dy)}px)`; } }
      e.style.display = ok ? '' : 'none'; e.classList.toggle('sel', i === this.sel);
    }
  }
  // Look at one part, from the side its X-ray was taken if that is known.
  focus(i, M) { if (M) this.cam.position.copy(this.ctl.target).add(new THREE.Vector3(M[0][2], M[1][2], M[2][2]).multiplyScalar(500)); this.view('same', i + 1); }
}

// ---------- the tab ----------

export class BodyMap {
  // app: { bones, metaFor(part), samples, person(), snapshot(), restore(film, bone), openTab(tab), scan() }
  constructor(root, app) {
    this.root = root; this.app = app; this.list = []; this.cur = -1; this.ready = this.build();
  }
  $(s) { return this.root.querySelector(s); }

  async build() {
    this.root.innerHTML = `<aside class="scan-side" id="wb-side"></aside>
      <section class="pane" aria-label="Whole body in 3D"><div class="bar">
        <select id="wb-turn" class="wide" style="width:auto" aria-label="Turn the body"><option value="front">From the front</option><option value="back">From the back</option><option value="left">Patient’s left</option><option value="right">Patient’s right</option><option value="top">From above</option></select>
        <div class="grow"></div><button type="button" class="btn quiet" id="wb-organs" aria-pressed="false">Organs</button><button type="button" class="btn quiet" id="wb-names" aria-pressed="true">Names</button><button type="button" class="btn quiet" id="wb-whole">Whole body</button></div>
        <div class="msg" id="wb-msg" role="status" hidden></div><div class="stage" id="wb-3d"></div><div id="wb-card" aria-live="polite"></div></section>
      <aside class="scan-side" id="wb-panel" aria-label="Injury details"></aside>`;
    this.say('Loading the skeleton.');
    this.pv = new BodyView(this.$('#wb-3d'), (i, pt) => this.pick(i, pt), (i) => this.open(i));
    try {
      const get = (u) => fetch(u).then((r) => { if (!r.ok) throw Error(`The file is missing (${r.status}).`); return r; });
      const [m, b] = await Promise.all([get('body/body.json').then((r) => r.json()), get('body/body.bin').then((r) => r.arrayBuffer())]);
      this.pv.load(m, b, { off: ['Organs'], fade: ['Organs'] });
    } catch (e) { console.error(e); this.say(`The skeleton could not be loaded. ${esc(e.message)}`, true); throw e; }
    this.$('#wb-turn').onchange = (e) => this.pv.view(e.target.value);
    this.$('#wb-names').onclick = (e) => { this.pv.names = !this.pv.names; e.currentTarget.setAttribute('aria-pressed', this.pv.names); this.pv.dirty = true; };
    this.$('#wb-organs').onclick = () => this.organs(!this.showOrgans);
    this.$('#wb-whole').onclick = () => { this.cur = -1; this.pv.sel = -1; this.pt = null; this.refresh(); this.$('#wb-turn').value = 'front'; this.pv.view('front'); };
    this.root.addEventListener('click', (e) => { const b = e.target.closest('[data-do],[data-i],[data-part],[data-film],[data-scan]'); if (b) this.click(b); });
    this.root.addEventListener('change', (e) => this.change(e.target)); this.root.addEventListener('input', (e) => { if (e.target.id === 'wb-q') this.find(e.target.value); });
    this.say(''); this.refresh();
  }
  say(t, warn) { const m = this.$('#wb-msg'); m.hidden = !t; m.classList.toggle('warn', !!warn); m.innerHTML = t ? `<p>${t}</p>${warn !== undefined ? '<div class="row"><button type="button" class="btn" data-do="hush">Close</button></div>' : ''}` : ''; }
  organs(on) { this.showOrgans = on; for (const p of this.pv.parts) if (p.group === 'Organs') p.on = on; this.$('#wb-organs').setAttribute('aria-pressed', on); this.pv.apply(); }
  part(test) { return this.pv.parts.findIndex(test); }

  // ---------- adding injuries ----------

  // Every break on one X-ray becomes one injury. film: { case, gray, width, height, spacing, side, name }
  addFilm(film) {
    const c = film.case, meta = this.app.metaFor(c.part, c.turned ?? null), made = [], same = this.list.filter((j) => j.film?.id && j.film.id === film.id); this.list = this.list.filter((j) => !same.includes(j));
    const by = new Map(); for (const f of c.fractures) by.set(f.bone, [...(by.get(f.bone) ?? []), f]);
    for (const [bone, fs] of by) {
      const pl = c.placements[bone], onBone = (l, mirror) => localLine(meta[bone], pl, l, { width: c.width, height: c.height, mmPerPx: c.mmPerPx }, mirror), line = (f, mirror) => onBone(f.line, mirror);
      const arm = ['hand', 'forearm', 'elbow', 'foot'].includes(c.part), back = meta[bone].turned ? -1 : 1, face = back * (c.part === 'elbow' && !c.turned ? -1 : arm ? c.mirror * (c.hand === 'L' ? -1 : 1) : 1);
      // The skeleton's bone is straight, so the bend that made the bone follow the film is taken out again.
      const straight = (l, mirror) => onBone(l, mirror).map(([x, y]) => { const [shift, wide] = bendAt(pl.bend, y); return [back * (x - shift) / wide, y]; });
      const cut = (f, mirror) => { const a = straight(f.line, mirror), b = f.far ? straight(f.far, mirror) : null; return b && f.farInFront ? { line: b, far: a, face } : { line: a, far: b, face }; };
      const d = describeBreak(bone, meta[bone], line(fs[0], c.mirror), fs.length, fs[0]), i = boneInfo(bone);
      made.push(this.place({ type: 'Fracture', title: `${i.name}, ${d.place}`, detail: `${cap(d.words)}${d.named ? `. ${d.named}` : ''}`, bone, side: c.hand === 'L' ? 'L' : 'R', arm, linesFor: (m) => fs.map((f) => cut(f, m)), roll: c.part === 'foot' ? c.roll ?? 0 : 0, spun: this.app.spunFor(bone, c.turned), mirror: c.mirror, facts: { code: d.code, d }, film, note: same.find((j) => j.bone === bone)?.note ?? '' }));
    }
    this.list.push(...made); return made.length;
  }
  // Works out which skeleton part an injury with a film sits on, and draws its break there.
  place(j) {
    const i = this.part((p) => p.key === j.bone && p.side === j.side), p = this.pv.parts[i], g = p.mesh.geometry; j.part = i;
    // The film bones are a right side. A hand can be filmed from either face, so its mirroring is free.
    // A leg is filmed from the front, so the side alone decides whether the bone is mirrored.
    j.lines = j.linesFor(j.arm ? j.mirror : j.side === 'L' ? -1 : 1);
    // A foot turned about its length on the film is turned back first.
    const c = Math.cos((j.roll ?? 0) * Math.PI / 180), s = Math.sin((j.roll ?? 0) * Math.PI / 180), M = j.roll ? p.fit.map(([x, y, z, t]) => [x * c - z * s, y, x * s + z * c, t]) : j.spun ? p.fit.map((q) => [...j.spun.map((u) => u[0] * q[0] + u[1] * q[1] + u[2] * q[2]), q[3]]).map((q) => j.spun.at ? [q[0], q[1], q[2], q[3] - q[0] * j.spun.at[0] - q[1] * j.spun.at[1] - q[2] * j.spun.at[2]] : q) : p.fit;
    j.segs = j.lines.flatMap((l) => breakSegments(g.attributes.position.array, g.index.array, M, l));
    const l = j.lines[0].line, mid = [(l[0][0] + l.at(-1)[0]) / 2, (l[0][1] + l.at(-1)[1]) / 2]; j.at = j.segs.length ? [0, 1, 2].map((c) => j.segs.reduce((t, q) => t + q[0][c] + q[1][c], 0) / j.segs.length / 2) : put(M, mid); return j;
  }
  addScan(id) {
    const s = SCANS.find((x) => x.id === id), [group, at] = SCAN_AT[id], part = this.part((p) => p.name === at), P = this.pv.parts;
    this.list.push({ type: 'Other', scanOnly: true, title: s.name, detail: s.sub, part, at: P[part].c, also: P.map((p, i) => i).filter((i) => P[i].group === group), scan: { id }, note: '' });
  }
  addOwnScan(part) {
    const v = this.app.scan(); if (!v?.own_ || !v.scan) return; const P = this.pv.parts;
    this.list.push({ type: 'Other', scanOnly: true, title: v.scan.name, detail: `Your own ${v.scan.kind}`, part, at: this.pt ?? P[part].c, scan: { files: v.ownFiles, name: v.scan.name }, note: '' });
  }
  async sampleFilm(n) { const s = this.app.samples[n], [c, img] = await Promise.all([fetch(`samples/${s.file}`).then((r) => r.json()), openUrl(`samples/${s.image}`)]), side = c.sideImage ? await openUrl(`samples/${c.sideImage}`) : null; return { id: `sample:${s.file}`, name: s.title, sample: s, case: c, gray: img.gray, width: img.width, height: img.height, spacing: null, side }; }
  async example() {
    this.say('Loading the example.');
    try {
      const at = (f) => this.app.samples.findIndex((s) => s.file === f); const films = await Promise.all(['wrist-displaced.json', 'tibia-spiral.json'].map((f) => this.sampleFilm(at(f))));
      this.list = []; films.forEach((f) => this.addFilm(f)); this.addScan('chest'); this.cur = -1; this.pv.sel = -1; this.madeUp = true; this.say(''); this.refresh(); this.pv.view('front');
    } catch (e) { console.error(e); this.say('The example could not be loaded.', true); }
  }

  // ---------- picking ----------

  pick(i, pt) {
    this.pt = pt ? pt.toArray() : null; const j = this.list.findIndex((x) => x.part === i || x.also?.includes(i)); this.pv.sel = i; this.cur = i < 0 ? -1 : j; this.refresh();
  }
  open(i) { const j = this.list[i]; this.cur = i; this.pv.sel = j.part; this.pt = null; this.refresh(); const M = j.segs && this.pv.parts[j.part].fit; if (j.also) { this.pv.sel = -1; this.pv.apply(); this.pv.dirty = true; } else { this.pv.focus(j.part, M); if (M) this.$('#wb-turn').value = M[1][2] > 0.5 ? 'front' : M[1][2] < -0.5 ? 'back' : ''; } }

  // Opens the X-ray or scan behind an injury, in its own tab.
  async show(j) {
    try {
      if (j.film) { await this.app.openTab('xray'); this.app.restore(j.film, j.bone); }
      else if (j.scan?.id) { await this.app.openTab('scan'); await this.app.scan().open(j.scan.id); }
      else if (j.scan?.files) { await this.app.openTab('scan'); await this.app.scan().own(j.scan.files); }
    } catch (e) { console.error(e); await this.app.openTab('body'); this.say(`That could not be opened. ${esc(e.message)}`, true); }
  }

  async click(b) {
    const d = b.dataset, j = this.list[this.cur];
    if (d.i) return this.open(+d.i); if (d.part) { this.pick(+d.part); if (!this.pv.parts[+d.part].on) this.pv.apply(); this.pv.focus(+d.part); return; }
    if (d.do === 'hush') this.say('');
    if (d.do === 'example') { if (!this.list.length || await this.sure('Replace the injuries on this body with the example?')) this.example(); }
    if (d.do === 'current') { const f = this.app.snapshot(); if (!f) return this.say('Open an X-ray in the X-ray tab first.', true); if (!f.case.fractures.length) return this.say('No break is marked on the open X-ray. Mark it in the X-ray tab, then come back.', true); this.say(''); this.addFilm(f); this.cur = this.list.length - 1; this.refresh(); this.open(this.cur); }
    if (d.film) { this.say('Loading the X-ray.'); try { this.addFilm(await this.sampleFilm(+d.film)); this.say(''); this.refresh(); this.open(this.list.length - 1); } catch (e) { console.error(e); this.say('That X-ray could not be loaded.', true); } }
    if (d.scan) { this.addScan(d.scan); this.refresh(); this.open(this.list.length - 1); }
    if (d.do === 'mark') { const p = this.pv.parts[this.pv.sel]; this.list.push({ type: p.group === 'Organs' ? 'Organ injury' : 'Fracture', title: p.name, detail: '', part: this.pv.sel, at: this.pt ?? p.c, hand: true, note: '' }); this.cur = this.list.length - 1; this.refresh(); this.$('#wb-panel textarea')?.focus(); }
    if (d.do === 'own') { this.addOwnScan(this.pv.sel); this.cur = this.list.length - 1; this.refresh(); }
    if (d.do === 'show' && j) this.show(j);
    if (d.do === 'remove' && j) { this.list.splice(this.cur, 1); this.cur = -1; this.pv.sel = -1; if (!this.list.length) this.madeUp = false; this.refresh(); }
    if (d.do === 'clear' && await this.sure('Remove every injury from this body?')) { this.list = []; this.cur = -1; this.pv.sel = -1; this.madeUp = false; this.refresh(); }
    if (d.do === 'save') this.save(); if (d.do === 'png') { this.pv.r.render(this.pv.scene, this.pv.cam); this.down(this.pv.r.domElement.toDataURL('image/png'), 'whole-body.png'); }
  }
  sure(q) { return new Promise((ok) => { const m = this.$('#wb-msg'); m.hidden = false; m.classList.remove('warn'); m.innerHTML = `<p>${q}</p><div class="row"><button type="button" class="btn primary">Yes</button><button type="button" class="btn">No</button></div>`; m.querySelectorAll('button').forEach((b, i) => { b.onclick = () => { this.say(''); ok(i === 0); }; }); }); }
  change(t) {
    const j = this.list[this.cur], k = t.dataset.k;
    if (k && j) { j[k] = t.value; if (k === 'side') { this.place(j); this.pv.sel = j.part; } this.refresh(k !== 'side'); if (k === 'side') this.open(this.cur); }
    if (t.id === 'wb-load' && t.files[0]) { const f = t.files[0]; t.value = ''; this.load(f); }
  }

  // ---------- panels ----------

  refresh(keep) { this.pv.mark(this.list, this.cur); this.side(); this.card(); if (!keep) this.panel(); }
  side() {
    const L = this.list, open = this.app.snapshot(true);
    this.$('#wb-side').innerHTML = `<h3>Injuries${L.length ? ` (${L.length})` : ''}</h3>${L.length ? L.map((j, i) => `<button type="button" class="wb-item" data-i="${i}" aria-pressed="${i === this.cur}"><span class="wb-num ${j.scanOnly ? 'scan' : ''}">${i + 1}</span><span>${esc(j.title)}<small>${esc([this.sideWord(j), j.scanOnly ? 'Scan' : j.type].filter(Boolean).join(', '))}</small></span></button>`).join('') : '<p class="soft">None yet. Add an X-ray, or click a bone to mark an injury on it.</p>'}
      ${this.madeUp ? '<p class="note"><b>Made-up patient</b>This example joins scans of three different people to show how the view works.</p>' : ''}
      <h3>Add an injury</h3><div class="stack"><button type="button" class="btn primary" data-do="current" ${open ? '' : 'disabled'}>Add the X-ray that is open</button>${L.length ? '' : '<button type="button" class="btn" data-do="example">Show an example accident</button>'}</div>
      <p class="src" style="margin-top:8px">${open ? `Open now: ${esc(open.name)}, ${open.breaks ? `${open.breaks} break line${open.breaks > 1 ? 's' : ''} marked` : 'no break marked yet'}.` : 'No X-ray is open.'} For several X-rays, open and mark each one in the X-ray tab, and add it here before the next.</p>
      <details><summary>Sample X-rays and scans</summary><div class="scan-list">${this.app.samples.map((s, i) => `<button type="button" data-film="${i}">${esc(s.title)}<small>X-ray</small></button>`).join('')}${SCANS.filter((s) => SCAN_AT[s.id]).map((s) => `<button type="button" data-scan="${s.id}">${esc(s.name)}<small>${s.kind}</small></button>`).join('')}</div></details>
      <h3>This body</h3><div class="row"><button type="button" class="btn" data-do="save" ${L.length ? '' : 'disabled'}>Save</button><label class="btn" for="wb-load">Open saved</label><input id="wb-load" class="sr" type="file" accept=".json"><button type="button" class="btn" data-do="png">Picture</button>${L.length ? '<button type="button" class="btn" data-do="clear">Clear</button>' : ''}</div>
      <p class="src" style="margin-top:8px">Nothing is uploaded. Injuries are lost when this page closes unless you save them. The saved file holds the X-ray pictures, so keep it private.</p>`;
  }
  sideWord(j) { const s = this.pv.parts[j.part]?.side; return j.also ? '' : s === 'L' ? 'Left' : s === 'R' ? 'Right' : ''; }
  card() {
    const c = this.$('#wb-card'), j = this.list[this.cur], p = this.pv.parts[this.pv.sel];
    if (j) {
      const f = []; if (j.facts) { const h = healing(j.bone, j.facts.d, this.app.person()); f.push(['Usual healing time, adult', rangeText(h.range)], ['AO/OTA location code', j.facts.code]); }
      f.push(['Position on the body', j.film ? 'Traced line, on a standard bone' : j.scanOnly ? 'Body part only' : 'Placed by hand']);
      c.innerHTML = `<h2>${this.cur + 1}. ${esc([this.sideWord(j).toLowerCase(), j.title[0].toLowerCase() + j.title.slice(1)].filter(Boolean).join(' ')).replace(/^\w/, (x) => x.toUpperCase())}</h2>${j.detail ? `<p>${esc(j.detail)}</p>` : ''}<dl class="facts">${f.map(([a, b]) => `<div><dt>${a}</dt><dd>${esc(b)}</dd></div>`).join('')}</dl>${j.film || j.scan?.id || j.scan?.files ? `<div class="row"><button type="button" class="btn primary" data-do="show">${j.film ? 'Open its X-ray and 3D break' : 'Open its scan'}</button></div>` : ''}`; return;
    }
    if (p) {
      const i = p.key && boneInfo(p.key); c.innerHTML = `<h2>${esc(p.name)}</h2><p class="soft">${esc(p.group)}</p>${i ? `<p>${esc(i.what)}</p><p><b>Look for:</b> ${esc(i.watch)}</p>` : ''}<div class="row"><button type="button" class="btn primary" data-do="mark">Mark an injury here</button>${this.app.scan()?.own_ ? '<button type="button" class="btn" data-do="own">Pin your open CT or MRI here</button>' : ''}</div>`; return;
    }
    const n = this.pv.parts.filter((q) => !['Organs', 'Teeth', 'Rib cartilage'].includes(q.group)).length;
    c.innerHTML = `<h2>${this.list.length ? `${this.list.length} marked on one body` : 'Whole body'}</h2><p>${this.list.length ? 'Click a number to see that injury and open its X-ray or scan.' : `${n} named bones and 28 teeth. Click any of them to see its name.`}</p><p class="soft">This is a standard adult skeleton, not the patient. It shows which part is hurt. Distances between injuries are not measured.</p>`;
  }
  panel() {
    const j = this.list[this.cur], P = this.$('#wb-panel');
    if (!j) { P.innerHTML = '<h3>Find a part</h3><input type="search" id="wb-q" placeholder="Rib 7, scaphoid, C2" aria-label="Find a part"><div id="wb-found"></div>'; this.find(''); return; }
    let h = '<h3>Details</h3>';
    if (j.film) h += `<label class="field"><span>Side of the body</span><select data-k="side"><option value="R" ${j.side === 'R' ? 'selected' : ''}>Right</option><option value="L" ${j.side === 'L' ? 'selected' : ''}>Left</option></select></label><p class="src">Read the marker on the film. The app cannot tell the side by itself.</p>`;
    else h += `<label class="lab" for="wb-t">Name</label><input type="text" id="wb-t" data-k="title" value="${esc(j.title)}">${j.scanOnly ? '' : `<label class="field"><span>Kind of injury</span><select data-k="type">${TYPES.map((t) => `<option ${t === j.type ? 'selected' : ''}>${t}</option>`).join('')}</select></label>`}`;
    h += `<label class="lab" for="wb-n">Notes</label><textarea id="wb-n" data-k="note" placeholder="${j.scanOnly ? 'What the report says' : 'Findings, treatment, questions'}">${esc(j.note)}</textarea>`;
    if (j.scanOnly) h += '<p class="note"><b>No injury is marked on this scan</b>The app does not look for injuries on CT or MRI. Write what the report says in the notes.</p>';
    if (j.scan && !j.scan.id && !j.scan.files) h += `<p class="note"><b>Scan file not in the saved case</b>CT and MRI files are too large to save here. Open “${esc(j.scan.name)}” again in the CT and MRI tab.</p>`;
    if (j.facts) {
      const r = healing(j.bone, j.facts.d, this.app.person()), links = new Set(r.src); h += `<h3>Healing</h3>${j.film.sample?.alert ? `<p class="note"><b>Read this first</b>${esc(j.film.sample.alert)}</p>` : ''}<p class="big">${rangeText(r.range)}</p><p>${esc(r.note)}</p>`; if (r.extra) h += `<p>Plus about ${r.extra.from} to ${r.extra.to} weeks for a smoker.</p>`;
      for (const [t, x, s] of r.mods) { h += `<p class="note"><b>${esc(t)}</b>${esc(x)}</p>`; if (s) links.add(s); }
      h += `<p class="src">For this injury alone. Times for several injuries are not added together, and no reliable figure for the combination is shown. Age and other risks come from the Healing panel in the X-ray tab.</p><p class="src">${[...links].map((s) => `<a href="${SOURCES[s][1]}" target="_blank" rel="noopener">${esc(SOURCES[s][0])}</a>`).join('<br>')}</p>`;
      if (j.film.sample) h += `<p class="src">${esc(j.film.sample.note)}</p>`;
    }
    P.innerHTML = `${h}<div class="row" style="margin-top:16px"><button type="button" class="btn" data-do="remove">Remove from this body</button></div>`;
  }
  find(q) {
    q = q.trim().toLowerCase(); const P = this.pv.parts, hit = (p) => !q || `${p.name} ${p.tag}${p.side ? ` ${p.side === 'L' ? 'left' : 'right'}` : ''}`.toLowerCase().split(/[^a-z0-9]+/).join(' ').includes(q.split(/[^a-z0-9]+/).join(' ')); let h = '';
    for (const g of new Set(P.map((p) => p.group))) { const ps = P.map((p, i) => [p, i]).filter(([p]) => p.group === g && hit(p)); if (ps.length) h += `<details ${q ? 'open' : ''}><summary>${g} (${ps.length})</summary><ul class="list">${ps.map(([p, i]) => `<li class="${i === this.pv.sel ? 'sel' : ''}"><button type="button" class="pick ${this.list.some((j) => j.part === i) ? 'hit' : ''}" data-part="${i}">${p.group === 'Teeth' ? `${p.tag}  ` : ''}${esc(p.name)}</button></li>`).join('')}</ul></details>`; }
    this.$('#wb-found').innerHTML = h || '<p class="soft" style="margin-top:10px">Nothing by that name.</p>';
  }

  // ---------- saving ----------

  down(url, name) { const a = document.createElement('a'); a.href = url; a.download = name; a.click(); }
  save() {
    const png = (g, w, h) => { const c = document.createElement('canvas'); c.width = w; c.height = h; const x = c.getContext('2d'), m = x.createImageData(w, h); for (let i = 0; i < g.length; i++) { m.data[i * 4] = m.data[i * 4 + 1] = m.data[i * 4 + 2] = g[i]; m.data[i * 4 + 3] = 255; } x.putImageData(m, 0, 0); return c.toDataURL('image/png'); };
    const films = [...new Set(this.list.map((j) => j.film).filter(Boolean))], P = this.pv.parts;
    const out = { app: 'xray-visualizer-body', version: 1, madeUp: !!this.madeUp, films: films.map((f) => ({ id: f.id, name: f.name, sample: f.sample, case: f.case, spacing: f.spacing, image: png(f.gray, f.width, f.height), side: f.side && png(f.side.gray, f.side.width, f.side.height), sideSameScale: !!f.side?.sameScale })),
      injuries: this.list.map((j) => ({ type: j.type, title: j.title, detail: j.detail, note: j.note, at: j.at, partName: P[j.part].name, bone: j.bone, sideOf: j.side, film: films.indexOf(j.film), scan: j.scan && { id: j.scan.id, name: j.scan.name }, scanOnly: j.scanOnly, hand: j.hand })) };
    const url = URL.createObjectURL(new Blob([JSON.stringify(out)], { type: 'application/json' })); this.down(url, 'whole-body.json'); setTimeout(() => URL.revokeObjectURL(url), 5000);
  }
  async load(file) {
    const old = this.list; this.say('Opening the saved body.');
    try {
      const s = JSON.parse(await file.text()); if (s.app !== 'xray-visualizer-body') throw Error('not ours');
      const local = (u) => { if (!/^data:image\/png;base64,/.test(u)) throw Error('bad picture'); return openUrl(u); };
      const films = await Promise.all(s.films.map(async (f) => { const a = await local(f.image), b = f.side ? await local(f.side) : null; if (b && f.sideSameScale) b.sameScale = true; return { ...f, gray: a.gray, width: a.width, height: a.height, side: b, image: undefined }; }));
      this.list = []; films.forEach((f) => this.addFilm(f));
      const next = s.injuries.map((q) => {
        if (q.film >= 0) { const j = this.list.find((x) => x.film === films[q.film] && x.bone === q.bone); if (!j) throw Error('missing break'); j.note = String(q.note ?? ''); if (q.sideOf !== j.side) { j.side = q.sideOf === 'L' ? 'L' : 'R'; this.place(j); } return j; }
        if (SCAN_AT[q.scan?.id]) { this.addScan(q.scan.id); const j = this.list.pop(); j.title = String(q.title); j.note = String(q.note ?? ''); return j; }
        const part = this.part((p) => p.name === q.partName); if (part < 0) throw Error('unknown part'); return { type: TYPES.includes(q.type) ? q.type : 'Other', title: String(q.title), detail: String(q.detail ?? ''), note: String(q.note ?? ''), at: q.at.map(Number), part, scanOnly: !!q.scanOnly, hand: !!q.hand, scan: q.scan && { name: String(q.scan.name ?? '') } };
      });
      this.list = next; this.madeUp = !!s.madeUp; this.cur = -1; this.pv.sel = -1; this.say(''); this.refresh(); this.pv.view('front');
    } catch (e) { console.warn(e); this.list = old; this.refresh(); this.say('That is not a whole-body file from this app.', true); }
  }
}
